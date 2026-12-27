// Define exatamente o que sai do servidor para cada público.
const MONEY_KEYS = ['paidAmount', 'paymentMethod', 'paymentDate', 'paymentNotes'];
const TEAM_PAYMENT_KEYS = ['paymentStatus', ...MONEY_KEYS];
const PLAYER_PAYMENT_KEYS = ['payment', 'fee', 'isSecondCategory'];

const isMinorsCategory = category => /\bkids?\b|infantil|mirim|sub[- ]?\d/i.test(category?.name || '');

// Dentro da chave guardamos só o necessário: nada de telefone, pagamento ou Instagram.
export function slimTeam(team, minors = false) {
  if (!team) return team ?? null;
  if (team.isBye) return { id: team.id, isBye: true, displayName: team.displayName };
  const player = p => {
    const name = p?.name || '';
    return minors ? { name: name.split(' ')[0] } : { name, nickname: p?.nickname || '' };
  };
  return {
    id: team.id,
    categoryId: team.categoryId,
    displayName: team.displayName,
    city: team.city || '',
    isSeed: Boolean(team.isSeed),
    seedRank: team.seedRank ?? null,
    player1: player(team.player1),
    player2: player(team.player2),
  };
}

export function slimBracket(bracket, category) {
  const minors = isMinorsCategory(category);
  const matches = {};
  for (const [id, m] of Object.entries(bracket.matches || {})) {
    matches[id] = { ...m, team1: slimTeam(m.team1, minors), team2: slimTeam(m.team2, minors) };
  }
  return {
    ...bracket,
    matches,
    standings: (bracket.standings || []).map(s => ({ ...s, team: slimTeam(s.team, minors) })),
  };
}

const PUBLIC_INFO_KEYS = ['name', 'subtitle', 'location', 'city', 'date', 'organizer', 'courts', 'scheduleConfig', 'pixKey', 'pixKeyType', 'pixReceiverName'];
const PUBLIC_CATEGORY_KEYS = ['id', 'name', 'shortName', 'description', 'entryFee', 'secondCategoryFee', 'maxTeams', 'pointsToWin', 'setsToWin', 'twoPointDifference', 'color'];
const pick = (obj, keys) => Object.fromEntries(keys.filter(k => obj[k] !== undefined).map(k => [k, obj[k]]));

export function publicSnapshot(tournament, loaded) {
  const categories = loaded.categories.map(c => c.data);
  const byId = new Map(categories.map(c => [c.id, c]));
  return {
    slug: tournament.slug,
    registrationOpen: Boolean(tournament.registration_open),
    eventInfo: pick(Object.assign({}, ...loaded.parts.map(p => p.data)), PUBLIC_INFO_KEYS),
    categories: categories.map(c => pick(c, PUBLIC_CATEGORY_KEYS)),
    teams: loaded.teams.map(t => slimTeam(t.data, isMinorsCategory(byId.get(t.data.categoryId)))),
    brackets: Object.fromEntries(loaded.brackets.map(b => [b.id, { version: b.version, data: slimBracket(b.data, byId.get(b.id)) }])),
  };
}

// Sem permissão financeira a pessoa vê se está pago, mas não valores nem observações.
export function hideMoney(team) {
  const t = structuredClone(team);
  for (const k of MONEY_KEYS) delete t[k];
  for (const p of [t.player1, t.player2]) {
    if (!p) continue;
    delete p.fee;
    if (p.payment) p.payment = { status: p.payment.status };
  }
  return t;
}

const copyKeys = (target, source, keys) => {
  for (const k of keys) {
    if (source?.[k] === undefined) delete target[k];
    else target[k] = source[k];
  }
};

// Junta o que veio do painel com o que já existe, respeitando quem pode mudar o quê.
export function mergeTeam(existing, incoming, { canTeams, canFinancial }) {
  if (canTeams && canFinancial) return incoming;
  const merged = structuredClone(canTeams ? incoming : existing);
  const paymentSource = canFinancial ? incoming : existing;
  copyKeys(merged, paymentSource, TEAM_PAYMENT_KEYS);
  for (const key of ['player1', 'player2']) {
    merged[key] = merged[key] || {};
    copyKeys(merged[key], paymentSource?.[key], PLAYER_PAYMENT_KEYS);
  }
  return merged;
}
