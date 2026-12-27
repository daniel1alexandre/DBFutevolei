export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const conflict = () =>
  new HttpError(409, 'Outra pessoa alterou estes dados ao mesmo tempo.', 'CONFLICT');

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function readJson(request, maxBytes) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw new HttpError(413, 'Dados grandes demais.');
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // cai no erro abaixo
  }
  throw new HttpError(400, 'Dados inválidos.');
}

// Impede que outro site use a sessão de quem está logado
export function assertSameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, 'Origem não permitida.');
}
