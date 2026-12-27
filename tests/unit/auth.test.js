import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { changeOwnPassword, getUser, handleAuth } from '../../worker/auth.js';

// D1 mínimo sobre SQLite, com as migrações de verdade
function createD1() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../../migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).sort()) db.exec(fs.readFileSync(new URL(file, dir), 'utf8'));
  const prepare = sql => ({
    args: [],
    bind(...args) { return Object.assign(prepare(sql), { args }); },
    async first() { return db.prepare(sql).get(...this.args) ?? null; },
    async run() { return { meta: { changes: Number(db.prepare(sql).run(...this.args).changes) } }; },
  });
  return { raw: db, prepare, batch: async list => { for (const s of list) await s.run(); } };
}

const KEY = 'a'.repeat(64), OTHER = 'b'.repeat(64), CODE = 'codigo-bem-comprido';
let env;
beforeEach(() => {
  const limiter = { limit: async () => ({ success: true }) };
  env = { DB: createD1(), SETUP_CODE: CODE, LOGIN_LIMIT: limiter, LOGIN_IP_LIMIT: limiter };
});
const request = (method, path, body, cookie, { host = 'site.exemplo.com', headers = {} } = {}) => new Request(`https://${host}/admin/api${path}`, {
  method, headers: { ...(cookie && { Cookie: `outro=1; ${cookie}` }), ...headers }, body: body && JSON.stringify(body),
});
const post = (path, body, cookie) => handleAuth(request('POST', path, body, cookie), env, path);
const cookieOf = res => res.headers.get('Set-Cookie').split(';')[0];
const me = cookie => getUser(request('GET', '/me', undefined, cookie), env);
const denied = status => err => err.status === status;
const setup = (over = {}) => post('/setup', { code: CODE, name: 'Ana', username: 'Ana', key: KEY, ...over });

test('primeiro acesso exige o código e só funciona uma vez', async () => {
  await assert.rejects(setup({ code: 'errado' }), denied(403));
  await assert.rejects(setup({ code: undefined }), denied(403));
  const res = await setup();
  assert.match(res.headers.get('Set-Cookie'), /^__Host-.*HttpOnly; Secure; SameSite=Strict$/);
  assert.deepEqual(await me(cookieOf(res)), { username: 'ana', name: 'Ana', role: 'ADMIN', permissions: {} });
  await assert.rejects(setup({ username: 'golpe' }), denied(403));
});
test('sem código definido, ou com código curto, ninguém cria administrador', async () => {
  env.SETUP_CODE = undefined;
  await assert.rejects(setup({ code: undefined }), denied(503));
  env.SETUP_CODE = '123';
  await assert.rejects(setup({ code: '123' }), denied(503));
});
test('entra só com a senha certa', async () => {
  await setup();
  await assert.rejects(post('/login', { username: 'ana', key: OTHER }), denied(403));
  await assert.rejects(post('/login', { username: 'ana' }), denied(403));
  await assert.rejects(post('/login', { username: 'ninguem', key: KEY }), denied(403));
  assert.equal((await me(cookieOf(await post('/login', { username: ' ANA ', key: KEY })))).username, 'ana');
});
test('usuário sem senha cadastrada não entra', async () => {
  env.DB.raw.exec("INSERT INTO users (username, name, role, created_at) VALUES ('bia', 'Bia', 'VIEWER', '')");
  await assert.rejects(post('/login', { username: 'bia' }), denied(403));
  await assert.rejects(post('/login', { username: 'bia', key: KEY }), denied(403));
});
test('excesso de tentativas é barrado', async () => {
  await setup();
  env.LOGIN_LIMIT = { limit: async () => ({ success: false }) };
  await assert.rejects(post('/login', { username: 'ana', key: KEY }), denied(429));
});
test('sessão falsa, vencida, encerrada ou de usuário removido não vale', async () => {
  const cookie = cookieOf(await setup());
  await assert.rejects(me(), denied(401));
  await assert.rejects(me(`__Host-db_session=${KEY}`), denied(401));
  env.DB.raw.exec('UPDATE sessions SET expires_at = 1');
  await assert.rejects(me(cookie), denied(401));
  const second = cookieOf(await post('/login', { username: 'ana', key: KEY }));
  await post('/logout', {}, second);
  await assert.rejects(me(second), denied(401));
  const third = cookieOf(await post('/login', { username: 'ana', key: KEY }));
  env.DB.raw.exec("DELETE FROM users WHERE username = 'ana'");
  await assert.rejects(me(third), denied(401));
});
test('trocar a senha exige a atual e encerra as outras sessões', async () => {
  const old = cookieOf(await setup());
  const user = await me(old);
  const change = body => changeOwnPassword(request('PUT', '/password', body, old), env, user);
  await assert.rejects(change({ currentKey: OTHER, key: OTHER }), denied(403));
  const fresh = cookieOf(await change({ currentKey: KEY, key: OTHER }));
  await assert.rejects(me(old), denied(401));
  assert.equal((await me(fresh)).username, 'ana');
  await assert.rejects(post('/login', { username: 'ana', key: KEY }), denied(403));
  await post('/login', { username: 'ana', key: OTHER });
});
test('o banco não guarda a senha recebida nem o código da sessão', async () => {
  const token = cookieOf(await setup()).split('=')[1];
  const dump = JSON.stringify([env.DB.raw.prepare('SELECT * FROM users').all(), env.DB.raw.prepare('SELECT * FROM sessions').all()]);
  assert.ok(!dump.includes(KEY) && !dump.includes(token));
});
test('o atalho de desenvolvimento não funciona fora do computador local', async () => {
  env.DEV_USER = 'admin';
  const headers = { 'X-Dev-User': 'admin' };
  await assert.rejects(getUser(request('GET', '/me', undefined, undefined, { headers }), env), denied(401));
  assert.equal((await getUser(request('GET', '/me', undefined, undefined, { host: 'localhost' }), env)).role, 'ADMIN');
});
