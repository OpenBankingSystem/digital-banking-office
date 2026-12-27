import { useCallback, useEffect, useRef, useState } from 'react';

const SECTIONS = new Set(['dashboard', 'accounts', 'payments', 'signatures', 'acquiring', 'deposits', 'budget', 'recurring', 'payouts', 'tickets', 'statements', 'currency', 'company', 'access', 'profile', 'notifications']);
const PANEL_STATE = 'dboPagePanel';

export function readOfficePath(): string[] {
  const path = window.location.hash.replace(/^#\/?/, '').split('/');
  if (!SECTIONS.has(path[0])) return ['dashboard'];
  try { return path.map(decodeURIComponent); }
  catch { return ['dashboard']; }
}

/** Hash routes work with both the development server and a static deployment. */
export function useOfficeNavigation() {
  const [path, setPath] = useState(readOfficePath);
  useEffect(() => {
    const update = () => setPath(readOfficePath());
    window.addEventListener('popstate', update);
    window.addEventListener('hashchange', update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener('hashchange', update);
    };
  }, []);
  const navigate = useCallback((section: string, id?: string) => {
    const next = [SECTIONS.has(section) ? section : 'dashboard', ...(id ? [id] : [])];
    const hash = `#/${next.map(encodeURIComponent).join('/')}`;
    if (window.location.hash !== hash) window.history.pushState({}, '', hash);
    setPath(next);
    window.dispatchEvent(new Event('dbo:navigate'));
  }, []);
  return { path, navigate };
}

/** Transient forms get a browser-back step without putting entered data in URLs. */
export function usePageBack(active: boolean, onBack: () => void): void {
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    if (!active) return;
    const marker = crypto.randomUUID();
    let mounted = true;
    let pushed = false;
    // StrictMode replays effects before this microtask; only the live form adds an entry.
    queueMicrotask(() => {
      if (!mounted) return;
      window.history.pushState({ ...window.history.state, [PANEL_STATE]: marker }, '', window.location.href);
      pushed = true;
    });
    const pop = () => {
      if (window.history.state?.[PANEL_STATE] !== marker) back.current();
    };
    const leave = () => back.current();
    window.addEventListener('popstate', pop);
    window.addEventListener('dbo:navigate', leave);
    return () => {
      mounted = false;
      window.removeEventListener('popstate', pop);
      window.removeEventListener('dbo:navigate', leave);
      // A section change has its own history entry and must never be undone here.
      if (pushed && window.history.state?.[PANEL_STATE] === marker) window.history.back();
    };
  }, [active]);
}
