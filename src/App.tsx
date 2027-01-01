import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Language } from './types';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { useIdleLimit } from './idle';
import { authApi, isAuthenticated, setUnauthorizedHandler } from './api';

const AccountOpeningView = lazy(() => import('./components/AccountOpeningView').then(module => ({ default: module.AccountOpeningView })));

export default function App() {
  // Global Language context
  const [currentLanguage, setCurrentLanguage] = useState<Language>('uk');
  useEffect(() => { document.documentElement.lang = currentLanguage; }, [currentLanguage]);
  const [isOpeningAccount, setIsOpeningAccount] = useState(false);

  const [hasSession, setHasSession] = useState(isAuthenticated);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [endedIdle, setEndedIdle] = useState(false);
  
  // Track active legal entity after business sign-in
  const [activeLegalEntityId, setActiveLegalEntityId] = useState<string>(authApi.currentProfile() ?? '');

  const handleLoginSuccess = (activeLegalEntityId?: string) => {
    setActiveLegalEntityId(activeLegalEntityId ?? authApi.currentProfile() ?? '');
    setHasSession(true);
    setEndedIdle(false);
  };

  const handleLogout = async () => {
    setIsSigningOut(true);
    try { await authApi.logout(); }
    catch { /* local tokens are cleared even when revocation is unavailable */ }
    finally {
      setHasSession(false);
      setActiveLegalEntityId('');
      setIsSigningOut(false);
    }
  };

  const secondsLeft = useIdleLimit(hasSession, () => { setEndedIdle(true); void handleLogout(); });

  // If a token refresh fails mid-session, drop back to the login screen.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setHasSession(false);
      setActiveLegalEntityId('');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // A sign-in or sign-out in another tab replaced the shared cookie session: restore again.
  useEffect(() => {
    authApi.setSessionChangedHandler(() => setRestoreAttempt((previous) => previous + 1));
    return () => authApi.setSessionChangedHandler(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsRestoringSession(true);
    setRestoreFailed(false);
    void authApi.restoreSession()
      .then((restored) => {
        if (cancelled) return;
        setHasSession(restored);
        setActiveLegalEntityId(restored ? (authApi.currentProfile() ?? '') : '');
      })
      .catch(() => {
        // Auth is unreachable or throttled; the cookie session may still be valid.
        if (!cancelled) { setHasSession(false); setRestoreFailed(true); }
      })
      .finally(() => {
        if (!cancelled) setIsRestoringSession(false);
      });
    return () => { cancelled = true; };
  }, [restoreAttempt]);

  return (
    <div id="dbo-app" className="min-h-screen bg-white">
      {secondsLeft !== null && <div role="alert" className="fixed inset-x-4 bottom-4 z-[100] mx-auto flex max-w-lg flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-lg">
        <span>{currentLanguage === 'en' ? `You will be signed out in ${secondsLeft} s because nothing has happened for a while.` : `Через бездіяльність ви вийдете з кабінету за ${secondsLeft} с.`}</span>
        <button className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700">{currentLanguage === 'en' ? 'Stay signed in' : 'Залишитися'}</button></div>}
      {endedIdle && !hasSession && !isSigningOut && <p role="status" className="border-b border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900">{currentLanguage === 'en' ? 'You were signed out because nothing had happened for 15 minutes.' : 'Ви вийшли з кабінету: 15 хвилин не було жодних дій.'}</p>}
      <AnimatePresence mode="wait">
        {isOpeningAccount ? (
          <motion.div key="account-opening-wrapper" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full">
            <Suspense fallback={<div role="status" className="min-h-screen flex items-center justify-center text-sm text-slate-500">Завантажуємо відкриття рахунку…</div>}>
              <AccountOpeningView onExit={() => setIsOpeningAccount(false)} />
            </Suspense>
          </motion.div>
        ) : isRestoringSession || isSigningOut ? (
          <motion.div key="restoring-session" role="status" className="min-h-screen flex items-center justify-center text-sm text-slate-500">
            {isSigningOut
              ? (currentLanguage === 'en' ? 'Signing out…' : 'Завершення сесії…')
              : (currentLanguage === 'en' ? 'Restoring session…' : 'Відновлення сесії…')}
          </motion.div>
        ) : restoreFailed ? (
          <motion.div key="restore-failed" role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 text-center text-sm text-slate-600">
            <p>{currentLanguage === 'en'
              ? 'The sign-in service is temporarily unavailable. Your session has not been ended.'
              : 'Сервіс авторизації тимчасово недоступний. Вашу сесію не завершено.'}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button onClick={() => setRestoreAttempt((previous) => previous + 1)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700">
                {currentLanguage === 'en' ? 'Try again' : 'Спробувати ще раз'}
              </button>
              <button onClick={() => setRestoreFailed(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                {currentLanguage === 'en' ? 'Sign in again' : 'Увійти знову'}
              </button>
              <button onClick={() => setIsOpeningAccount(true)} className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-xs font-semibold text-orange-700 hover:bg-orange-100">Відкрити рахунок компанії</button>
            </div>
          </motion.div>
        ) : !hasSession ? (
          <motion.div
            key="login-screen-wrapper"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="w-full"
          >
            <LoginView
              currentLanguage={currentLanguage}
              onSetLanguage={setCurrentLanguage}
              onLoginSuccess={handleLoginSuccess}
              onOpenAccount={() => setIsOpeningAccount(true)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="dashboard-screen-wrapper"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ type: 'spring', stiffness: 260, damping: 25 }}
            className="w-full"
          >
            <DashboardView
              currentLanguage={currentLanguage}
              onSetLanguage={setCurrentLanguage}
              userRole="legal"
              activeEntityId={activeLegalEntityId}
              onLogout={handleLogout}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
