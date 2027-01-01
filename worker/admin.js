import { DEFAULT_CATEGORIES, getAthletePayment } from '../src/types/tournament.js';
import { PART_PERMISSIONS, normalizeEventInfo, splitEventInfo } from '../src/utils/eventInfo.js';
import { PERMISSION_KEYS, USER_ROLES, can } from '../src/utils/permissions.js';
import { findLostResults, generateDoubleEliminationBracket, updateMatchScore } from '../src/utils/doubleEliminationEngine.js';
import { HttpError, assertSameOrigin, conflict, json, readJson } from './http.js';
import { changeOwnPassword, getUser, handleAuth, hashPassword, isValidUsername, normalizeUsername } from './auth.js';
import { getTournament, guard, loadRow, loadTournament, remove, runBatch, upsert } from './db.js';
import { connectLive, liveFor } from './live.js';
import { hideMoney, mergeTeam, slimBracket, slimTeam } from './privacy.js';
import { withPendingPayment } from './registration.js';

const need = (user, permission) => {
  if (!can(user, permission)) throw new HttpError(403, 'Você não tem permissão para fazer isso.');
};
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 100;
const isObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export async function handleAdmin(request, env, ctx, path) {
  assertSameOrigin(request);
  const authResponse = await handleAuth(request, env, path);
  if (authResponse) return authResponse;
  const user = await getUser(request, env);
  const { method } = request;
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const c = { request, env, ctx, user, clientId: request.headers.get('X-Client-Id') || '' };

  if (parts[0] === 'me' && method === 'GET') return json({ user });
  if (parts[0] === 'password' && method === 'PUT') return changeOwnPassword(request, env, user);
  if (parts[0] === 'users') return handleUsers(c, method, parts[1]);
  if (parts[0] !== 'tournaments') throw new HttpError(404, 'Não encontrado.');

  if (parts.length === 1 && method === 'GET') return listTournaments(env);
  if (parts.length === 1 && method === 'POST') return createTournament(c);
  if (parts[1] === 'import' && method === 'POST') return importTournament(c);

  const tournament = await getTournament(env, 'id', parts[1]);
  if (!tournament) throw new HttpError(404, 'Torneio não encontrado.');
  const action = parts[2];

  if (!action) {
    if (method === 'GET') return json(await adminTournament(c, tournament));
    if (method === 'PATCH') return patchTournament(c, tournament);
    if (method === 'DELETE') {
      need(user, 'manageTournaments');
      await env.DB.prepare('DELETE FROM tournaments WHERE id = ?').bind(tournament.id).run();
      ctx.waitUntil(Promise.resolve(liveFor(env, tournament.id).closePublic()));
      return json({ ok: true });
    }
  }
  if (action === 'live' && method === 'GET') return connectLive(request, env, tournament.id, 'admin');
  if (action === 'clear' && method === 'POST') return clearTournament(c, tournament);
  if (action === 'changes' && method === 'POST') return saveChanges(c, tournament);
  if (action === 'planned-courts' && method === 'POST') return savePlannedCourts(c, tournament);
  if (action === 'brackets' && validId(parts[3])) {
    const categoryId = parts[3];
    if (parts[4] === 'draw' && method === 'POST') return drawBracket(c, tournament, categoryId);
    if (!parts[4] && method === 'DELETE') return resetBracket(c, tournament, categoryId);
    if (parts[4] === 'matches' && method === 'POST' && parts[6] === 'score') return saveScore(c, tournament, categoryId, parts[5]);
    if (parts[4] === 'matches' && method === 'POST' && parts[6] === 'court') return saveCourt(c, tournament, categoryId, parts[5]);
  }
  throw new HttpError(404, 'Não encontrado.');
}

function announce(c, tournamentId, publicMessage) {
  const live = liveFor(c.env, tournamentId);
  const jobs = [live.send('admin', { type: 'changed', by: c.clientId })];
  if (publicMessage) jobs.push(live.send('public', publicMessage));
  c.ctx.waitUntil(Promise.all(jobs));
}

// ── Torneios ────────────────────────────────────────────────────────────────

async function listTournaments(env) {
  const { results } = await env.DB.prepare(
    `SELECT t.*, p.data,
       (SELECT COUNT(*) FROM categories WHERE tournament_id = t.id) AS categories,
       (SELECT COUNT(*) FROM teams WHERE tournament_id = t.id) AS teams,
       (SELECT COUNT(*) FROM brackets WHERE tournament_id = t.id) AS brackets
     FROM tournaments t LEFT JOIN tournament_parts p ON p.tournament_id = t.id AND p.id = 'info'
     ORDER BY t.created_at DESC`
  ).all();
  return json({
    tournaments: results.map(r => ({
      id: r.id,
      slug: r.slug,
      published: Boolean(r.published),
      registrationOpen: Boolean(r.registration_open),
      eventInfo: r.data ? JSON.parse(r.data) : {},
      counts: { categories: r.categories, teams: r.teams, brackets: r.brackets },
    })),
  });
}

async function adminTournament(c, tournament) {
  const loaded = await loadTournament(c.env, tournament.id);
  const canFinancial = can(c.user, 'manageFinancial');
  return {
    id: tournament.id,
    slug: tournament.slug,
    published: Boolean(tournament.published),
    registrationOpen: Boolean(tournament.registration_open),
    ...loaded,
    parts: loaded.parts.filter(p => p.id !== 'finance' || canFinancial),
    teams: canFinancial ? loaded.teams : loaded.teams.map(t => ({ ...t, data: hideMoney(t.data) })),
  };
}

async function uniqueSlug(env, name) {
  const base = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'torneio';
  const taken = await env.DB.prepare('SELECT 1 FROM tournaments WHERE slug = ?').bind(base).first();
  return taken ? `${base}-${crypto.randomUUID().slice(0, 6)}` : base;
}

async function insertTournament(c, { eventInfo, categories, teams, brackets }) {
  const { env, user } = c;
  const id = `tourn-${crypto.randomUUID()}`;
  const info = normalizeEventInfo(eventInfo);
  const slug = await uniqueSlug(env, info.name);
  const statements = [
    env.DB.prepare('INSERT INTO tournaments (id, slug, created_at) VALUES (?, ?, ?)').bind(id, slug, new Date().toISOString()),
  ];
  for (const [part, data] of Object.entries(splitEventInfo(info))) statements.push(upsert(env, 'tournament_parts', id, part, data, 1, user.username));
  for (const cat of categories) statements.push(upsert(env, 'categories', id, cat.id, cat, 1, user.username));
  // As duplas são listadas da mais nova para a mais antiga
  for (const team of [...teams].reverse()) statements.push(upsert(env, 'teams', id, team.id, team, 1, user.username));
  for (const [catId, bracket] of Object.entries(brackets)) statements.push(upsert(env, 'brackets', id, catId, bracket, 1, user.username));
  await runBatch(env, statements);
  return json({ id, slug }, 201);
}

async function createTournament(c) {
  need(c.user, 'manageTournaments');
  const body = await readJson(c.request, 5000);
  const text = v => (typeof v === 'string' ? v.trim().slice(0, 120) : '');
  if (!text(body.name)) throw new HttpError(400, 'Informe o nome do torneio.');
  return insertTournament(c, {
    eventInfo: { name: text(body.name), organizer: text(body.organizer), location: text(body.location), city: text(body.city), date: text(body.date) },
    categories: DEFAULT_CATEGORIES,
    teams: [],
    brackets: {},
  });
}

async function importTournament(c) {
  if (c.user.role !== 'ADMIN') throw new HttpError(403, 'Só um administrador pode restaurar backups.');
  const backup = await readJson(c.request, 5_000_000);
  const categories = Array.isArray(backup.categories) ? backup.categories : [];
  const teams = Array.isArray(backup.teams) ? backup.teams : [];
  const catIds = new Set(categories.map(x => x?.id));
  const teamIds = new Set(teams.map(x => x?.id));
  const valid = isObject(backup.eventInfo)
    && categories.every(x => isObject(x) && validId(x.id) && typeof x.name === 'string')
    && teams.every(x => isObject(x) && validId(x.id) && catIds.has(x.categoryId))
    && catIds.size === categories.length && teamIds.size === teams.length;
  if (!valid) throw new HttpError(400, 'Este arquivo não é um backup válido de torneio.');

  const brackets = {};
  for (const [catId, b] of Object.entries(isObject(backup.brackets) ? backup.brackets : {})) {
    if (catIds.has(catId) && isObject(b) && isObject(b.matches)) brackets[catId] = slimBracket(b);
  }
  return insertTournament(c, { eventInfo: backup.eventInfo, categories, teams, brackets });
}

async function patchTournament(c, tournament) {
  need(c.user, 'manageTournaments');
  const body = await readJson(c.request, 1000);
  const published = typeof body.published === 'boolean' ? body.published : Boolean(tournament.published);
  const registrationOpen = typeof body.registrationOpen === 'boolean' ? body.registrationOpen : Boolean(tournament.registration_open);
  await c.env.DB.prepare('UPDATE tournaments SET published = ?, registration_open = ? WHERE id = ?')
    .bind(Number(published), Number(registrationOpen), tournament.id).run();
  if (published) announce(c, tournament.id, { type: 'refresh' });
  else {
    announce(c, tournament.id);
    c.ctx.waitUntil(Promise.resolve(liveFor(c.env, tournament.id).closePublic()));
  }
  return json({ published, registrationOpen });
}

async function clearTournament(c, tournament) {
  need(c.user, 'manageTournaments');
  const { env } = c;
  const finance = await loadRow(env, 'tournament_parts', tournament.id, 'finance');
  const statements = [
    env.DB.prepare('DELETE FROM teams WHERE tournament_id = ?').bind(tournament.id),
    env.DB.prepare('DELETE FROM brackets WHERE tournament_id = ?').bind(tournament.id),
  ];
  if (finance) {
    statements.push(
      guard(env, 'tournament_parts', tournament.id, 'finance', finance.version),
      upsert(env, 'tournament_parts', tournament.id, 'finance', { ...finance.data, expenses: [] }, finance.version + 1, c.user.username),
    );
  }
  await runBatch(env, statements);
  announce(c, tournament.id, { type: 'refresh' });
  return json({ ok: true });
}

// ── Informações, categorias e duplas ────────────────────────────────────────

async function saveChanges(c, tournament) {
  const { env, user } = c;
  const body = await readJson(c.request, 3_000_000);
  const id = tournament.id;
  const statements = [];
  const versions = { parts: {}, categories: {}, teams: {} };
  const list = v => (Array.isArray(v) ? v : []);
  const checkItem = (item, needsData = true) => {
    if (!isObject(item) || !validId(item.id) || !Number.isInteger(item.version) || (needsData && !isObject(item.data))) {
      throw new HttpError(400, 'Dados inválidos.');
    }
  };
  const save = (table, group, item, data) => {
    statements.push(guard(env, table, id, item.id, item.version), upsert(env, table, id, item.id, data, item.version + 1, user.username));
    versions[group][item.id] = item.version + 1;
  };
  const del = (table, item) => statements.push(guard(env, table, id, item.id, item.version), remove(env, table, id, item.id));

  for (const item of list(body.parts)) {
    checkItem(item);
    if (!Object.hasOwn(PART_PERMISSIONS, item.id)) throw new HttpError(400, 'Dados inválidos.');
    need(user, PART_PERMISSIONS[item.id]);
    save('tournament_parts', 'parts', item, item.data);
  }

  const catUpserts = list(body.categories?.upsert);
  const catDeletes = list(body.categories?.delete);
  if (catUpserts.length || catDeletes.length) need(user, 'manageCategories');
  for (const item of catUpserts) {
    checkItem(item);
    if (typeof item.data.name !== 'string' || !item.data.name.trim()) throw new HttpError(400, 'A categoria precisa de um nome.');
    save('categories', 'categories', item, { ...item.data, id: item.id });
  }

  const teamUpserts = list(body.teams?.upsert);
  const teamDeletes = list(body.teams?.delete);
  if (teamUpserts.length || teamDeletes.length || catDeletes.length) {
    const canTeams = can(user, 'manageTeams');
    const canFinancial = can(user, 'manageFinancial');
    const loaded = await loadTournament(env, id);
    const current = new Map(loaded.teams.map(t => [t.id, t]));
    const drawn = new Set(loaded.brackets.map(b => b.id));
    const teams = loaded.teams.map(t => t.data);
    const deletedCats = new Set(catDeletes.map(x => x?.id));
    const categories = new Map(loaded.categories.map(x => [x.id, x.data]));
    catUpserts.forEach(x => categories.set(x.id, x.data));
    deletedCats.forEach(x => categories.delete(x));

    for (const item of teamUpserts) {
      checkItem(item);
      const existing = current.get(item.id)?.data;
      if (!canTeams && !(existing && canFinancial)) need(user, 'manageTeams');
      const incoming = { ...item.data, id: item.id };
      let data;
      if (existing) data = mergeTeam(existing, incoming, { canTeams, canFinancial });
      else data = canFinancial ? incoming : withPendingPayment(incoming, categories.get(incoming.categoryId) || {}, teams, [...categories.values()]);

      if (!categories.has(data.categoryId)) throw new HttpError(400, 'A categoria da dupla não existe mais.');
      if (existing && existing.categoryId !== data.categoryId && drawn.has(existing.categoryId)) {
        throw new HttpError(422, `A dupla "${existing.displayName}" já está em uma chave sorteada. Cancele o sorteio antes de trocar a categoria.`);
      }
      save('teams', 'teams', item, data);
    }

    if (teamDeletes.length) need(user, 'manageTeams');
    const deletedTeams = new Set();
    for (const item of teamDeletes) {
      checkItem(item, false);
      const existing = current.get(item.id)?.data;
      if (existing && drawn.has(existing.categoryId)) {
        throw new HttpError(422, `A dupla "${existing.displayName}" já está em uma chave sorteada. Cancele o sorteio antes de excluir.`);
      }
      deletedTeams.add(item.id);
      del('teams', item);
    }
    for (const item of catDeletes) {
      checkItem(item, false);
      if (teams.some(t => t.categoryId === item.id && !deletedTeams.has(t.id)) || drawn.has(item.id)) {
        throw new HttpError(422, 'Esta categoria tem duplas ou chave sorteada e não pode ser excluída.');
      }
      del('categories', item);
    }
  }

  await runBatch(env, statements);
  if (statements.length) announce(c, id, { type: 'refresh' });
  return json({ versions });
}

// ── Chaves e jogos ──────────────────────────────────────────────────────────

async function drawBracket(c, tournament, categoryId) {
  need(c.user, 'drawBracket');
  const { env, user } = c;
  const { teamIds } = await readJson(c.request, 50_000);
  const loaded = await loadTournament(env, tournament.id);
  const category = loaded.categories.find(x => x.id === categoryId)?.data;
  if (!category) throw new HttpError(404, 'Categoria não encontrada.');

  const teams = new Map(loaded.teams.filter(t => t.data.categoryId === categoryId).map(t => [t.id, t.data]));
  const sameTeams = Array.isArray(teamIds) && new Set(teamIds).size === teamIds.length
    && teamIds.length === teams.size && teamIds.every(x => teams.has(x));
  if (!sameTeams) throw new HttpError(409, 'A lista de duplas mudou durante o sorteio. Sorteie de novo.');
  if (teams.size < 2) throw new HttpError(422, 'São necessárias pelo menos 2 duplas para sortear.');
  const unpaid = [...teams.values()].some(t => [1, 2].some(n => !['PAID_FULL', 'EXEMPT'].includes(getAthletePayment(t, n, category.entryFee).status)));
  if (unpaid) throw new HttpError(422, 'Todos os atletas da categoria precisam estar pagos ou isentos para sortear.');

  const bracket = generateDoubleEliminationBracket(teamIds.map(x => slimTeam(teams.get(x))), category);
  const version = loaded.brackets.find(b => b.id === categoryId)?.version || 0;
  await runBatch(env, [
    guard(env, 'brackets', tournament.id, categoryId, version),
    upsert(env, 'brackets', tournament.id, categoryId, bracket, version + 1, user.username),
  ]);
  announce(c, tournament.id, { type: 'refresh' });
  return json({ version: version + 1, data: bracket });
}

async function resetBracket(c, tournament, categoryId) {
  need(c.user, 'drawBracket');
  await runBatch(c.env, [remove(c.env, 'brackets', tournament.id, categoryId)]);
  announce(c, tournament.id, { type: 'refresh' });
  return json({ ok: true });
}

const isByeMatch = m => m.isBye || m.team1?.isBye || m.team2?.isBye;

// Lê, aplica a mudança e grava. Se outro mesário gravou no meio do caminho, refaz sobre a versão nova.
async function updateBracket(c, tournament, categoryId, change) {
  const { env, user } = c;
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await loadRow(env, 'brackets', tournament.id, categoryId);
    if (!row) throw new HttpError(404, 'Esta categoria não tem chave sorteada.');
    const data = await change(row.data);
    const version = row.version + 1;
    try {
      await runBatch(env, [
        guard(env, 'brackets', tournament.id, categoryId, row.version),
        upsert(env, 'brackets', tournament.id, categoryId, data, version, user.username),
      ]);
    } catch (err) {
      if (err.code === 'CONFLICT') continue;
      throw err;
    }
    const category = await loadRow(env, 'categories', tournament.id, categoryId);
    announce(c, tournament.id, { type: 'bracket', categoryId, version, data: slimBracket(data, category?.data) });
    return json({ version, data });
  }
  throw conflict();
}

async function saveScore(c, tournament, categoryId, matchId) {
  need(c.user, 'manageMatches');
  const body = await readJson(c.request, 5000);
  const valid = n => Number.isInteger(n) && n >= 0 && n <= 99;
  if (!valid(body.score1) || !valid(body.score2)) throw new HttpError(400, 'Placar inválido.');
  const slot = v => (v === 'team1' || v === 'team2' ? v : null);
  const sets = Array.isArray(body.sets) && body.sets.length <= 5 && body.sets.every(s => valid(s?.s1) && valid(s?.s2))
    ? body.sets.map(s => ({ s1: s.s1, s2: s.s2 })) : [];
  const options = {
    isWO: body.options?.isWO === true,
    woWinner: slot(body.options?.woWinner),
    isRetirement: body.options?.isRetirement === true,
    retiredTeam: slot(body.options?.retiredTeam),
  };
  return updateBracket(c, tournament, categoryId, bracket => {
    const match = Object.hasOwn(bracket.matches, matchId) ? bracket.matches[matchId] : null;
    if (!match) throw new HttpError(404, 'Jogo não encontrado.');
    if (isByeMatch(match)) throw new HttpError(422, 'Esta partida é uma folga e não tem placar.');
    let updated;
    try {
      updated = updateMatchScore(bracket, matchId, body.score1, body.score2, sets, options);
    } catch (err) {
      throw new HttpError(422, err.message);
    }
    const lost = findLostResults(bracket, updated);
    if (lost.length && body.confirmLoss !== true) {
      throw new HttpError(409, `Esta correção muda as duplas de jogos já disputados. Os placares destes jogos serão apagados: ${lost.map(n => `#${n}`).join(', ')}.`, 'RESULTS_LOST');
    }
    return updated;
  });
}

// Muda a quadra marcada (e o dia e horário, se vierem) de um ou mais jogos de uma vez, inclusive de categorias diferentes
async function savePlannedCourts(c, tournament) {
  need(c.user, 'manageMatches');
  const { env } = c;
  const body = await readJson(c.request, 5000);
  if (body.reset === true) return resetPlannedMatches(c, tournament);
  const { changes } = body;
  const text = v => typeof v === 'string' && v.length > 0 && v.length <= 80;
  if (!Array.isArray(changes) || !changes.length || changes.length > 10 || !changes.every(x => text(x?.categoryId) && text(x.matchId) && text(x.courtId)
    && ((x.dayId === undefined && x.start === undefined) || (text(x.dayId) && Number.isInteger(x.start) && x.start >= 0 && x.start < 2880)))) {
    throw new HttpError(400, 'Mudança de quadra ou horário inválida.');
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const { brackets, categories } = await loadTournament(env, tournament.id);
    const changed = new Map();
    for (const { categoryId, matchId, courtId, dayId, start } of changes) {
      const row = changed.get(categoryId) || brackets.find(b => b.id === categoryId);
      const match = row && Object.hasOwn(row.data.matches, matchId) ? row.data.matches[matchId] : null;
      if (!match) throw new HttpError(404, 'Jogo não encontrado.');
      if (isByeMatch(match)) throw new HttpError(422, 'Esta partida é uma folga e não usa quadra.');
      if (match.status === 'COMPLETED') throw new HttpError(422, `O Jogo #${match.matchNumber} já terminou.`);
      changed.set(categoryId, { ...row, data: { ...row.data, matches: { ...row.data.matches, [matchId]: { ...match, plannedCourtId: courtId, ...(dayId && { plannedDayId: dayId, plannedStart: start }) } } } });
    }
    const saved = await saveBrackets(c, tournament, [...changed.values()], categories);
    if (saved) return saved;
  }
  throw conflict();
}

// Volta todos os jogos para o dia, horário e quadra calculados
async function resetPlannedMatches(c, tournament) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { brackets, categories } = await loadTournament(c.env, tournament.id);
    const moved = brackets.filter(b => Object.values(b.data.matches).some(m => m.plannedCourtId || m.plannedDayId));
    const cleared = moved.map(b => ({
      ...b,
      data: { ...b.data, matches: Object.fromEntries(Object.entries(b.data.matches).map(([id, { plannedCourtId: _c, plannedDayId: _d, plannedStart: _s, ...m }]) => [id, m])) },
    }));
    const saved = await saveBrackets(c, tournament, cleared, categories);
    if (saved) return saved;
  }
  throw conflict();
}

// Grava várias chaves juntas. Devolve null se alguém gravou antes, para tentar de novo.
async function saveBrackets(c, tournament, rows, categories) {
  const { env, user } = c;
  try {
    await runBatch(env, rows.flatMap(b => [
      guard(env, 'brackets', tournament.id, b.id, b.version),
      upsert(env, 'brackets', tournament.id, b.id, b.data, b.version + 1, user.username),
    ]));
  } catch (err) {
    if (err.code === 'CONFLICT') return null;
    throw err;
  }
  for (const b of rows) {
    announce(c, tournament.id, { type: 'bracket', categoryId: b.id, version: b.version + 1, data: slimBracket(b.data, categories.find(x => x.id === b.id)?.data) });
  }
  return json({ brackets: Object.fromEntries(rows.map(b => [b.id, b.data])) });
}

async function saveCourt(c, tournament, categoryId, matchId) {
  need(c.user, 'manageMatches');
  const body = await readJson(c.request, 1000);
  const court = typeof body.court === 'string' ? body.court.trim().slice(0, 60) : '';
  return updateBracket(c, tournament, categoryId, async bracket => {
    const match = Object.hasOwn(bracket.matches, matchId) ? bracket.matches[matchId] : null;
    if (!match) throw new HttpError(404, 'Jogo não encontrado.');
    if (isByeMatch(match)) throw new HttpError(422, 'Esta partida é uma folga e não usa quadra.');
    if (court) {
      const { brackets } = await loadTournament(c.env, tournament.id);
      for (const b of brackets) {
        const busy = Object.values(b.data.matches).find(m =>
          !(b.id === categoryId && m.id === matchId) && m.court === court && m.status !== 'COMPLETED' && !m.isBye);
        if (busy) throw new HttpError(422, `${court} já está em uso no Jogo #${busy.matchNumber} (${b.data.categoryName}).`);
      }
    }
    let { status } = match;
    if (status !== 'COMPLETED') {
      if (!court) status = match.team1 && match.team2 ? 'READY' : 'PENDING';
      else if (status === 'READY' || status === 'PENDING') status = 'WARMUP';
    }
    return { ...bracket, matches: { ...bracket.matches, [matchId]: { ...match, court: court || null, status } } };
  });
}

// ── Usuários ────────────────────────────────────────────────────────────────

async function handleUsers(c, method, id) {
  need(c.user, 'manageUsers');
  const { env, user } = c;

  if (method === 'GET' && !id) {
    const { results } = await env.DB.prepare('SELECT * FROM users ORDER BY name').all();
    return json({
      users: results.map(r => ({
        username: r.username, name: r.name, role: r.role, permissions: JSON.parse(r.permissions), hasPassword: Boolean(r.password_hash),
      })),
    });
  }

  const target = normalizeUsername(id);
  if (!isValidUsername(target)) throw new HttpError(400, 'Usuário inválido: use de 3 a 60 letras sem acento, números, ponto, traço ou @.');
  const isSelf = target === user.username;
  const current = await env.DB.prepare('SELECT role, permissions FROM users WHERE username = ?').bind(target).first();

  // Quem não é administrador só mexe em contas com permissões que também tem. Sem isso, bastaria trocar a senha de alguém para usar a conta.
  if (user.role !== 'ADMIN') {
    const theirs = current ? { role: current.role, permissions: JSON.parse(current.permissions) } : null;
    if (isSelf || theirs?.role === 'ADMIN' || (theirs && PERMISSION_KEYS.some(k => can(theirs, k) && !can(user, k)))) {
      throw new HttpError(403, 'Só um administrador pode fazer isso.');
    }
  }

  if (method === 'PUT') {
    const body = await readJson(c.request, 5000);
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) throw new HttpError(400, 'Informe o nome.');
    if (!Object.hasOwn(USER_ROLES, body.role)) throw new HttpError(400, 'Perfil inválido.');
    // Assim sempre sobra pelo menos um administrador
    if (isSelf && body.role !== user.role) throw new HttpError(403, 'Você não pode mudar o próprio perfil.');
    if (isSelf && body.key) throw new HttpError(400, 'Para mudar a sua senha, use "Trocar minha senha".');
    if (!current && !body.key) throw new HttpError(400, 'Defina uma senha para o novo usuário.');
    const permissions = Object.fromEntries(PERMISSION_KEYS.map(k => [k, body.permissions?.[k] === true]));
    if (user.role !== 'ADMIN' && (body.role === 'ADMIN' || PERMISSION_KEYS.some(k => permissions[k] && !can(user, k)))) {
      throw new HttpError(403, 'Você só pode dar permissões que também tem.');
    }
    const statements = [env.DB.prepare(
      `INSERT INTO users (username, name, role, permissions, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (username) DO UPDATE SET name = excluded.name, role = excluded.role, permissions = excluded.permissions`
    ).bind(target, name, body.role, JSON.stringify(permissions), new Date().toISOString())];
    if (body.key) {
      const { salt, hash } = await hashPassword(body.key);
      statements.push(
        env.DB.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE username = ?').bind(salt, hash, target),
        env.DB.prepare('DELETE FROM sessions WHERE username = ?').bind(target),
      );
    }
    await env.DB.batch(statements);
    return json({ ok: true });
  }
  if (method === 'DELETE') {
    if (isSelf) throw new HttpError(403, 'Você não pode remover o próprio acesso.');
    await env.DB.prepare('DELETE FROM users WHERE username = ?').bind(target).run();
    return json({ ok: true });
  }
  throw new HttpError(405, 'Operação não permitida.');
}
