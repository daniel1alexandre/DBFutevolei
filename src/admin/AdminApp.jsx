import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Sidebar from '../components/Sidebar';
import CategoryManager from '../components/CategoryManager';
import TeamsManager from '../components/TeamsManager';
import PaymentControl from '../components/PaymentControl';
import TournamentBracket from '../components/TournamentBracket';
import MatchScoreModal from '../components/MatchScoreModal';
import CourtScoreboard from '../components/CourtScoreboard';
import ArenaLiveDisplay from '../components/ArenaLiveDisplay';
import FinalStandings from '../components/FinalStandings';
import ReportsCenter from '../components/ReportsCenter';
import DrawModal from '../components/DrawModal';
import SettingsBackupModal from '../components/SettingsBackupModal';
import CreateTournamentModal from '../components/CreateTournamentModal';
import TournamentManagerModal from '../components/TournamentManagerModal';
import UserManagerModal from '../components/UserManagerModal';
import ScheduleManager from '../components/ScheduleManager';
import UniformManager from '../components/UniformManager';
import PublishControl from './PublishControl';
import PinButton from '../components/PinButton';
import { useAutoHide } from '../components/useAutoHide';
import LoginScreen from './LoginScreen';
import ChangePasswordModal from './ChangePasswordModal';
import { api } from '../api/client';
import { useTournament } from '../api/useTournament';
import { can } from '../utils/permissions';
import { checkIsTournamentCompleted } from '../utils/doubleEliminationEngine';
import { computeOfficialTournamentSchedule } from '../utils/scheduleEngine';
import { AlertCircle, ChevronDown, Cloud, CloudOff, Menu, RefreshCw, Trophy, X } from 'lucide-react';

const ACTIVE_KEY = 'futvolei_torneio_aberto';

function FullScreen({ children }) {
  return (
    <div className="min-h-screen bg-[#0B0F17] flex flex-col items-center justify-center gap-4 text-center p-6 text-slate-300">
      {children}
    </div>
  );
}

export default function AdminApp() {
  const [user, setUser] = useState(null);
  const [tournaments, setTournaments] = useState(null);
  const [startError, setStartError] = useState('');
  const [login, setLogin] = useState(null); // { needsSetup } quando é preciso entrar

  const loadList = useCallback(async () => {
    const { tournaments: list } = await api('GET', '/admin/api/tournaments');
    setTournaments(list);
    return list;
  }, []);

  const start = useCallback(async () => {
    try {
      const { user: me } = await api('GET', '/admin/api/me');
      await loadList();
      setUser(me);
      setLogin(null);
    } catch (err) {
      if (err.code !== 'LOGIN') {
        setStartError(err.message);
        return;
      }
      await api('GET', '/admin/api/setup')
        .then(r => setLogin({ needsSetup: r.needed }))
        .catch(e => setStartError(e.message));
    }
  }, [loadList]);
  useEffect(() => { start(); }, [start]);

  if (startError) {
    return (
      <FullScreen>
        <AlertCircle className="w-10 h-10 text-rose-400" />
        <p className="font-bold text-white max-w-md">{startError}</p>
        <button onClick={() => window.location.reload()} className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm">Tentar de novo</button>
      </FullScreen>
    );
  }
  if (login) return <LoginScreen needsSetup={login.needsSetup} onEnter={start} />;
  if (!user || !tournaments) return <FullScreen><p className="text-amber-400 font-bold">Carregando painel...</p></FullScreen>;
  return <Panel user={user} tournaments={tournaments} loadList={loadList} />;
}

function SaveStatus({ state }) {
  const [Icon, label, color] = {
    saved: [Cloud, 'Tudo salvo', 'text-emerald-400'],
    saving: [RefreshCw, 'Salvando...', 'text-amber-300'],
    offline: [CloudOff, 'Não salvo — tentando de novo', 'text-rose-300'],
  }[state];
  return (
    <span className={`flex items-center gap-1.5 text-xs font-semibold ${color}`} title={label} role="status">
      <Icon className="w-4 h-4" />
      <span className={state === 'offline' ? '' : 'hidden lg:inline'}>{label}</span>
    </span>
  );
}

function Panel({ user, tournaments, loadList }) {
  const [activeId, setActiveId] = useState(() => {
    const saved = localStorage.getItem(ACTIVE_KEY);
    return tournaments.some(t => t.id === saved) ? saved : tournaments[0]?.id || '';
  });
  const [notice, setNotice] = useState(null); // { text, tone }
  const showError = useCallback(text => setNotice({ text, tone: 'error' }), []);
  const t = useTournament(activeId, user, showError);
  const { eventInfo, categories, teams, brackets, setEventInfo, setCategories, setTeams } = t;
  const schedule = useMemo(
    () => (eventInfo ? computeOfficialTournamentSchedule({ eventInfo, categories, brackets, teams }) : null),
    [eventInfo, categories, brackets, teams],
  );

  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [activeTab, setActiveTab] = useState('teams');
  const [modal, setModal] = useState(null); // 'manager' | 'create' | 'settings' | 'users' | 'draw' | 'arena'
  const [isAddTeamModalOpen, setIsAddTeamModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const topBar = useAutoHide('menu-superior-fixo');
  const [scoreMatch, setScoreMatch] = useState(null);
  const [courtMatch, setCourtMatch] = useState(null);
  const [targetMatchId, setTargetMatchId] = useState(null);
  const [targetPaymentAthlete, setTargetPaymentAthlete] = useState(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => { localStorage.setItem(ACTIVE_KEY, activeId); }, [activeId]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 9000);
    return () => clearTimeout(timer);
  }, [notice]);

  const attempt = async action => {
    try {
      return await action();
    } catch (err) {
      showError(err.message);
      return null;
    }
  };

  const openTournament = async id => {
    if (id === activeId) return;
    if (!(await t.flush())) {
      showError('Há alterações ainda não salvas neste torneio. Aguarde a conexão voltar antes de trocar.');
      return;
    }
    setActiveId(id);
    setSelectedCategoryId('');
    setActiveTab('teams');
  };

  const createTournament = info => attempt(async () => {
    const { id } = await api('POST', '/admin/api/tournaments', info);
    await loadList();
    await openTournament(id);
    setActiveTab('categories');
  });

  const importBackup = backup => attempt(async () => {
    const { id } = await api('POST', '/admin/api/tournaments/import', backup);
    await loadList();
    await openTournament(id);
    setModal(null);
    setNotice({ text: 'Backup restaurado como um novo torneio.', tone: 'ok' });
  });

  const clearTournament = id => {
    const name = tournaments.find(x => x.id === id)?.eventInfo?.name || 'Torneio';
    if (!window.confirm(`Limpar todos os dados do torneio "${name}"?\n\nDuplas, pagamentos, despesas, chaves e placares serão apagados para todos. As categorias serão mantidas.`)) return;
    attempt(async () => {
      if (id === activeId) await t.flush();
      await api('POST', `/admin/api/tournaments/${id}/clear`, {});
      if (id === activeId) await t.reload();
      await loadList();
    });
  };

  const deleteTournament = id => {
    const name = tournaments.find(x => x.id === id)?.eventInfo?.name || 'Torneio';
    if (!window.confirm(`Excluir permanentemente o torneio "${name}"?\nEsta ação não poderá ser desfeita.`)) return;
    attempt(async () => {
      await api('DELETE', `/admin/api/tournaments/${id}`);
      const list = await loadList();
      if (id === activeId) {
        setActiveId(list[0]?.id || '');
        setActiveTab('teams');
      }
    });
  };

  const patchMeta = patch => attempt(async () => {
    const result = await api('PATCH', `/admin/api/tournaments/${activeId}`, patch);
    t.setMeta(m => ({ ...m, ...result }));
  });

  const openManager = () => {
    setModal('manager');
    attempt(loadList);
  };

  const activeCategoryId = categories.some(c => c.id === selectedCategoryId) ? selectedCategoryId : categories[0]?.id || '';
  const currentCategory = categories.find(c => c.id === activeCategoryId) || null;
  const currentBracket = brackets[activeCategoryId] || null;

  const goToMatch = (categoryId, matchId) => {
    setSelectedCategoryId(categoryId);
    setTargetMatchId(matchId);
    setActiveTab('bracket');
    setModal(null);
    setTimeout(() => setTargetMatchId(null), 4500);
  };

  const goToPayment = (teamId, playerNum = 1) => {
    if (!can(user, 'manageFinancial')) return;
    setTargetPaymentAthlete({ teamId, playerNum, timestamp: Date.now() });
    setActiveTab('payments');
    setTimeout(() => setTargetPaymentAthlete(null), 15000);
  };

  const saveScore = (matchId, score1, score2, sets, matchCategoryId, options = {}) => attempt(async () => {
    const categoryId = matchCategoryId || courtMatch?.categoryId || scoreMatch?.categoryId || activeCategoryId;
    const wasCompleted = checkIsTournamentCompleted(brackets);
    const result = { score1, score2, sets, options };
    let saved;
    try {
      saved = await t.saveScore(categoryId, matchId, result);
    } catch (err) {
      if (err.code !== 'RESULTS_LOST') throw err;
      if (!window.confirm(`${err.message}\n\nCorrigir mesmo assim?`)) return;
      saved = await t.saveScore(categoryId, matchId, { ...result, confirmLoss: true });
    }
    if (!wasCompleted && checkIsTournamentCompleted({ ...brackets, [categoryId]: saved })) {
      setNotice({ text: 'Todos os jogos das chaves sorteadas foram finalizados. O pódio já aparece na página pública.', tone: 'ok' });
    }
  });

  const updateCourt = (matchId, court, matchCategoryId) => attempt(() => t.saveCourt(matchCategoryId || activeCategoryId, matchId, court));

  const changePlannedCourt = changes => attempt(() => t.savePlannedCourts({ changes }));
  const resetPlannedMatches = () => attempt(() => t.savePlannedCourts({ reset: true }));

  const resetBracket = categoryId => {
    const id = categoryId || activeCategoryId;
    const name = categories.find(c => c.id === id)?.name;
    if (window.confirm(`Cancelar o sorteio da categoria "${name}"? Todos os confrontos e placares dela serão apagados.`)) {
      attempt(() => t.resetBracket(id));
    }
  };

  const applyDraw = (categoryId, teamIds) => attempt(async () => {
    await t.draw(categoryId, teamIds);
    setSelectedCategoryId(categoryId);
    setActiveTab('bracket');
    setModal(null);
  });

  const summaries = tournaments.map(x => (x.id === activeId && eventInfo
    ? { ...x, eventInfo, counts: { categories: categories.length, teams: teams.length, brackets: Object.keys(brackets).length } }
    : x));

  const arena = (
    <ArenaLiveDisplay
      eventInfo={eventInfo || undefined}
      brackets={brackets}
      categories={categories}
      teams={teams}
      isOpen
      onClose={() => (modal === 'arena' ? setModal(null) : setActiveTab('bracket'))}
      onSelectUpcomingMatch={goToMatch}
      onOpenScoreModal={(categoryId, match) => setScoreMatch({ ...match, categoryId })}
      onUpdateCourt={updateCourt}
      isReadOnly={!can(user, 'manageMatches')}
    />
  );

  const isTopBarFixed = isMobile || topBar.isPinned;
  // Com alterações sem salvar a barra fica à vista, para o aviso não passar despercebido
  const isTopBarOpen = isTopBarFixed || topBar.isOpen || t.saveState === 'offline';

  return (
    <div className="flex h-screen overflow-hidden bg-[#0B0F17] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        categories={categories}
        selectedCategoryId={activeCategoryId}
        setSelectedCategoryId={setSelectedCategoryId}
        tournaments={summaries}
        activeTournamentId={activeId}
        onSelectTournament={openTournament}
        onOpenTournamentManager={openManager}
        onClearTournament={clearTournament}
        onOpenNewTournamentModal={() => setModal('create')}
        onOpenSettingsModal={() => setModal('settings')}
        onOpenUserManager={() => setModal('users')}
        currentUser={user}
        onChangePassword={() => setModal('password')}
        onLogout={() => attempt(async () => {
          if (!(await t.flush()) && !window.confirm('Há alterações não salvas. Sair mesmo assim e perdê-las?')) return;
          await api('POST', '/admin/api/logout', {});
          window.location.reload();
        })}
        teamsCount={teams.filter(x => x.categoryId === activeCategoryId).length}
        hasBracket={Boolean(currentBracket)}
        isOpen={isMobileSidebarOpen}
        isMobile={isMobile}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      <div className="relative flex-1 flex flex-col min-w-0 h-screen">
        <div
          {...(isMobile ? {} : topBar.containerProps)}
          className={isTopBarFixed ? 'relative z-30 flex-shrink-0' : 'absolute inset-x-0 top-0 h-1.5 z-30'}
        >
        {!isTopBarFixed && (
          <button
            type="button"
            onClick={() => topBar.open()}
            aria-expanded={isTopBarOpen}
            aria-label="Abrir barra superior"
            title={eventInfo?.name || 'Painel'}
            className={`no-print absolute top-0 left-1/2 -translate-x-1/2 h-5 w-20 rounded-b-xl bg-slate-900 border border-t-0 border-amber-500/50 text-amber-300 flex items-center justify-center shadow-lg transition-opacity ${isTopBarOpen ? 'opacity-0 pointer-events-none' : ''}`}
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        )}
        <header className={`bg-[#0d121c]/95 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 shadow-md transition-all duration-200 ${isTopBarFixed ? '' : 'absolute inset-x-0 top-0'} ${isTopBarOpen ? '' : '-translate-y-full invisible'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              className="md:hidden p-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-300"
              title="Abrir Menu Lateral"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-black text-white text-sm sm:text-base tracking-tight truncate flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400 flex-shrink-0" />
              <span className="truncate">{eventInfo?.name || 'Painel'}</span>
            </span>
          </div>
          {t.meta && (
            <div className="flex items-center gap-3 flex-shrink-0">
              <SaveStatus state={t.saveState} />
              <PublishControl meta={t.meta} canEdit={can(user, 'manageTournaments')} onChange={patchMeta} />
              {!isMobile && <PinButton isPinned={topBar.isPinned} onClick={topBar.togglePin} name="menu superior" />}
            </div>
          )}
        </header>
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 w-full flex-1">
          {!activeId && (
            <div className="glass-panel p-12 rounded-3xl text-center space-y-4 max-w-xl mx-auto border border-slate-800">
              <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
              <h2 className="text-xl font-bold text-white font-display">Nenhum torneio cadastrado</h2>
              {can(user, 'manageTournaments') ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <button onClick={() => setModal('create')} className="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm">Criar torneio</button>
                  {user.role === 'ADMIN' && (
                    <button onClick={() => setModal('settings')} className="px-5 py-2.5 rounded-xl bg-slate-800 text-slate-200 font-bold text-sm">Restaurar backup</button>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-400">Aguarde a organização criar o torneio.</p>
              )}
            </div>
          )}
          {t.loading && <p className="text-center text-amber-400 font-bold py-20">Carregando torneio...</p>}

          {eventInfo && activeTab === 'teams' && (
            <TeamsManager
              teams={teams}
              setTeams={setTeams}
              categories={categories}
              selectedCategoryId={activeCategoryId}
              setSelectedCategoryId={setSelectedCategoryId}
              isAddModalOpen={isAddTeamModalOpen}
              setIsAddModalOpen={setIsAddTeamModalOpen}
              eventInfo={eventInfo}
              onGoToPayments={goToPayment}
              onGoToCategories={() => setActiveTab('categories')}
              isReadOnly={!can(user, 'manageTeams')}
              canFinancial={can(user, 'manageFinancial')}
              drawnCategoryIds={Object.keys(brackets)}
              isPublished={Boolean(t.meta?.published)}
            />
          )}
          {eventInfo && activeTab === 'payments' && can(user, 'manageFinancial') && (
            <PaymentControl
              teams={teams}
              setTeams={setTeams}
              categories={categories}
              eventInfo={eventInfo}
              setEventInfo={setEventInfo}
              targetPaymentAthlete={targetPaymentAthlete}
            />
          )}
          {eventInfo && activeTab === 'bracket' && (
            <TournamentBracket
              bracket={currentBracket}
              allBrackets={brackets}
              category={currentCategory}
              categories={categories}
              selectedCategoryId={activeCategoryId}
              setSelectedCategoryId={setSelectedCategoryId}
              courts={schedule.activeCourts}
              targetMatchId={targetMatchId}
              onOpenScoreModal={match => setScoreMatch({ ...match, categoryId: activeCategoryId })}
              onOpenCourtScoreboard={match => setCourtMatch({ ...match, categoryId: activeCategoryId })}
              onOpenDrawModal={categoryId => {
                if (categoryId) setSelectedCategoryId(categoryId);
                setModal('draw');
              }}
              onResetBracket={resetBracket}
              onOpenLiveArena={() => setModal('arena')}
              onUpdateCourt={updateCourt}
              isReadOnly={!can(user, 'manageMatches')}
              canDraw={can(user, 'drawBracket')}
              shareSlug={t.meta?.published ? t.meta.slug : null}
              schedule={schedule}
              onChangePlannedCourt={can(user, 'manageMatches') ? changePlannedCourt : null}
            />
          )}
          {eventInfo && activeTab === 'schedule' && (
            <ScheduleManager
              categories={categories}
              teams={teams}
              brackets={brackets}
              eventInfo={eventInfo}
              setEventInfo={setEventInfo}
              isReadOnly={!can(user, 'manageSchedule')}
              onChangePlannedCourt={can(user, 'manageMatches') ? changePlannedCourt : null}
              onResetPlanned={can(user, 'manageMatches') ? resetPlannedMatches : null}
            />
          )}
          {eventInfo && activeTab === 'standings' && (
            <FinalStandings bracket={currentBracket} category={currentCategory} onGoToBracket={() => setActiveTab('bracket')} />
          )}
          {eventInfo && activeTab === 'uniforms' && can(user, 'manageTeams') && (
            <UniformManager teams={teams} setTeams={setTeams} categories={categories} eventInfo={eventInfo} />
          )}
          {eventInfo && activeTab === 'categories' && (
            <CategoryManager
              categories={categories}
              setCategories={setCategories}
              teams={teams}
              setTeams={setTeams}
              canFinancial={can(user, 'manageFinancial')}
              selectedCategoryId={activeCategoryId}
              setSelectedCategoryId={setSelectedCategoryId}
              onGoToTeams={() => setActiveTab('teams')}
              isReadOnly={!can(user, 'manageCategories')}
            />
          )}
          {eventInfo && activeTab === 'reports' && (
            <ReportsCenter
              teams={teams}
              categories={categories}
              brackets={brackets}
              eventInfo={eventInfo}
              canFinancial={can(user, 'manageFinancial')}
            />
          )}
          {eventInfo && activeTab === 'arena' && arena}
        </main>
        </div>
      </div>

      <TournamentManagerModal
        isOpen={modal === 'manager'}
        onClose={() => setModal(null)}
        tournaments={summaries}
        activeTournamentId={activeId}
        onSelectTournament={openTournament}
        onClearTournament={clearTournament}
        onDeleteTournament={deleteTournament}
        onOpenCreateModal={() => setModal('create')}
        isReadOnly={!can(user, 'manageTournaments')}
      />
      <CreateTournamentModal isOpen={modal === 'create'} onClose={() => setModal(null)} onCreateTournament={createTournament} />
      <DrawModal
        isOpen={modal === 'draw'}
        onClose={() => setModal(null)}
        teams={teams}
        categories={categories}
        selectedCategoryId={activeCategoryId}
        setSelectedCategoryId={setSelectedCategoryId}
        onApplyDraw={applyDraw}
        onGoToPayments={can(user, 'manageFinancial') ? () => setActiveTab('payments') : undefined}
      />
      <SettingsBackupModal
        isOpen={modal === 'settings'}
        onClose={() => setModal(null)}
        eventInfo={eventInfo}
        setEventInfo={setEventInfo}
        categories={categories}
        teams={teams}
        brackets={brackets}
        onImport={importBackup}
        canImport={user.role === 'ADMIN'}
      />
      <MatchScoreModal
        match={scoreMatch}
        isOpen={Boolean(scoreMatch)}
        onClose={() => setScoreMatch(null)}
        onSaveScore={saveScore}
        category={categories.find(c => c.id === scoreMatch?.categoryId) || currentCategory}
      />
      <CourtScoreboard
        match={courtMatch}
        category={categories.find(c => c.id === courtMatch?.categoryId) || currentCategory}
        isOpen={Boolean(courtMatch)}
        onClose={() => setCourtMatch(null)}
        onSaveScore={saveScore}
      />
      {modal === 'arena' && eventInfo && activeTab !== 'arena' && arena}
      {modal === 'password' && (
        <ChangePasswordModal
          username={user.username}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            setNotice({ text: 'Senha trocada. Os outros aparelhos precisarão entrar de novo.', tone: 'ok' });
          }}
        />
      )}
      {modal === 'users' && <UserManagerModal onClose={() => setModal(null)} currentUser={user} />}

      {notice && (
        <div
          role="alert"
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[92vw] max-w-lg p-3.5 rounded-2xl border shadow-2xl flex items-start gap-3 text-sm font-semibold ${
            notice.tone === 'error' ? 'bg-rose-950 border-rose-500/60 text-rose-100' : 'bg-emerald-950 border-emerald-500/60 text-emerald-100'
          }`}
        >
          <span className="flex-1">{notice.text}</span>
          <button onClick={() => setNotice(null)} title="Fechar"><X className="w-4 h-4" /></button>
        </div>
      )}
    </div>
  );
}
