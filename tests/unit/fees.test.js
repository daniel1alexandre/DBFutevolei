import test from 'node:test';
import assert from 'node:assert/strict';
import { getAthletePayment, getSecondCategoryFee, getTeamPaymentStatus, withAthleteStatus, getAthleteFormError, getMaxTeams, applyGeneralFees, getGeneralFees, hasOwnFee, repriceCategory } from '../../src/types/tournament.js';
import { athleteFee, buildRegistration } from '../../worker/registration.js';

const team = payment => ({ player1: { name: 'Ana', payment }, player2: { name: 'Bia' } });
const change = (payment, status, fee = 60) => withAthleteStatus(getAthletePayment(team(payment), 1, fee), status);

test('isento que volta a pagar recupera o valor da inscrição, inclusive o personalizado', () => {
  const exempt = change({ status: 'PENDING', fee: 45, amount: 0 }, 'EXEMPT');
  const seen = getAthletePayment(team(exempt), 1, 60);
  assert.deepEqual([seen.fee, seen.baseFee, seen.amount], [0, 45, 0]);
  assert.deepEqual([change(exempt, 'PENDING').fee, change(exempt, 'PENDING').amount], [45, 0]);
  assert.deepEqual([change(exempt, 'PAID_FULL').fee, change(exempt, 'PAID_FULL').amount], [45, 45]);
});
test('isenção antiga, gravada com valor 0, volta com o valor da categoria', () => {
  assert.equal(change({ status: 'EXEMPT', fee: 0, amount: 0 }, 'PENDING').fee, 60);
});
test('categoria gratuita não cobra nada, nem na 2ª categoria', () => {
  const free = { entryFee: 0, secondCategoryFee: 50 };
  assert.equal(getAthletePayment(team(), 1, 0).fee, 0);
  assert.equal(getSecondCategoryFee(free), null);
  assert.equal(athleteFee(free, true), 0);
  const person = n => ({ name: `Atleta ${n}`, phone: `1199999000${n}`, nickname: `A${n}`, shirtSize: 'M' });
  const saved = buildRegistration({ displayName: 'AB', player1: person(1), player2: person(2) }, { id: 'c', ...free }, [], []);
  assert.equal(saved.paymentStatus, 'EXEMPT');
  assert.equal(saved.player1.payment.fee, 0);
});
test('2ª categoria usa o desconto e nunca custa mais que a inscrição normal', () => {
  assert.equal(athleteFee({ entryFee: 60, secondCategoryFee: 40 }, true), 40);
  assert.equal(athleteFee({ entryFee: 60, secondCategoryFee: 40 }, false), 60);
  assert.equal(athleteFee({ entryFee: 60, secondCategoryFee: 0 }, true), 0);
  assert.equal(athleteFee({ entryFee: 30, secondCategoryFee: 40 }, true), 30);
  assert.equal(athleteFee({ entryFee: 60, secondCategoryFee: null }, true), 60);
});
test('situação da dupla considera os dois atletas', () => {
  assert.equal(getTeamPaymentStatus('PAID_FULL', 'EXEMPT'), 'PAID_FULL');
  assert.equal(getTeamPaymentStatus('EXEMPT', 'EXEMPT'), 'EXEMPT');
  assert.equal(getTeamPaymentStatus('PAID_FULL', 'PENDING'), 'PENDING');
});

test('novo valor da categoria chega só a quem ainda não pagou', () => {
  const before = { id: 'c', entryFee: 60, secondCategoryFee: 40 };
  const pl = (status, fee, extra = {}) => ({ name: 'x', payment: { status, fee, amount: status === 'PAID_FULL' ? fee : 0, ...extra } });
  const list = [
    { id: '1', categoryId: 'c', player1: pl('PENDING', 60), player2: pl('PAID_FULL', 60) },
    { id: '2', categoryId: 'c', player1: pl('PENDING', 40, { isSecondCategory: true }), player2: pl('PENDING', 55) },
    { id: '3', categoryId: 'c', player1: pl('EXEMPT', 60), player2: pl('PENDING', 60, { amount: 20 }) },
    { id: '4', categoryId: 'outra', player1: pl('PENDING', 60), player2: pl('PENDING', 60) },
  ];
  const fees = r => r.teams.map(x => [x.player1.payment.fee, x.player2.payment.fee]);
  const up = repriceCategory(list, before, { ...before, entryFee: 80, secondCategoryFee: 50 });
  assert.equal(up.count, 2);
  assert.deepEqual(fees(up), [[80, 60], [50, 55], [60, 60], [60, 60]]);
  assert.equal(up.teams[2], list[2]);
  assert.equal(repriceCategory(list, before, { ...before, name: 'novo nome' }).count, 0);

  const free = repriceCategory(list, before, { ...before, entryFee: 0 });
  assert.deepEqual([free.teams[0].player1.payment.status, free.teams[0].paymentStatus], ['EXEMPT', 'PAID_FULL']);
  const back = repriceCategory(free.teams, { ...before, entryFee: 0 }, before);
  assert.deepEqual([back.teams[0].player1.payment.status, back.teams[0].player1.payment.fee, back.teams[0].paymentStatus], ['PENDING', 60, 'PENDING']);
});
test('limite de duplas: padrão, número livre e sem limite', () => {
  assert.deepEqual([getMaxTeams({}), getMaxTeams({ maxTeams: 13 }), getMaxTeams({ maxTeams: 999 })], [16, 13, null]);
});
test('ficha do atleta: nome completo, apelido, WhatsApp com DDD e camisa', () => {
  const ok = { name: 'Rafael Barbosa', nickname: 'Rafa', phone: '(11) 98765-4321', shirtSize: 'G' };
  assert.equal(getAthleteFormError(ok, 1), null);
  for (const [missing, text] of [[{ name: 'Rafael ' }, /nome completo/], [{ nickname: '  ' }, /apelido/], [{ phone: '98765-4321' }, /WhatsApp/], [{ shirtSize: '' }, /camisa/]]) {
    assert.match(getAthleteFormError({ ...ok, ...missing }, 2), text);
  }
});
test('valor geral vale para todas as categorias, menos as que têm valor próprio', () => {
  const cats = [{ id: 'm', entryFee: 70, secondCategoryFee: 40 }, { id: 'f', entryFee: 60, secondCategoryFee: 40 }, { id: 'x', entryFee: 60, secondCategoryFee: 40 }];
  const general = getGeneralFees(cats);
  assert.deepEqual(general, { entryFee: 60, secondCategoryFee: 40 });
  assert.deepEqual(cats.map(c => hasOwnFee(c, general)), [true, false, false]);

  const pl = (status, fee) => ({ name: 'x', payment: { status, fee, amount: status === 'PAID_FULL' ? fee : 0 } });
  const teams = cats.map(c => ({ id: c.id, categoryId: c.id, player1: pl('PENDING', c.entryFee), player2: pl('PAID_FULL', c.entryFee) }));
  const fees = { entryFee: 80, secondCategoryFee: null };
  const all = applyGeneralFees({ categories: cats, teams, fees, includeIds: ['m'], repricePending: true });
  assert.deepEqual(all.categories.map(c => [c.entryFee, c.secondCategoryFee, c.customFee]), Array(3).fill([80, null, false]));
  assert.deepEqual(all.teams.map(t => [t.player1.payment.fee, t.player2.payment.fee]), [[80, 70], [80, 60], [80, 60]]);
  assert.equal(all.repricedCount, 3);

  const some = applyGeneralFees({ categories: cats, teams, fees });
  assert.deepEqual(some.categories.map(c => [c.entryFee, c.customFee]), [[70, true], [80, false], [80, false]]);
  assert.equal(some.teams, teams);
  // Valor próprio continua próprio mesmo quando o geral passa a ser igual a ele
  const equal = applyGeneralFees({ categories: some.categories, teams, fees: { entryFee: 70, secondCategoryFee: 40 } });
  assert.deepEqual(equal.categories.map(c => hasOwnFee(c, getGeneralFees(equal.categories))), [true, false, false]);
  assert.equal(getGeneralFees([{ id: 'a', entryFee: 50, customFee: true }]), null);
});
