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
  allCourts = activeCourts,
  courtChange = null,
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

  // Quadras mudaram durante o torneio: os jogos mantidos ocupam o lugar deles e os demais entram a partir da mudança
  const resumeAt = courtChange?.dayId === dayInfo.id ? courtChange.from : 0;
  const keptGames = orderedCategoryEntries
    .flatMap(e => e.matchesList.map(m => m.kept).filter(Boolean))
    .sort((a, b) => a.start - b.start);
  const readyAt = (courtIdx, earliest) => {
    let t = Math.max(free[courtIdx], earliest);
    for (const k of keptGames) {
      if (k.courtId === activeCourts[courtIdx]?.id && t < k.end && k.start < t + slot) t = k.end;
    }
    return t;
  };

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

      const minEligibleStart = Math.max(desiredCatStartMins, prevRoundEnd, teamsEarliestReady, sourcesEnd, resumeAt);

      // Find the allowed court that is ready earliest
      let bestCourt = allowed[0];
      let bestReadyTime = readyAt(bestCourt, minEligibleStart);

      for (let i = 1; i < allowed.length; i++) {
        const c = allowed[i];
        const readyTime = readyAt(c, minEligibleStart);
        if (readyTime < bestReadyTime) {
          bestReadyTime = readyTime;
          bestCourt = c;
        } else if (readyTime === bestReadyTime && free[c] < free[bestCourt]) {
          bestCourt = c;
        }
      }

      const { kept } = item;
      const s = kept ? kept.start : bestReadyTime;
      const end = kept ? kept.end : s + slot;
      const co = kept
        ? allCourts.find(c => c.id === kept.courtId) || { id: kept.courtId, name: item.assignedCourt || 'Quadra removida' }
        : activeCourts[bestCourt] || { id: `court-${bestCourt + 1}`, name: `Quadra ${bestCourt + 1}` };

      const matchObj = {
        ...item,
        dayId: dayInfo.id,
        dayName: dayInfo.name,
        dayDate: dayInfo.date,
        playDate: addDays(dayInfo.date, Math.floor(s / 1440)), // jogo que passa da meia-noite
        courtIndex: allCourts.findIndex(c => c.id === co.id),
        court: co,
        courtName: co.name || `Quadra ${bestCourt + 1}`,
        slotStartMins: s,
        slotEndMins: end,
        timeFormatted: minutesToTime(s),
        warmupTime: minutesToTime(s),
        gameStartTime: minutesToTime(s + Number(warmupDuration)),
        gameEndTime: minutesToTime(s + Number(warmupDuration) + Number(matchDuration)),
        slotEndTime: minutesToTime(end),
      };

      catMatches.push(matchObj);
      all.push(matchObj);
      if (!kept) free[bestCourt] = end;
      matchEndTimes[`${cat.id}/${item.id}`] = end;

      // Registra término da rodada e bloqueio das duplas
      const currentRoundKey = `${item.bracket || 'W'}-R${roundNum}`;
      categoryRoundEndTimes[cat.id][currentRoundKey] = Math.max(categoryRoundEndTimes[cat.id][currentRoundKey] || 0, end);
      if (t1Id && !String(t1Id).startsWith('BYE')) teamBusyUntil[t1Id] = end;
      if (t2Id && !String(t2Id).startsWith('BYE')) teamBusyUntil[t2Id] = end;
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

export const hasStarted = m => Boolean(m.realMatchId) && (m.status === 'COMPLETED' || Boolean(m.assignedCourt));

// Quadras cadastradas e, entre elas, as que estão disponíveis para os jogos
export function getCourts(eventInfo) {
  const allCourts = eventInfo?.courts?.length > 0 ? eventInfo.courts : DEFAULT_COURTS;
  const selected = allCourts.filter(c => eventInfo?.scheduleConfig?.selectedCourtIds?.includes(c.id));
  return { allCourts, activeCourts: selected.length > 0 ? selected : allCourts };
}

/**
 * Quadras abertas ou fechadas com o torneio em andamento. Ficam onde estão os jogos encerrados, os já chamados
 * e os marcados para antes do horário da mudança (se a quadra deles continua); o resto é recalculado.
 */
export function buildCourtChange({ scheduledMatches, dayIds, brackets, dayId, from, activeCourts }) {
  const when = (day, start) => dayIds.indexOf(day) * 100000 + start;
  const kept = {};
  const inOrder = scheduledMatches.filter(m => m.realMatchId).sort((a, b) => when(a.dayId, a.slotStartMins) - when(b.dayId, b.slotStartMins));
  for (const m of inOrder) {
    const games = kept[m.categoryId]?.games;
    const staysBefore = when(m.dayId, m.slotStartMins) < when(dayId, from)
      && activeCourts.some(c => c.id === m.court.id)
      && m.dependsOn.every(id => games?.[id]);
    if (!hasStarted(m) && !staysBefore) continue;
    // drawnAt: um novo sorteio da categoria não herda os lugares dos jogos antigos
    kept[m.categoryId] ??= { drawnAt: brackets[m.categoryId]?.createdAt || null, games: {} };
    kept[m.categoryId].games[m.id] = { dayId: m.dayId, start: m.slotStartMins, end: m.slotEndMins, courtId: m.court.id };
  }
  return { dayId, from, kept };
}

// Deixa de valer quando todas as categorias que já tinham jogado foram sorteadas de novo
export function validCourtChange(courtChange, brackets) {
  const isValid = Object.entries(courtChange?.kept || {}).some(([id, k]) => brackets[id] && (brackets[id].createdAt || null) === k.drawnAt);
  return isValid ? courtChange : null;
}

// O número se repete entre categorias, então o nome do jogo leva a categoria junto
export const gameLabel = m => `#${m.matchNumber} (${m.category.shortName || m.category.name})`;

/**
 * O que muda ao levar um jogo para outro dia, horário e quadra. Sobre outro jogo, os dois trocam de lugar.
 * Devolve { changes, swapped } ou { problem } quando a mudança não é possível.
 */
export function planMove(matches, dayIds, match, target) {
  const slot = match.slotEndMins - match.slotStartMins;
  if (!Number.isInteger(target.start) || target.start < 0) return { problem: 'Horário inválido.' };
  if (match.dayId === target.dayId && match.slotStartMins === target.start && match.court.id === target.courtId) return { changes: [] };

  const overlaps = (a, b) => a.dayId === b.dayId && a.courtId === b.courtId && a.start < b.end && b.start < a.end;
  const placeOf = m => ({ dayId: m.dayId, courtId: m.court.id, start: m.slotStartMins, end: m.slotEndMins });
  const destination = { ...target, end: target.start + slot };
  const occupants = matches.filter(m => m !== match && overlaps(placeOf(m), destination));
  if (occupants.length > 1) return { problem: 'Esse espaço encosta em mais de um jogo. Escolha outro horário.' };
  const [swapped] = occupants;
  if (swapped && !swapped.realMatchId) return { problem: `Esse espaço está reservado para ${swapped.category.name}, que ainda não foi sorteada.` };
  if (swapped?.status === 'COMPLETED') return { problem: `O jogo ${gameLabel(swapped)}, que está nesse lugar, já terminou.` };
  if (swapped?.assignedCourt) return { problem: `O jogo ${gameLabel(swapped)}, que está nesse lugar, já foi chamado para a quadra.` };

  // Ao trocar, o jogo assume o horário exato do outro
  const moved = new Map([[match, swapped ? placeOf(swapped) : destination]]);
  if (swapped) moved.set(swapped, placeOf(match));
  const after = m => moved.get(m) || placeOf(m);
  const when = (place, key) => dayIds.indexOf(place.dayId) * 100000 + place[key];

  for (const m of moved.keys()) {
    const clash = matches.find(x => x !== m && overlaps(after(x), after(m)));
    if (clash) return { problem: `A quadra já tem o jogo ${clash.realMatchId ? gameLabel(clash) : `de ${clash.category.name}`} nesse horário.` };
    for (const other of matches) {
      if (other.categoryId !== m.categoryId || !other.realMatchId) continue;
      const [first, second] = m.dependsOn.includes(other.id) ? [other, m] : other.dependsOn.includes(m.id) ? [m, other] : [];
      if (first && when(after(first), 'end') > when(after(second), 'start')) {
        return { problem: `O jogo #${second.matchNumber} precisa começar depois do jogo #${first.matchNumber}, que define quem joga.` };
      }
    }
  }
  return {
    swapped,
    changes: [...moved].map(([m, p]) => ({ categoryId: m.categoryId, matchId: m.id, dayId: p.dayId, start: p.start, courtId: p.courtId })),
  };
}

// Jogos que a organização mudou de dia, horário ou quadra: valem no lugar do cálculo automático, sem empurrar os outros
function applyManualMoves(daysResults, activeCourts, allCourts) {
  const all = daysResults.flatMap(d => d.scheduledMatches);
  if (!all.some(m => m.plannedCourtId || m.plannedDayId)) return;
  for (const m of all) {
    // Jogo que já começou continua na quadra dele, mesmo que ela tenha sido fechada depois
    const court = (hasStarted(m) ? allCourts : activeCourts).find(c => c.id === m.plannedCourtId);
    if (court) {
      const courtIndex = allCourts.indexOf(court);
      Object.assign(m, { court, courtIndex, courtName: court.name || `Quadra ${courtIndex + 1}`, isMoved: true });
    }
    const day = daysResults.find(d => d.day.id === m.plannedDayId)?.day;
    if (day && Number.isInteger(m.plannedStart)) {
      const shift = m.plannedStart - m.slotStartMins;
      const shifted = t => minutesToTime(timeToMinutes(t) + shift + 1440);
      Object.assign(m, {
        isMoved: true,
        dayId: day.id, dayName: day.name, dayDate: day.date,
        playDate: addDays(day.date, Math.floor(m.plannedStart / 1440)),
        slotStartMins: m.plannedStart,
        slotEndMins: m.slotEndMins + shift,
        timeFormatted: minutesToTime(m.plannedStart),
        warmupTime: minutesToTime(m.plannedStart),
        gameStartTime: shifted(m.gameStartTime),
        gameEndTime: shifted(m.gameEndTime),
        slotEndTime: minutesToTime(m.slotEndMins + shift),
      });
    }
  }

  let order = 1;
  for (const result of daysResults) {
    const list = all.filter(m => m.dayId === result.day.id)
      .sort((a, b) => a.slotStartMins - b.slotStartMins || a.courtIndex - b.courtIndex);
    for (const m of list) {
      m.matchOrder = order++;
      // Só uma mudança feita à mão pode juntar dois jogos na mesma quadra e horário
      m.courtClash = m.status === 'COMPLETED' ? null : findCourtOccupants(list, m, m.court.id)[0] || null;
    }
    const span = ms => [Math.min(...ms.map(m => m.slotStartMins)), Math.max(...ms.map(m => m.slotEndMins))];
    result.scheduledMatches = list;
    result.dayStats = { ...result.dayStats, totalMatches: list.length };
    if (list.length) {
      const [from, to] = span(list);
      Object.assign(result.dayStats, { dayStartTime: minutesToTime(from), dayEndTime: minutesToTime(to), dayDurationHours: ((to - from) / 60).toFixed(1) });
    }
    const played = [...new Map(list.map(m => [m.categoryId, m.category])).values()];
    const known = new Map(result.categorySummaries.map(s => [s.category.id, s]));
    result.categorySummaries = [
      ...result.categorySummaries.map(s => s.category),
      ...played.filter(c => !known.has(c.id)),
    ].map(category => {
      const ms = list.filter(m => m.categoryId === category.id);
      const summary = { delayed: false, delayMinutes: 0, ...known.get(category.id), category, dayId: result.day.id, dayName: result.day.name, dayDate: result.day.date, matchesCount: ms.length };
      if (!ms.length) return summary;
      const [from, to] = span(ms);
      return { ...summary, startTimeFormatted: minutesToTime(from), endTimeFormatted: minutesToTime(to), durationMins: to - from, durationHours: ((to - from) / 60).toFixed(1) };
    });
  }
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
  });

  applyManualMoves(daysResults, sharedParams.activeCourts, sharedParams.allCourts || sharedParams.activeCourts);
  for (const d of daysResults) {
    allScheduledMatches.push(...d.scheduledMatches);
    allCategorySummaries.push(...d.categorySummaries);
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

// Lugar já definido do jogo: mudado à mão ou mantido de antes de uma mudança de quadras
function placement(m, day, keptCategory, drawnAt, resetMoves) {
  const moved = !resetMoves && { plannedCourtId: m.plannedCourtId, plannedDayId: m.plannedDayId, plannedStart: m.plannedStart };
  const kept = keptCategory && keptCategory.drawnAt === (drawnAt || null) ? keptCategory.games[m.id] : null;
  const isElsewhere = kept && kept.dayId !== day.id;
  return {
    kept: isElsewhere ? null : kept || null,
    plannedCourtId: moved.plannedCourtId || (isElsewhere ? kept.courtId : null),
    plannedDayId: moved.plannedDayId || (isElsewhere ? kept.dayId : null),
    plannedStart: moved.plannedStart ?? (isElsewhere ? kept.start : null),
  };
}

export function getCategoryMatches(cat, day, brackets, teams, courtChange = null) {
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
          ...placement(m, day, courtChange?.kept?.[cat.id], bracket.createdAt, courtChange?.resetMoves),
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
  const { allCourts, activeCourts } = getCourts(eventInfo);
  const courtChange = validCourtChange(savedConfig.courtChange, brackets);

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
    allCourts,
    courtChange,
  };

  const scheduleResult = buildMultiDaySchedule({
    days,
    categories,
    categoryCourtsConfig,
    sharedParams,
    getMatchesForCategory: (cat, day) => getCategoryMatches(cat, day, brackets, teams, courtChange),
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
