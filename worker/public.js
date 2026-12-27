import { HttpError, assertSameOrigin, json, readJson } from './http.js';
import { getTournament, loadTournament } from './db.js';
import { connectLive, liveFor } from './live.js';
import { publicSnapshot } from './privacy.js';
import { buildRegistration } from './registration.js';

async function getPublished(env, slug) {
  const t = await getTournament(env, 'slug', slug);
  if (!t || !t.published) throw new HttpError(404, 'Este torneio não existe ou ainda não foi publicado.');
  return t;
}

export async function handlePublic(request, env, ctx, path) {
  const { method } = request;

  if (method === 'GET' && path === '/tournaments') {
    const { results } = await env.DB.prepare(
      `SELECT t.slug, t.registration_open, p.data FROM tournaments t
       JOIN tournament_parts p ON p.tournament_id = t.id AND p.id = 'info'
       WHERE t.published = 1 ORDER BY json_extract(p.data, '$.date') DESC LIMIT 50`
    ).all();
    return json({
      tournaments: results.map(r => {
        const { name, date, location, city } = JSON.parse(r.data);
        return { slug: r.slug, registrationOpen: Boolean(r.registration_open), name, date, location, city };
      }),
    });
  }

  const match = path.match(/^\/t\/([a-z0-9-]+)(?:\/(live|registrations))?$/);
  if (!match) throw new HttpError(404, 'Não encontrado.');
  const [, slug, action] = match;

  if (method === 'GET' && !action) {
    const t = await getPublished(env, slug);
    return json(publicSnapshot(t, await loadTournament(env, t.id)));
  }
  if (method === 'GET' && action === 'live') {
    const t = await getPublished(env, slug);
    return connectLive(request, env, t.id, 'public');
  }
  if (method === 'POST' && action === 'registrations') return register(request, env, ctx, slug);
  throw new HttpError(405, 'Operação não permitida.');
}

async function register(request, env, ctx, slug) {
  assertSameOrigin(request);
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const { success } = await env.REGISTRATION_LIMIT.limit({ key: ip });
  if (!success) throw new HttpError(429, 'Muitas inscrições seguidas. Aguarde um minuto e tente de novo.');

  const body = await readJson(request, 5000);
  const t = await getPublished(env, slug);
  if (!t.registration_open) throw new HttpError(403, 'As inscrições estão encerradas.');

  const loaded = await loadTournament(env, t.id);
  const categories = loaded.categories.map(c => c.data);
  const teams = loaded.teams.map(x => x.data);
  const category = categories.find(c => c.id === body.categoryId);
  if (!category) throw new HttpError(400, 'Selecione uma categoria.');
  if (loaded.brackets.some(b => b.id === category.id)) throw new HttpError(409, 'A chave desta categoria já foi sorteada.');

  const info = loaded.parts.find(p => p.id === 'info')?.data;
  const team = buildRegistration(body, category, teams, categories, info?.city);

  // A contagem de vagas acontece junto com a gravação, para duas inscrições simultâneas não passarem do limite
  const result = await env.DB.prepare(
    `INSERT INTO teams (tournament_id, id, data, version, updated_at, updated_by)
     SELECT ?1, ?2, ?3, 1, ?4, 'inscricao-publica'
     WHERE (SELECT COUNT(*) FROM teams WHERE tournament_id = ?1 AND category_id = ?5) < ?6
       AND NOT EXISTS (SELECT 1 FROM brackets WHERE tournament_id = ?1 AND id = ?5)`
  ).bind(t.id, team.id, JSON.stringify(team), team.createdAt, category.id, Number(category.maxTeams) || 16).run();
  if (!result.meta.changes) throw new HttpError(409, 'As vagas desta categoria acabaram.');

  const live = liveFor(env, t.id);
  ctx.waitUntil(Promise.all([
    live.send('admin', { type: 'changed' }),
    live.send('public', { type: 'refresh' }),
  ]));

  const fees = [team.player1.payment, team.player2.payment];
  return json({
    displayName: team.displayName,
    categoryName: category.name,
    players: [team.player1, team.player2].map((p, i) => ({ name: p.name, fee: fees[i].fee, isSecondCategory: fees[i].isSecondCategory })),
    totalFee: fees[0].fee + fees[1].fee,
  }, 201);
}
