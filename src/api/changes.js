import { PART_PERMISSIONS, splitEventInfo } from '../utils/eventInfo.js';
import { can } from '../utils/permissions.js';

const index = (rows, dataOf) => new Map(rows.map(r => [r.id, { version: r.version, json: JSON.stringify(dataOf(r)) }]));

// Guarda o que está no servidor, para depois enviar só o que mudou
export function createBase(server, local) {
  const parts = splitEventInfo(local.eventInfo);
  return {
    parts: index(server.parts, r => parts[r.id]),
    categories: index(server.categories, r => r.data),
    teams: index(server.teams, r => r.data),
  };
}

function diffRows(base, rows) {
  const upsert = [];
  const seen = new Set();
  for (const data of rows) {
    seen.add(data.id);
    const known = base.get(data.id);
    if (known?.json !== JSON.stringify(data)) upsert.push({ id: data.id, version: known?.version || 0, data });
  }
  const removed = [...base].filter(([id]) => !seen.has(id)).map(([id, b]) => ({ id, version: b.version }));
  return { upsert, delete: removed };
}

export function buildChanges(base, local, user) {
  const parts = Object.entries(splitEventInfo(local.eventInfo))
    .filter(([id, data]) => can(user, PART_PERMISSIONS[id]) && base.parts.get(id)?.json !== JSON.stringify(data))
    .map(([id, data]) => ({ id, version: base.parts.get(id)?.version || 0, data }));
  const categories = diffRows(base.categories, local.categories);
  const teams = diffRows(base.teams, local.teams);
  const size = parts.length + categories.upsert.length + categories.delete.length + teams.upsert.length + teams.delete.length;
  return size === 0 ? null : { parts, categories, teams };
}

export function applySaved(base, changes, versions) {
  const mark = (map, items, group) => items.forEach(i => map.set(i.id, { version: versions[group][i.id], json: JSON.stringify(i.data) }));
  mark(base.parts, changes.parts, 'parts');
  mark(base.categories, changes.categories.upsert, 'categories');
  mark(base.teams, changes.teams.upsert, 'teams');
  changes.categories.delete.forEach(i => base.categories.delete(i.id));
  changes.teams.delete.forEach(i => base.teams.delete(i.id));
}
