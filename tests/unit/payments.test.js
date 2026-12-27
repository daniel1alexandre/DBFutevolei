import test from 'node:test';
import assert from 'node:assert/strict';
import { restorePayments, setAthletesPaid } from '../../src/utils/payments.js';

const cats = [{ id: 'c', entryFee: 60 }];
const p = (status, amount = 0, fee = 60) => ({ name: 'x', payment: { status, amount, fee, method: 'PIX', date: status === 'PAID_FULL' ? '2026-01-02' : null } });
const teams = [
  { id: 'a', categoryId: 'c', paymentStatus: 'PENDING', player1: p('PENDING', 0, 40), player2: p('PAID_FULL', 50) },
  { id: 'b', categoryId: 'c', paymentStatus: 'PENDING', player1: p('EXEMPT'), player2: p('PENDING') },
];
const all = ['a/1', 'a/2', 'b/1', 'b/2'];
const view = list => list.map(t => [t.player1.payment.status, t.player1.payment.amount, t.player2.payment.status, t.player2.payment.amount, t.paymentStatus, t.paidAmount]);

test('marcar todos: cada um com a sua cota, sem mexer em isentos nem em quem já pagou', () => {
  const { teams: done, previous } = setAthletesPaid(teams, cats, all, true);
  assert.deepEqual([...previous.keys()], ['a/1', 'b/2']);
  assert.deepEqual(view(done), [['PAID_FULL', 40, 'PAID_FULL', 50, 'PAID_FULL', 90], ['EXEMPT', 0, 'PAID_FULL', 60, 'PAID_FULL', 60]]);
});
test('desmarcar um só muda aquele atleta', () => {
  const { teams: done } = setAthletesPaid(teams, cats, ['a/2'], false);
  assert.deepEqual(view(done)[0], ['PENDING', 0, 'PENDING', 0, 'PENDING', 0]);
  assert.equal(done[1], teams[1]);
});
test('desfazer devolve valor e data de cada pagamento', () => {
  const { teams: done, previous } = setAthletesPaid(teams, cats, all, false);
  const back = restorePayments(done, cats, previous);
  assert.deepEqual([back[0].player2.payment.amount, back[0].player2.payment.date, back[0].paidAmount], [50, '2026-01-02', 50]);
});
