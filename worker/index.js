import { handleAdmin } from './admin.js';
import { handlePublic } from './public.js';
import { HttpError, json } from './http.js';

export { TournamentLive } from './live.js';

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    try {
      if (path.startsWith('/admin/api/')) return await handleAdmin(request, env, ctx, path.slice('/admin/api'.length));
      if (path.startsWith('/api/')) return await handlePublic(request, env, ctx, path.slice('/api'.length));
      throw new HttpError(404, 'Não encontrado.');
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, code: err.code }, err.status);
      console.error(err);
      return json({ error: 'Erro interno. Tente novamente.' }, 500);
    }
  },
};
