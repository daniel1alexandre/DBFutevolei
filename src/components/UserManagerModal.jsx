import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Edit3, KeyRound, Trash2, UserPlus, X } from 'lucide-react';
import { api } from '../api/client';
import { MIN_PASSWORD, deriveKey } from '../api/password';
import { USER_ROLES } from '../utils/permissions';

const PERMISSION_LABELS = {
  manageMatches: 'Lançar placares e quadras',
  manageTeams: 'Cadastrar e editar duplas',
  manageFinancial: 'Ver e alterar o financeiro',
  drawBracket: 'Sortear chaves e montar a programação',
  manageCategories: 'Criar e editar categorias',
  manageTournaments: 'Criar, publicar e excluir torneios',
  manageUsers: 'Gerenciar outros usuários',
};
const NEW_USER = { name: '', username: '', password: '', role: 'OPERATOR', permissions: { manageMatches: true, manageTeams: true } };
const inputClass = 'w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500 disabled:opacity-50';

export default function UserManagerModal({ onClose, currentUser }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(null); // { ...usuário, isNew }
  const [error, setError] = useState('');

  const load = useCallback(
    () => api('GET', '/admin/api/users').then(r => setUsers(r.users)).catch(err => setError(err.message)),
    [],
  );
  useEffect(() => { load(); }, [load]);

  const run = async (method, username, body) => {
    setError('');
    try {
      await api(method, `/admin/api/users/${encodeURIComponent(username.trim().toLowerCase())}`, body);
      setForm(null);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSave = async e => {
    e.preventDefault();
    if (form.isNew && users.some(u => u.username === form.username.trim().toLowerCase())) {
      setError('Este usuário já existe.');
      return;
    }
    if (form.password && form.password.length < MIN_PASSWORD) {
      setError(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
      return;
    }
    const key = form.password ? await deriveKey(form.username, form.password) : undefined;
    run('PUT', form.username, { name: form.name, role: form.role, permissions: form.permissions, key });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-3">
            <KeyRound className="w-6 h-6 text-amber-400" />
            <div>
              <h2 className="text-xl font-bold font-display text-white">Usuários & Permissões</h2>
              <p className="text-xs text-slate-400">Crie um usuário e uma senha para cada pessoa da equipe.</p>
            </div>
          </div>
          <button onClick={onClose} title="Fechar" className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
            </div>
          )}

          {form ? (
            <form onSubmit={handleSave} className="space-y-4 p-5 rounded-2xl bg-slate-950 border border-amber-500/40">
              <h3 className="text-sm font-bold text-amber-400">{form.isNew ? 'Novo usuário' : 'Editar usuário'}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="text-xs font-semibold text-slate-300 space-y-1">
                  <span>Nome</span>
                  <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass} />
                </label>
                <label className="text-xs font-semibold text-slate-300 space-y-1">
                  <span>Usuário (para entrar)</span>
                  <input required minLength={3} autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={!form.isNew} value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} className={inputClass} />
                </label>
                {form.username !== currentUser.username && (
                  <label className="text-xs font-semibold text-slate-300 space-y-1">
                    <span>{form.isNew ? `Senha (pelo menos ${MIN_PASSWORD} caracteres)` : 'Nova senha (deixe em branco para manter)'}</span>
                    <input required={form.isNew} type="password" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className={inputClass} />
                  </label>
                )}
                <label className="text-xs font-semibold text-slate-300 space-y-1">
                  <span>Perfil</span>
                  <select disabled={form.username === currentUser.username} value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} className={inputClass}>
                    {Object.entries(USER_ROLES).map(([id, r]) => <option key={id} value={id}>{r.name} — {r.description}</option>)}
                  </select>
                </label>
              </div>
              {form.role === 'OPERATOR' && (
                <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <legend className="text-xs font-bold text-slate-300 mb-2">O que esta pessoa pode fazer</legend>
                  {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 p-2 rounded-lg bg-slate-900/60 border border-slate-800 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.permissions[key])}
                        onChange={e => setForm({ ...form, permissions: { ...form.permissions, [key]: e.target.checked } })}
                        className="accent-amber-500"
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
              )}
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setForm(null)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800">Cancelar</button>
                <button type="submit" className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400">Salvar</button>
              </div>
            </form>
          ) : (
            <button onClick={() => { setError(''); setForm({ ...NEW_USER, isNew: true }); }} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">
              <UserPlus className="w-4 h-4" /> Novo usuário
            </button>
          )}

          <ul className="space-y-2">
            {users.map(u => (
              <li key={u.username} className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {u.name} {u.username === currentUser.username && <span className="text-[10px] text-emerald-300">(você)</span>}
                  </p>
                  <p className="text-xs text-slate-400 truncate">{u.username}{!u.hasPassword && ' · sem senha, não consegue entrar'}</p>
                  <span className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${USER_ROLES[u.role].badgeColor}`}>
                    {USER_ROLES[u.role].name}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => { setError(''); setForm({ ...u, password: '', isNew: false }); }} title="Editar" className="p-2 rounded-xl bg-slate-900 text-slate-300 border border-slate-800"><Edit3 className="w-4 h-4" /></button>
                  {u.username !== currentUser.username && (
                    <button
                      onClick={() => window.confirm(`Remover o acesso de ${u.name}?`) && run('DELETE', u.username)}
                      title="Remover acesso"
                      className="p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-rose-400 border border-slate-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
