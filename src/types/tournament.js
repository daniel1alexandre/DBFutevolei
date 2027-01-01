export const PAYMENT_STATUS = {
  PAID_FULL: { label: 'Pago', value: 'PAID_FULL', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
  EXEMPT: { label: 'Isento', value: 'EXEMPT', color: 'bg-purple-500/20 text-purple-300 border-purple-500/30' },
  PENDING: { label: 'Pendente', value: 'PENDING', color: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
};

export const PAYMENT_METHODS = {
  PIX: { label: 'PIX', value: 'PIX' },
  CASH: { label: 'Dinheiro', value: 'CASH' },
  CARD: { label: 'Cartão', value: 'CARD' },
  TRANSFER: { label: 'Transferência', value: 'TRANSFER' },
};

export const MATCH_STATUS = {
  PENDING: 'PENDING',       // Waiting for previous round matches
  READY: 'READY',           // Both teams defined, ready to play
  WARMUP: 'WARMUP',         // In court warming up
  LIVE: 'LIVE',             // Game in progress
  COMPLETED: 'COMPLETED',   // Match finished
};

export const DEFAULT_CATEGORIES = [
  {
    id: 'cat-iniciante-masculina',
    name: 'Iniciante Masculina',
    shortName: 'INI-M',
    description: 'Duplas masculinas de nível iniciante',
    entryFee: 60, // Valor por atleta
    secondCategoryFee: 40, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#3B82F6',
  },
  {
    id: 'cat-iniciante-feminina',
    name: 'Iniciante Feminina',
    shortName: 'INI-F',
    description: 'Duplas femininas de nível iniciante',
    entryFee: 60, // Valor por atleta
    secondCategoryFee: 40, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#EC4899',
  },
  {
    id: 'cat-iniciante-mista',
    name: 'Iniciante Mista',
    shortName: 'INI-MX',
    description: 'Duplas mistas de nível iniciante',
    entryFee: 60, // Valor por atleta
    secondCategoryFee: 40, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#8B5CF6',
  },
  {
    id: 'cat-estreante-masculina',
    name: 'Estreante Masculina',
    shortName: 'EST-M',
    description: 'Duplas masculinas de nível estreante',
    entryFee: 60, // Valor por atleta
    secondCategoryFee: 40, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#06B6D4',
  },
  {
    id: 'cat-estreante-feminina',
    name: 'Estreante Feminina',
    shortName: 'EST-F',
    description: 'Duplas femininas de nível estreante',
    entryFee: 60, // Valor por atleta
    secondCategoryFee: 40, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#E11D48',
  },
  {
    id: 'cat-estreante-mista',
    name: 'Estreante Mista',
    shortName: 'EST-MX',
    description: 'Duplas mistas de nível estreante',
    entryFee: 60, // Valor por atleta
    secondCategoryFee: 40, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#6366F1',
  },
  {
    id: 'cat-bronze',
    name: 'Bronze',
    shortName: 'BRONZE',
    description: 'Duplas de nível bronze',
    entryFee: 70, // Valor por atleta
    secondCategoryFee: 50, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#D97706',
  },
  {
    id: 'cat-kids',
    name: 'Kids',
    shortName: 'KIDS',
    description: 'Categoria infantil',
    entryFee: 60, // Valor por atleta
    secondCategoryFee: 40, // Valor com desconto para 2ª categoria
    maxTeams: 16,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#22C55E',
  },
];

// Categorias padrão que ainda não existem no torneio (compara por id e por nome)
export function getMissingDefaultCategories(categories = []) {
  const ids = new Set(categories.map(c => c.id));
  const names = new Set(categories.map(c => (c.name || '').trim().toLowerCase()));
  return DEFAULT_CATEGORIES
    .filter(c => !ids.has(c.id) && !names.has(c.name.toLowerCase()))
    .map(c => ({ ...c }));
}

export const UNLIMITED_TEAMS = 999;

// Limite de duplas da categoria; null = sem limite
export function getMaxTeams(category) {
  const max = Number(category?.maxTeams) || 16;
  return max >= UNLIMITED_TEAMS ? null : max;
}

/**
 * Leva o novo valor da categoria a quem ainda não pagou.
 * Não mexe em quem já pagou, em isenções nem em valores combinados à parte.
 * Se a categoria era gratuita, os isentos por isso passam a pendentes (e vice-versa).
 */
export function repriceCategory(teams, before, after) {
  const oldEntry = getEntryFee(before);
  const oldSecond = getSecondCategoryFee(before);
  const newEntry = getEntryFee(after);
  const newSecond = getSecondCategoryFee(after);
  let count = 0;

  const reprice = player => {
    const payment = player?.payment;
    if (!payment || payment.fee === undefined || payment.fee === null || Number(payment.amount) > 0) return player;
    const wasFree = oldEntry === 0 && payment.status === 'EXEMPT';
    if ((payment.status || 'PENDING') !== 'PENDING' && !wasFree) return player;
    const fee = Number(payment.fee);
    const isSecond = Boolean(payment.isSecondCategory) || (oldSecond !== null && fee === oldSecond && fee !== oldEntry);
    if (fee !== (isSecond ? oldSecond ?? oldEntry : oldEntry)) return player;
    const newFee = isSecond ? newSecond ?? newEntry : newEntry;
    if (newFee === fee) return player;
    count++;
    return { ...player, payment: { ...payment, fee: newFee, status: newFee > 0 ? 'PENDING' : 'EXEMPT' } };
  };

  const updated = teams.map(team => {
    if (team.categoryId !== before.id) return team;
    const player1 = reprice(team.player1);
    const player2 = reprice(team.player2);
    if (player1 === team.player1 && player2 === team.player2) return team;
    const paymentStatus = getTeamPaymentStatus(getAthletePayment({ ...team, player1 }, 1, newEntry).status, getAthletePayment({ ...team, player2 }, 2, newEntry).status);
    return { ...team, player1, player2, paymentStatus };
  });
  return { teams: updated, count };
}

export const SHIRT_SIZES = ['P', 'M', 'G', 'GG', 'XG'];

// Dados obrigatórios da ficha do atleta. Devolve o que falta corrigir, ou null se está completa.
export function getAthleteFormError(player, n) {
  const filled = value => String(value || '').trim();
  const digits = filled(player?.phone).replace(/\D/g, '');
  if (filled(player?.name).split(/\s+/).length < 2) return `Informe o nome completo (nome e sobrenome) do Atleta ${n}.`;
  if (!filled(player?.nickname)) return `Informe o apelido do Atleta ${n}.`;
  if (digits.length < 10 || digits.length > 13) return `Informe o WhatsApp do Atleta ${n} com DDD.`;
  if (!filled(player?.shirtSize)) return `Escolha o tamanho da camisa do Atleta ${n}.`;
  return null;
}

// Default courts — used only as initial value when no courts exist in eventInfo
export const DEFAULT_COURTS = [
  { id: 'court-1', name: 'Quadra 1', description: '' },
  { id: 'court-2', name: 'Quadra 2', description: '' },
  { id: 'court-3', name: 'Quadra Central', description: '' },
];

/**
 * Detects if an athlete is already enrolled in another category in the tournament
 */
export function getAthleteOtherCategories(athlete, teams = [], categories = [], currentTeamId = null, currentCategoryId = null) {
  if (!athlete) return [];
  const cleanName = (athlete.name || '').trim().toLowerCase();
  const cleanPhone = (athlete.phone || '').replace(/\D/g, '');

  if (!cleanName && !cleanPhone) return [];

  const otherEntries = [];

  teams.forEach(t => {
    if (currentTeamId && t.id === currentTeamId) return;

    // Compare player 1
    const p1Name = (t.player1?.name || '').trim().toLowerCase();
    const p1Phone = (t.player1?.phone || '').replace(/\D/g, '');
    const matchP1 = (cleanName && p1Name && p1Name === cleanName) ||
                    (cleanPhone && cleanPhone.length >= 8 && p1Phone === cleanPhone);

    // Compare player 2
    const p2Name = (t.player2?.name || '').trim().toLowerCase();
    const p2Phone = (t.player2?.phone || '').replace(/\D/g, '');
    const matchP2 = (cleanName && p2Name && p2Name === cleanName) ||
                    (cleanPhone && cleanPhone.length >= 8 && p2Phone === cleanPhone);

    if (matchP1 || matchP2) {
      const cat = categories.find(c => c.id === t.categoryId);
      otherEntries.push({
        teamId: t.id,
        teamDisplayName: t.displayName,
        categoryId: t.categoryId,
        categoryName: cat?.name || 'Outra Categoria',
        categoryColor: cat?.color || '#F59E0B',
        playerNum: matchP1 ? 1 : 2,
        isSameCategory: currentCategoryId ? t.categoryId === currentCategoryId : false,
      });
    }
  });

  return otherEntries;
}

export const getEntryFee = category => Number(category?.entryFee ?? 70);

// Valor da 2ª categoria, ou null quando não há desconto. Nunca passa do valor normal, então categoria gratuita continua gratuita.
export function getSecondCategoryFee(category) {
  const fee = category?.secondCategoryFee;
  const entryFee = getEntryFee(category);
  return fee === undefined || fee === null || fee === '' || entryFee <= 0 ? null : Math.min(Number(fee), entryFee);
}

export const parseFee = value => (value === '' || value === null || value === undefined || Number.isNaN(Number(value)) ? null : Number(value));

const sameFees = (a, b) => getEntryFee(a) === getEntryFee(b) && parseFee(a.secondCategoryFee) === parseFee(b.secondCategoryFee);

/**
 * Valor geral das inscrições: o das categorias sem valor próprio (customFee false).
 * Em torneios que nunca usaram o valor geral, é o valor mais comum entre as categorias.
 */
export function getGeneralFees(categories) {
  const following = categories.filter(c => c.customFee === false);
  const list = following.length > 0 ? following : categories.filter(c => c.customFee !== true);
  const votes = c => list.filter(x => sameFees(x, c)).length;
  const best = list.reduce((top, c) => (top && votes(top) >= votes(c) ? top : c), null);
  return best && { entryFee: getEntryFee(best), secondCategoryFee: parseFee(best.secondCategoryFee) };
}

export const hasOwnFee = (category, general) => category.customFee ?? Boolean(general && !sameFees(category, general));

// Leva o valor geral às categorias sem valor próprio e às escolhidas em includeIds; as outras ficam com o valor próprio
export function applyGeneralFees({ categories, teams, fees, includeIds = [], repricePending = false }) {
  const general = getGeneralFees(categories);
  const result = { categories: [], teams, changedCount: 0, coveredCount: 0, repricedCount: 0 };
  for (const before of categories) {
    const isCovered = !hasOwnFee(before, general) || includeIds.includes(before.id);
    const after = isCovered ? { ...before, ...fees, customFee: false } : { ...before, customFee: true };
    result.categories.push(after);
    if (!isCovered) continue;
    result.coveredCount++;
    if (before.customFee === true || !sameFees(before, after)) result.changedCount++;
    if (repricePending) {
      const repriced = repriceCategory(result.teams, before, after);
      result.teams = repriced.teams;
      result.repricedCount += repriced.count;
    }
  }
  return result;
}

export function getTeamPaymentStatus(status1, status2) {
  if (status1 === 'EXEMPT' && status2 === 'EXEMPT') return 'EXEMPT';
  const settled = s => s === 'PAID_FULL' || s === 'EXEMPT';
  return settled(status1) && settled(status2) ? 'PAID_FULL' : 'PENDING';
}

/**
 * Muda o status de um atleta sem perder o valor da inscrição dele.
 * Isento mantém o valor guardado para o caso de voltar a pagar.
 */
export function withAthleteStatus(payment, status) {
  const { baseFee, ...rest } = payment;
  const today = new Date().toISOString().slice(0, 10);
  return {
    ...rest,
    status,
    fee: baseFee,
    amount: status === 'PAID_FULL' ? (rest.amount > 0 ? rest.amount : baseFee) : 0,
    date: status === 'PAID_FULL' ? rest.date || today : null,
  };
}

/**
 * Helper to get athlete payment details with fallback to team-level values.
 * In the new model, category entryFee is configured PER ATHLETE.
 * Specific athlete-level fee adjustments (e.g. 2nd category discount) are respected.
 * fee = quanto cobrar agora (0 para isento); baseFee = valor da inscrição, mesmo para isento.
 */
export function getAthletePayment(team, playerNum, entryFee) {
  const player = playerNum === 1 ? team?.player1 : team?.player2;
  const defaultCategoryFee = entryFee !== undefined && entryFee !== null ? Number(entryFee) : 70;

  // Individual athlete fee: custom fee takes precedence, then player fee, then category entryFee
  const hasCustomFee = (player?.payment?.fee !== undefined && player.payment.fee !== null) ||
                       (player?.fee !== undefined && player.fee !== null);
  const athleteFee = player?.payment?.fee !== undefined && player.payment.fee !== null
    ? Number(player.payment.fee)
    : (player?.fee !== undefined && player.fee !== null
        ? Number(player.fee)
        : defaultCategoryFee);

  // Isenções antigas foram gravadas com valor 0: nelas vale o valor da categoria
  const exemptBaseFee = athleteFee > 0 ? athleteFee : defaultCategoryFee;

  if (player?.payment) {
    const isExempt = player.payment.status === 'EXEMPT';
    return {
      status: player.payment.status || 'PENDING',
      method: player.payment.method || team?.paymentMethod || 'PIX',
      amount: isExempt ? 0 : Number(player.payment.amount !== undefined ? player.payment.amount : 0),
      date: player.payment.date || null,
      notes: player.payment.notes || '',
      fee: isExempt ? 0 : athleteFee,
      baseFee: isExempt ? exemptBaseFee : athleteFee,
      isCustomFee: Boolean(hasCustomFee),
      isSecondCategory: Boolean(player.payment.isSecondCategory || player.isSecondCategory),
    };
  }

  let derivedStatus = 'PENDING';
  let derivedAmount = 0;

  if (team?.paymentStatus === 'PAID_FULL') {
    derivedStatus = 'PAID_FULL';
    derivedAmount = athleteFee;
  } else if (team?.paymentStatus === 'EXEMPT') {
    derivedStatus = 'EXEMPT';
    derivedAmount = 0;
  }

  const isExempt = derivedStatus === 'EXEMPT';

  return {
    status: derivedStatus,
    method: team?.paymentMethod || 'PIX',
    amount: derivedAmount,
    date: team?.paymentDate || null,
    notes: team?.paymentNotes || '',
    fee: isExempt ? 0 : athleteFee,
    baseFee: isExempt ? exemptBaseFee : athleteFee,
    isCustomFee: Boolean(hasCustomFee),
    isSecondCategory: Boolean(player?.isSecondCategory),
  };
}
