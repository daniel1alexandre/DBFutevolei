import React, { useState } from 'react';
import { AlertCircle, Trophy } from 'lucide-react';
import { MIN_PASSWORD, checkNewPassword, login, setup } from '../api/password';

const inputClass = 'w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white focus:outline-none focus:border-amber-500';

function Field({ label, hint, ...props }) {
  return (
    <label className="block space-y-1 text-xs font-semibold text-slate-300">
      <span>{label}</span>
      <input required className={inputClass} {...props} />
      {hint && <span className="block text-[11px] font-normal text-slate-400">{hint}</span>}
    </label>
  );
}

export default function LoginScreen({ needsSetup, onEnter }) {
  const [form, setForm] = useState({ code: '', name: '', username: '', password: '', confirmation: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) });

  const submit = async e => {
    e.preventDefault();
    const problem = needsSetup ? checkNewPassword(form.password, form.confirmation) : '';
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await (needsSetup ? setup(form) : login(form.username, form.password));
      onEnter();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0B0F17] flex items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl">
        <div className="text-center space-y-2">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
          <h1 className="text-xl font-bold font-display text-white">{needsSetup ? 'Primeiro acesso' : 'Painel da organização'}</h1>
          {needsSetup && <p className="text-xs text-slate-400">Crie o usuário administrador. Esta tela só funciona uma vez.</p>}
        </div>
        {error && (
          <p role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
          </p>
        )}
        {needsSetup && (
          <>
            <Field label="Código de primeiro acesso" type="password" autoComplete="off" hint="O código que você definiu na Cloudflare." {...field('code')} />
            <Field label="Seu nome" autoComplete="name" {...field('name')} />
          </>
        )}
        <Field label="Usuário" autoComplete="username" autoCapitalize="none" spellCheck={false} {...field('username')} />
        <Field
          label="Senha"
          type="password"
          autoComplete={needsSetup ? 'new-password' : 'current-password'}
          hint={needsSetup ? `Pelo menos ${MIN_PASSWORD} caracteres.` : undefined}
          {...field('password')}
        />
        {needsSetup && <Field label="Repita a senha" type="password" autoComplete="new-password" {...field('confirmation')} />}
        <button disabled={busy} className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-sm">
          {busy ? 'Entrando...' : needsSetup ? 'Criar e entrar' : 'Entrar'}
        </button>
        {!needsSetup && <p className="text-center text-[11px] text-slate-400">Esqueceu a senha? Peça a um administrador para definir outra.</p>}
      </form>
    </main>
  );
}
