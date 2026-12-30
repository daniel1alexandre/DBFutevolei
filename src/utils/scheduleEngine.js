/**
 * Tournament Scheduling Engine
 * Multi-day scheduling, chronological slot calculation, and round progression ordering.
 */
import { DEFAULT_COURTS } from '../types/tournament.js';
import { groupAthletes } from './athletes.js';
import { getMatchSlotSourceLabel } from './doubleEliminationEngine.js';

export function timeToMinutes(t) {
  if (!t || typeof t !== 'string') return 480; // default 08:00
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(v) {
  const newH = Math.floor(v / 60) % 24;
  const newM = Math.floor(v % 60);
  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
}

const addDays = (date, n) => {
  if (!n || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return date;
  return new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
};

export function formatDatePt(dateStr) {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [y, m, d] = parts.map(Number);
    const dateObj = new Date(y, m - 1, d);
    const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const wd = weekdays[dateObj.getDay()];
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y} (${wd})`;
  } catch (e) {
    return dateStr;
  }
}

/**
 * Priority order for Double Elimination tournament rounds:
 * WR1 (10) -> LR1 (15) -> WR2 (20) -> LR2 (25) -> ... -> Grand Final (999)
 */
export function getRoundPriority(bracketType, roundNumber) {
  const type = String(bracketType || '').toUpperCase();
  const r = Number(roundNumber) || 1;
  if (type === 'WINNERS') {
    return r * 10;
  }
  if (type === 'LOSERS') {
    return r * 10 + 5;
  }
  if (type === 'GRAND_FINAL') {
    return 999;
  }
  return 50;
}

// ─── Core Scheduling Engine for a Single Day ────────────────────────────────
export function buildDaySchedule({
  dayInfo,
  orderedCategoryEntries,
  startTime,
  matchDuration,
  warmupDuration,
  courtSwitchDuration,
  activeCourts,
  categoryCourtsConfig = {},
  startMatchCounter = 1,
}) {
  const slot = Number(matchDuration) + Number(warmupDuration) + Number(courtSwitchDuration);
  const dayStartMins = timeToMinutes(dayInfo.startTime || startTime || '08:00');
  const n = Math.max(activeCourts.length, 1);
  const free = new Array(n).fill(dayStartMins);
  const all = [];
  const sums = [];
  let counter = startMatchCounter;

  // Sort category entries by their configured start time for this day
  const sortedCategoryEntries = [...orderedCategoryEntries].sort((a, b) => {
    const tA = timeToMinutes(dayInfo.categoryStartTimes?.[a.category.id] || dayInfo.startTime || startTime || '08:00');
    const tB = timeToMinutes(dayInfo.categoryStartTimes?.[b.category.id] || dayInfo.startTime || startTime || '08:00');
    return tA - tB;
  });

  // Track when each category round finishes, and when each team is free
  const categoryRoundEndTimes = {};
  const teamBusyUntil = {};
  const matchEndTimes = {};

  sortedCategoryEntries.forEach(({ category: cat, matchesList }) => {
    const desiredCatStartTime = dayInfo.categoryStartTimes?.[cat.id] || dayInfo.startTime || startTime || '08:00';
    const desiredCatStartMins = timeToMinutes(desiredCatStartTime);

    if (!categoryRoundEndTimes[cat.id]) {
      categoryRoundEndTimes[cat.id] = {};
    }

    const cc = categoryCourtsConfig[cat.id];
    let allowed = (!cc || cc === 'ALL')
      ? activeCourts.map((_, i) => i)
      : activeCourts.map((c, i) => (Array.isArray(cc) && cc.includes(c.id) ? i : -1)).filter(i => i !== -1);
    if (!allowed.length) allowed = activeCourts.map((_, i) => i);

    const catMatches = [];

    matchesList.forEach(item => {
      // 1. Dependência de rodada: se for rodada > 1 na mesma chave, não inicia antes da rodada anterior
      const roundNum = Number(item.round) || 1;
      const prevRoundKey = `${item.bracket || 'W'}-R${roundNum - 1}`;
      const prevRoundEnd = categoryRoundEndTimes[cat.id][prevRoundKey] || 0;

      // 2. Disponibilidade das duplas: nenhuma dupla joga em duas quadras simultaneamente
      // (em jogo sorteado, vaga em aberto não é dupla: "Venc. Jogo #1" não ocupa quadra)
      const t1Id = item.team1?.id || (item.realMatchId ? null : item.team1Name);
      const t2Id = item.team2?.id || (item.realMatchId ? null : item.team2Name);
      const t1Ready = t1Id && !String(t1Id).startsWith('BYE') ? (teamBusyUntil[t1Id] || 0) : 0;
      const t2Ready = t2Id && !String(t2Id).startsWith('BYE') ? (teamBusyUntil[t2Id] || 0) : 0;
      const teamsEarliestReady = Math.max(t1Ready, t2Ready);

      // 3. Só começa depois dos jogos que definem as duas duplas (vencedor ou perdedor)
      const sourcesEnd = Math.max(0, ...(item.dependsOn || []).map(id => matchEndTimes[`${cat.id}/${id}`] || 0));

      const minEligibleStart = Math.max(desiredCatStartMins, prevRoundEnd, teamsEarliestReady, sourcesEnd);

      // Find the allowed court that is ready earliest
      let bestCourt = allowed[0];
      let bestReadyTime = Math.max(free[bestCourt], minEligibleStart);

      for (let i = 1; i < allowed.length; i++) {
        const c = allowed[i];
        const readyTime = Math.max(free[c], minEligibleStart);
        if (readyTime < bestReadyTime) {
          bestReadyTime = readyTime;
          bestCourt = c;
        } else if (readyTime === bestReadyTime && free[c] < free[bestCourt]) {
          bestCourt = c;
        }
      }

      const s = bestReadyTime;
      // Quadra trocada à mão: vale no lugar da calculada, sem mexer no horário
      const planned = activeCourts.findIndex(c => c.id === item.plannedCourtId);
      const shownCourt = planned === -1 ? bestCourt : planned;
      const co = activeCourts[shownCourt] || { id: `court-${bestCourt + 1}`, name: `Quadra ${bestCourt + 1}` };

      const matchObj = {
        ...item,
        dayId: dayInfo.id,
        dayName: dayInfo.name,
        dayDate: dayInfo.date,
        playDate: addDays(dayInfo.date, Math.floor(s / 1440)), // jogo que passa da meia-noite
        courtIndex: shownCourt,
        court: co,
        courtName: co.name || `Quadra ${shownCourt + 1}`,
        slotStartMins: s,
        slotEndMins: s + slot,
        timeFormatted: minutesToTime(s),
        warmupTime: minutesToTime(s),
        gameStartTime: minutesToTime(s + Number(warmupDuration)),
        gameEndTime: minutesToTime(s + Number(warmupDuration) + Number(matchDuration)),
        slotEndTime: minutesToTime(s + slot),
      };

      catMatches.push(matchObj);
      all.push(matchObj);
      free[bestCourt] = s + slot;
      matchEndTimes[`${cat.id}/${item.id}`] = s + slot;

      // Registra término da rodada e bloqueio das duplas
      const currentRoundKey = `${item.bracket || 'W'}-R${roundNum}`;
      categoryRoundEndTimes[cat.id][currentRoundKey] = Math.max(categoryRoundEndTimes[cat.id][currentRoundKey] || 0, s + slot);
      if (t1Id && !String(t1Id).startsWith('BYE')) teamBusyUntil[t1Id] = s + slot;
      if (t2Id && !String(t2Id).startsWith('BYE')) teamBusyUntil[t2Id] = s + slot;
    });

    const catActualStart = catMatches.length > 0
      ? Math.min(...catMatches.map(m => m.slotStartMins))
      : desiredCatStartMins;
    const catActualEnd = catMatches.length > 0
      ? Math.max(...catMatches.map(m => m.slotEndMins))
      : desiredCatStartMins;
    const dm = catActualEnd - catActualStart;

    sums.push({
      category: cat,
      dayId: dayInfo.id,
      dayName: dayInfo.name,
      dayDate: dayInfo.date,
      matchesCount: matchesList.length,
      configuredStartTime: desiredCatStartTime,
      startTimeFormatted: minutesToTime(catActualStart),
      endTimeFormatted: minutesToTime(catActualEnd),
      durationHours: (dm / 60).toFixed(1),
      durationMins: dm,
      delayed: catMatches.length > 0 && catActualStart > desiredCatStartMins,
      delayMinutes: catMatches.length > 0 ? Math.max(0, catActualStart - desiredCatStartMins) : 0,
    });
  });

  // Sort matches chronologically across all categories on this day
  all.sort((a, b) => {
    if (a.slotStartMins !== b.slotStartMins) {
      return a.slotStartMins - b.slotStartMins;
    }
    return a.courtIndex - b.courtIndex;
  });

  all.forEach(m => {
    m.matchOrder = counter++;
  });

  const dayActualStart = all.length > 0 ? Math.min(...all.map(m => m.slotStartMins)) : dayStartMins;
  const dayActualEnd = all.length > 0 ? Math.max(...all.map(m => m.slotEndMins)) : dayStartMins;
  const dayDurationMins = dayActualEnd - dayActualStart;

  return {
    scheduledMatches: all,
    categorySummaries: sums,
    dayStats: {
      totalMatches: all.length,
      dayStartTime: minutesToTime(dayActualStart),
      dayEndTime: minutesToTime(dayActualEnd),
      dayDurationHours: (dayDurationMins / 60).toFixed(1),
      courtsUsed: n,
      totalSlotMinutes: slot,
    },
    nextMatchCounter: counter,
  };
}

// Jogos em aberto marcados para esta quadra no mesmo horário deste jogo
export function findCourtOccupants(matches, match, courtId) {
  return matches.filter(m => m !== match && !(m.id === match.id && m.categoryId === match.categoryId)
    && m.dayId === match.dayId && m.court.id === courtId && m.status !== 'COMPLETED'
    && m.slotStartMins < match.slotEndMins && match.slotStartMins < m.slotEndMins);
}

// ─── Multi-Day Scheduling Builder ───────────────────────────────────────────
export function buildMultiDaySchedule({
  days,
  categories,
  categoryCourtsConfig,
  sharedParams,
  getMatchesForCategory,
}) {
  let globalCounter = 1;
  const daysResults = [];
  const allScheduledMatches = [];
  const allCategorySummaries = [];

  days.forEach(day => {
    const dayCategories = (day.categoryIds || [])
      .map(id => categories.find(c => c.id === id))
      .filter(Boolean);

    const orderedEntries = dayCategories.map(cat => ({
      category: cat,
      matchesList: getMatchesForCategory(cat, day),
    }));

    const dayRes = buildDaySchedule({
      ...sharedParams,
      dayInfo: day,
      startTime: day.startTime || sharedParams.startTime || '08:00',
      orderedCategoryEntries: orderedEntries,
      categoryCourtsConfig,
      startMatchCounter: globalCounter,
    });

    globalCounter = dayRes.nextMatchCounter;
    daysResults.push({
      day,
      dayCategories,
      ...dayRes,
    });
    allScheduledMatches.push(...dayRes.scheduledMatches);
    allCategorySummaries.push(...dayRes.categorySummaries);
  });

  // Só uma troca de quadra feita à mão pode juntar dois jogos na mesma quadra e horário
  if (allScheduledMatches.some(m => m.plannedCourtId)) {
    for (const m of allScheduledMatches) {
      m.courtClash = m.status === 'COMPLETED' ? null : findCourtOccupants(allScheduledMatches, m, m.court.id)[0] || null;
    }
  }

  const totalSlot = Number(sharedParams.matchDuration) + Number(sharedParams.warmupDuration) + Number(sharedParams.courtSwitchDuration);

  return {
    daysResults,
    scheduledMatches: allScheduledMatches,
    categorySummaries: allCategorySummaries,
    overallStats: {
      totalMatches: allScheduledMatches.length,
      totalDays: days.length,
      courtsUsed: sharedParams.activeCourts.length,
      totalSlotMinutes: totalSlot,
      tournamentStartTime: daysResults[0]?.dayStats?.dayStartTime || days[0]?.startTime || '08:00',
      tournamentEndTime: daysResults[daysResults.length - 1]?.dayStats?.dayEndTime || '18:00',
    },
  };
}

// Jogo com folga de um dos lados não é disputado, mesmo antes de o outro lado estar definido
const isWalkover = m => Boolean(m.isBye || m.team1?.isBye || m.team2?.isBye);

// Jogos que precisam terminar antes deste. Folgas não são jogadas, então valem os jogos que vêm antes delas.
function playedSources(match, matches) {
  // Na repescagem montada pelos resultados valem sempre todos os jogos que podem definir a rodada:
  // assim o horário marcado no sorteio não muda quando os adversários são conhecidos.
  const sources = match.waitsFor
    ? match.waitsFor.map(id => matches[id])
    : Object.values(matches).filter(m => m.nextWinnerMatchId === match.id || m.nextLoserMatchId === match.id);
  return sources
    .flatMap(m => (isWalkover(m) ? playedSources(m, matches) : [m.id]));
}

export function getCategoryMatches(cat, day, brackets, teams) {
  const bracket = brackets[cat.id];
  const hasRealBracket = bracket && bracket.matches && Object.keys(bracket.matches).length > 0;
  const matchesList = [];

  if (hasRealBracket) {
    Object.values(bracket.matches)
      .filter(m => !isWalkover(m))
      .sort((a, b) => {
        const prioA = getRoundPriority(a.bracket || a.type, a.round);
        const prioB = getRoundPriority(b.bracket || b.type, b.round);
        if (prioA !== prioB) {
          return prioA - prioB;
        }
        return (a.matchNumber || 0) - (b.matchNumber || 0);
      })
      .forEach(m => {
        const t1 = m.team1?.displayName || (m.team1?.isBye ? 'Folga' : getMatchSlotSourceLabel(m, 'team1', bracket.matches));
        const t2 = m.team2?.displayName || (m.team2?.isBye ? 'Folga' : getMatchSlotSourceLabel(m, 'team2', bracket.matches));
        const bType = m.bracket || m.type;
        const roundName = bType === 'GRAND_FINAL'
          ? 'Grande Final'
          : `${bType === 'WINNERS' ? 'Chave Principal' : 'Repescagem'} - Rodada ${m.round || 1}`;
        const matchScore = (m.score1 !== null && m.score1 !== undefined && m.score2 !== null && m.score2 !== undefined)
          ? `${m.score1} x ${m.score2}`
          : (m.score ? `${m.score.team1 || 0} x ${m.score.team2 || 0}` : null);
        matchesList.push({
          id: m.id,
          realMatchId: m.id,
          category: cat,
          categoryId: cat.id,
          roundName: m.roundName || roundName,
          team1Name: t1,
          team2Name: t2,
          status: m.status || 'PENDING',
          score: matchScore,
          bracket: bType,
          round: m.round,
          assignedCourt: m.court,
          plannedCourtId: m.plannedCourtId || null,
          team1: m.team1,
          team2: m.team2,
          matchNumber: m.matchNumber,
          dependsOn: playedSources(m, bracket.matches),
        });
      });
  } else {
    const catTeams = teams.filter(t => t.categoryId === cat.id);
    const nTeams = catTeams.length;
    if (nTeams >= 2) {
      const total = Math.max(1, (2 * nTeams) - 2);
      for (let i = 1; i <= total; i++) {
        let phase = 'Fase Classificatória';
        if (i === total) phase = 'Grande Final';
        else if (i >= total - 2) phase = 'Semifinal / Repescagem';
        else if (i <= Math.ceil(total / 2)) phase = 'Rodada Inicial';
        matchesList.push({
          id: `sim-${day.id}-${cat.id}-${i}`,
          realMatchId: null,
          category: cat,
          categoryId: cat.id,
          roundName: `${phase} (Jogo ${i})`,
          team1Name: catTeams[(i * 2 - 2) % (catTeams.length || 1)]?.displayName || `Dupla ${i * 2 - 1}`,
          team2Name: catTeams[(i * 2 - 1) % (catTeams.length || 1)]?.displayName || `Dupla ${i * 2}`,
          status: 'ESTIMATED',
          score: null,
          matchNumber: i,
        });
      }
    }
  }
  return matchesList;
}

// Categoria que não foi colocada em nenhum dia entra no Dia 1
export function assignAllCategories(days, categories) {
  const assigned = new Set(days.flatMap(d => d.categoryIds || []));
  const missing = categories.filter(c => !assigned.has(c.id)).map(c => c.id);
  return missing.length === 0 ? days : days.map((d, i) => (i === 0 ? { ...d, categoryIds: [...(d.categoryIds || []), ...missing] } : d));
}

/**
 * Computes full official schedule using tournament eventInfo, brackets and categories
 */
export function computeOfficialTournamentSchedule({
  eventInfo = {},
  categories = [],
  brackets = {},
  teams = []
}) {
  const savedConfig = eventInfo?.scheduleConfig || {};
  const allCourts = Array.isArray(eventInfo?.courts) && eventInfo.courts.length > 0
    ? eventInfo.courts
    : DEFAULT_COURTS;
  const selectedCourts = allCourts.filter(c => savedConfig.selectedCourtIds?.includes(c.id));
  const activeCourts = selectedCourts.length > 0 ? selectedCourts : allCourts;

  const matchDuration = Number(savedConfig.matchDuration) || 25;
  const warmupDuration = Number(savedConfig.warmupDuration ?? 5);
  const courtSwitchDuration = Number(savedConfig.courtSwitchDuration ?? 3);
  const categoryCourtsConfig = savedConfig.categoryCourtsConfig || {};

  // Build days
  let days = Array.isArray(savedConfig.days) && savedConfig.days.length > 0
    ? savedConfig.days
    : [
        {
          id: 'day-1',
          name: 'Dia 1',
          date: eventInfo?.date || new Date().toISOString().slice(0, 10),
          startTime: savedConfig.startTime || '08:00',
          categoryIds: categories.map(c => c.id),
          categoryStartTimes: {},
        }
      ];

  days = assignAllCategories(days, categories);

  const sharedParams = {
    startTime: savedConfig.startTime || '08:00',
    matchDuration,
    warmupDuration,
    courtSwitchDuration,
    activeCourts,
  };

  const scheduleResult = buildMultiDaySchedule({
    days,
    categories,
    categoryCourtsConfig,
    sharedParams,
    getMatchesForCategory: (cat, day) => getCategoryMatches(cat, day, brackets, teams),
  });

  const matchesById = {};
  scheduleResult.scheduledMatches.forEach(m => {
    matchesById[`${m.categoryId}/${m.id}`] = m;
  });

  return {
    days,
    scheduleResult,
    scheduledMatches: scheduleResult.scheduledMatches,
    matchesById,
    activeCourts,
  };
}

/**
 * Atletas inscritos em mais de uma categoria com jogos no mesmo horário.
 * confirmed: as duas duplas já estão definidas nos dois jogos.
 * possible: só acontece dependendo de quem vencer os próximos jogos.
 */
export function findAthleteConflicts(scheduledMatches, teams) {
  const matches = scheduledMatches.filter(m => m.realMatchId);
  const byId = new Map(matches.map(m => [`${m.categoryId}/${m.id}`, m]));
  const reachable = new Map(); // jogo -> duplas que ainda podem chegar nele
  const teamsOf = m => {
    if (reachable.has(m)) return reachable.get(m);
    const known = [m.team1, m.team2].filter(Boolean).map(t => t.id);
    const ids = new Set(known);
    if (known.length < 2) {
      for (const dep of m.dependsOn) {
        const source = byId.get(`${m.categoryId}/${dep}`);
        if (source) teamsOf(source).forEach(id => ids.add(id));
      }
    }
    reachable.set(m, ids);
    return ids;
  };
  const isKnown = (m, teamId) => m.team1?.id === teamId || m.team2?.id === teamId;
  const open = matches.filter(m => m.status !== 'COMPLETED');
  const confirmed = [], possible = [];

  for (const athlete of groupAthletes(teams)) {
    const enrolled = athlete.entries.map(e => e.team);
    if (new Set(enrolled.map(t => t.categoryId)).size < 2) continue;
    const games = enrolled.flatMap(t => open
      .filter(m => m.categoryId === t.categoryId && teamsOf(m).has(t.id))
      .map(match => ({ match, known: isKnown(match, t.id) })));
    const categoriesAtRisk = new Set();
    let hasConfirmed = false;
    games.forEach((a, i) => games.slice(i + 1).forEach(b => {
      const [x, y] = [a.match, b.match];
      if (x.categoryId === y.categoryId || x.dayId !== y.dayId) return;
      if (x.slotStartMins >= y.slotEndMins || y.slotStartMins >= x.slotEndMins) return;
      if (a.known && b.known) {
        hasConfirmed = true;
        confirmed.push({ athlete: athlete.name, matches: [x, y].sort((p, q) => p.slotStartMins - q.slotStartMins) });
      } else {
        categoriesAtRisk.add(x.category.name).add(y.category.name);
      }
    }));
    if (categoriesAtRisk.size && !hasConfirmed) possible.push({ athlete: athlete.name, categories: [...categoriesAtRisk] });
  }
  confirmed.sort((a, b) => a.matches[0].matchOrder - b.matches[0].matchOrder);
  return { confirmed, possible };
}
