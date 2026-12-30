import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDoubleEliminationBracket, updateMatchScore } from '../../src/utils/doubleEliminationEngine.js';
import { computeOfficialTournamentSchedule, findAthleteConflicts, findCourtOccupants } from '../../src/utils/scheduleEngine.js';

const teams = (cat, n) => Array.from({ length: n }, (_, i) => ({ id: `${cat}-${i}`, categoryId: cat, displayName: `${cat} ${i}` }));

test('nenhum jogo começa antes de terminarem os que definem suas duplas', () => {
  for (const courts of [1, 2, 3, 5]) for (let n = 2; n <= 24; n++) {
    const cats = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    const all = cats.flatMap(c => teams(c.id, n));
    const brackets = Object.fromEntries(cats.map(c => [c.id, generateDoubleEliminationBracket(teams(c.id, n), c)]));
    const eventInfo = { date: '2027-01-10', courts: Array.from({ length: courts }, (_, i) => ({ id: `q${i}`, name: `Q${i}` })) };
    const { scheduledMatches, matchesById } = computeOfficialTournamentSchedule({ eventInfo, categories: cats, brackets, teams: all });
    assert.equal(scheduledMatches.length, 2 * (2 * n - 2));
    for (const m of scheduledMatches) {
      for (const dep of m.dependsOn) assert.ok(matchesById[`${m.categoryId}/${dep}`].slotEndMins <= m.slotStartMins, `${n} duplas: ${m.id} antes de ${dep}`);
      for (const o of scheduledMatches) assert.ok(o === m || o.courtIndex !== m.courtIndex || o.slotEndMins <= m.slotStartMins || o.slotStartMins >= m.slotEndMins, 'quadra ocupada');
    }
    for (const c of cats) assert.equal(scheduledMatches.filter(m => m.categoryId === c.id).at(-1).id, 'GF-M1');
  }
});

test('com o torneio em andamento, a repescagem continua depois dos jogos de que depende', () => {
  const cat = { id: 'a', name: 'A' };
  const eventInfo = { date: '2027-01-10', courts: [1, 2, 3, 4].map(i => ({ id: `q${i}`, name: `Q${i}` })) };
  for (const n of [6, 8, 13, 16, 27, 32]) for (let i = 0; i < 3; i++) {
    let b = generateDoubleEliminationBracket(teams('a', n), cat);
    let marked;
    for (let m, step = i; (m = Object.values(b.matches).find(x => x.status === 'READY')); step++) {
      b = updateMatchScore(b, m.id, ...((step * 7 + i) % 3 ? [18, 9] : [9, 18]));
      const { scheduledMatches, matchesById } = computeOfficialTournamentSchedule({ eventInfo, categories: [cat], brackets: { a: b }, teams: teams('a', n) });
      assert.equal(scheduledMatches.length, 2 * n - 2);
      const times = Object.fromEntries(scheduledMatches.map(x => [x.id, `${x.dayId} ${x.timeFormatted} ${x.courtName}`]));
      assert.deepEqual(times, marked ??= times, 'o horário marcado não muda durante o torneio');
      for (const x of scheduledMatches) for (const dep of x.dependsOn) {
        assert.ok(matchesById[`a/${dep}`].slotEndMins <= x.slotStartMins, `${n} duplas: ${x.id} antes de ${dep}`);
      }
    }
  }
});

test('jogo depois da meia-noite mostra a data do dia seguinte', () => {
  const cat = { id: 'a', name: 'A' };
  const eventInfo = { date: '2027-01-31', courts: [{ id: 'q', name: 'Q' }], scheduleConfig: { startTime: '22:00' } };
  const { matchesById } = computeOfficialTournamentSchedule({ eventInfo, categories: [cat], brackets: { a: generateDoubleEliminationBracket(teams('a', 8), cat) }, teams: teams('a', 8) });
  assert.equal(matchesById['a/W-R1-M1'].playDate, '2027-01-31');
  assert.equal(matchesById['a/GF-M1'].playDate, '2027-02-01');
});

test('trocar a quadra marcada mantém os horários e avisa quando dois jogos coincidem', () => {
  const cat = { id: 'a', name: 'A' };
  const eventInfo = { date: '2027-01-10', courts: ['q1', 'q2'].map(id => ({ id, name: id })) };
  const compute = b => computeOfficialTournamentSchedule({ eventInfo, categories: [cat], brackets: { a: b }, teams: teams('a', 8) });
  const plan = (b, id, plannedCourtId) => ({ ...b, matches: { ...b.matches, [id]: { ...b.matches[id], plannedCourtId } } });
  const times = x => x.scheduledMatches.map(m => `${m.id} ${m.slotStartMins}`).sort();
  const b = generateDoubleEliminationBracket(teams('a', 8), cat);
  const before = compute(b);
  const [m1, m2] = ['W-R1-M1', 'W-R1-M2'].map(id => before.matchesById[`a/${id}`]);
  assert.deepEqual([m1.court.id, m2.court.id, m1.slotStartMins], ['q1', 'q2', m2.slotStartMins]);
  assert.deepEqual(findCourtOccupants(before.scheduledMatches, m1, 'q2'), [m2]);

  const clash = compute(plan(b, 'W-R1-M1', 'q2'));
  assert.equal(clash.matchesById['a/W-R1-M1'].courtClash.id, 'W-R1-M2');
  const swapped = plan(plan(b, 'W-R1-M1', 'q2'), 'W-R1-M2', 'q1');
  const after = compute(swapped);
  assert.deepEqual([after.matchesById['a/W-R1-M1'].courtName, after.matchesById['a/W-R1-M2'].courtName], ['q2', 'q1']);
  assert.ok(after.scheduledMatches.every(m => !m.courtClash));
  assert.deepEqual(times(after), times(before));
  // lançar resultado não desfaz a troca, e quadra desativada volta ao cálculo automático
  assert.equal(compute(updateMatchScore(swapped, 'W-R1-M3', 18, 5)).matchesById['a/W-R1-M1'].courtName, 'q2');
  assert.equal(compute(plan(b, 'W-R1-M1', 'fechada')).matchesById['a/W-R1-M1'].courtName, 'q1');
});

const pair = (id, categoryId, a, b) => ({ id, categoryId, displayName: id, player1: a, player2: b });
const p = (name, phone = '') => ({ name, phone });
function conflicts(all, days, score = b => b) {
  const cats = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  const brackets = Object.fromEntries(cats.map(c => [c.id, score(generateDoubleEliminationBracket(all.filter(t => t.categoryId === c.id), c), c)]));
  const eventInfo = {
    date: '2027-01-10', courts: [1, 2, 3, 4].map(i => ({ id: `q${i}`, name: `Q${i}` })),
    scheduleConfig: { days, categoryCourtsConfig: { a: ['q1', 'q2'], b: ['q3', 'q4'] } },
  };
  return findAthleteConflicts(computeOfficialTournamentSchedule({ eventInfo, categories: cats, brackets, teams: all }).scheduledMatches, all);
}
const four = (cat, first) => [first, ...[2, 3, 4].map(i => pair(`${cat}${i}`, cat, p(`${cat} X${i}`), p(`${cat} Y${i}`)))];
const day = (id, ...categoryIds) => ({ id, name: id, startTime: '08:00', categoryIds, categoryStartTimes: {} });

test('avisa quando o atleta joga em duas categorias no mesmo horário', () => {
  const all = [...four('a', pair('a1', 'a', p('José  Lima'), p('Ana'))), ...four('b', pair('b1', 'b', p('Rui'), p('jose lima')))];
  const { confirmed } = conflicts(all, [day('d1', 'a', 'b')]);
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].athlete, 'José  Lima');
  assert.deepEqual(conflicts(all, [day('d1', 'a'), day('d2', 'b')]), { confirmed: [], possible: [] });
});
test('mesmo telefone só vale como mesma pessoa se o primeiro nome for igual', () => {
  const build = name => [...four('a', pair('a1', 'a', p('Léo Dias', '(11) 98888-7777'), p('Ana'))), ...four('b', pair('b1', 'b', p('Rui'), p(name, '11988887777')))];
  assert.equal(conflicts(build('Leo D. Souza'), [day('d1', 'a', 'b')]).confirmed.length, 1);
  assert.deepEqual(conflicts(build('Nina Dias'), [day('d1', 'a', 'b')]), { confirmed: [], possible: [] });
});
test('jogos encerrados não geram aviso, e os que dependem de resultado aparecem como possíveis', () => {
  const all = [...four('a', pair('a1', 'a', p('José Lima'), p('Ana'))), ...four('b', pair('b1', 'b', p('Rui'), p('José Lima')))];
  const played = (b, c) => (c.id === 'a' ? updateMatchScore(b, 'W-R1-M1', 18, 5) : b);
  const { confirmed, possible } = conflicts(all, [day('d1', 'a', 'b')], played);
  assert.equal(confirmed.length, 0);
  assert.deepEqual(possible.map(x => x.athlete), ['José Lima']);
});
