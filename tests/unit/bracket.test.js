import test from 'node:test';
import assert from 'node:assert/strict';
import { findLostResults, generateDoubleEliminationBracket, updateMatchScore as score } from '../../src/utils/doubleEliminationEngine.js';

const draw = n => generateDoubleEliminationBracket(
  Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, displayName: `T${i + 1}` })), { id: 'c', name: 'C' });
const list = s => Object.values(s.matches).sort((a, b) => a.matchNumber - b.matchNumber);
const real = m => !m.isBye;
const WO = { isWO: true, woWinner: 'team1' };
let seed = 7;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const playOne = (s, m) => (random() < 0.5 ? score(s, m.id, 18, 9) : score(s, m.id, 9, 18));

// Cada vaga precisa ter exatamente quem saiu do jogo de origem
function assertConsistent(s) {
  for (const m of list(s)) {
    for (const [id, slot, key] of [[m.nextWinnerMatchId, m.nextWinnerSlot, 'winnerId'], [m.nextLoserMatchId, m.nextLoserSlot, 'loserId']]) {
      if (id) assert.equal(s.matches[id][slot]?.id ?? null, m.status === 'COMPLETED' ? m[key] : null, `${m.id} -> ${id}`);
    }
    if (m.status === 'COMPLETED') assert.deepEqual([m.winnerId, m.loserId].sort(), [m.team1.id, m.team2.id].sort(), m.id);
    else assert.equal(m.winnerId, null);
  }
}
const finish = s => {
  for (let m; (m = list(s).find(x => x.status === 'READY'));) s = playOne(s, m);
  return s;
};

test('de 2 a 32 duplas a chave termina, e cada dupla só sai com duas derrotas', () => {
  for (let n = 2; n <= 32; n++) {
    const s = finish(draw(n));
    assertConsistent(s);
    assert.equal(s.matches['GF-M1'].status, 'COMPLETED', `${n} duplas`);
    assert.equal(new Set(s.standings.map(x => x.team.id)).size, Math.min(n, 3));
    const losses = {};
    for (const m of list(s).filter(real)) losses[m.loserId] = (losses[m.loserId] || 0) + 1;
    const [champion, runnerUp] = s.standings.map(x => x.team.id);
    for (let i = 1; i <= n; i++) {
      if (![champion, runnerUp].includes(`t${i}`)) assert.equal(losses[`t${i}`], 2, `${n} duplas, t${i}`);
    }
  }
});

// Só a final da repescagem e a grande final podem repetir um confronto
function assertNoRematches(s) {
  const last = s.losersRounds.at(-1).matchIds[0];
  const seen = new Set();
  for (const m of list(s).filter(x => real(x) && x.team1 && x.team2)) {
    const pair = [m.team1.id, m.team2.id].sort().join('/');
    if (m.id !== last && m.id !== 'GF-M1') assert.ok(!seen.has(pair), `${s.totalTeams} duplas: ${pair} de novo em ${m.id}`);
    seen.add(pair);
  }
}

test('nenhum confronto se repete antes da final da repescagem', () => {
  // 8 vagas: todos os resultados possíveis, um por um
  const explore = s => {
    const m = list(s).find(x => x.status === 'READY' && x.id !== 'GF-M1');
    if (!m) return assertNoRematches(s);
    explore(score(s, m.id, 18, 9));
    explore(score(s, m.id, 9, 18));
  };
  for (const n of [5, 6, 7, 8]) explore(draw(n));
  for (let n = 9; n <= 32; n++) for (let i = 0; i < 25; i++) assertNoRematches(finish(draw(n)));
});

test('semifinal da repescagem: quem já se enfrentou só se reencontra na final', () => {
  let found = 0;
  for (let i = 0; i < 300; i++) {
    let s = draw(8);
    for (let m; (m = list(s).find(x => x.status === 'READY' && !['L-R3-M1', 'L-R4-M1', 'GF-M1', 'W-R3-M1'].includes(x.id)));) s = playOne(s, m);
    if (s.matches['L-R3-M1'].team2) continue;
    found++;
    assert.equal(s.matches['L-R3-M1'].status, 'PENDING');
    const direct = s.matches['L-R4-M1'].team2.id;
    const beaten = s.matches['L-R3-M1'].team1.id;
    assert.ok(list(s).some(m => m.winnerId === direct && m.loserId === beaten));
    s = playOne(s, s.matches['W-R3-M1']);
    assert.equal(s.matches['L-R3-M1'].team2.id, s.matches['W-R3-M1'].loserId);
    assert.equal(s.matches['L-R3-M1'].status, 'READY');
  }
  assert.ok(found > 20);
});

test('chave sorteada antes desta regra continua com os mesmos caminhos', () => {
  const old = draw(8);
  for (const m of Object.values(old.matches)) delete m.waitsFor;
  const link = (id, path, target, slot) => Object.assign(old.matches[id], { [`${path}MatchId`]: target, [`${path}Slot`]: slot });
  link('L-R2-M1', 'nextWinner', 'L-R3-M1', 'team1');
  link('L-R2-M2', 'nextWinner', 'L-R3-M1', 'team2');
  link('W-R3-M1', 'nextLoser', 'L-R4-M1', 'team2');
  const s = finish(old);
  assertConsistent(s);
  assert.equal(s.matches['L-R3-M1'].team1.id, s.matches['L-R2-M1'].winnerId);
  assert.equal(s.matches['L-R4-M1'].team2.id, s.matches['W-R3-M1'].loserId);
});

test('corrigir qualquer placar, em qualquer momento, nunca deixa dupla errada na chave', () => {
  for (const n of [4, 5, 8, 11, 16]) {
    for (let round = 0; round < 25; round++) {
      let s = draw(n);
      for (let step = 0; step < 50; step++) {
        const open = list(s).filter(m => m.status === 'READY');
        const done = list(s).filter(m => real(m) && m.status === 'COMPLETED');
        const fix = done.length && (random() < 0.3 || !open.length);
        const pool = fix ? done : open;
        const m = pool[Math.floor(random() * pool.length)];
        s = random() < 0.15 ? score(s, m.id, 18, 0, [], WO) : playOne(s, m);
        assertConsistent(s);
      }
      s = finish(s);
      assertConsistent(s);
      assertNoRematches(s);
      assert.equal(s.standings[0].place, 1);
    }
  }
});

test('corrigir sem trocar o vencedor preserva os jogos seguintes', () => {
  const before = finish(draw(8));
  const m = before.matches['W-R1-M1'];
  const after = m.score1 > m.score2 ? score(before, m.id, 18, 3) : score(before, m.id, 3, 18);
  assert.deepEqual(findLostResults(before, after), []);
  assert.deepEqual(after.standings, before.standings);
});

test('trocar o vencedor devolve ao jogo as duplas certas e avisa o que se perde', () => {
  let s = draw(4);
  for (const id of ['W-R1-M1', 'W-R1-M2', 'W-R2-M1']) s = score(s, id, 18, 5);
  const after = score(s, 'W-R1-M1', 5, 18);
  assert.equal(after.matches['W-R2-M1'].team1.id, s.matches['W-R1-M1'].team2.id);
  assert.equal(after.matches['W-R2-M1'].status, 'READY');
  assert.equal(after.matches['GF-M1'].team1, null);
  assert.deepEqual(findLostResults(s, after), [s.matches['W-R2-M1'].matchNumber]);
});

test('W.O. elimina também na repescagem, e desfazer devolve a dupla ao jogo', () => {
  let s = score(draw(4), 'W-R1-M1', 18, 0, [], WO);
  s = score(s, 'W-R1-M2', 18, 5);
  assert.equal(s.matches['L-R1-M1'].isWO, true);
  assert.equal(s.matches['L-R1-M1'].winnerId, s.matches['W-R1-M2'].loserId);
  const undone = score(s, 'W-R1-M1', 18, 12);
  assert.equal(undone.matches['L-R1-M1'].status, 'READY');
  assert.equal(undone.matches['L-R1-M1'].isWO, false);
  assert.deepEqual(undone.walkoverTeams, {});
  assert.deepEqual(findLostResults(s, undone), [], 'W.O. automático não conta como jogo disputado');
});

test('quadra já chamada continua quando a segunda dupla é definida', () => {
  let s = score(draw(4), 'W-R1-M1', 18, 5);
  s = { ...s, matches: { ...s.matches, 'W-R1-M2': { ...s.matches['W-R1-M2'], court: 'Quadra 2', status: 'WARMUP' } } };
  s = score(s, 'W-R1-M1', 5, 18);
  assert.equal(s.matches['W-R1-M2'].court, 'Quadra 2');
  assert.equal(s.matches['W-R1-M2'].status, 'WARMUP');
});
