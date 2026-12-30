import React from 'react';
import { Pin, PinOff } from 'lucide-react';

export default function PinButton({ isPinned, onClick, name }) {
  const Icon = isPinned ? PinOff : Pin;
  const label = isPinned ? `Recolher o ${name} quando o mouse sair` : `Manter o ${name} sempre aberto`;
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={isPinned}
      className={`p-1.5 rounded-lg hover:bg-slate-800/80 transition-colors flex-shrink-0 ${isPinned ? 'text-amber-300' : 'text-slate-400 hover:text-amber-300'}`}
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}
