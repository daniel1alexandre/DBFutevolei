import { getAthletePayment, getEntryFee, getTeamPaymentStatus, withAthleteStatus } from '../types/tournament.js';

export const athleteKey = (teamId, playerNum) => `${teamId}/${playerNum}`;

function withPayments(team, category, payments) {
  const stored = n => {
    const { baseFee, ...payment } = getAthletePayment(team, n, getEntryFee(category));
    return payments[n] || { ...payment, fee: baseFee };
  };
  const p1 = stored(1);
  const p2 = stored(2);
  return {
    ...team,
    player1: { ...team.player1, payment: p1 },
    player2: { ...team.player2, payment: p2 },
    paymentStatus: getTeamPaymentStatus(p1.status, p2.status),
    paidAmount: Number(p1.amount || 0) + Number(p2.amount || 0),
    paymentDate: payments[1]?.date || payments[2]?.date || team.paymentDate,
  };
}

/**
 * Marca (paid = true) ou desmarca os atletas escolhidos. Isentos nunca mudam.
 * `previous` guarda como cada pagamento estava, para desfazer com restorePayments.
 */
export function setAthletesPaid(teams, categories, keys, paid) {
  const chosen = new Set(keys);
  const from = paid ? 'PENDING' : 'PAID_FULL';
  const previous = new Map();
  const updated = teams.map(team => {
    const category = categories.find(c => c.id === team.categoryId);
    const payments = {};
    for (const n of [1, 2]) {
      const key = athleteKey(team.id, n);
      if (!chosen.has(key)) continue;
      const current = getAthletePayment(team, n, getEntryFee(category));
      if (current.status !== from) continue;
      const { baseFee, ...rest } = current;
      previous.set(key, { ...rest, fee: baseFee });
      payments[n] = withAthleteStatus(current, paid ? 'PAID_FULL' : 'PENDING');
    }
    return Object.keys(payments).length > 0 ? withPayments(team, category, payments) : team;
  });
  return { teams: updated, previous };
}

export function restorePayments(teams, categories, previous) {
  return teams.map(team => {
    const payments = {};
    for (const n of [1, 2]) {
      const payment = previous.get(athleteKey(team.id, n));
      if (payment) payments[n] = payment;
    }
    return Object.keys(payments).length > 0
      ? withPayments(team, categories.find(c => c.id === team.categoryId), payments)
      : team;
  });
}
