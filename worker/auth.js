import { HttpError, json, readJson } from './http.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const COOKIE = '__Host-db_session';
const SESSION_SECONDS = 14 * 24 * 60 * 60;
const MIN_SETUP_CODE = 10;

const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const randomHex = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export const normalizeUsername = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');
export const isValidUsername = username => /^[a-z0-9._@-]{3,60}$/.test(username);

// O navegador já envia a senha derivada com PBKDF2 (src/api/password.js). Por isso um SHA-256 com sal basta aqui:
// quem copiasse o banco ainda teria de refazer o PBKDF2 para cada tentativa.
export async function hashPassword(key) {
  if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key)) throw new HttpError(400, 'Senha inválida.');
  const salt = randomHex();
  return { salt, hash: await sha256(salt + key) };
}

async function passwordMatches(row, key) {
  if (!row?.password_hash || typeof key !== 'string') return false;
  return (await sha256(row.password_salt + key)) === row.password_hash;
}

const findUser = (env, username) => env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
const toUser = row => ({ username: row.username, name: row.name, role: row.role, permissions: JSON.parse(row.permissions) });

function sessionToken(request) {
  const prefix = `${COOKIE}=`;
  return (request.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(prefix))?.slice(prefix.length);
}

function withCookie(response, value, maxAge) {
  response.headers.append('Set-Cookie', `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`);
  return response;
}

async function startSession(env, username, body) {
  const token = randomHex();
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token_hash, username, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(token), username, now + SESSION_SECONDS),
  ]);
  return withCookie(json(body), token, SESSION_SECONDS);
}

export async function getUser(request, env) {
  const token = sessionToken(request);
  if (token) {
    const row = await env.DB.prepare(
      'SELECT u.* FROM sessions s JOIN users u ON u.username = s.username WHERE s.token_hash = ? AND s.expires_at > ?'
    ).bind(await sha256(token), Math.floor(Date.now() / 1000)).first();
    if (row) return toUser(row);
  }
  // Atalho para desenvolver sem login. Só existe no próprio computador.
  if (env.DEV_USER && LOCAL_HOSTS.includes(new URL(request.url).hostname)) {
    const username = normalizeUsername(request.headers.get('X-Dev-User') || env.DEV_USER);
    if (username === env.DEV_USER) return { username, name: 'Administrador local', role: 'ADMIN', permissions: {} };
    const row = await findUser(env, username);
    if (row) return toUser(row);
  }
  throw new HttpError(401, 'Entre com seu usuário e senha.', 'LOGIN');
}

async function limitAttempts(request, env, username) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const results = await Promise.all([
    env.LOGIN_LIMIT.limit({ key: `${ip}|${username}` }),
    env.LOGIN_IP_LIMIT.limit({ key: ip }),
  ]);
  if (results.some(r => !r.success)) throw new HttpError(429, 'Muitas tentativas. Aguarde um minuto e tente de novo.');
}

const hasAdmin = async env =>
  Boolean(await env.DB.prepare("SELECT 1 AS ok FROM users WHERE role = 'ADMIN' AND password_hash IS NOT NULL LIMIT 1").first());

// Rotas que funcionam sem estar logado. Devolve null quando o caminho não é de login.
export async function handleAuth(request, env, path) {
  const route = `${request.method} ${path}`;

  if (route === 'GET /setup') return json({ needed: !(await hasAdmin(env)) });

  if (route === 'POST /login') {
    const body = await readJson(request, 2000);
    const username = normalizeUsername(body.username);
    await limitAttempts(request, env, username);
    const row = isValidUsername(username) ? await findUser(env, username) : null;
    if (!(await passwordMatches(row, body.key))) throw new HttpError(403, 'Usuário ou senha incorretos.');
    return startSession(env, username, { user: toUser(row) });
  }

  // Primeiro acesso: cria o administrador com o código que só o dono do site definiu na Cloudflare
  if (route === 'POST /setup') {
    const body = await readJson(request, 2000);
    await limitAttempts(request, env, 'setup');
    if (await hasAdmin(env)) throw new HttpError(403, 'O primeiro acesso já foi feito. Entre com seu usuário e senha.');
    if (!env.SETUP_CODE || env.SETUP_CODE.length < MIN_SETUP_CODE) {
      throw new HttpError(503, `Defina antes o SETUP_CODE na Cloudflare, com pelo menos ${MIN_SETUP_CODE} caracteres.`);
    }
    if (typeof body.code !== 'string' || (await sha256(body.code)) !== (await sha256(env.SETUP_CODE))) {
      throw new HttpError(403, 'Código de primeiro acesso incorreto.');
    }
    const username = normalizeUsername(body.username);
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!isValidUsername(username)) throw new HttpError(400, 'Usuário inválido: use de 3 a 60 letras sem acento, números, ponto, traço ou @.');
    if (!name) throw new HttpError(400, 'Informe o nome.');
    const { salt, hash } = await hashPassword(body.key);
    const { meta } = await env.DB.prepare(
      `INSERT INTO users (username, name, role, permissions, created_at, password_salt, password_hash)
       SELECT ?, ?, 'ADMIN', '{}', ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN' AND password_hash IS NOT NULL)
       ON CONFLICT (username) DO UPDATE SET name = excluded.name, role = 'ADMIN',
         password_salt = excluded.password_salt, password_hash = excluded.password_hash`
    ).bind(username, name, new Date().toISOString(), salt, hash).run();
    if (!meta.changes) throw new HttpError(403, 'O primeiro acesso já foi feito. Entre com seu usuário e senha.');
    return startSession(env, username, { user: { username, name, role: 'ADMIN', permissions: {} } });
  }

  if (route === 'POST /logout') {
    const token = sessionToken(request);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return withCookie(json({ ok: true }), '', 0);
  }
  return null;
}

// Troca a própria senha e encerra as sessões abertas em outros aparelhos
export async function changeOwnPassword(request, env, user) {
  const body = await readJson(request, 2000);
  await limitAttempts(request, env, user.username);
  const row = await findUser(env, user.username);
  if (!(await passwordMatches(row, body.currentKey))) throw new HttpError(403, 'A senha atual está incorreta.');
  const { salt, hash } = await hashPassword(body.key);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE username = ?').bind(salt, hash, user.username),
    env.DB.prepare('DELETE FROM sessions WHERE username = ?').bind(user.username),
  ]);
  return startSession(env, user.username, { ok: true });
}
