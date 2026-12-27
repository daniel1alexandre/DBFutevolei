import React, { useEffect, useState } from 'react';
import { Calendar, ChevronRight, MapPin, Trophy } from 'lucide-react';
import PublicTournament from './PublicTournament';
import { api } from '../api/client';
import { formatDatePt } from '../utils/scheduleEngine';

export default function PublicApp() {
  const slug = window.location.pathname.match(/^\/t\/([a-z0-9-]+)\/?$/)?.[1];
  return slug ? <PublicTournament slug={slug} /> : <TournamentList />;
}

function TournamentList() {
  const [tournaments, setTournaments] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('GET', '/api/tournaments').then(r => setTournaments(r.tournaments)).catch(err => setError(err.message));
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-10 space-y-6">
        <div className="flex items-center gap-4">
          <img src="/db-logo.jpg" alt="" className="w-14 h-14 rounded-2xl object-cover border border-amber-500/40" />
          <div>
            <h1 className="text-2xl font-black font-display text-white">DB Futevôlei</h1>
            <p className="text-sm text-slate-400">Chaves, jogos e resultados dos torneios</p>
          </div>
        </div>
        {error && <p role="alert" className="text-rose-300 font-semibold">{error}</p>}
        {!tournaments && !error && <p className="text-slate-400">Carregando...</p>}
        {tournaments?.length === 0 && (
          <div className="glass-panel rounded-3xl p-10 text-center space-y-2 border border-slate-800">
            <Trophy className="w-10 h-10 text-slate-600 mx-auto" />
            <p className="font-bold text-slate-200">Nenhum torneio publicado no momento</p>
          </div>
        )}
        <ul className="space-y-3">
          {tournaments?.map(t => (
            <li key={t.slug}>
              <a href={`/t/${t.slug}`} className="flex items-center gap-3 p-4 rounded-2xl bg-slate-900 border border-slate-800 hover:border-amber-500/60">
                <div className="flex-1 min-w-0 space-y-1">
                  <h2 className="font-bold text-white">{t.name}</h2>
                  <p className="text-xs text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                    {t.date && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{formatDatePt(t.date)}</span>}
                    {(t.location || t.city) && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{[t.location, t.city].filter(Boolean).join(' - ')}</span>}
                  </p>
                  {t.registrationOpen && <span className="inline-block text-[11px] font-bold text-emerald-300">Inscrições abertas</span>}
                </div>
                <ChevronRight className="w-5 h-5 text-amber-400" />
              </a>
            </li>
          ))}
        </ul>
      </main>
      <footer className="py-6 text-center text-xs"><a href="/admin" className="text-slate-500 hover:text-amber-300">Área da organização</a></footer>
    </div>
  );
}
