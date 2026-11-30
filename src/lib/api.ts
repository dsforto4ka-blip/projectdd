const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

export const API_BASE_URL = RAW_API_BASE.trim().replace(/\/$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export interface ApiError extends Error {
  code?: string;
  status?: number;
}

export async function fetchApiJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: Record<string, unknown>;
    idToken?: string;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body) headers['Content-Type'] = 'application/json';
  if (options.idToken) headers.Authorization = `Bearer ${options.idToken}`;

  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    const err: ApiError = new Error(
      'Сервер отправки кодов недоступен. На статическом хостинге (GitHub Pages) используйте регистрацию по почте и паролю, по ссылке на почту или через Google.'
    );
    err.code = 'STATIC_HOST_NO_BACKEND';
    throw err;
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err: ApiError = new Error(
      'Сервер отправки кодов не запущен на этом хостинге (GitHub Pages обслуживает только статический сайт без Node.js). Вы можете сразу зарегистрироваться по почте и паролю, по ссылке на почту или через Google.'
    );
    err.code = 'STATIC_HOST_NO_BACKEND';
    err.status = res.status;
    throw err;
  }

  const data = (await res.json().catch(() => ({}))) as T & {
    ok?: boolean;
    error?: string;
    code?: string;
  };

  if (!res.ok || data.ok === false) {
    const err: ApiError = new Error(data.error || 'Ошибка обращения к серверу.');
    err.code = data.code;
    err.status = res.status;
    throw err;
  }

  return data;
}
