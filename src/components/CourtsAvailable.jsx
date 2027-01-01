import React from 'react';
import { Minus, Plus, Save } from 'lucide-react';

export const MAX_COURTS = 20;

// Quantidade de quadras disponíveis, quais são e, com o torneio em andamento, a partir de quando a mudança vale
export default function CourtsAvailable({ courts, selectedIds, onCount, onToggle, isReadOnly, change, onFrom, onSave }) {
  const count = selectedIds.length;
  const stepClass = 'w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer';

  return (
    <div className="pt-3 border-t border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span id="courts-count-label" className="text-slate-300 font-semibold">Quadras disponíveis</span>
        <div className="flex items-center gap-2" role="group" aria-labelledby="courts-count-label">
          <button type="button" aria-label="Diminuir quadras" disabled={isReadOnly || count <= 1} onClick={() => onCount(count - 1)} className={stepClass}><Minus className="w-4 h-4" /></button>
          <output className="w-9 text-center text-2xl font-black font-display text-amber-400">{count}</output>
          <button type="button" aria-label="Aumentar quadras" disabled={isReadOnly || count >= MAX_COURTS} onClick={() => onCount(count + 1)} className={stepClass}><Plus className="w-4 h-4" /></button>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-slate-400">Desmarque a quadra que não pode ser usada:</p>
        {courts.map(c => {
          const isOn = selectedIds.includes(c.id);
          return (
            <label
              key={c.id}
              className={`flex items-center justify-between p-2 rounded-xl border cursor-pointer transition-all ${
                isOn ? 'bg-amber-500/10 border-amber-500/40 text-amber-200' : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              <span className="font-semibold text-xs">{c.name}{!isOn && ' (fechada)'}</span>
              <input
                type="checkbox"
                checked={isOn}
                onChange={() => onToggle(c.id)}
                disabled={isReadOnly || (isOn && count <= 1)}
                className="accent-amber-500 w-4 h-4 rounded cursor-pointer"
              />
            </label>
          );
        })}
      </div>

      {change && !isReadOnly && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-2.5">
          <p className="font-bold text-amber-200">Mudança de quadras ainda não salva</p>
          {change.hasStarted && (
            <>
              <label className="flex items-center justify-between gap-2 text-slate-200">
                <span>Vale a partir de ({change.dayName})</span>
                <input type="time" value={change.from} onChange={e => onFrom(e.target.value)} className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white" />
              </label>
              <p className="text-slate-300">Não mudam os jogos encerrados, os já chamados e os marcados para antes desse horário. Se um deles ainda não foi jogado e a quadra fechou, ele é remarcado.</p>
            </>
          )}
          <p className="text-slate-300">
            Término previsto: <strong className="text-white">{change.endBefore}</strong> → <strong className="text-emerald-400">{change.endAfter}</strong>
          </p>
          <button type="button" onClick={onSave} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer">
            <Save className="w-4 h-4" /> Salvar e refazer a programação
          </button>
        </div>
      )}
    </div>
  );
}
