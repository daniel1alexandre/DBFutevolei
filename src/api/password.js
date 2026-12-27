import { api } from './client';

export const MIN_PASSWORD = 10;
const ITERATIONS = 600_000;

// A senha nunca sai do navegador: enviamos só uma chave derivada dela, lenta de adivinhar.
// Mudar o sal ou as repetições invalida todas as senhas cadastradas.
export async function deriveKey(username, password) {
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: encoder.encode(`dbfutevolei:${username.trim().toLowerCase()}`) },
    material, 256,
  );
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function checkNewPassword(password, confirmation) {
  if (password.length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  return password === confirmation ? '' : 'As duas senhas digitadas são diferentes.';
}

export const login = async (username, password) =>
  api('POST', '/admin/api/login', { username, key: await deriveKey(username, password) });

export const setup = async ({ code, name, username, password }) =>
  api('POST', '/admin/api/setup', { code, name, username, key: await deriveKey(username, password) });

export const changePassword = async (username, current, next) =>
  api('PUT', '/admin/api/password', { currentKey: await deriveKey(username, current), key: await deriveKey(username, next) });
