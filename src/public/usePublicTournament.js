import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { openLive } from '../api/live';

const REFRESH_SPREAD_MS = 3000;

export function usePublicTournament(slug) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [isLive, setIsLive] = useState(false);
  const versions = useRef({});
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      const next = await api('GET', `/api/t/${slug}`);
      versions.current = Object.fromEntries(Object.entries(next.brackets).map(([id, b]) => [id, b.version]));
      setData({ ...next, brackets: Object.fromEntries(Object.entries(next.brackets).map(([id, b]) => [id, b.data])) });
      setError('');
    } catch (err) {
      setError(err.message);
      if (err.status === 404) setData(null);
    }
  }, [slug]);

  // Espalha as consultas para os celulares não pedirem tudo no mesmo segundo
  const loadSoon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(load, Math.random() * REFRESH_SPREAD_MS);
  }, [load]);

  const ready = Boolean(data);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!ready) return undefined;
    const close = openLive(`/api/t/${slug}/live`, {
      onStatus: setIsLive,
      onReconnect: loadSoon,
      onMessage: msg => {
        if (msg.type === 'refresh') loadSoon();
        else if (msg.type === 'unpublished') {
          setData(null);
          setError('A organização tirou este torneio do ar.');
        } else if (msg.type === 'bracket' && msg.version > (versions.current[msg.categoryId] || 0)) {
          versions.current[msg.categoryId] = msg.version;
          setData(d => d && { ...d, brackets: { ...d.brackets, [msg.categoryId]: msg.data } });
        }
      },
    });
    return () => {
      clearTimeout(timer.current);
      close();
    };
  }, [ready, slug, loadSoon]);

  return { data, error, isLive, reload: load };
}
