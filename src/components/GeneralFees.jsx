import React, { useEffect, useState } from 'react';
import { Check, DollarSign } from 'lucide-react';
import { applyGeneralFees, getGeneralFees, hasOwnFee, parseFee } from '../types/tournament';

/**
 * Valor de inscrição que vale para todas as categorias.
 * Quem tem valor próprio só muda se for marcado aqui.
 */
export default function GeneralFees({ categories, setCategories, teams, setTeams, canFinancial, isReadOnly }) {
  const general = getGeneralFees(categories);
  const [entryFee, setEntryFee] = useState(general?.entryFee ?? '');
  const [secondCategoryFee, setSecondCategoryFee] = useState(general?.secondCategoryFee ?? '');
  const [choices, setChoices] = useState({});
  const [applyToPending, setApplyToPending] = useState(true);
  const [notice, setNotice] = useState('');

  // Outra pessoa mudou o valor geral: a tela acompanha
  useEffect(() => {
    setEntryFee(general?.entryFee ?? '');
    setSecondCategoryFee(general?.secondCategoryFee ?? '');
  }, [general?.entryFee, general?.secondCategoryFee]);

  const own = categories.filter(c => hasOwnFee(c, general));
  // Antes de existir o valor geral ninguém escolheu ter valor próprio, então a primeira aplicação já vem com todas marcadas
  const isIncluded = c => choices[c.id] ?? c.customFee !== true;
  const fees = { entryFee: parseFee(entryFee) ?? 0, secondCategoryFee: parseFee(secondCategoryFee) };
  const result = applyGeneralFees({
    categories,
    teams,
    fees,
    includeIds: own.filter(isIncluded).map(c => c.id),
    repricePending: canFinancial,
  });
  const hasChange = entryFee !== '' && result.changedCount > 0;

  const handleSubmit = e => {
    e.preventDefault();
    if (!hasChange) return;
    setCategories(result.categories);
    if (applyToPending && result.repricedCount > 0) setTeams(result.teams);
    setChoices({});
    setNotice(`Valor aplicado a ${result.coveredCount} ${result.coveredCount === 1 ? 'categoria' : 'categorias'}.`);
  };

  const inputClass = 'w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-base font-bold focus:outline-none focus:border-purple-500 disabled:opacity-70';
  const edit = setter => e => { setter(e.target.value); setNotice(''); };

  return (
    <form onSubmit={handleSubmit} className="glass-panel p-5 rounded-2xl space-y-4">
      <div>
        <h3 className="font-bold text-base text-white flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-emerald-400" /> Valores para todas as categorias
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">Para cobrar diferente em uma categoria, use o botão Editar dela.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="w-40 text-xs font-semibold text-slate-300 space-y-1">
          <span className="block">Inscrição / Atleta (R$)</span>
          <input type="number" min="0" step="any" required disabled={isReadOnly} value={entryFee} onChange={edit(setEntryFee)} className={`${inputClass} text-emerald-400`} />
        </label>
        <label className="w-40 text-xs font-semibold text-slate-300 space-y-1">
          <span className="block">2ª Categoria (R$)</span>
          <input type="number" min="0" step="any" placeholder="Opcional" disabled={isReadOnly} value={secondCategoryFee} onChange={edit(setSecondCategoryFee)} className={`${inputClass} text-amber-400`} />
        </label>
        <p className="pb-2.5 text-sm text-slate-300">Dupla: <strong className="text-white">R$ {fees.entryFee * 2}</strong></p>
        {!isReadOnly && (
          <button
            type="submit"
            disabled={!hasChange}
            className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Aplicar às categorias
          </button>
        )}
        {notice && !hasChange && (
          <p role="status" className="pb-2.5 flex items-center gap-1.5 text-sm font-bold text-emerald-300"><Check className="w-4 h-4" /> {notice}</p>
        )}
      </div>

      {own.length > 0 && !isReadOnly && (
        <fieldset className="text-xs">
          <legend className="text-slate-300 font-semibold mb-2">Com valor diferente. Marque as que devem passar para o valor geral:</legend>
          <div className="flex flex-wrap gap-2">
            {own.map(c => (
              <label key={c.id} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 cursor-pointer">
                <input type="checkbox" checked={isIncluded(c)} onChange={e => setChoices({ ...choices, [c.id]: e.target.checked })} className="accent-purple-500 w-4 h-4" />
                {c.name} <span className="text-slate-400">R$ {c.entryFee}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {hasChange && result.repricedCount > 0 && (
        <label className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 cursor-pointer">
          <input type="checkbox" className="mt-0.5" checked={applyToPending} onChange={e => setApplyToPending(e.target.checked)} />
          <span>
            Aplicar o novo valor {result.repricedCount === 1 ? 'ao atleta já inscrito que ainda não pagou' : `aos ${result.repricedCount} atletas já inscritos que ainda não pagaram`}.
            <span className="block text-[11px] text-amber-200/80 mt-0.5">Quem já pagou e os valores combinados à parte não mudam.</span>
          </span>
        </label>
      )}
    </form>
  );
}
