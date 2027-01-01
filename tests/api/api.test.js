// Precisa do servidor local ligado: npm run dev (use BASE_URL se a porta for outra)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const ADMIN = 'admin';
const KEY = 'a'.repeat(64);
const run = Date.now().toString(36);
const mesario = `mesario-${run}`, caixa = `caixa-${run}`, viewer = `ver-${run}`;

async function call(method, path, body, user = ADMIN, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(user && { 'X-Dev-User': user }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const ok = r => { assert.ok(r.status < 300, `${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const T = path => `/admin/api/tournaments/${tid}${path}`;
const player = (name, n) => ({ name, shirtDelivered: true, phone: `1198765${String(n).padStart(4, '0')}`, shirtSize: 'M', payment: { status: 'PAID_FULL', amount: 60, fee: 60 } });
const team = (i, categoryId, prefix = categoryId) => ({
  id: `${prefix}-${i}`, version: 0,
  data: { categoryId, displayName: `${prefix} ${i}`, player1: player(`${prefix} Um ${i}`, i * 2), player2: player(`${prefix} Dois ${i}`, i * 2 + 1), paymentStatus: 'PAID_FULL', paymentNotes: 'segredo' },
});
let tid, slug;

before(async () => {
  ({ id: tid, slug } = ok(await call('POST', '/admin/api/tournaments', { name: `Teste ${run}`, date: '2027-01-10' })));
  const user = (username, role, permissions) => call('PUT', `/admin/api/users/${encodeURIComponent(username)}`, { name: 'Teste', role, permissions, key: KEY });
  ok(await user(mesario, 'OPERATOR', { manageMatches: true, manageTeams: true }));
  ok(await user(caixa, 'OPERATOR', { manageFinancial: true }));
  ok(await user(viewer, 'VIEWER', { manageTeams: true, manageMatches: true }));
  ok(await call('POST', T('/changes'), {
    teams: { upsert: [1, 2, 3, 4].flatMap(i => [team(i, 'cat-bronze'), team(i, 'cat-kids')]) },
    parts: [{ id: 'finance', version: 1, data: { pixKey: 'chave@pix', expenses: [{ id: 'e', amount: 999 }], sponsors: [{ id: 's', name: 'Patro Secreto' }] } }],
  }));
});
after(async () => {
  await call('DELETE', T(''));
  for (const e of [mesario, caixa, viewer]) await call('DELETE', `/admin/api/users/${encodeURIComponent(e)}`);
});

test('torneio novo nasce com as 8 categorias e escondido do público', async () => {
  assert.equal(ok(await call('GET', T(''))).categories.length, 8);
  assert.equal((await call('GET', `/api/t/${slug}`, undefined, null)).status, 404);
  assert.ok(!ok(await call('GET', '/api/tournaments', undefined, null)).tournaments.some(t => t.slug === slug));
});

test('visualizador e usuário desconhecido não alteram nada', async () => {
  const change = { teams: { upsert: [team(9, 'cat-bronze')] } };
  assert.equal((await call('POST', T('/changes'), change, viewer)).status, 403);
  assert.equal((await call('GET', T(''), undefined, 'ninguem')).status, 401);
  assert.equal((await call('POST', '/admin/api/tournaments', { name: 'x' }, viewer)).status, 403);
  assert.equal((await call('DELETE', T(''), undefined, mesario)).status, 403);
  assert.equal((await call('GET', '/admin/api/users', undefined, mesario)).status, 403);
});

test('outro site não consegue usar a sessão', async () => {
  assert.equal((await call('POST', T('/clear'), {}, ADMIN, { Origin: 'https://golpe.example' })).status, 403);
});

test('mesário não vê valores nem consegue mudar pagamento', async () => {
  const seen = ok(await call('GET', T(''), undefined, mesario));
  assert.ok(!seen.parts.some(p => p.id === 'finance'));
  assert.ok(!/segredo|"fee"|"amount"|"paidAmount"/.test(JSON.stringify(seen.teams)));
  const row = seen.teams.find(t => t.id === 'cat-bronze-1');
  ok(await call('POST', T('/changes'), { teams: { upsert: [{ ...row, data: { ...row.data, city: 'Santos', paymentStatus: 'PENDING' } }] } }, mesario));
  const after = ok(await call('GET', T(''))).teams.find(t => t.id === 'cat-bronze-1').data;
  assert.equal(after.city, 'Santos');
  assert.equal(after.paymentStatus, 'PAID_FULL');
  assert.equal(after.paymentNotes, 'segredo');
  assert.equal(after.player1.payment.amount, 60);
});

test('financeiro muda pagamento, mas não os dados da dupla', async () => {
  const row = ok(await call('GET', T(''), undefined, caixa)).teams.find(t => t.id === 'cat-bronze-2');
  const data = { ...row.data, displayName: 'TROCADO', paymentNotes: 'ok' };
  ok(await call('POST', T('/changes'), { teams: { upsert: [{ ...row, data }] } }, caixa));
  const after = ok(await call('GET', T(''))).teams.find(t => t.id === 'cat-bronze-2').data;
  assert.equal(after.displayName, 'cat-bronze 2');
  assert.equal(after.paymentNotes, 'ok');
  assert.equal((await call('POST', T('/changes'), { teams: { delete: [{ id: 'cat-bronze-2', version: row.version + 1 }] } }, caixa)).status, 403);
});

test('gravação com versão antiga é recusada por inteiro', async () => {
  const row = ok(await call('GET', T(''))).teams.find(t => t.id === 'cat-bronze-3');
  const stale = { ...row, version: row.version - 1 };
  const r = await call('POST', T('/changes'), { teams: { upsert: [team(50, 'cat-bronze', 'nova'), stale] } });
  assert.equal(r.status, 409);
  assert.ok(!ok(await call('GET', T(''))).teams.some(t => t.id === 'nova-50'));
});

test('sorteio, placares simultâneos, quadra e privacidade', async () => {
  const ids = c => [1, 2, 3, 4].map(i => `${c}-${i}`);
  assert.equal((await call('POST', T('/brackets/cat-bronze/draw'), { teamIds: ids('cat-bronze') }, mesario)).status, 403);
  assert.equal((await call('POST', T('/brackets/cat-bronze/draw'), { teamIds: ids('cat-bronze').slice(1) })).status, 409);
  ok(await call('POST', T('/brackets/cat-bronze/draw'), { teamIds: ids('cat-bronze') }));
  ok(await call('POST', T('/brackets/cat-kids/draw'), { teamIds: ids('cat-kids') }));

  // Mesmo código de jogo em categorias diferentes, na mesma quadra
  ok(await call('POST', T('/brackets/cat-bronze/matches/W-R1-M1/court'), { court: 'Quadra 1' }, mesario));
  // Quadra marcada: troca entre categorias numa gravação só, e nada muda se um dos jogos não existir
  const plan = (matchId, courtId, categoryId = 'cat-bronze') => ({ categoryId, matchId, courtId });
  const planned = ok(await call('POST', T('/planned-courts'), { changes: [plan('W-R2-M1', 'court-2'), plan('W-R1-M2', 'court-1', 'cat-kids')] }, mesario)).brackets;
  assert.equal(planned['cat-bronze'].matches['W-R2-M1'].plannedCourtId, 'court-2');
  assert.equal(planned['cat-kids'].matches['W-R1-M2'].plannedCourtId, 'court-1');
  assert.equal((await call('POST', T('/planned-courts'), { changes: [plan('W-R2-M1', 'court-3'), plan('NADA', 'court-1')] }, mesario)).status, 404);
  assert.equal((await call('POST', T('/planned-courts'), { changes: [plan('W-R2-M1', 'court-3')] }, caixa)).status, 403);
  assert.equal((await call('POST', T('/planned-courts'), { changes: 'x' }, mesario)).status, 400);
  assert.equal(ok(await call('GET', T(''))).brackets.find(b => b.id === 'cat-bronze').data.matches['W-R2-M1'].plannedCourtId, 'court-2');
  const timed = { ...plan('W-R2-M1', 'court-3'), dayId: 'day-1', start: 600 };
  ok(await call('POST', T('/planned-courts'), { changes: [timed] }, mesario));
  const bronze = async () => ok(await call('GET', T(''))).brackets.find(b => b.id === 'cat-bronze').data.matches;
  assert.equal((await bronze())['W-R2-M1'].plannedStart, 600);
  // trocar só a quadra mantém o horário escolhido
  ok(await call('POST', T('/planned-courts'), { changes: [plan('W-R2-M1', 'court-1')] }, mesario));
  assert.equal((await bronze())['W-R2-M1'].plannedStart, 600);
  for (const bad of [{ ...timed, start: -1 }, { ...timed, start: '600' }, { ...timed, dayId: undefined }]) {
    assert.equal((await call('POST', T('/planned-courts'), { changes: [bad] }, mesario)).status, 400);
  }
  assert.equal((await call('POST', T('/planned-courts'), { reset: true }, caixa)).status, 403);
  ok(await call('POST', T('/planned-courts'), { reset: true }, mesario));
  assert.ok(!/planned/.test(JSON.stringify(await bronze())));
  assert.equal((await call('POST', T('/brackets/cat-kids/matches/W-R1-M1/court'), { court: 'Quadra 1' }, mesario)).status, 422);

  const score = m => call('POST', T(`/brackets/cat-bronze/matches/${m}/score`), { score1: 18, score2: 10 }, mesario);
  (await Promise.all([score('W-R1-M1'), score('W-R1-M2')])).forEach(ok);
  const { matches } = ok(await call('GET', T(''))).brackets.find(b => b.id === 'cat-bronze').data;
  assert.equal(matches['W-R1-M1'].status, 'COMPLETED');
  assert.equal(matches['W-R1-M2'].status, 'COMPLETED');
  assert.ok(matches['W-R2-M1'].team1 && matches['W-R2-M1'].team2);
  assert.equal((await call('POST', T('/brackets/cat-bronze/matches/W-R2-M1/score'), { score1: 18, score2: 18 }, mesario)).status, 422);
  assert.equal((await call('POST', T('/changes'), { teams: { delete: [{ id: 'cat-bronze-4', version: 1 }] } })).status, 422);

  assert.equal((await call('PATCH', T(''), { published: true }, mesario)).status, 403);
  ok(await call('PATCH', T(''), { published: true, registrationOpen: true }));
  const pub = ok(await call('GET', `/api/t/${slug}`, undefined, null));
  const text = JSON.stringify(pub);
  for (const secret of ['1198765', 'segredo', 'payment', 'expenses', 'Patro Secreto', 'mesario-', 'shirtSize', 'shirtDelivered']) assert.ok(!text.includes(secret), secret);
  assert.equal(Object.keys(pub.brackets).length, 2);
  assert.ok(!text.includes('cat-kids Um'), 'sobrenome de atleta kids não pode aparecer');
});

test('público recebe o placar ao vivo', async () => {
  const messages = [];
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/t/${slug}/live`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const got = new Promise((res, rej) => { ws.onmessage = e => { messages.push(e.data); res(JSON.parse(e.data)); }; setTimeout(() => rej(new Error('sem mensagem')), 5000); });
  ok(await call('POST', T('/brackets/cat-kids/matches/W-R1-M1/score'), { score1: 18, score2: 7 }, mesario));
  const msg = await got;
  assert.equal(msg.type, 'bracket');
  assert.equal(msg.data.matches['W-R1-M1'].score2, 7);
  assert.ok(!messages.join().includes('cat-kids Um'));
  const closed = new Promise(res => { ws.onmessage = e => { if (JSON.parse(e.data).type === 'unpublished') res(true); }; });
  ok(await call('PATCH', T(''), { published: false }));
  assert.ok(await closed);
  ws.close();
  ok(await call('PATCH', T(''), { published: true }));
});

test('inscrição pública: valor do servidor, duplicidade, vagas e chave sorteada', async () => {
  const reg = (categoryId, a, b, extra = {}) => call('POST', `/api/t/${slug}/registrations`, {
    categoryId, displayName: `${a}/${b}`,
    player1: { name: `${a} Silva`, nickname: a, phone: '(11) 91111-1111', shirtSize: 'G', payment: { status: 'PAID_FULL', fee: 0 } },
    player2: { name: `${b} Souza`, nickname: b, phone: '(11) 92222-2222', shirtSize: 'P' }, ...extra,
  }, null);
  const first = ok(await reg('cat-iniciante-mista', 'Ana', 'Beto', { paymentStatus: 'PAID_FULL' }));
  assert.equal(first.totalFee, 120);
  assert.equal((await reg('cat-iniciante-mista', 'Ana', 'Beto')).status, 409);
  assert.equal(ok(await reg('cat-estreante-mista', 'Ana', 'Beto')).totalFee, 80);
  assert.equal((await reg('cat-bronze', 'Ana', 'Beto')).status, 409);
  const saved = ok(await call('GET', T(''))).teams.find(t => t.data.displayName === 'Ana/Beto').data;
  assert.equal(saved.paymentStatus, 'PENDING');
  assert.deepEqual([saved.player1.shirtSize, saved.player1.nickname], ['G', 'Ana']);
  const full = { name: 'Eva Reis', nickname: 'Eva', phone: '11955550000', shirtSize: 'M' };
  for (const missing of [{ name: 'Eva' }, { nickname: ' ' }]) {
    assert.equal((await reg('cat-estreante-feminina', 'x', 'y', { player1: { ...full, ...missing }, player2: { ...full, name: 'Ivo Reis', phone: '11955550001' } })).status, 400, JSON.stringify(missing));
  }

  const cat = ok(await call('GET', T(''))).categories.find(c => c.id === 'cat-iniciante-feminina');
  ok(await call('POST', T('/changes'), { categories: { upsert: [{ ...cat, data: { ...cat.data, maxTeams: 1 } }] } }));
  const person = (n) => ({ displayName: `D${n}`, player1: { name: `Atleta A${n}`, nickname: 'A', phone: `119333300${n}0`, shirtSize: 'M' }, player2: { name: `Atleta B${n}`, nickname: 'B', phone: `119333300${n}1`, shirtSize: 'M' } });
  const both = await Promise.all([1, 2].map(n => reg('cat-iniciante-feminina', 'x', 'y', person(n))));
  assert.deepEqual(both.map(r => r.status).sort(), [201, 409]);
  ok(await call('PATCH', T(''), { registrationOpen: false }));
  assert.equal((await reg('cat-iniciante-masculina', 'Caio', 'Davi')).status, 403);
});

test('operador com gestão de usuários não vira administrador', async () => {
  ok(await call('PUT', `/admin/api/users/${encodeURIComponent(caixa)}`, { name: 'C', role: 'OPERATOR', permissions: { manageUsers: true } }));
  const put = (email, body) => call('PUT', `/admin/api/users/${encodeURIComponent(email)}`, body, caixa);
  assert.equal((await put(caixa, { name: 'C', role: 'ADMIN' })).status, 403);
  assert.equal((await put(mesario, { name: 'M', role: 'VIEWER', key: 'b'.repeat(64) })).status, 403, 'tomaria a conta de quem tem mais permissões');
  assert.equal((await put(`novo-${run}`, { name: 'N', role: 'VIEWER' })).status, 400);
  assert.equal((await put(viewer, { name: 'V', role: 'OPERATOR', permissions: { manageFinancial: true } })).status, 403);
  assert.equal((await call('DELETE', `/admin/api/users/${encodeURIComponent(ADMIN)}`)).status, 403);
});

test('backup vira um torneio novo e não aceita arquivo inválido', async () => {
  const cats = [{ id: 'c1', name: 'Bronze', entryFee: 70 }];
  const backup = { eventInfo: { name: `Backup ${run}`, status: 'COMPLETED' }, categories: cats, teams: [{ ...team(1, 'c1').data, id: 't1' }], brackets: {} };
  const { id } = ok(await call('POST', '/admin/api/tournaments/import', backup));
  assert.equal(ok(await call('GET', `/admin/api/tournaments/${id}`)).teams[0].data.paymentNotes, 'segredo');
  ok(await call('DELETE', `/admin/api/tournaments/${id}`));
  assert.equal((await call('POST', '/admin/api/tournaments/import', { a: 1 })).status, 400);
});

test('correção que apaga placar já lançado pede confirmação', async () => {
  const score = (match, body) => call('POST', T(`/brackets/cat-kids/matches/${match}/score`), body);
  const { data } = ok(await call('POST', T('/brackets/cat-kids/draw'), { teamIds: [1, 2, 3, 4].map(i => `cat-kids-${i}`) }));
  assert.equal(data.matches['W-R1-M1'].status, 'READY');
  for (const m of ['W-R1-M1', 'W-R1-M2', 'W-R2-M1']) ok(await score(m, { score1: 18, score2: 5 }));
  const refused = await score('W-R1-M1', { score1: 5, score2: 18 });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'RESULTS_LOST');
  assert.match(refused.body.error, /#3\./);
  const fixed = ok(await score('W-R1-M1', { score1: 5, score2: 18, confirmLoss: true })).data.matches;
  assert.equal(fixed['W-R2-M1'].status, 'READY');
  assert.equal(fixed['GF-M1'].team1, null);
});

test('login com senha abre a sessão, e sair encerra', async () => {
  const bad = await call('POST', '/admin/api/login', { username: mesario, key: 'c'.repeat(64) }, null);
  assert.equal(bad.status, 403);
  const res = await fetch(`${BASE}/admin/api/login`, { method: 'POST', body: JSON.stringify({ username: mesario, key: KEY }) });
  assert.equal(res.status, 200);
  const Cookie = res.headers.get('set-cookie').split(';')[0];
  assert.equal(ok(await call('GET', '/admin/api/me', undefined, null, { Cookie })).user.username, mesario);
  ok(await call('POST', '/admin/api/logout', {}, null, { Cookie }));
  assert.notEqual(ok(await call('GET', '/admin/api/me', undefined, null, { Cookie })).user.username, mesario);
});
