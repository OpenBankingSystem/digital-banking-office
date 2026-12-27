// Same-origin OBS gateway requests preserve Secure auth cookies and avoid CORS.
const env = (import.meta as any).env ?? {};
export const API_BASE_URL: string = (env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
export const WS_BASE_URL: string = (env.VITE_WS_BASE_URL || API_BASE_URL).replace(/\/+$/, '');
export const REQUIRE_API = true;
export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
