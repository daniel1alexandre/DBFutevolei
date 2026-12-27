import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, Download, Printer, Search, Shirt } from 'lucide-react';
import { SHIRT_SIZES } from '../types/tournament';
import { NO_SIZE, buildUniforms, summarizeUniforms, updateUniform } from '../utils/uniforms';

const fieldClass = 'px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500';
const actionClass = 'flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200';
// Nomes vêm da inscrição pública: o apóstrofo impede que a planilha execute um texto como fórmula
const csvCell = value => `"${String(value).replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;

export default function UniformManager({ teams, setTeams, categories, eventInfo }) {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('ALL');
  const [size, setSize] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [copied, setCopied] = useState(false);

  const uniforms = useMemo(() => buildUniforms(teams, categories), [teams, categories]);
  const summary = useMemo(() => summarizeUniforms(uniforms, categories), [uniforms, categories]);
  const toReview = uniforms.filter(u => u.size === NO_SIZE || u.conflictingSizes);

  const term = search.trim().toLowerCase();
  const visible = uniforms.filter(u =>
    (categoryId === 'ALL' || u.categories.some(c => c.id === categoryId))
    && (size === 'ALL' || u.size === size)
    && (status === 'ALL' || (status === 'REVIEW' ? toReview.includes(u) : u.delivered === (status === 'DELIVERED')))
    && (!term || [u.name, ...u.teamNames].some(text => text.toLowerCase().includes(term))));

  const change = (uniform, patch) => setTeams(current => updateUniform(current, uniform, patch));

  const copyOrder = async () => {
    const line = counts => summary.sizes.filter(s => counts.bySize[s] > 0).map(s => `${s}: ${counts.bySize[s]}`).join(' | ');
    const text = [
      `👕 *UNIFORMES - ${eventInfo?.name || 'TORNEIO'}*`,
      `*Total: ${summary.total}*`,
      line(summary),
      '',
      ...summary.rows.map(row => `*${row.category.name}* (${row.total})\n${line(row)}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copie o resumo:', text);
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Atleta', 'Tamanho', 'Categorias', 'Dupla', 'Entregue'],
      ...visible.map(u => [u.name, u.size, u.categories.map(c => c.name).join(', '), u.teamNames.join(', '), u.delivered ? 'SIM' : 'NÃO']),
    ];
    const url = URL.createObjectURL(new Blob([`\uFEFF${rows.map(r => r.map(csvCell).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'uniformes.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (uniforms.length === 0) {
    return (
      <div className="glass-panel p-12 rounded-3xl text-center space-y-3 border border-slate-800">
        <Shirt className="w-12 h-12 text-pink-400 mx-auto" />
        <h2 className="text-xl font-bold text-white font-display">Nenhum atleta inscrito ainda</h2>
        <p className="text-sm text-slate-400">Cadastre as duplas para ver os tamanhos e controlar a entrega.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 print-sheet">
      <div className="glass-panel p-5 rounded-2xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold font-display text-white flex items-center gap-2">
            <Shirt className="w-6 h-6 text-pink-400" /> Uniformes
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {summary.total} {summary.total === 1 ? 'camisa' : 'camisas'} · {summary.delivered} {summary.delivered === 1 ? 'entregue' : 'entregues'} · {summary.total - summary.delivered} a entregar
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <button onClick={copyOrder} className={actionClass}>
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />} {copied ? 'Copiado!' : 'Copiar pedido'}
          </button>
          <button onClick={() => window.print()} className={actionClass}><Printer className="w-4 h-4" /> Imprimir</button>
          <button onClick={exportCsv} className={actionClass}><Download className="w-4 h-4" /> Planilha</button>
        </div>
      </div>

      {toReview.length > 0 && (
        <div role="status" className="no-print p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            {toReview.length === 1 ? '1 atleta está' : `${toReview.length} atletas estão`} sem tamanho ou com tamanhos diferentes entre as inscrições.
          </span>
          <button onClick={() => { setSearch(''); setCategoryId('ALL'); setSize('ALL'); setStatus('REVIEW'); }} className={actionClass}>Conferir</button>
        </div>
      )}

      <section className="glass-panel p-5 rounded-2xl border border-slate-800">
        <h3 className="font-bold text-sm text-white">Pedido por tamanho</h3>
        <p className="text-xs text-slate-400 mt-0.5 mb-3">Uma camisa por atleta. Quem joga em duas categorias conta só na primeira inscrição.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-center">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400">
                <th className="py-2 px-3 text-left">Categoria</th>
                {summary.sizes.map(s => <th key={s} className="py-2 px-3">{s}</th>)}
                <th className="py-2 px-3">Total</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map(row => (
                <tr key={row.category.id} className="border-b border-slate-800/60 text-slate-300">
                  <td className="py-2 px-3 text-left font-semibold whitespace-nowrap">{row.category.name}</td>
                  {summary.sizes.map(s => <td key={s} className="py-2 px-3">{row.bySize[s] || '–'}</td>)}
                  <td className="py-2 px-3 font-bold">{row.total}</td>
                </tr>
              ))}
              <tr className="text-white font-bold text-sm">
                <td className="py-2.5 px-3 text-left">Total</td>
                {summary.sizes.map(s => <td key={s} className="py-2.5 px-3">{summary.bySize[s]}</td>)}
                <td className="py-2.5 px-3 text-pink-300">{summary.total}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center gap-2 no-print">
          <h3 className="font-bold text-sm text-white mr-auto">Entrega ({visible.length})</h3>
          <label className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar atleta ou dupla" aria-label="Buscar atleta ou dupla" className={`${fieldClass} w-full pl-8`} />
          </label>
          <select value={categoryId} onChange={e => setCategoryId(e.target.value)} aria-label="Categoria" className={fieldClass}>
            <option value="ALL">Todas as categorias</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={size} onChange={e => setSize(e.target.value)} aria-label="Tamanho" className={fieldClass}>
            <option value="ALL">Todos os tamanhos</option>
            {summary.sizes.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Situação" className={fieldClass}>
            <option value="ALL">Todas as situações</option>
            <option value="PENDING">A entregar</option>
            <option value="DELIVERED">Entregues</option>
            <option value="REVIEW">Conferir tamanho</option>
          </select>
        </div>

        {visible.length === 0 && <p className="py-8 text-center text-xs text-slate-400">Nenhum atleta encontrado com estes filtros.</p>}
        <ul className="divide-y divide-slate-800">
          {visible.map(u => (
            <li key={u.key} className="py-3 flex flex-wrap sm:flex-nowrap items-center justify-end gap-3">
              <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                <p className="text-sm font-semibold text-white truncate">{u.name}</p>
                <p className="text-[11px] text-slate-400 truncate">{u.categories.map(c => c.name).join(', ')} · {u.teamNames.join(', ')}</p>
                {u.conflictingSizes && <p className="text-[11px] text-amber-300">Tamanhos diferentes nas inscrições: {u.conflictingSizes.join(', ')}</p>}
              </div>
              {u.conflictingSizes && (
                <button onClick={() => change(u, { shirtSize: u.size })} className="no-print text-[11px] font-bold text-amber-300 underline">Usar {u.size}</button>
              )}
              <select
                value={u.size}
                onChange={e => change(u, { shirtSize: e.target.value })}
                aria-label={`Tamanho de ${u.name}`}
                className={`${fieldClass} font-bold ${u.size === NO_SIZE ? 'border-amber-500/60' : ''}`}
              >
                {!SHIRT_SIZES.includes(u.size) && <option value={u.size} disabled={u.size === NO_SIZE}>{u.size}</option>}
                {SHIRT_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <button
                onClick={() => change(u, { shirtDelivered: !u.delivered })}
                aria-pressed={u.delivered}
                aria-label={`Camisa de ${u.name} entregue`}
                className={`w-28 flex-shrink-0 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border ${
                  u.delivered ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                {u.delivered ? <><Check className="w-4 h-4" /> Entregue</> : <><span className="w-3.5 h-3.5 rounded border border-current" /> Entregar</>}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
