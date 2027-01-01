import { apiUrl } from './config';
import { accessExpiring, clearTokens, loadTokens, saveTokens, selectedProfile, sessionGeneration, TokenPair } from './tokens';
export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly body?: unknown) {
    super(message); this.name = 'ApiError';
  }
}
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void { onUnauthorized = fn; }
interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  auth?: boolean;
  accessToken?: string;
  signal?: AbortSignal;
  raw?: boolean;
}
interface CsrfToken { headerName: string; token: string }
let csrf: CsrfToken | null = null;
let csrfInFlight: Promise<CsrfToken> | null = null;
async function parseError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  let message = `${res.status} ${res.statusText}`;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
      const value = body as Record<string, unknown>;
      message = String(value.message || value.code || value.error || value.detail || message);
    } catch { body = text; }
  }
  return new ApiError(res.status, message, body);
}
export async function getCsrfToken(): Promise<CsrfToken> {
  if (csrf) return csrf;
  if (!csrfInFlight) {
    csrfInFlight = (async () => {
      const res = await fetch(apiUrl('/api/auth/csrf'), { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw await parseError(res);
      const value = await res.json();
      if (typeof value.headerName !== 'string' || typeof value.token !== 'string') throw new ApiError(502, 'Invalid CSRF response');
      csrf = value; return value as CsrfToken;
    })().finally(() => { csrfInFlight = null; });
  }
  return csrfInFlight;
}
function baseContext(path: string): boolean {
  return path.startsWith('/api/auth/') || path.startsWith('/api/web/v1/users/me');
}
async function authFetch(path: string, body: unknown, token?: string): Promise<Response> {
  const send = async () => {
    const protection = await getCsrfToken();
    return fetch(apiUrl(path), {
      method: 'POST', credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', [protection.headerName]: protection.token,
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  };
  let response = await send();
  if (response.status === 403) { csrf = null; response = await send(); }
  return response;
}
const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';
/** Auth refused the cookie session or its company context. Anything else is transient. */
export function sessionRejected(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}
function endSession(): void { clearTokens(); onUnauthorized?.(); }
/**
 * Tabs share one refresh cookie. A tab presenting the secret another tab has just rotated
 * makes Auth revoke the whole session, so rotations are serialized across tabs.
 */
function acrossTabs<T>(task: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  if (!locks) return task();
  return locks.request('obs.auth.refresh', { signal: AbortSignal.timeout(30000) }, task);
}
let baseRefreshInFlight: Promise<TokenPair> | null = null;
/** Rotate the HttpOnly cookie once at a time: Auth revokes the session when a consumed secret is replayed. */
export function refreshBaseSession(): Promise<TokenPair> {
  if (!baseRefreshInFlight) {
    baseRefreshInFlight = acrossTabs(async () => {
      const res = await authFetch('/api/auth/refresh', {});
      if (!res.ok) throw await parseError(res);
      const base = await res.json() as TokenPair;
      if (!base.accessToken) throw new ApiError(502, 'Invalid session response');
      return base;
    }).finally(() => { baseRefreshInFlight = null; });
  }
  return baseRefreshInFlight;
}
let refreshInFlight: Promise<TokenPair> | null = null;
export async function refreshSession(): Promise<TokenPair> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const generation = sessionGeneration();
      const base = await refreshBaseSession();
      let next: TokenPair = { ...base, baseAccessToken: base.accessToken };
      // A company switch can finish while cookie refresh is in flight. Restore
      // the latest selected profile and check again before committing it.
      let profileReference = selectedProfile();
      while (profileReference) {
        if (generation !== sessionGeneration()) throw new DOMException('Session changed', 'AbortError');
        const selected = await authFetch('/api/auth/profiles/select', { profileReference }, base.accessToken);
        if (!selected.ok) throw await parseError(selected);
        const value = await selected.json();
        if (!value.accessToken) throw new ApiError(502, 'Invalid corporate session response');
        next = { ...next, accessToken: value.accessToken, profileReference };
        const latestProfile = selectedProfile();
        if (latestProfile === profileReference) break;
        profileReference = latestProfile;
      }
      if (generation !== sessionGeneration()) throw new DOMException('Session changed', 'AbortError');
      saveTokens(next); return next;
    })().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}
function queryString(query?: RequestOptions['query']): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.append(key, String(value));
  }
  return params.size ? `?${params}` : '';
}
async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const generation = sessionGeneration();
  const { method = 'GET', body, query, auth = true, signal, raw = false } = opts;
  const protectedMutation = path.startsWith('/api/auth/') && !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const send = async (retryAuth: boolean, retryCsrf: boolean): Promise<T> => {
    const headers: Record<string, string> = { ...opts.headers };
    // Files and forms go as they are; a file needs its own Content-Type header.
    const plain = body instanceof FormData || body instanceof Blob;
    if (body !== undefined && !plain) headers['Content-Type'] = 'application/json';
    if (protectedMutation) {
      const protection = await getCsrfToken(); headers[protection.headerName] = protection.token;
    }
    if (auth) {
      const tokens = loadTokens();
      const token = baseContext(path) ? tokens?.baseAccessToken ?? tokens?.accessToken : tokens?.accessToken;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    if (opts.accessToken) headers.Authorization = `Bearer ${opts.accessToken}`;
    const sentToken = headers.Authorization;
    const res = await fetch(apiUrl(path) + queryString(query), {
      method, headers, credentials: 'include', cache: 'no-store',
      body: plain ? body : body !== undefined ? JSON.stringify(body) : undefined, signal: signal ?? AbortSignal.timeout(15000),
    });
    if (auth && generation !== sessionGeneration()) throw new DOMException('Session changed', 'AbortError');
    if (res.status === 403 && protectedMutation && retryCsrf) { csrf = null; return send(retryAuth, false); }
    if (res.status === 401 && auth) {
      if (retryAuth) {
        const tokens = loadTokens();
        const current = baseContext(path) ? tokens?.baseAccessToken ?? tokens?.accessToken : tokens?.accessToken;
        // A concurrent request may already have rotated the session.
        if (sentToken === (current ? `Bearer ${current}` : undefined)) {
          try { await refreshSession(); } catch (error) {
            // Throttled or unreachable Auth does not end the session: report the outage instead.
            if (!sessionRejected(error)) throw error;
            endSession(); throw await parseError(res);
          }
        }
        return send(false, retryCsrf);
      }
      endSession();
      throw await parseError(res);
    }
    if (!res.ok) throw await parseError(res);
    if (raw) return res as unknown as T;
    if (res.status === 204) return undefined as T;
    const text = await res.text(); return (text ? JSON.parse(text) : undefined) as T;
  };
  const tokens = loadTokens();
  if (auth && tokens) {
    const token = baseContext(path) ? tokens.baseAccessToken ?? tokens.accessToken : tokens.accessToken;
    if (accessExpiring(token)) {
      try { await refreshSession(); } catch (error) {
        if (sessionRejected(error)) { endSession(); throw error; }
        // After a transient failure the bearer remains usable until it actually expires.
        if (isAbort(error) || accessExpiring(token, 0)) throw error;
      }
    }
  }
  return send(true, true);
}
export const api = {
  get: <T>(path: string, opts?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(path, { ...opts, method: 'GET' }),
  post: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method'>) => request<T>(path, { ...opts, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method'>) => request<T>(path, { ...opts, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method'>) => request<T>(path, { ...opts, method: 'PATCH', body }),
  delete: <T>(path: string, opts?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(path, { ...opts, method: 'DELETE' }),
};
