import { useCallback, useEffect, useRef, useState } from 'react';
import { api, clientId } from './client';
import { applySaved, buildChanges, createBase } from './changes';
import { openLive } from './live';
import { normalizeEventInfo } from '../utils/eventInfo';

const EMPTY = { eventInfo: null, categories: [], teams: [], brackets: {} };

/**
 * Carrega um torneio e mantém painel e servidor iguais.
 * Informações, categorias e duplas são salvas sozinhas; chaves e placares passam pelo servidor na hora.
 */
export function useTournament(id, user, onError) {
  const [state, setState] = useState(EMPTY);
  const [meta, setMeta] = useState(null);
  const [saveState, setSaveState] = useState('saved'); // saved | saving | offline
  const local = useRef(EMPTY);
  const base = useRef(null);
  const saving = useRef(null);
  const timer = useRef(null);
  const staleRemote = useRef(false);
  const currentId = useRef(id);
  const notify = useRef(onError);
  useEffect(() => { notify.current = onError; }, [onError]);

  const update = useCallback(patch => {
    local.current = { ...local.current, ...patch };
    setState(local.current);
  }, []);

  const load = useCallback(async ({ force = false } = {}) => {
    const wanted = currentId.current;
    if (!wanted) return;
    const server = await api('GET', `/admin/api/tournaments/${wanted}`);
    if (currentId.current !== wanted) return;
    const brackets = Object.fromEntries(server.brackets.map(b => [b.id, b.data]));
    setMeta({ id: server.id, slug: server.slug, published: server.published, registrationOpen: server.registrationOpen });

    // Não passa por cima do que a pessoa está digitando: salva primeiro e recarrega depois
    if (!force && base.current && (saving.current || buildChanges(base.current, local.current, user))) {
      staleRemote.current = true;
      update({ brackets });
      return;
    }
    staleRemote.current = false;
    const next = {
      eventInfo: normalizeEventInfo(Object.assign({}, ...server.parts.map(p => p.data))),
      categories: server.categories.map(c => c.data),
      teams: server.teams.map(t => ({ ...t.data, id: t.id })),
      brackets,
    };
    base.current = createBase({ ...server, teams: server.teams.map(t => ({ ...t, data: { ...t.data, id: t.id } })) }, next);
    update(next);
  }, [update, user]);

  // Devolve true quando não sobrou nada por salvar
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    while (saving.current) await saving.current;
    if (!base.current) return true;
    const changes = buildChanges(base.current, local.current, user);
    if (!changes) {
      setSaveState('saved');
      if (staleRemote.current) await load().catch(err => notify.current(err.message));
      return true;
    }
    const target = currentId.current;
    const targetBase = base.current;
    setSaveState('saving');
    saving.current = (async () => {
      try {
        const { versions } = await api('POST', `/admin/api/tournaments/${target}/changes`, changes);
        applySaved(targetBase, changes, versions);
        return true;
      } catch (err) {
        if (err.status === 0 || err.status >= 500 || err.code === 'LOGIN') {
          setSaveState('offline');
          if (err.code === 'LOGIN') notify.current(err.message);
          timer.current = setTimeout(() => flush(), 5000);
          return false;
        }
        notify.current(err.code === 'CONFLICT'
          ? 'Outra pessoa alterou o mesmo item agora há pouco. Mostramos a versão dela; confira e refaça sua alteração se precisar.'
          : err.message);
        await load({ force: true }).catch(() => {});
        setSaveState('saved');
        return true;
      } finally {
        saving.current = null;
      }
    })();
    const settled = await saving.current;
    return settled ? flush() : false;
  }, [load, user]);

  const edit = useCallback(key => value => {
    update({ [key]: typeof value === 'function' ? value(local.current[key]) : value });
    setSaveState(s => (s === 'offline' ? s : 'saving'));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(), 600);
  }, [flush, update]);

  const setEventInfo = useCallback(v => edit('eventInfo')(v), [edit]);
  const setCategories = useCallback(v => edit('categories')(v), [edit]);
  const setTeams = useCallback(v => edit('teams')(v), [edit]);

  useEffect(() => {
    currentId.current = id;
    base.current = null;
    local.current = EMPTY;
    setState(EMPTY);
    setMeta(null);
    if (!id) return undefined;
    load({ force: true }).catch(err => notify.current(err.message));
    const refresh = () => load().catch(() => {});
    return openLive(`/admin/api/tournaments/${id}/live`, {
      onMessage: msg => { if (msg.by !== clientId) refresh(); },
      onReconnect: refresh,
    });
  }, [id, load]);

  useEffect(() => {
    const warn = e => {
      if (base.current && buildChanges(base.current, local.current, user)) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [user]);

  // Chaves: o servidor calcula e devolve o resultado
  const bracketAction = useCallback(async (method, categoryId, path, body) => {
    await flush();
    const result = await api(method, `/admin/api/tournaments/${currentId.current}/brackets/${encodeURIComponent(categoryId)}${path}`, body);
    const brackets = { ...local.current.brackets };
    if (result.data) brackets[categoryId] = result.data;
    else delete brackets[categoryId];
    update({ brackets });
    return result.data;
  }, [flush, update]);

  const savePlannedCourts = useCallback(async body => {
    await flush();
    const { brackets } = await api('POST', `/admin/api/tournaments/${currentId.current}/planned-courts`, body);
    update({ brackets: { ...local.current.brackets, ...brackets } });
    return true;
  }, [flush, update]);

  return {
    ...state,
    savePlannedCourts,
    meta,
    setMeta,
    saveState,
    loading: Boolean(id) && !state.eventInfo,
    setEventInfo,
    setCategories,
    setTeams,
    flush,
    reload: () => load({ force: true }),
    draw: (cat, teamIds) => bracketAction('POST', cat, '/draw', { teamIds }),
    resetBracket: cat => bracketAction('DELETE', cat, ''),
    saveScore: (cat, matchId, body) => bracketAction('POST', cat, `/matches/${encodeURIComponent(matchId)}/score`, body),
    saveCourt: (cat, matchId, court) => bracketAction('POST', cat, `/matches/${encodeURIComponent(matchId)}/court`, { court }),
  };
}
