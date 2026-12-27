import React, { useState } from 'react';
import { MIN_PASSWORD, changePassword, checkNewPassword } from '../api/password';

const inputClass = 'w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white focus:outline-none focus:border-amber-500';

export default function ChangePasswordModal({ username, onClose, onDone }) {
  const [form, setForm] = useState({ current: '', password: '', confirmation: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    const problem = checkNewPassword(form.password, form.confirmation);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await changePassword(username, form.current, form.password);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <form onSubmit={submit} className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl">
        <h2 className="text-lg font-bold font-display text-white">Trocar minha senha</h2>
        <input type="text" autoComplete="username" value={username} readOnly hidden />
        {error && <p role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">{error}</p>}
        {[
          ['current', 'Senha atual', 'current-password'],
          ['password', `Nova senha (pelo menos ${MIN_PASSWORD} caracteres)`, 'new-password'],
          ['confirmation', 'Repita a nova senha', 'new-password'],
        ].map(([key, label, autoComplete]) => (
          <label key={key} className="block space-y-1 text-xs font-semibold text-slate-300">
            <span>{label}</span>
            <input required type="password" autoComplete={autoComplete} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} className={inputClass} />
          </label>
        ))}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800">Cancelar</button>
          <button disabled={busy} className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60">{busy ? 'Salvando...' : 'Trocar senha'}</button>
        </div>
      </form>
    </div>
  );
}
