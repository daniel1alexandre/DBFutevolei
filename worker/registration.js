import { getAthleteOtherCategories, getEntryFee, getSecondCategoryFee, getTeamPaymentStatus } from '../src/types/tournament.js';
import { HttpError } from './http.js';

const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export function athleteFee(category, isSecond) {
  return (isSecond ? getSecondCategoryFee(category) : null) ?? getEntryFee(category);
}

// Pagamento inicial de uma dupla: pendente, com o valor calculado no servidor. Sem valor a pagar, já entra como isento.
export function withPendingPayment(team, category, teams, categories) {
  const player = p => {
    const isSecond = getAthleteOtherCategories(p, teams, categories, team.id, team.categoryId).some(o => !o.isSameCategory);
    const fee = athleteFee(category, isSecond);
    return { ...p, payment: { status: fee > 0 ? 'PENDING' : 'EXEMPT', method: 'PIX', amount: 0, fee, isSecondCategory: isSecond } };
  };
  const player1 = player(team.player1);
  const player2 = player(team.player2);
  return {
    ...team,
    paymentStatus: getTeamPaymentStatus(player1.payment.status, player2.payment.status),
    paymentMethod: 'PIX',
    paidAmount: 0,
    player1,
    player2,
  };
}

export function buildRegistration(body, category, teams, categories, city) {
  const player = (input, n) => {
    const name = text(input?.name, 80);
    const phone = text(input?.phone, 20);
    const digits = phone.replace(/\D/g, '');
    const shirtSize = text(input?.shirtSize, 10);
    if (name.length < 3) throw new HttpError(400, `Informe o nome completo do Atleta ${n}.`);
    if (digits.length < 10 || digits.length > 13) throw new HttpError(400, `Informe o WhatsApp do Atleta ${n} com DDD.`);
    if (!shirtSize) throw new HttpError(400, `Escolha o tamanho da camisa do Atleta ${n}.`);
    return { name, phone, nickname: '', shirtSize };
  };
  const displayName = text(body.displayName, 60);
  if (!displayName) throw new HttpError(400, 'Informe o nome da dupla.');
  const player1 = player(body.player1, 1);
  const player2 = player(body.player2, 2);

  for (const p of [player1, player2]) {
    if (getAthleteOtherCategories(p, teams, categories, null, category.id).some(o => o.isSameCategory)) {
      throw new HttpError(409, `${p.name} já está inscrito(a) nesta categoria.`);
    }
  }
  const team = {
    id: `team-${crypto.randomUUID()}`,
    categoryId: category.id,
    displayName,
    city: city || '',
    isSeed: false,
    seedRank: null,
    paymentNotes: 'Inscrição feita pelo site',
    createdAt: new Date().toISOString(),
    player1,
    player2,
  };
  return withPendingPayment(team, category, teams, categories);
}
