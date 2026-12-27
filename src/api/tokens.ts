// Access tokens live only in this tab's memory, out of reach of storage-reading scripts;
// a page load restores them from the Secure HttpOnly refresh cookie. Only the selected
// company reference survives a reload, so the restored session reopens the same company.
export interface TokenPair {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  baseAccessToken?: string;
  profileReference?: string;
}
const PROFILE_KEY = 'obs.profile';
const LEGACY_KEYS = ['obs.session', 'mintbank.tokens'];
let memory: TokenPair | null = null;
let generation = 0;
export function sessionGeneration(): number { return generation; }
export function loadTokens(): TokenPair | null { return memory; }
/** The live company, or before a restore the one this tab had selected. */
export function selectedProfile(): string | undefined {
  if (memory) return memory.profileReference;
  try { return sessionStorage.getItem(PROFILE_KEY) ?? undefined; } catch { return undefined; }
}
export function saveTokens(tokens: TokenPair): void {
  memory = tokens;
  try {
    for (const key of LEGACY_KEYS) sessionStorage.removeItem(key);
    if (tokens.profileReference) sessionStorage.setItem(PROFILE_KEY, tokens.profileReference);
    else sessionStorage.removeItem(PROFILE_KEY);
  } catch { /* the company is selected again after a reload */ }
}
export function clearTokens(): void {
  generation++;
  memory = null;
  try {
    for (const key of [PROFILE_KEY, ...LEGACY_KEYS]) sessionStorage.removeItem(key);
  } catch { /* storage may be unavailable */ }
}
export function isAuthenticated(): boolean { return !!loadTokens()?.accessToken; }
export function accessClaims(token = loadTokens()?.accessToken): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const encoded = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')));
  } catch { return null; }
}
/** A bearer whose `exp` falls inside the margin must be refreshed before use. */
export function accessExpiring(token: string | undefined, marginMs = 15000): boolean {
  const expires = accessClaims(token)?.exp;
  return typeof expires === 'number' && expires * 1000 <= Date.now() + marginMs;
}
export function currentSysUserId(): string | null {
  const id = accessClaims()?.sub;
  return typeof id === 'string' ? id : null;
}
