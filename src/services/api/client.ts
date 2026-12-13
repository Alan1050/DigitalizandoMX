import { getFirebaseIdToken } from '../../lib/firebase/auth';

const baseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '');

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code; }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!baseUrl) throw new Error('La API no está configurada. Define VITE_API_BASE_URL.');
  const token = await getFirebaseIdToken();
  const response = await fetch(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
    ...init,
    headers: { ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), Authorization: `Bearer ${token}`, ...init.headers },
  });
  const body = await response.json().catch(() => undefined) as { error?: { code?: string; message?: string } } | undefined;
  if (!response.ok) throw new ApiRequestError(body?.error?.message ?? `La API respondió HTTP ${response.status}.`, response.status, body?.error?.code);
  return body as T;
}

/** Public, read-only Worker endpoint; never sends a Firebase token or private data. */
export async function publicApiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!baseUrl) throw new Error('La API no está configurada. Define VITE_API_BASE_URL.');
  const response = await fetch(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
    ...init,
    headers: { Accept: 'application/json', ...init.headers },
  });
  const body = await response.json().catch(() => undefined) as { error?: { code?: string; message?: string } } | undefined;
  if (!response.ok) throw new ApiRequestError(body?.error?.message ?? `La API respondió HTTP ${response.status}.`, response.status, body?.error?.code);
  return body as T;
}
