import React, { useMemo, useRef, useState } from 'react';
import { Move, RotateCcw, Undo2, X } from 'lucide-react';
import { formatDatePt, gameLabel, minutesToTime, planMove, timeToMinutes } from '../utils/scheduleEngine';

const keyOf = m => `${m.categoryId}/${m.id}`;
const position = m => ({ categoryId: m.categoryId, matchId: m.id, courtId: m.court.id, dayId: m.dayId, start: m.slotStartMins });
const canMove = m => Boolean(m.realMatchId) && m.status !== 'COMPLETED' && !m.assignedCourt;

// Uma linha por horário e uma célula por quadra, mais uma linha livre no fim do dia
function buildDays(daysResults, openCourts, allCourts) {
  return daysResults.map(({ day, scheduledMatches }) => {
    // Quadra fechada continua aparecendo no dia em que já teve jogo
    const courts = allCourts.filter(c => openCourts.includes(c) || scheduledMatches.some(m => m.court.id === c.id));
    const starts = [...new Set(scheduledMatches.map(m => m.slotStartMins))].sort((a, b) => a - b);
    const next = scheduledMatches.length ? Math.max(...scheduledMatches.map(m => m.slotEndMins)) : timeToMinutes(day.startTime);
    return {
      day,
      courts,
      rows: [...starts, next].map((start, i) => ({
        start,
        isNew: i === starts.length,
        cells: courts.map(court => ({
          court,
          isClosed: !openCourts.includes(court),
          matches: scheduledMatches.filter(m => m.slotStartMins === start && m.court.id === court.id),
        })),
      })),
    };
  });
}

function MiniCard({ match: m, isSelected, isDimmed }) {
  const isDone = m.status === 'COMPLETED';
  return (
    <span
      className={`block h-full px-2 py-1.5 rounded-lg border border-l-4 text-left leading-tight transition-opacity ${
        isSelected ? 'bg-amber-500/25 border-amber-400 ring-2 ring-amber-400'
          : m.courtClash ? 'bg-rose-950/60 border-rose-500'
          : m.assignedCourt && !isDone ? 'bg-emerald-950/70 border-emerald-500/60'
          : 'bg-slate-900 border-slate-700'
      } ${isDone ? 'opacity-50' : isDimmed ? 'opacity-35' : ''}`}
      style={{ borderLeftColor: m.category.color || '#F59E0B' }}
    >
      <span className="flex flex-wrap justify-between gap-x-1 text-[10px] text-slate-400">
        <span className="max-w-full truncate"><strong className="text-slate-200">#{m.matchNumber}</strong> {m.category.shortName || m.category.name}</span>
        <span className="max-w-full truncate">{isDone ? m.score || 'Fim' : m.assignedCourt ? 'Em jogo' : m.court.name}</span>
      </span>
      <span className="block truncate text-[11px] font-semibold text-white">{m.team1Name}</span>
      <span className="block truncate text-[11px] font-semibold text-white">{m.team2Name}</span>
      {m.courtClash && <span className="block text-[10px] font-bold text-rose-300">Coincide com {gameLabel(m.courtClash)}</span>}
    </span>
  );
}

/**
 * Programação em mini cards, por ordem de horário. Arraste um jogo (ou toque nele e depois no destino):
 * em cima de outro jogo os dois trocam de lugar; num espaço livre, só ele muda.
 */
export default function ScheduleBoard({ daysResults, matches, courts, allCourts, dayFilter, isHighlighted, onMove, onReset }) {
  const [selectedKey, setSelectedKey] = useState(null);
  const [message, setMessage] = useState(null);
  const [undo, setUndo] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [time, setTime] = useState('');
  const [overKey, setOverKey] = useState(null);
  const dragged = useRef(null);

  const days = useMemo(() => buildDays(daysResults, courts, allCourts), [daysResults, courts, allCourts]);
  const selected = matches.find(m => keyOf(m) === selectedKey && canMove(m)) || null;
  const canEdit = Boolean(onMove);
  const plan = (match, target) => (!courts.some(c => c.id === target.courtId) ? { problem: 'Essa quadra está fechada.' } : planMove(matches, daysResults.map(d => d.day.id), match, target));

  // Para onde o jogo escolhido pode ir
  const plans = useMemo(() => {
    const result = new Map();
    if (!selected) return result;
    for (const { day, rows } of days) for (const row of rows) for (const cell of row.cells) {
      result.set(`${day.id}/${row.start}/${cell.court.id}`, plan(selected, { dayId: day.id, start: row.start, courtId: cell.court.id }));
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, days]);

  const select = m => {
    setSelectedKey(m ? keyOf(m) : null);
    setTime(m ? minutesToTime(m.slotStartMins) : '');
    setMessage(null);
  };

  const save = async (changes, text, previous) => {
    setIsSaving(true);
    const saved = await onMove(changes);
    setIsSaving(false);
    if (!saved) return;
    setSelectedKey(null);
    setUndo(previous);
    setMessage({ text });
  };

  const moveTo = (match, target) => {
    if (isSaving) return;
    const { changes, problem, swapped } = plan(match, target);
    if (problem) { setMessage({ text: problem, isError: true }); return; }
    if (!changes.length) { select(null); return; }
    const court = courts.find(c => c.id === target.courtId);
    save(
      changes,
      swapped ? `Jogos ${gameLabel(match)} e ${gameLabel(swapped)} trocaram de lugar.` : `Jogo ${gameLabel(match)} foi para ${minutesToTime(target.start)}, ${court.name}.`,
      changes.map(c => position(matches.find(m => m.id === c.matchId && m.categoryId === c.categoryId))),
    );
  };

  const moveToTime = () => {
    if (!/^\d{2}:\d{2}$/.test(time)) return;
    moveTo(selected, { dayId: selected.dayId, courtId: selected.court.id, start: timeToMinutes(time) });
  };

  const clickCell = (target, match) => {
    if (!canEdit || isSaving) return;
    if (!selected) {
      if (match && canMove(match)) select(match);
      else if (match) setMessage({ isError: true, text: !match.realMatchId ? 'Esta categoria ainda não foi sorteada. Os jogos dela são estimativas.' : match.status === 'COMPLETED' ? `O jogo ${gameLabel(match)} já terminou.` : `O jogo ${gameLabel(match)} já foi chamado para a quadra.` });
      return;
    }
    if (match && keyOf(match) === selectedKey) { select(null); return; }
    moveTo(selected, target);
  };

  const status = message && <p role="status" className={`font-bold ${message.isError ? 'text-rose-300' : 'text-emerald-300'}`}>{message.text}</p>;
  const hasManual = matches.some(m => m.isMoved);

  return (
    <div className="no-print space-y-3">
      {canEdit && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 p-2.5 min-h-[3.5rem] rounded-xl bg-slate-950 border border-slate-800 text-xs">
          {selected ? (
            <>
              <strong className="text-amber-300">Jogo {gameLabel(selected)} escolhido.</strong>
              {status || <span className="text-slate-300">Toque em outro jogo para trocar ou num espaço livre.</span>}
              <label className="flex items-center gap-1.5 text-slate-300">
                ou horário
                <input type="time" value={time} onChange={e => setTime(e.target.value)} className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </label>
              <button type="button" onClick={moveToTime} disabled={isSaving} className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold disabled:opacity-50">Mudar horário</button>
              <button type="button" onClick={() => select(null)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-bold"><X className="w-3.5 h-3.5" /> Cancelar</button>
            </>
          ) : status || (
            <span className="flex items-center gap-1.5 text-slate-300"><Move className="w-3.5 h-3.5 text-amber-400" /> Arraste um jogo para outro horário ou quadra, ou toque nele para escolher o destino.</span>
          )}
          {undo && !selected && (
            <button type="button" disabled={isSaving} onClick={() => save(undo, 'Mudança desfeita.', null)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-bold"><Undo2 className="w-3.5 h-3.5" /> Desfazer</button>
          )}
          {hasManual && !selected && (
            <button
              type="button"
              disabled={isSaving}
              onClick={async () => {
                if (!window.confirm('Voltar todos os jogos movidos à mão para o horário e a quadra automáticos?')) return;
                setIsSaving(true);
                if (await onReset()) { setUndo(null); setMessage({ text: 'Programação automática de volta.' }); }
                setIsSaving(false);
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-bold ml-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Voltar ao automático
            </button>
          )}
        </div>
      )}

      {days.filter(d => dayFilter === 'ALL' || d.day.id === dayFilter).map(({ day, rows, courts: dayCourts }) => (
        <section key={day.id} className="space-y-2">
          <h4 className="text-sm font-bold text-white">{day.name}{day.date && <span className="text-amber-300"> • {formatDatePt(day.date)}</span>}</h4>
          <div className="gap-4" style={{ columnWidth: `${Math.max(280, 52 + dayCourts.length * 132)}px` }}>
            {rows.filter(r => !r.isNew || canEdit).map(row => (
              <div key={`${row.start}${row.isNew}`} className="flex gap-1.5 pb-1.5 break-inside-avoid">
                <span className={`w-11 flex-shrink-0 pt-1.5 text-xs font-mono font-bold ${row.isNew ? 'text-slate-500' : 'text-amber-400'}`}>{minutesToTime(row.start)}</span>
                <div className="flex-1 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${dayCourts.length}, minmax(0, 1fr))` }}>
                  {row.cells.map(({ court, isClosed, matches: inCell }) => {
                    const target = { dayId: day.id, start: row.start, courtId: court.id };
                    const key = `${day.id}/${row.start}/${court.id}`;
                    const problem = selected && plans.get(key)?.problem;
                    return (
                      <div
                        key={court.id}
                        className={`min-w-0 space-y-1 rounded-lg ${overKey === key && selected ? (problem ? 'ring-2 ring-rose-500' : 'ring-2 ring-emerald-400') : ''}`}
                        onDragOver={e => { if (dragged.current) { e.preventDefault(); if (overKey !== key) setOverKey(key); } }}
                        onDragLeave={() => setOverKey(k => (k === key ? null : k))}
                        onDrop={e => {
                          e.preventDefault();
                          const match = dragged.current;
                          if (match && !inCell.includes(match)) moveTo(match, target);
                        }}
                      >
                        {inCell.length > 0 ? inCell.map(m => (
                          <button
                            key={keyOf(m)}
                            type="button"
                            draggable={canEdit && !isSaving && canMove(m)}
                            onDragStart={e => { dragged.current = m; e.dataTransfer.setData('text/plain', keyOf(m)); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => select(m)); }}
                            onDragEnd={() => { dragged.current = null; setOverKey(null); setSelectedKey(null); }}
                            onClick={() => clickCell(target, m)}
                            aria-pressed={canEdit ? keyOf(m) === selectedKey : undefined}
                            title={`Jogo #${m.matchNumber} • ${m.category.name} • ${m.roundName}\n${m.timeFormatted} • ${m.court.name}\n${m.team1Name} x ${m.team2Name}${problem && m !== selected ? `\n${problem}` : ''}`}
                            className={`block w-full ${canEdit && canMove(m) ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
                          >
                            <MiniCard match={m} isSelected={m === selected} isDimmed={selected ? m !== selected && Boolean(problem) : !isHighlighted(m)} />
                          </button>
                        )) : isClosed ? (
                          <span className="flex items-center justify-center h-full min-h-[3.25rem] text-[10px] text-slate-600">fechada</span>
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() => clickCell(target, null)}
                            disabled={!selected}
                            title={problem || undefined}
                            aria-label={`${court.name}, ${minutesToTime(row.start)}, livre`}
                            className={`w-full h-full min-h-[3.25rem] rounded-lg border border-dashed text-[10px] ${selected && !problem ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10' : 'border-slate-800 text-slate-600'}`}
                          >
                            {court.name}
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
