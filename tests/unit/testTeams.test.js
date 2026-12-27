import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestTeams } from '../../src/utils/testTeams.js';
import { groupAthletes } from '../../src/utils/athletes.js';

test('duplas de teste: marcadas, com valor da categoria e sem repetir atleta no torneio', () => {
  let teams = [];
  for (const [id, name] of [['m', 'Bronze'], ['f', 'Iniciante Feminina'], ['x', 'Estreante Mista'], ['k', 'Kids']]) {
    const created = createTestTeams({ id, name, entryFee: id === 'k' ? 0 : 60 }, 64, teams);
    assert.equal(created.length, 64);
    assert.ok(created.every(t => t.isTest && t.categoryId === id && t.paymentStatus === (id === 'k' ? 'EXEMPT' : 'PENDING')));
    teams = [...created, ...teams];
  }
  assert.equal(groupAthletes(teams).length, teams.length * 2);
  assert.equal(new Set(teams.map(t => t.id)).size, teams.length);
});
