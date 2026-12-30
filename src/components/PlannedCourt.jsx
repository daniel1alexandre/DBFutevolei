import React from 'react';
import { findCourtOccupants } from '../utils/scheduleEngine';

/**
 * Quadra marcada de um jogo. Trocar a quadra não muda o horário; se ela já estiver
 * marcada para outro jogo naquele horário, os dois trocam de quadra.
 * onChange recebe [{ categoryId, matchId, courtId }].
 */
export default function PlannedCourt({ match, matches, courts, onChange }) {
  const isOpen = match.realMatchId && match.status !== 'COMPLETED' && !match.assignedCourt;
  if (!onChange || !isOpen || courts.length < 2) return <span>{match.assignedCourt || match.courtName}</span>;

  const change = courtId => {
    const court = courts.find(c => c.id === courtId);
    const occupants = findCourtOccupants(matches, match, courtId);
    if (occupants.length > 0) {
      const list = occupants.map(m => `Jogo #${m.matchNumber} (${m.category.name}), às ${m.timeFormatted}`).join('\n');
      if (!window.confirm(`A ${court.name} já está marcada nesse horário para:\n${list}\n\nTrocar? O Jogo #${match.matchNumber} vai para a ${court.name}, e o outro vai para a ${match.courtName}.`)) return;
    }
    onChange([
      { categoryId: match.categoryId, matchId: match.id, courtId },
      ...occupants.map(m => ({ categoryId: m.categoryId, matchId: m.id, courtId: match.court.id })),
    ]);
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <select
        value={match.court.id}
        onChange={e => change(e.target.value)}
        aria-label={`Quadra marcada do Jogo #${match.matchNumber}`}
        title="Mudar a quadra marcada (o horário não muda)"
        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer focus:outline-none focus:border-amber-500"
      >
        {courts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {match.courtClash && (
        <span className="text-[11px] font-bold text-rose-300">Mesma quadra e horário do Jogo #{match.courtClash.matchNumber} ({match.courtClash.category.name})</span>
      )}
    </span>
  );
}
