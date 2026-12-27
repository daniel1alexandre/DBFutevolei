import React, { useState } from 'react';
import { AlertTriangle, FlaskConical, Trash2 } from 'lucide-react';
import { getMaxTeams } from '../types/tournament';
import { createTestTeams } from '../utils/testTeams';

const buttonClass = 'flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 disabled:opacity-50 disabled:cursor-not-allowed';
const duplas = n => `${n} ${n === 1 ? 'dupla' : 'duplas'}`;

export default function CategoryTeamsTools({ category, teams, setTeams, isDrawn, isPublished }) {
  const [open, setOpen] = useState(null); // 'create' | 'clear'
  const [count, setCount] = useState(8);
  if (!category) return null;

  const enrolled = teams.filter(t => t.categoryId === category.id);
  const testTeams = enrolled.filter(t => t.isTest);
  const withPayment = enrolled.filter(t => [t.player1, t.player2].some(p => p?.payment?.status === 'PAID_FULL' || Number(p?.payment?.amount) > 0));
  const max = getMaxTeams(category);
  const free = max === null ? 64 : Math.min(64, Math.max(0, max - enrolled.length));

  const openCreate = () => {
    setCount(max === null ? 8 : Math.max(1, free));
    setOpen('create');
  };
  const create = event => {
    event.preventDefault();
    const amount = Math.min(free, Math.floor(Number(count)));
    if (amount >= 1) setTeams(current => [...createTestTeams(category, amount, current), ...current]);
    setOpen(null);
  };
  const remove = list => {
    const ids = new Set(list.map(t => t.id));
    setTeams(current => current.filter(t => !ids.has(t.id)));
    setOpen(null);
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={openCreate} className={buttonClass}><FlaskConical className="w-4 h-4 text-cyan-300" /> Criar duplas de teste</button>
        <button type="button" onClick={() => setOpen('clear')} disabled={enrolled.length === 0} className={buttonClass}><Trash2 className="w-4 h-4 text-rose-300" /> Limpar duplas</button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="team-tools-title" className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 shadow-2xl space-y-4 text-sm text-slate-300">
            <h3 id="team-tools-title" className="text-lg font-bold font-display text-white">
              {open === 'create' ? 'Criar duplas de teste' : 'Limpar duplas'} · {category.name}
            </h3>

            {isDrawn ? (
              <p>A chave desta categoria já foi sorteada. Cancele o sorteio em <strong>Jogos & Chaves</strong> antes de {open === 'create' ? 'criar duplas de teste' : 'limpar as duplas'}.</p>
            ) : open === 'create' ? (
              free === 0 ? (
                <p>A categoria já tem {duplas(enrolled.length)}, o máximo permitido. Aumente o limite em <strong>Categorias</strong> para criar mais.</p>
              ) : (
                <form id="test-teams-form" onSubmit={create} className="space-y-3">
                  <label className="block">
                    <span className="block text-xs font-semibold mb-1">Quantas duplas? (até {free})</span>
                    <input type="number" min="1" max={free} step="1" required autoFocus value={count} onChange={e => setCount(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold focus:outline-none focus:border-amber-500" />
                  </label>
                  <p className="text-xs text-slate-400">Os nomes são fictícios e as duplas ficam marcadas como teste, para você apagar depois sem mexer nas inscrições reais.</p>
                  {isPublished && (
                    <p className="flex gap-2 text-xs text-amber-200"><AlertTriangle className="w-4 h-4 flex-shrink-0" /> Este torneio está publicado: as duplas de teste vão aparecer na página dos atletas.</p>
                  )}
                </form>
              )
            ) : (
              <>
                <p>A categoria e suas configurações continuam. As duplas apagadas <strong className="text-white">não podem ser recuperadas</strong>, a não ser por um backup.</p>
                {withPayment.length > 0 && (
                  <p className="flex gap-2 text-xs text-amber-200"><AlertTriangle className="w-4 h-4 flex-shrink-0" /> {duplas(withPayment.length)} com pagamento registrado. Apagar todas também apaga esses registros do financeiro.</p>
                )}
              </>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setOpen(null)} className={buttonClass}>{isDrawn || (open === 'create' && free === 0) ? 'Fechar' : 'Cancelar'}</button>
              {!isDrawn && open === 'create' && free > 0 && (
                <button type="submit" form="test-teams-form" className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Criar</button>
              )}
              {!isDrawn && open === 'clear' && testTeams.length > 0 && testTeams.length < enrolled.length && (
                <button type="button" onClick={() => remove(testTeams)} className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Apagar só as de teste ({testTeams.length})</button>
              )}
              {!isDrawn && open === 'clear' && (
                <button type="button" onClick={() => remove(enrolled)} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold">
                  {testTeams.length === enrolled.length ? `Apagar as de teste (${enrolled.length})` : `Apagar todas (${enrolled.length})`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
