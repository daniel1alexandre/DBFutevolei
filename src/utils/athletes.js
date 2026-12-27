const plain = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Junta as inscrições de cada atleta: [{ name, entries: [{ team, slot: 'player1' | 'player2' }] }]
 * É a mesma pessoa se o nome completo for igual, ou o telefone e o primeiro nome
 * (o telefone sozinho não basta: um responsável pode inscrever dois filhos).
 */
export function groupAthletes(teams) {
  const byKey = new Map();
  const groups = new Set();
  for (const team of teams) {
    for (const slot of ['player1', 'player2']) {
      const player = team[slot];
      const name = plain(player?.name);
      if (!name) continue;
      const phone = String(player.phone || '').replace(/\D/g, '').slice(-11);
      const keys = [`n:${name}`, ...(phone.length >= 8 ? [`p:${phone}:${name.split(' ')[0]}`] : [])];
      const [group = { name: player.name.trim(), entries: [], keys: new Set() }, ...others] =
        new Set(keys.map(k => byKey.get(k)).filter(Boolean));
      for (const other of others) {
        group.entries.push(...other.entries);
        other.keys.forEach(k => group.keys.add(k));
        groups.delete(other);
      }
      group.entries.push({ team, slot });
      keys.forEach(k => group.keys.add(k));
      group.keys.forEach(k => byKey.set(k, group));
      groups.add(group);
    }
  }
  return [...groups].map(({ name, entries }) => ({ name, entries }));
}
