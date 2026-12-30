/**
 * Double Elimination Bracket Generator & Tournament Progression Engine
 * Generates Winners Bracket, Losers Bracket, and Grand Final for arbitrary N teams (4 to 32).
 */

// Helper to get next power of 2
export function getNextPowerOfTwo(n) {
  let p = 4;
  while (p < n) {
    p *= 2;
  }
  return p;
}

// Generate seeded positions for standard tournament bracket
export function getSeededBracketOrder(numTeams) {
  if (numTeams === 4) return [1, 4, 2, 3];
  if (numTeams === 8) return [1, 8, 4, 5, 2, 7, 3, 6];
  if (numTeams === 16) return [1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11];
  if (numTeams === 32) {
    const r16 = getSeededBracketOrder(16);
    const result = [];
    for (const seed of r16) {
      result.push(seed, 33 - seed);
    }
    return result;
  }
  // Fallback linear
  const list = [];
  for (let i = 1; i <= numTeams; i++) list.push(i);
  return list;
}

/**
 * Creates the entire double elimination match structure
 * @param {Array} teams - list of registered teams
 * @param {Object} category - category settings (pointsToWin, setsToWin, etc.)
 */
export function generateDoubleEliminationBracket(teams, category) {
  const teamCount = teams.length;
  if (teamCount < 2) {
    throw new Error('É necessário ter pelo menos 2 duplas cadastradas para gerar a chave.');
  }

  const bracketSize = getNextPowerOfTwo(Math.max(teamCount, 4));
  const numRoundsWinners = Math.log2(bracketSize); // e.g. 8 -> 3 rounds (R1, Semi, Final)
  
  // Create Seeded Slots with BYEs
  const seedOrder = getSeededBracketOrder(bracketSize);
  const slottedTeams = new Array(bracketSize).fill(null);

  // Distribute teams according to seed order
  // teams are assumed to be sorted by their seed rank, or randomly ordered if unseeded
  for (let i = 0; i < bracketSize; i++) {
    const seedIndex = seedOrder[i] - 1;
    if (seedIndex < teams.length) {
      slottedTeams[i] = teams[seedIndex];
    } else {
      slottedTeams[i] = { id: `BYE-${i}`, isBye: true, displayName: 'FOLGA (BYE)' };
    }
  }

  let matchCounter = 1;
  const matches = {};
  const winnersRounds = [];
  const losersRounds = [];

  // ==========================================
  // 1. BUILD WINNERS BRACKET
  // ==========================================
  for (let r = 1; r <= numRoundsWinners; r++) {
    const roundMatchesCount = bracketSize / Math.pow(2, r);
    const roundMatches = [];
    const isFirstRound = (r === 1);
    const isWinnersFinal = (r === numRoundsWinners);

    let roundName = `Rodada ${r}`;
    if (isWinnersFinal) roundName = 'Final dos Vencedores';
    else if (r === numRoundsWinners - 1) roundName = 'Semifinal dos Vencedores';
    else if (r === numRoundsWinners - 2 && numRoundsWinners >= 4) roundName = 'Quartas dos Vencedores';

    for (let m = 0; m < roundMatchesCount; m++) {
      const matchId = `W-R${r}-M${m + 1}`;
      let team1 = null;
      let team2 = null;

      if (isFirstRound) {
        team1 = slottedTeams[m * 2];
        team2 = slottedTeams[m * 2 + 1];
      }

      const match = {
        id: matchId,
        bracket: 'WINNERS',
        type: 'WINNERS',
        categoryId: category.id,
        categoryName: category.name,
        round: r,
        roundName,
        matchNumber: matchCounter++,
        team1,
        team2,
        score1: null,
        score2: null,
        sets: [],
        winnerId: null,
        loserId: null,
        status: 'PENDING',
        court: null,
        startTime: null,
        nextWinnerMatchId: null,
        nextWinnerSlot: null,
        nextLoserMatchId: null,
        nextLoserSlot: null,
      };

      matches[matchId] = match;
      roundMatches.push(matchId);
    }
    winnersRounds.push({ round: r, name: roundName, matchIds: roundMatches });
  }

  // Connect Winners Bracket Progression
  for (let r = 1; r < numRoundsWinners; r++) {
    const currentRound = winnersRounds[r - 1].matchIds;
    const nextRound = winnersRounds[r].matchIds;

    for (let i = 0; i < currentRound.length; i++) {
      const nextMatchIndex = Math.floor(i / 2);
      const slot = (i % 2 === 0) ? 'team1' : 'team2';
      matches[currentRound[i]].nextWinnerMatchId = nextRound[nextMatchIndex];
      matches[currentRound[i]].nextWinnerSlot = slot;
    }
  }

  // ==========================================
  // 2. BUILD LOSERS BRACKET (REPESCAGEM)
  // ==========================================
  // Losers bracket has 2 * (numRoundsWinners - 1) rounds
  const numRoundsLosers = 2 * (numRoundsWinners - 1);
  
  // Determine count of matches per losers round
  let currentLosersMatchCount = bracketSize / 4; // for 8 teams, LR1 has 2 matches

  for (let lr = 1; lr <= numRoundsLosers; lr++) {
    const isMinorRound = (lr % 2 === 1); // minor rounds play between losers bracket winners
    let roundName = `Repescagem R${lr}`;
    if (lr === numRoundsLosers) roundName = 'Final da Repescagem (Disputa 3º Lugar)';
    else if (lr === numRoundsLosers - 1) roundName = 'Semifinal da Repescagem';

    const roundMatches = [];
    for (let m = 0; m < currentLosersMatchCount; m++) {
      const matchId = `L-R${lr}-M${m + 1}`;
      const match = {
        id: matchId,
        bracket: 'LOSERS',
        type: 'LOSERS',
        categoryId: category.id,
        categoryName: category.name,
        round: lr,
        roundName,
        matchNumber: matchCounter++,
        team1: null,
        team2: null,
        score1: null,
        score2: null,
        sets: [],
        winnerId: null,
        loserId: null,
        status: 'PENDING',
        court: null,
        startTime: null,
        nextWinnerMatchId: null,
        nextWinnerSlot: null,
        nextLoserMatchId: null, // eliminated
        nextLoserSlot: null,
      };

      matches[matchId] = match;
      roundMatches.push(matchId);
    }
    losersRounds.push({ round: lr, name: roundName, matchIds: roundMatches });

    // In double elimination, match count stays same in even rounds (which receive drops from Winners),
    // and halves after even rounds.
    if (lr % 2 === 0) {
      currentLosersMatchCount = Math.max(1, currentLosersMatchCount / 2);
    }
  }

  // Connect Losers Bracket internal progressions:
  for (let lr = 1; lr < numRoundsLosers; lr++) {
    const currentRound = losersRounds[lr - 1].matchIds;
    const nextRound = losersRounds[lr].matchIds;

    if (lr % 2 === 1) {
      // Minor round -> Major round (same number of matches, winners go into team1)
      for (let i = 0; i < currentRound.length; i++) {
        matches[currentRound[i]].nextWinnerMatchId = nextRound[i];
        matches[currentRound[i]].nextWinnerSlot = 'team1';
      }
    } else {
      // Major round -> Minor round (halves matches, winners pair up)
      for (let i = 0; i < currentRound.length; i++) {
        const nextIndex = Math.floor(i / 2);
        const slot = (i % 2 === 0) ? 'team1' : 'team2';
        matches[currentRound[i]].nextWinnerMatchId = nextRound[nextIndex];
        matches[currentRound[i]].nextWinnerSlot = slot;
      }
    }
  }

  // Connect Drops from Winners Bracket to Losers Bracket:
  // WR1 losers drop to LR1
  const wr1Matches = winnersRounds[0].matchIds;
  const lr1Matches = losersRounds[0].matchIds;
  for (let i = 0; i < wr1Matches.length; i++) {
    const lrIndex = Math.floor(i / 2);
    const slot = (i % 2 === 0) ? 'team1' : 'team2';
    matches[wr1Matches[i]].nextLoserMatchId = lr1Matches[lrIndex];
    matches[wr1Matches[i]].nextLoserSlot = slot;
  }

  // WR2, WR3, etc. losers drop into LR2, LR4, LR6...
  // Cruzamento que impede reencontros até a R4 da repescagem com 32 vagas; nas demais, a inversão já basta
  const crossings = bracketSize === 32 ? { 2: [3, 2, 1, 0, 7, 6, 5, 4], 3: [2, 3, 0, 1] } : {};
  for (let wr = 2; wr <= numRoundsWinners; wr++) {
    const wrMatches = winnersRounds[wr - 1].matchIds;
    const lrTargetRoundIndex = (wr - 1) * 2; // e.g. WR2 -> LR2 (index 1), WR3 -> LR4 (index 3)
    if (lrTargetRoundIndex - 1 < losersRounds.length) {
      const lrMatches = losersRounds[lrTargetRoundIndex - 1].matchIds;
      for (let i = 0; i < wrMatches.length; i++) {
        // Cross-match inversion to avoid immediate rematches
        const targetMatchIndex = crossings[wr]?.[i] ?? lrMatches.length - 1 - i;
        matches[wrMatches[i]].nextLoserMatchId = lrMatches[targetMatchIndex];
        matches[wrMatches[i]].nextLoserSlot = 'team2';
      }
    }
  }

  // ==========================================
  // 3. BUILD GRAND FINAL (GRANDE FINAL)
  // ==========================================
  const gfMatchId = 'GF-M1';
  const grandFinalMatch = {
    id: gfMatchId,
    bracket: 'GRAND_FINAL',
    type: 'GRAND_FINAL',
    categoryId: category.id,
    categoryName: category.name,
    round: 1,
    roundName: 'Grande Final',
    matchNumber: matchCounter++,
    team1: null, // Winner of Winners Final
    team2: null, // Winner of Losers Final
    score1: null,
    score2: null,
    sets: [],
    winnerId: null,
    loserId: null,
    status: 'PENDING',
    court: null,
    startTime: null,
    nextWinnerMatchId: null,
    nextWinnerSlot: null,
    nextLoserMatchId: null,
    nextLoserSlot: null,
  };
  matches[gfMatchId] = grandFinalMatch;

  // Connect Winners Final and Losers Final to Grand Final
  const winnersFinalMatchId = winnersRounds[winnersRounds.length - 1].matchIds[0];
  const losersFinalMatchId = losersRounds[losersRounds.length - 1].matchIds[0];

  matches[winnersFinalMatchId].nextWinnerMatchId = gfMatchId;
  matches[winnersFinalMatchId].nextWinnerSlot = 'team1';

  matches[losersFinalMatchId].nextWinnerMatchId = gfMatchId;
  matches[losersFinalMatchId].nextWinnerSlot = 'team2';

  // Daqui em diante um cruzamento fixo não evita reencontros: a repescagem se organiza pelos resultados.
  // Cada jogo guarda de quais jogos a sua rodada depende, na ordem padrão das vagas.
  const sourcesOf = ids => ids.flatMap(id => ['team1', 'team2'].map(slot =>
    Object.values(matches).find(m => (m.nextWinnerMatchId === id && m.nextWinnerSlot === slot) || (m.nextLoserMatchId === id && m.nextLoserSlot === slot)).id));
  if (bracketSize >= 8) {
    const firstFlexibleRound = { 8: 3, 16: 4, 32: 5 }[bracketSize];
    for (const { matchIds } of losersRounds.slice(firstFlexibleRound - 1)) {
      const waitsFor = sourcesOf(matchIds);
      for (const id of matchIds) matches[id].waitsFor = waitsFor;
    }
    // A semifinal pode receber quem perdeu a final dos vencedores
    const [semifinalId, finalId] = losersRounds.slice(-2).map(r => r.matchIds[0]);
    matches[semifinalId].waitsFor = [...matches[semifinalId].waitsFor, matches[finalId].waitsFor[1]];
  }

  // Cada vaga sabe de qual jogo vem a dupla
  for (const m of Object.values(matches)) {
    if (m.nextWinnerMatchId) connect(matches, m.id, 'WINNER', m.nextWinnerMatchId, m.nextWinnerSlot);
    if (m.nextLoserMatchId) connect(matches, m.id, 'LOSER', m.nextLoserMatchId, m.nextLoserSlot);
  }

  // Return full tournament state
  const state = {
    categoryId: category.id,
    categoryName: category.name,
    bracketSize,
    totalTeams: teamCount,
    matches,
    winnersRounds,
    losersRounds,
    grandFinal: [gfMatchId],
    standings: [],
    createdAt: new Date().toISOString(),
  };

  // Automatically resolve any BYE matches in Round 1
  return rebuildBracket(state);
}

function connect(matches, sourceId, type, targetId, slot) {
  const source = matches[sourceId], target = matches[targetId];
  const path = type === 'WINNER' ? 'nextWinner' : 'nextLoser';
  const label = `${type === 'WINNER' ? 'Venc.' : 'Perd.'} Jogo #${source.matchNumber}`;
  source[`${path}MatchId`] = targetId;
  source[`${path}Slot`] = slot;
  target[`${slot}Source`] = { type, sourceMatchId: sourceId, sourceMatchNumber: source.matchNumber, label };
  target[`${slot}SourceLabel`] = label;
}

/**
 * Repescagem organizada pelos resultados: decide quem enfrenta quem numa rodada, sem repetir confronto.
 * Só a final da repescagem e a grande final podem ter reencontro. Vale para jogos com `waitsFor`;
 * chaves sorteadas antes desta regra não têm esse campo e seguem com os caminhos fixos.
 */
function arrangeRound(matches, roundIds, final, met) {
  const isSemifinal = roundIds.length === 1;
  const waitsFor = matches[roundIds[0]].waitsFor.slice(0, isSemifinal ? 2 : 4);
  const type = id => (matches[id].bracket === 'WINNERS' ? 'LOSER' : 'WINNER');
  const teams = waitsFor.map(id => (matches[id].status === 'COMPLETED' ? matches[id][type(id) === 'LOSER' ? 'loserId' : 'winnerId'] : null));
  const link = (sourceId, targetId, slot) => connect(matches, sourceId, type(sourceId), targetId, slot);
  if (teams.includes(null)) return;

  if (isSemifinal) {
    // Semifinal. Se as duas já se enfrentaram, quem perdeu aquele jogo pega quem perdeu a final dos
    // vencedores (as duas só têm uma derrota, para adversárias diferentes) e a outra vai direto à final.
    const winnersFinal = final.waitsFor[1];
    const loserId = met(...teams);
    if (!loserId) {
      waitsFor.forEach((id, i) => link(id, roundIds[0], `team${i + 1}`));
      link(winnersFinal, final.id, 'team2');
    } else {
      const beaten = teams.indexOf(loserId);
      link(waitsFor[beaten], roundIds[0], 'team1');
      link(winnersFinal, roundIds[0], 'team2');
      link(waitsFor[1 - beaten], final.id, 'team2');
    }
    return;
  }

  // Rodada de dois jogos. Cada dupla tem uma derrota só, então sempre existe uma combinação inédita.
  const free = ([a, b, c, d]) => !met(teams[a], teams[b]) && !met(teams[c], teams[d]);
  const order = [[0, 1, 2, 3], [0, 3, 2, 1], [0, 2, 1, 3]].find(free) || [0, 1, 2, 3];
  order.forEach((from, i) => link(waitsFor[from], roundIds[Math.floor(i / 2)], `team${(i % 2) + 1}`));
}

const NO_RESULT = {
  score1: null, score2: null, sets: [], winnerId: null, loserId: null, isBye: false,
  isWO: false, woWinner: null, woLoser: null, isRetirement: false, retiredTeam: null,
};
const isAutomatic = m => Boolean(m.isBye || (m.isWO && !m.woLoser)); // folga ou W.O. herdado de um jogo anterior
const wasPlayed = m => m.status === 'COMPLETED' && !isAutomatic(m);

/**
 * Recalcula a chave inteira a partir dos resultados lançados.
 * Os jogos são numerados na ordem em que dependem uns dos outros, então basta uma passada.
 * Um resultado só continua valendo se as duas duplas do jogo ainda forem as mesmas.
 */
export function rebuildBracket(state) {
  const matches = Object.fromEntries(Object.entries(state.matches).map(([id, m]) => [id, { ...m }]));
  const ordered = Object.values(matches).sort((x, y) => x.matchNumber - y.matchNumber);
  // Rodadas da repescagem que se organizam pelos resultados: os caminhos são refeitos a cada recálculo
  const flexible = (state.losersRounds || []).map(r => r.matchIds).filter(ids => matches[ids[0]].waitsFor);
  const repescagemFinal = flexible.length ? matches[flexible.pop()[0]] : null;
  const openSlot = (match, slot) => {
    match[`${slot}Source`] = null;
    match[`${slot}SourceLabel`] = `Após jogos ${match.waitsFor.map(id => matches[id].matchNumber).sort((x, y) => x - y).map(n => `#${n}`).join(', ')}`;
  };
  for (const [first, ...rest] of flexible) {
    for (const id of matches[first].waitsFor) {
      const path = matches[id].bracket === 'WINNERS' ? 'nextLoser' : 'nextWinner';
      Object.assign(matches[id], { [`${path}MatchId`]: null, [`${path}Slot`]: null });
    }
    for (const id of [first, ...rest]) for (const slot of ['team1', 'team2']) openSlot(matches[id], slot);
  }
  if (repescagemFinal) {
    Object.assign(matches[repescagemFinal.waitsFor[1]], { nextLoserMatchId: null, nextLoserSlot: null });
    openSlot(repescagemFinal, 'team2');
  }
  // Duas duplas já jogaram entre si antes deste jogo? Devolve quem perdeu.
  const metBefore = matchNumber => (a, b) => ordered.find(m =>
    m.matchNumber < matchNumber && m.status === 'COMPLETED' && [a, b].includes(m.winnerId) && [a, b].includes(m.loserId))?.loserId;

  const sourceOf = (matchId, slot) => ordered.find(m =>
    (m.nextWinnerMatchId === matchId && m.nextWinnerSlot === slot) || (m.nextLoserMatchId === matchId && m.nextLoserSlot === slot));
  const teamFrom = (source, matchId, slot) => {
    if (source?.status !== 'COMPLETED') return null;
    const result = source.nextWinnerMatchId === matchId && source.nextWinnerSlot === slot ? 'winnerId' : 'loserId';
    return [source.team1, source.team2].find(t => t?.id === source[result]) || null;
  };
  // Duplas que deram W.O. e os pontos que o adversário recebe nos jogos seguintes
  const walkoverTeams = {};

  for (const m of ordered) {
    const round = flexible.find(ids => ids[0] === m.id);
    if (round) arrangeRound(matches, round, repescagemFinal, metBefore(m.matchNumber));
    let changed = false;
    for (const slot of ['team1', 'team2']) {
      const source = sourceOf(m.id, slot);
      if (!source && !m.waitsFor) continue; // primeira rodada: as duplas vêm do sorteio
      const team = teamFrom(source, m.id, slot);
      if (m[slot] && m[slot].id !== team?.id) changed = true;
      m[slot] = team;
    }
    const { team1, team2 } = m;
    const played = !changed && wasPlayed(m);

    if (!played && (changed || m.status === 'COMPLETED')) {
      Object.assign(m, NO_RESULT, { status: 'PENDING', court: null });
    }
    if (!team1 || !team2) continue;

    if (team1.isBye || team2.isBye) {
      const winner = team1.isBye && !team2.isBye ? team2 : team1;
      Object.assign(m, { isBye: true, status: 'COMPLETED', winnerId: winner.id, loserId: winner === team1 ? team2.id : team1.id });
    } else if (played) {
      if (m.isWO) {
        walkoverTeams[m.loserId] = Math.max(m.score1, m.score2, 18);
      } else {
        // A dupla apareceu e jogou: o W.O. deixa de valer daqui em diante
        delete walkoverTeams[team1.id];
        delete walkoverTeams[team2.id];
      }
    } else if (walkoverTeams[team1.id] || walkoverTeams[team2.id]) {
      const score1 = walkoverTeams[team1.id] ? 0 : walkoverTeams[team2.id];
      const score2 = walkoverTeams[team2.id] ? 0 : walkoverTeams[team1.id];
      const winner = walkoverTeams[team1.id] && !walkoverTeams[team2.id] ? team2 : team1;
      Object.assign(m, NO_RESULT, {
        status: 'COMPLETED', isWO: true, score1, score2, sets: [{ s1: score1, s2: score2 }],
        winnerId: winner.id, loserId: winner === team1 ? team2.id : team1.id,
      });
    } else if (m.status === 'PENDING') {
      m.status = 'READY';
    }
  }

  const next = { ...state, matches, walkoverTeams };
  return { ...next, standings: calculateStandings(next) };
}

/**
 * Jogos disputados cujo placar deixou de valer entre duas versões da chave
 */
export function findLostResults(before, after) {
  return Object.values(before.matches)
    .filter(m => wasPlayed(m) && [m.team1.id, m.team2.id].some(id => ![after.matches[m.id].team1?.id, after.matches[m.id].team2?.id].includes(id)))
    .map(m => m.matchNumber)
    .sort((x, y) => x - y);
}

/**
 * Updates score and advances teams for a played match
 */
export function updateMatchScore(state, matchId, score1, score2, sets = [], options = {}) {
  const match = state.matches[matchId];
  if (!match?.team1 || !match.team2) {
    throw new Error('Partida inválida ou incompleta.');
  }
  const s1 = Number(score1), s2 = Number(score2);
  if (s1 === s2) {
    throw new Error('No futvôlei não há empate. Uma dupla precisa vencer.');
  }
  const [winner, loser] = s1 > s2 ? [match.team1, match.team2] : [match.team2, match.team1];
  const updated = {
    ...match,
    ...NO_RESULT,
    score1: s1,
    score2: s2,
    sets: sets.length > 0 ? sets : [{ s1, s2 }],
    winnerId: winner.id,
    loserId: loser.id,
    status: 'COMPLETED',
    ...(options.isWO && { isWO: true, woWinner: options.woWinner, woLoser: loser.id }),
    ...(options.isRetirement && { isRetirement: true, retiredTeam: options.retiredTeam }),
  };
  return rebuildBracket({ ...state, matches: { ...state.matches, [matchId]: updated } });
}

/**
 * Calculates complete standings / podium based on match results
 */
export function calculateStandings(state) {
  const gfMatch = state.matches['GF-M1'];
  if (!gfMatch || gfMatch.status !== 'COMPLETED') return [];

  const standings = [];
  const byId = (match, id) => [match.team1, match.team2].find(t => t?.id === id);
  const champion = byId(gfMatch, gfMatch.winnerId);
  const runnerUp = byId(gfMatch, gfMatch.loserId);

  if (champion) standings.push({ place: 1, team: champion, title: 'CAMPEÃO 🏆' });
  if (runnerUp) standings.push({ place: 2, team: runnerUp, title: 'VICE-CAMPEÃO 🥈' });

  // 3rd place is the loser of the Losers Final (LF)
  const lfRounds = state.losersRounds;
  if (lfRounds.length > 0) {
    const lastLfMatchId = lfRounds[lfRounds.length - 1].matchIds[0];
    const lfMatch = state.matches[lastLfMatchId];
    if (lfMatch && lfMatch.status === 'COMPLETED') {
      const thirdPlace = byId(lfMatch, lfMatch.loserId);
      if (thirdPlace && !thirdPlace.isBye) {
        standings.push({ place: 3, team: thirdPlace, title: '3º LUGAR 🥉' });
      }
    }
  }

  return standings;
}

/**
 * Retorna o rótulo de procedência da vaga (ex: "Venc. Jogo #1", "Perd. Jogo #4")
 * sempre que o adversário ainda não estiver definido.
 * Suporta tanto matches recém-gerados quanto dados legados já salvos.
 */
export function getMatchSlotSourceLabel(match, slot = 'team1', allMatches = {}) {
  if (!match) return 'A definir';

  // 1. Label previamente gravado no objeto do confronto
  if (slot === 'team1' && match.team1SourceLabel) return match.team1SourceLabel;
  if (slot === 'team2' && match.team2SourceLabel) return match.team2SourceLabel;
  if (slot === 'team1' && match.team1Source?.label) return match.team1Source.label;
  if (slot === 'team2' && match.team2Source?.label) return match.team2Source.label;

  // 2. Busca dinâmica nos confrontos passados caso não tenha o campo gravado
  if (allMatches && typeof allMatches === 'object') {
    for (const srcId of Object.keys(allMatches)) {
      const src = allMatches[srcId];
      if (src.nextWinnerMatchId === match.id && src.nextWinnerSlot === slot) {
        return `Venc. Jogo #${src.matchNumber}`;
      }
      if (src.nextLoserMatchId === match.id && src.nextLoserSlot === slot) {
        return `Perd. Jogo #${src.matchNumber}`;
      }
    }
  }

  // 3. Casos especiais por tipo de confronto
  if (match.type === 'GRAND_FINAL' || match.bracket === 'GRAND_FINAL') {
    return slot === 'team1' ? 'Venc. Final Vencedores' : 'Venc. Final Repescagem';
  }

  return 'A definir';
}

/**
 * Retorna o texto a ser exibido para a dupla:
 * Se a dupla já estiver definida: nome da dupla (ou Folga se for BYE).
 * Se a dupla ainda NÃO estiver definida: de qual jogo ela virá (ex: "Venc. Jogo #1").
 */
export function getTeamSlotDisplay(match, slot = 'team1', allMatches = {}) {
  const team = slot === 'team1' ? match?.team1 : match?.team2;
  if (team) {
    if (team.isBye) return 'Folga (Sem adversário)';
    return team.displayName || team.name || 'Dupla';
  }
  return getMatchSlotSourceLabel(match, slot, allMatches);
}

/**
 * Verifica se todas as partidas de todas as categorias sorteadas foram finalizadas.
 * Quando o último resultado é digitado, o torneio é considerado encerrado.
 */
export function checkIsTournamentCompleted(brackets, categories = []) {
  if (!brackets || typeof brackets !== 'object') return false;
  const bracketEntries = Object.entries(brackets);
  if (bracketEntries.length === 0) return false;

  let hasAnyDrawnCategory = false;
  let totalPlayableMatches = 0;
  let completedMatches = 0;

  for (const [catId, b] of bracketEntries) {
    if (!b || !b.matches || typeof b.matches !== 'object') continue;
    const matchValues = Object.values(b.matches);
    if (matchValues.length === 0) continue;

    hasAnyDrawnCategory = true;
    for (const m of matchValues) {
      // Ignora folgas (BYE)
      if (m.isBye || m.team1?.isBye || m.team2?.isBye || m.team1?.id?.startsWith('BYE') || m.team2?.id?.startsWith('BYE')) {
        continue;
      }
      totalPlayableMatches++;
      if (m.status === 'COMPLETED' && m.winnerId) {
        completedMatches++;
      }
    }
  }

  return hasAnyDrawnCategory && totalPlayableMatches > 0 && completedMatches === totalPlayableMatches;
}
