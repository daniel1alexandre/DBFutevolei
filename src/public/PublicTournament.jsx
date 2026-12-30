import React, { useMemo, useState } from 'react';
import { Calendar, GitBranch, ListOrdered, MapPin, Search, Trophy, UserPlus, Users, X } from 'lucide-react';
import TournamentBracket from '../components/TournamentBracket';
import PublicRegistrationModal from '../components/PublicRegistrationModal';
import { usePublicTournament } from './usePublicTournament';
import { api } from '../api/client';
import { computeOfficialTournamentSchedule, formatDatePt } from '../utils/scheduleEngine';
import { calculateStandings } from '../utils/doubleEliminationEngine';
import { normalizeEventInfo } from '../utils/eventInfo';

const TABS = [
  { id: 'jogos', label: 'Jogos', icon: ListOrdered },
  { id: 'chave', label: 'Chave', icon: GitBranch },
  { id: 'duplas', label: 'Duplas', icon: Users },
  { id: 'podio', label: 'Pódio', icon: Trophy },
];

const plain = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const teamText = t => plain([t?.displayName, t?.player1?.name, t?.player1?.nickname, t?.player2?.name, t?.player2?.nickname].join(' '));

const readParam = key => new URLSearchParams(window.location.search).get(key);
function writeParams(params) {
  const url = new URL(window.location.href);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  window.history.replaceState(null, '', url);
}

export default function PublicTournament({ slug }) {
  const { data, error, isLive, reload } = usePublicTournament(slug);
  if (!data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <Trophy className="w-10 h-10 text-amber-400" />
        <p role={error ? 'alert' : 'status'} className="font-bold text-white">{error || 'Carregando torneio...'}</p>
        {error && <a href="/" className="text-sm text-amber-300 underline">Ver outros torneios</a>}
      </div>
    );
  }
  return <TournamentPage slug={slug} data={data} isLive={isLive} reload={reload} />;
}

function TournamentPage({ slug, data, isLive, reload }) {
  const { categories, teams, brackets, registrationOpen } = data;
  const eventInfo = useMemo(() => normalizeEventInfo(data.eventInfo), [data.eventInfo]);
  const [tab, setTab] = useState(() => (TABS.some(t => t.id === readParam('aba')) ? readParam('aba') : (readParam('categoria') ? 'chave' : 'jogos')));
  const [categoryId, setCategoryId] = useState(() => readParam('categoria') || '');
  const [query, setQuery] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  const firstDrawn = categories.find(c => brackets[c.id]);
  const category = categories.find(c => c.id === categoryId) || firstDrawn || categories[0];
  const openCategories = categories.filter(c => !brackets[c.id]);

  const schedule = useMemo(
    () => computeOfficialTournamentSchedule({ eventInfo, categories, brackets, teams }),
    [eventInfo, categories, brackets, teams],
  );
  const games = useMemo(() => schedule.scheduledMatches.filter(m => m.realMatchId), [schedule]);

  const chooseTab = id => { setTab(id); writeParams({ aba: id }); };
  const chooseCategory = id => { setCategoryId(id); writeParams({ categoria: id }); };

  const q = plain(query.trim());
  const visibleGames = q
    ? games.filter(m => teamText(m.team1).includes(q) || teamText(m.team2).includes(q))
    : games.filter(m => m.categoryId === category?.id);
  const visibleTeams = q ? teams.filter(t => teamText(t).includes(q)) : teams.filter(t => t.categoryId === category?.id);
  const searchable = tab === 'jogos' || tab === 'duplas';

  return (
    <div className="min-h-screen pb-10">
      <header className="border-b border-slate-800 bg-[#0d121c]">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center gap-3">
          <img src="/db-logo.jpg" alt="" className="w-11 h-11 rounded-xl object-cover border border-amber-500/40" />
          <div className="flex-1 min-w-0">
            <h1 className="text-lg sm:text-xl font-black font-display text-white leading-tight">{eventInfo.name}</h1>
            <p className="text-xs text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
              {eventInfo.date && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{formatDatePt(eventInfo.date)}</span>}
              {(eventInfo.location || eventInfo.city) && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{[eventInfo.location, eventInfo.city].filter(Boolean).join(' - ')}</span>}
              <span role="status" className={`flex items-center gap-1.5 font-bold ${isLive ? 'text-emerald-300' : 'text-amber-300'}`}>
                <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {isLive ? 'Ao vivo' : 'Reconectando...'}
              </span>
            </p>
          </div>
          {registrationOpen && openCategories.length > 0 && (
            <button onClick={() => setIsRegistering(true)} className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-sm">
              <UserPlus className="w-4 h-4" /> Inscrever dupla
            </button>
          )}
        </div>
      </header>

      <nav className="sticky top-0 z-20 bg-[#0B0F17]/95 backdrop-blur border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-2 grid grid-cols-4">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => chooseTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-3 text-xs sm:text-sm font-bold border-b-2 ${tab === id ? 'text-amber-300 border-amber-400' : 'text-slate-400 border-transparent'}`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 py-5 space-y-5">
        {searchable && (
          <label className="relative block">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar atleta ou dupla em todas as categorias"
              className="w-full pl-9 pr-10 py-3 rounded-xl bg-slate-900 border border-slate-700 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
            {query && <button onClick={() => setQuery('')} title="Limpar busca" className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400"><X className="w-4 h-4" /></button>}
          </label>
        )}

        {!(searchable && q) && (
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="Categorias">
            {categories.map(c => (
              <button
                key={c.id}
                onClick={() => chooseCategory(c.id)}
                aria-pressed={c.id === category?.id}
                className={`flex-shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-bold border ${c.id === category?.id ? 'bg-amber-500 text-slate-950 border-amber-400' : 'bg-slate-900 text-slate-300 border-slate-700'}`}
              >
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                {c.name}
              </button>
            ))}
          </div>
        )}

        {tab === 'jogos' && <Games games={visibleGames} showCategory={Boolean(q)} emptyText={q ? 'Nenhum jogo encontrado para essa busca.' : 'A chave desta categoria ainda não foi sorteada.'} />}
        {tab === 'chave' && (brackets[category?.id]
          ? <TournamentBracket bracket={brackets[category.id]} category={category} selectedCategoryId={category.id} courts={eventInfo.courts} isReadOnly isPublic shareSlug={slug} schedule={schedule} />
          : <Empty text="A chave desta categoria ainda não foi sorteada." />)}
        {tab === 'duplas' && <Teams teams={visibleTeams} categories={categories} showCategory={Boolean(q)} />}
        {tab === 'podio' && <Podium bracket={brackets[category?.id]} />}
      </main>

      {isRegistering && (
        <PublicRegistrationModal
          isOpen
          onClose={() => setIsRegistering(false)}
          categories={openCategories}
          teams={teams}
          eventInfo={eventInfo}
          defaultCategoryId={openCategories.some(c => c.id === category?.id) ? category.id : openCategories[0].id}
          onRegister={async body => {
            const result = await api('POST', `/api/t/${slug}/registrations`, body);
            reload();
            return result;
          }}
          onViewTeamsList={id => { chooseCategory(id); chooseTab('duplas'); }}
        />
      )}
    </div>
  );
}

function Empty({ text }) {
  return <p className="py-16 text-center text-slate-400 font-semibold">{text}</p>;
}

function Games({ games, showCategory, emptyText }) {
  if (games.length === 0) return <Empty text={emptyText} />;
  const days = [...new Map(games.map(g => [g.dayId, g])).values()];
  return days.map(day => (
    <section key={day.dayId} className="space-y-2">
      <h2 className="text-sm font-bold text-slate-300">{day.dayName}{day.dayDate ? ` • ${formatDatePt(day.dayDate)}` : ''}</h2>
      <p className="text-[11px] text-slate-500">Horários marcados. Chegue antes: atrasos nas quadras podem empurrar os jogos.</p>
      <ul className="grid gap-2 md:grid-cols-2">
        {games.filter(g => g.dayId === day.dayId).map(g => <Game key={`${g.categoryId}/${g.id}`} game={g} showCategory={showCategory} />)}
      </ul>
    </section>
  ));
}

function Game({ game, showCategory }) {
  const isDone = game.status === 'COMPLETED';
  // "court" vem do motor como a quadra prevista; assignedCourt é a que o mesário chamou de fato
  const isPlaying = !isDone && Boolean(game.assignedCourt);
  const [score1, score2] = isDone && game.score ? game.score.split(' x ') : [];
  const row = (name, team, score, otherScore) => {
    const won = isDone && Number(score) > Number(otherScore);
    return (
      <div className={`flex justify-between gap-3 text-sm ${won ? 'font-black text-emerald-300' : isDone ? 'text-slate-400' : team ? 'font-semibold text-white' : 'italic text-slate-400'}`}>
        <span className="min-w-0 break-words">{name}</span>
        {isDone && <span className="font-mono">{score}</span>}
      </div>
    );
  };
  return (
    <li className={`p-3.5 rounded-2xl border bg-slate-900 space-y-2 ${isPlaying ? 'border-emerald-400' : 'border-slate-800'}`}>
      <div className="flex justify-between gap-2 text-[11px] text-slate-400">
        <span>Jogo {game.matchNumber} • {game.roundName}{showCategory && <strong className="text-amber-300"> • {game.category.name}</strong>}</span>
        <span className={`font-bold flex-shrink-0 ${isPlaying ? 'text-emerald-300' : 'text-slate-300'}`}>
          {isDone ? 'Finalizado' : isPlaying ? `Agora • ${game.assignedCourt}` : `${game.timeFormatted} • ${game.courtName}`}
        </span>
      </div>
      {row(game.team1Name, game.team1, score1, score2)}
      {row(game.team2Name, game.team2, score2, score1)}
    </li>
  );
}

function Teams({ teams, categories, showCategory }) {
  if (teams.length === 0) return <Empty text="Nenhuma dupla encontrada." />;
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {teams.map(t => (
        <li key={t.id} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="font-bold text-white">{t.displayName}</p>
          <p className="text-xs text-slate-400">{[t.player1?.name, t.player2?.name].filter(Boolean).join(' e ')}</p>
          <p className="text-[11px] text-slate-500">{[showCategory && categories.find(c => c.id === t.categoryId)?.name, t.city].filter(Boolean).join(' • ')}</p>
        </li>
      ))}
    </ul>
  );
}

function Podium({ bracket }) {
  const standings = bracket ? calculateStandings(bracket) : [];
  if (standings.length === 0) return <Empty text="O pódio aparece quando a grande final terminar." />;
  return (
    <ol className="max-w-md mx-auto space-y-3">
      {standings.map(s => (
        <li key={s.place} className={`p-5 rounded-2xl border text-center ${s.place === 1 ? 'bg-amber-500/15 border-amber-400' : 'bg-slate-900 border-slate-800'}`}>
          <p className="text-xs font-bold text-amber-300">{s.title}</p>
          <p className="text-lg font-black text-white">{s.team.displayName}</p>
        </li>
      ))}
    </ol>
  );
}
