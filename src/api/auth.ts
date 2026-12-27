import { api, ApiError, refreshBaseSession, refreshSession, sessionRejected } from './client';
import { accessClaims, accessExpiring, clearTokens, loadTokens, saveTokens, selectedProfile, sessionGeneration, TokenPair } from './tokens';
export interface Challenge {
  attemptReference: string;
  factor: string;
  expiresAt: string;
  maskedDestination: string;
}
export interface CorporateProfile {
  profileReference: string;
  legalEntityReference: string;
  legalEntityName: string;
  position: string;
}
// Tabs share the refresh cookie. After a sign-in or sign-out in another tab, this tab drops
// its own bearer and restores whatever session the cookie names now.
const SESSION_CHANNEL = 'obs.auth';
let sessionListener: BroadcastChannel | null = null;
export function setSessionChangedHandler(fn: (() => void) | null): void {
  sessionListener?.close();
  sessionListener = null;
  if (!fn || typeof BroadcastChannel !== 'function') return;
  const channel = new BroadcastChannel(SESSION_CHANNEL);
  channel.onmessage = (event: MessageEvent) => {
    // A sign-out elsewhere leaves a tab without a session (e.g. mid sign-in) untouched.
    if (event.data === 'signed-out' && !loadTokens()) return;
    clearTokens(); fn();
  };
  sessionListener = channel;
}
function announceSessionChange(change: 'signed-in' | 'signed-out'): void {
  if (typeof BroadcastChannel !== 'function') return;
  // The sending instance never receives its own message, so reuse this tab's listener.
  if (sessionListener) { sessionListener.postMessage(change); return; }
  const channel = new BroadcastChannel(SESSION_CHANNEL);
  channel.postMessage(change);
  channel.close();
}
export function login(identifier: string, password: string): Promise<Challenge> {
  clearTokens();
  return api.post<Challenge>('/api/auth/login', { identifier, password }, { auth: false });
}
export async function verifyMfa(attemptReference: string, proof: string): Promise<TokenPair> {
  const tokens = await api.post<TokenPair>('/api/auth/mfa/verify', {
    attemptReference, proof, requestId: crypto.randomUUID(),
  }, { auth: false });
  if (!tokens.accessToken) throw new ApiError(502, 'Invalid authentication response');
  saveTokens({ ...tokens, baseAccessToken: tokens.accessToken });
  announceSessionChange('signed-in');
  return tokens;
}
export async function profiles(): Promise<CorporateProfile[]> {
  const result: CorporateProfile[] = [];
  const visited = new Set<string>();
  let pageToken = '';
  do {
    const page = await api.get<{ profiles: CorporateProfile[]; nextPageToken: string }>('/api/auth/profiles', {
      query: { pageSize: 100, pageToken },
    });
    result.push(...page.profiles);
    pageToken = page.nextPageToken ?? '';
    if (pageToken && visited.has(pageToken)) throw new ApiError(502, 'Invalid profile pagination');
    if (pageToken) visited.add(pageToken);
  } while (pageToken);
  return result;
}
export function currentProfile(): string | null { return selectedProfile() ?? null; }
export async function profileSwitch(profileReference: string, signal?: AbortSignal): Promise<TokenPair> {
  const selected = await api.post<{ accessToken: string; tokenType: string }>('/api/auth/profiles/select', { profileReference }, { signal });
  signal?.throwIfAborted();
  if (!selected.accessToken) throw new ApiError(502, 'Invalid corporate session response');
  const current = loadTokens();
  if (!current) throw new ApiError(401, 'Session expired');
  const exp = accessClaims(selected.accessToken)?.exp;
  const tokens: TokenPair = {
    ...current, ...selected, baseAccessToken: current.baseAccessToken ?? current.accessToken,
    profileReference, expiresIn: typeof exp === 'number' ? Math.max(0, exp - Math.floor(Date.now() / 1000)) : current.expiresIn,
  };
  saveTokens(tokens); return tokens;
}
/** False when Auth refuses the cookie; an unreachable or throttled Auth rejects so the UI can retry. */
export async function restoreSession(): Promise<boolean> {
  try { await refreshSession(); return true; }
  catch (error) {
    if (!sessionRejected(error)) throw error;
    clearTokens(); return false;
  }
}
/**
 * Auth revokes only with a valid bearer; otherwise the HttpOnly refresh cookie keeps
 * the session alive and the next page load restores it. Renew an expired bearer first.
 */
export async function logout(): Promise<void> {
  const generation = sessionGeneration();
  const current = loadTokens();
  let accessToken = current?.baseAccessToken ?? current?.accessToken;
  let renewed = false;
  const renew = async (): Promise<boolean> => {
    renewed = true;
    try { accessToken = (await refreshBaseSession()).accessToken; return true; }
    catch (error) {
      // The cookie no longer names a live session: there is nothing left to revoke.
      if (error instanceof ApiError && error.status === 401) return false;
      throw error;
    }
  };
  const revoke = () => api.post('/api/auth/logout', {}, { auth: false, accessToken });
  try {
    if ((!accessToken || accessExpiring(accessToken)) && !await renew()) return;
    try { await revoke(); }
    catch (error) {
      // A newer login owns the cookie now; refreshing it would end that session instead.
      if (!(error instanceof ApiError && error.status === 401) || renewed || generation !== sessionGeneration()) throw error;
      if (await renew()) await revoke();
    }
  } finally {
    if (generation === sessionGeneration()) { clearTokens(); announceSessionChange('signed-out'); }
  }
}
export async function changePassword(_oldPassword: string, _newPassword: string): Promise<void> {
  throw new ApiError(501, 'Password changes are not exposed by the connected authentication service');
}
