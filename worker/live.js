import { DurableObject } from 'cloudflare:workers';

// Um objeto por torneio: mantém as conexões abertas e repassa as mudanças.
export class TournamentLive extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const audience = new URL(request.url).searchParams.get('audience') === 'admin' ? 'admin' : 'public';
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [audience]);
    return new Response(null, { status: 101, webSocket: client });
  }

  send(audience, message) {
    const text = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets(audience)) {
      try {
        ws.send(text);
      } catch {
        // conexão já encerrada
      }
    }
  }

  closePublic() {
    this.send('public', { type: 'unpublished' });
    for (const ws of this.ctx.getWebSockets('public')) ws.close(4001, 'Torneio não publicado');
  }

  webSocketMessage() {
    // Só o servidor envia informações por aqui.
  }

  webSocketClose(ws) {
    try {
      ws.close();
    } catch {
      // já encerrada
    }
  }
}

export const liveFor = (env, tournamentId) => env.LIVE.get(env.LIVE.idFromName(tournamentId));

export function connectLive(request, env, tournamentId, audience) {
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Esperado WebSocket', { status: 426 });
  const url = new URL(request.url);
  url.search = `?audience=${audience}`;
  return liveFor(env, tournamentId).fetch(new Request(url, request));
}
