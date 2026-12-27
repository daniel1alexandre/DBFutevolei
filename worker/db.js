import { conflict } from './http.js';

const TABLES = new Set(['tournament_parts', 'categories', 'teams', 'brackets']);
const checked = table => {
  if (!TABLES.has(table)) throw new Error(`Tabela desconhecida: ${table}`);
  return table;
};

export const parseRow = row => ({ id: row.id, version: row.version, data: JSON.parse(row.data) });

export async function getTournament(env, column, value) {
  const col = column === 'slug' ? 'slug' : 'id';
  return env.DB.prepare(`SELECT * FROM tournaments WHERE ${col} = ?`).bind(value).first();
}

export async function loadTournament(env, id) {
  const [parts, categories, teams, brackets] = await env.DB.batch([
    env.DB.prepare('SELECT id, data, version FROM tournament_parts WHERE tournament_id = ?').bind(id),
    env.DB.prepare('SELECT id, data, version FROM categories WHERE tournament_id = ? ORDER BY seq').bind(id),
    env.DB.prepare('SELECT id, data, version FROM teams WHERE tournament_id = ? ORDER BY seq DESC').bind(id),
    env.DB.prepare('SELECT id, data, version FROM brackets WHERE tournament_id = ?').bind(id),
  ]);
  return {
    parts: parts.results.map(parseRow),
    categories: categories.results.map(parseRow),
    teams: teams.results.map(parseRow),
    brackets: brackets.results.map(parseRow),
  };
}

export async function loadRow(env, table, tournamentId, id) {
  const row = await env.DB
    .prepare(`SELECT id, data, version FROM ${checked(table)} WHERE tournament_id = ? AND id = ?`)
    .bind(tournamentId, id).first();
  return row ? parseRow(row) : null;
}

// Falha (e desfaz o lote) se a versão atual não for a esperada. Versão 0 = ainda não existe.
export function guard(env, table, tournamentId, id, version) {
  return env.DB.prepare(
    `INSERT INTO version_guard (ok) SELECT NULL
     WHERE COALESCE((SELECT version FROM ${checked(table)} WHERE tournament_id = ? AND id = ?), 0) <> ?`
  ).bind(tournamentId, id, version);
}

export function upsert(env, table, tournamentId, id, data, version, email) {
  return env.DB.prepare(
    `INSERT INTO ${checked(table)} (tournament_id, id, data, version, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (tournament_id, id) DO UPDATE SET
       data = excluded.data, version = excluded.version, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).bind(tournamentId, id, JSON.stringify(data), version, new Date().toISOString(), email);
}

export function remove(env, table, tournamentId, id) {
  return env.DB.prepare(`DELETE FROM ${checked(table)} WHERE tournament_id = ? AND id = ?`).bind(tournamentId, id);
}

export async function runBatch(env, statements) {
  if (statements.length === 0) return [];
  try {
    return await env.DB.batch(statements);
  } catch (err) {
    if (String(err?.message).includes('version_guard')) throw conflict();
    throw err;
  }
}
