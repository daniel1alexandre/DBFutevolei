export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Identifica esta aba, para ela não recarregar por causa das próprias alterações
export const clientId = crypto.randomUUID();

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: {
        'X-Client-Id': clientId,
        'X-Requested-With': 'XMLHttpRequest',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Sem conexão com a internet.', 0, 'OFFLINE');
  }
  if (res.status === 401) {
    throw new ApiError('Sua sessão terminou. Abra o painel em outra aba e entre de novo; depois volte aqui.', 401, 'LOGIN');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || 'Erro inesperado. Tente novamente.', res.status, data?.code);
  return data;
}
