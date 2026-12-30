import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, Eye, EyeOff } from 'lucide-react';

function Toggle({ label, hint, checked, disabled, onChange }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
        className="mt-0.5 w-4 h-4 accent-amber-500"
      />
      <span>
        <span className="block text-xs font-bold text-white">{label}</span>
        <span className="block text-[11px] text-slate-400">{hint}</span>
      </span>
    </label>
  );
}

export default function PublishControl({ meta, canEdit, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef(null);
  const url = `${window.location.origin}/t/${meta.slug}`;

  useEffect(() => {
    const close = e => { if (!ref.current?.contains(e.target)) setIsOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const Icon = meta.published ? Eye : EyeOff;
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border ${
          meta.published ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' : 'bg-slate-800 text-slate-300 border-slate-700'
        }`}
      >
        <Icon className="w-4 h-4" />
        <span>{meta.published ? 'Publicado' : 'Não publicado'}</span>
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {isOpen && (
        <div data-keep-open className="absolute right-0 mt-2 w-80 max-w-[88vw] p-4 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl space-y-4 z-50">
          <Toggle
            label="Página pública no ar"
            hint="Atletas veem chaves, jogos, horários e placares ao vivo. Telefones e pagamentos nunca aparecem."
            checked={meta.published}
            disabled={!canEdit}
            onChange={published => onChange({ published })}
          />
          <Toggle
            label="Inscrições abertas"
            hint="Permite que as duplas se inscrevam pela página pública."
            checked={meta.registrationOpen}
            disabled={!canEdit || !meta.published}
            onChange={registrationOpen => onChange({ registrationOpen })}
          />
          {meta.published && (
            <div className="space-y-2 pt-3 border-t border-slate-800">
              <p className="text-[11px] font-mono text-amber-300 break-all">{url}</p>
              <div className="flex gap-2">
                <button onClick={copy} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold">
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Copiado!' : 'Copiar link'}
                </button>
                <a href={url} target="_blank" rel="noreferrer" className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold">
                  <ExternalLink className="w-4 h-4" /> Abrir
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
