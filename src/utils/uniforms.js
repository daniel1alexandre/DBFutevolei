import { SHIRT_SIZES } from '../types/tournament.js';
import { groupAthletes } from './athletes.js';

export const NO_SIZE = 'Sem tamanho';
const sizeOf = player => String(player?.shirtSize || '').trim().toUpperCase();

/**
 * Uma camisa por atleta, mesmo inscrito em várias categorias.
 * Ele conta na categoria da primeira inscrição. A lista de duplas vem da mais nova para a mais antiga.
 */
export function buildUniforms(teams, categories) {
  const byId = new Map(categories.map(c => [c.id, c]));
  return groupAthletes([...teams].reverse()).map(({ name, entries }) => {
    const players = entries.map(e => e.team[e.slot]);
    const sizes = [...new Set(players.map(sizeOf).filter(Boolean))];
    return {
      key: `${entries[0].team.id}/${entries[0].slot}`,
      name,
      entries,
      categories: [...new Set(entries.map(e => e.team.categoryId))].map(id => byId.get(id)).filter(Boolean),
      teamNames: [...new Set(entries.map(e => e.team.displayName))],
      size: sizes[0] || NO_SIZE,
      conflictingSizes: sizes.length > 1 ? sizes : null,
      delivered: players.some(p => p.shirtDelivered === true),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
}

// Total por tamanho, geral e por categoria. Os totais das categorias somam o total geral.
export function summarizeUniforms(uniforms, categories) {
  const found = new Set(uniforms.map(u => u.size));
  const extra = [...found].filter(s => !SHIRT_SIZES.includes(s) && s !== NO_SIZE).sort();
  const sizes = [...SHIRT_SIZES, ...extra, ...(found.has(NO_SIZE) ? [NO_SIZE] : [])];
  const count = list => ({
    total: list.length,
    delivered: list.filter(u => u.delivered).length,
    bySize: Object.fromEntries(sizes.map(s => [s, list.filter(u => u.size === s).length])),
  });
  return {
    sizes,
    ...count(uniforms),
    rows: categories
      .map(category => ({ category, ...count(uniforms.filter(u => u.categories[0]?.id === category.id)) }))
      .filter(row => row.total > 0),
  };
}

// Aplica a mudança em todas as inscrições do atleta
export function updateUniform(teams, uniform, patch) {
  const slots = new Map();
  for (const { team, slot } of uniform.entries) slots.set(team.id, [...(slots.get(team.id) || []), slot]);
  return teams.map(team => {
    const own = slots.get(team.id);
    return own ? { ...team, ...Object.fromEntries(own.map(slot => [slot, { ...team[slot], ...patch }])) } : team;
  });
}
