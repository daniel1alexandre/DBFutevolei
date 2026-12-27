// Conexão ao vivo com reconexão automática. onReconnect avisa que algo pode ter mudado enquanto estava fora do ar.
export function openLive(path, { onMessage, onReconnect, onStatus }) {
  let ws, retry, stopped = false, failures = 0, connectedBefore = false;

  const connect = () => {
    ws = new WebSocket(`${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}${path}`);
    ws.onopen = () => {
      failures = 0;
      onStatus?.(true);
      if (connectedBefore) onReconnect?.();
      connectedBefore = true;
    };
    ws.onmessage = e => {
      if (e.data !== 'pong') onMessage(JSON.parse(e.data));
    };
    ws.onclose = () => {
      if (stopped) return;
      onStatus?.(false);
      // O sorteio no tempo evita que todos os celulares voltem no mesmo instante
      retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** failures++) * (0.5 + Math.random()));
    };
  };
  connect();
  const ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), 30000);

  return () => {
    stopped = true;
    clearInterval(ping);
    clearTimeout(retry);
    ws.close();
  };
}
