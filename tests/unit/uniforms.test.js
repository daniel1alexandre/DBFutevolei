import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_SIZE, buildUniforms, summarizeUniforms, updateUniform } from '../../src/utils/uniforms.js';

const cats = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const p = (name, shirtSize, extra = {}) => ({ name, shirtSize, phone: '', ...extra });
const t = (id, categoryId, player1, player2) => ({ id, categoryId, displayName: id, player1, player2 });
// Mais nova primeiro, como vem do servidor
const teams = [
  t('t3', 'b', p('Léo Dias', 'G'), p('Rui Paz', '')),
  t('t2', 'b', p('Bia Reis', 'pp'), p('Eva Luz', 'M')),
  t('t1', 'a', p('Leo  Dias', 'M'), p('Ana Sá', 'M')),
];
const find = (list, name) => buildUniforms(list, cats).find(u => u.name.startsWith(name));

test('uma camisa por atleta, contada na primeira inscrição', () => {
  const uniforms = buildUniforms(teams, cats);
  assert.equal(uniforms.length, 5);
  const s = summarizeUniforms(uniforms, cats);
  assert.deepEqual(s.sizes, ['P', 'M', 'G', 'GG', 'XG', 'PP', NO_SIZE]);
  assert.deepEqual([s.total, s.bySize.M, s.bySize.G, s.bySize.PP, s.bySize[NO_SIZE]], [5, 3, 0, 1, 1]);
  assert.deepEqual(s.rows.map(r => [r.category.id, r.total]), [['a', 2], ['b', 3]]);
  assert.equal(s.rows.reduce((sum, r) => sum + r.total, 0), s.total);
});
test('tamanhos diferentes entre inscrições são avisados e resolvidos de uma vez', () => {
  const leo = find(teams, 'Leo');
  assert.deepEqual(leo.conflictingSizes, ['M', 'G']);
  const fixed = updateUniform(teams, leo, { shirtSize: 'G' });
  assert.deepEqual([fixed[0].player1.shirtSize, fixed[2].player1.shirtSize], ['G', 'G']);
  assert.equal(find(fixed, 'Leo').conflictingSizes, null);
  assert.equal(fixed[1], teams[1], 'duplas de outros atletas não mudam');
});
test('entrega vale para o atleta em todas as categorias e pode ser desfeita', () => {
  const done = updateUniform(teams, find(teams, 'Leo'), { shirtDelivered: true });
  assert.equal(done[0].player1.shirtDelivered && done[2].player1.shirtDelivered, true);
  assert.equal(done[0].player2.shirtDelivered, undefined);
  assert.equal(summarizeUniforms(buildUniforms(done, cats), cats).delivered, 1);
  assert.equal(find(updateUniform(done, find(done, 'Leo'), { shirtDelivered: false }), 'Leo').delivered, false);
});
