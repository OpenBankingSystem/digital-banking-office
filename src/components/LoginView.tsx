import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { Language } from '../types';
import { locales } from '../i18n';
import { authApi, ApiError } from '../api';
import { LoginShowcase } from './LoginShowcase';

interface LoginViewProps {
  currentLanguage: Language;
  onSetLanguage: (lang: Language) => void;
  onLoginSuccess: (activeLegalEntityId?: string) => void;
  onOpenAccount?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  currentLanguage,
  onSetLanguage,
  onLoginSuccess,
  onOpenAccount,
}) => {
  const t = locales[currentLanguage];

  // Input fields
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [mfaChallenge, setMfaChallenge] = useState<Awaited<ReturnType<typeof authApi.login>> | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modals for support / legal
  const [activeModal, setActiveModal] = useState<'support' | 'legal' | null>(null);

  const returnToLogin = () => {
    setPassword('');
    setOtpCode('');
    setOtpStep(false);
    setNotification(null);
    setMfaChallenge(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!login.trim() || !password) {
      setNotification({
        type: 'error',
        text: currentLanguage === 'en' ? 'Please complete all fields.' : 'Будь ласка, заповніть усі поля.'
      });
      return;
    }

    setIsSubmitting(true);
    setNotification(null);
    try {
      const challenge = await authApi.login(login.trim(), password);
      if (challenge.attemptReference) {
        setMfaChallenge(challenge);
        setPassword('');
        setOtpCode('');
        setOtpStep(true);
        setNotification({ type: 'success', text: currentLanguage === 'en' ? 'Confirm your sign-in with a verification code.' : 'Підтвердьте вхід кодом автентифікації.' });
        return;
      }
      setNotification({
        type: 'error',
        text: currentLanguage === 'en' ? 'Unexpected login response.' : 'Неочікувана відповідь сервера.',
      });
    } catch (err) {
      const msg = err instanceof ApiError && err.status === 401
        ? (currentLanguage === 'en' ? 'Invalid credentials.' : 'Невірний логін або пароль.')
        : err instanceof ApiError && err.status === 429
          ? (currentLanguage === 'en' ? 'Too many attempts. Please try again later.' : 'Забагато спроб. Спробуйте пізніше.')
          : (currentLanguage === 'en' ? 'Sign-in service is unavailable. Please try again.' : 'Сервіс авторизації недоступний. Спробуйте ще раз.');
      setNotification({ type: 'error', text: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOtpVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!/^\d{6}$/.test(otpCode)) {
      setNotification({
        type: 'error',
        text: currentLanguage === 'en' ? 'Code must be exactly 6 digits.' : 'Код повинен складатися з 6 цифр.'
      });
      return;
    }

    if (!mfaChallenge) {
      returnToLogin();
      return;
    }

    setIsSubmitting(true);
    setNotification(null);
    try {
      const tokens = await authApi.verifyMfa(mfaChallenge.attemptReference, otpCode);
      if (!tokens?.accessToken) {
        setNotification({ type: 'error', text: currentLanguage === 'en' ? 'Unexpected verification response.' : 'Неочікувана відповідь сервера під час підтвердження.' });
        return;
      }
      onLoginSuccess();
    } catch (err) {
      const msg = err instanceof ApiError && err.status === 401
        ? (currentLanguage === 'en' ? 'Invalid or expired code.' : 'Невірний або прострочений код.')
        : (currentLanguage === 'en' ? 'Verification failed. Try again.' : 'Не вдалося підтвердити код.');
      setNotification({ type: 'error', text: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="login-redesign-root" className="min-h-screen bg-white text-slate-800 flex flex-col lg:flex-row font-sans">
      
      {/* Sign-in form stays independent of the product showcase. */}
      <div className="order-1 relative flex min-h-[100svh] min-w-0 flex-1 flex-col justify-between bg-white p-6 sm:p-8 lg:order-2 lg:min-h-screen lg:p-10 xl:p-12">
        
        {/* Top Header: Language switch button & simple layout elements */}
        <div className="relative z-10 mb-6 flex w-full shrink-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-extrabold text-white">mB</span>
            <span className="min-w-0">
              <span className="block text-sm font-extrabold tracking-tight text-slate-900">mint-Banking</span>
              <span className="block text-[9px] text-slate-500">{currentLanguage === 'en' ? 'Corporate office' : 'Корпоративний кабінет'}</span>
            </span>
          </div>
          <div className="hidden text-[10px] font-bold tracking-wider text-slate-400 lg:block">
            {currentLanguage === 'en' ? 'CORPORATE OFFICE' : 'КОРПОРАТИВНИЙ КАБІНЕТ'}
          </div>

          {/* Language Selection - Sleek Rounded Pill */}
          <div className="flex shrink-0 items-center border border-slate-100 rounded-full p-0.5 bg-slate-100 select-none">
            <button 
              id="lang-btn-uk"
              onClick={() => onSetLanguage('uk')}
              className={`px-3 py-1 text-[10.5px] font-extrabold flex items-center justify-center rounded-full transition-all cursor-pointer ${
                currentLanguage === 'uk' 
                  ? 'bg-white text-slate-900 shadow-xs' 
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              UA
            </button>
            <button 
              id="lang-btn-en"
              onClick={() => onSetLanguage('en')}
              className={`px-3 py-1 text-[10.5px] font-extrabold flex items-center justify-center rounded-full transition-all cursor-pointer ${
                currentLanguage === 'en' 
                  ? 'bg-white text-slate-900 shadow-xs' 
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {/* Central Entrance Card */}
        <div className="max-w-md w-full mx-auto my-auto py-6 space-y-7 relative z-10">
          
          {/* Welcome info */}
          <div className="space-y-1">
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900 font-sans">
              {currentLanguage === 'en' ? 'Log in' : 'Вхід у систему'}
            </h1>
            <p className="text-xs md:text-sm font-medium text-slate-400 leading-relaxed">
              {currentLanguage === 'en' ? 'Welcome back! Please enter your details.' : 'Раді бачити! Будь ласка, введіть ваші дані.'}
            </p>
          </div>

          {/* Secure Notifications */}
          {notification && (
            <motion.div 
              initial={{ opacity: 0, y: -5 }} 
              animate={{ opacity: 1, y: 0 }}
              role={notification.type === 'error' ? 'alert' : 'status'}
              className={`p-3 text-xs border rounded-xl flex items-start space-x-2 ${
                notification.type === 'success' 
                  ? 'bg-emerald-50 border-emerald-100 text-emerald-800' 
                  : 'bg-red-50 border-red-100 text-red-800'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-current" />
              <div>
                <span className="font-extrabold block text-[10px] uppercase tracking-wider mb-0.5">
                  {notification.type === 'success' ? t.success : t.error}
                </span>
                <span className="font-bold leading-normal">{notification.text}</span>
              </div>
            </motion.div>
          )}

          {/* Conditionally render forms inside unified login box with silky smooth transitions */}
          <div className="relative overflow-visible">
            <AnimatePresence mode="wait" initial={false}>
              {!otpStep ? (
                  <motion.div
                    key="credentials"
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -15 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                  >
                    {/* TRADITIONAL CREDENTIAL SIGN IN */}
                    <form onSubmit={handleLoginSubmit} aria-busy={isSubmitting} className="space-y-4">
                      <div className="space-y-1.5">
                        <label htmlFor="login-username" className="block text-xs font-bold text-slate-700 font-sans">
                          {t.loginLabel}
                        </label>
                        <input 
                          id="login-username"
                          type="text" 
                          autoComplete="username"
                          required
                          disabled={isSubmitting}
                          value={login}
                          onChange={(e) => setLogin(e.target.value)}
                          placeholder={currentLanguage === 'en' ? "Enter your login" : "Введіть логін"}
                          className="w-full text-xs font-semibold py-3 px-4 bg-white border border-slate-200 rounded-xl focus:border-slate-800 focus:outline-none transition-all placeholder:text-slate-300 font-sans"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center">
                          <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 font-sans">
                            {t.passLabel}
                          </label>
                        </div>
                        <input 
                          id="login-password"
                          type="password" 
                          autoComplete="current-password"
                          required
                          disabled={isSubmitting}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full text-xs font-bold py-3 px-4 bg-white border border-slate-200 rounded-xl focus:border-slate-800 focus:outline-none transition-all placeholder:text-slate-300 font-sans"
                        />
                      </div>

                      <div className="flex justify-end text-xs pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveModal('support')}
                          className="text-orange-600 hover:text-orange-700 font-bold transition-colors cursor-pointer"
                        >
                          {currentLanguage === 'en' ? 'Forgot password?' : 'Забули пароль?'}
                        </button>
                      </div>

                      {/* Submission Action Button with beautiful Sunset gradient (orange/coral exact layout match) */}
                      <button 
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-3 bg-gradient-to-r from-red-500 via-orange-500 to-amber-500 text-white font-extrabold rounded-xl text-xs hover:opacity-95 shadow-md shadow-orange-500/10 transition-all cursor-pointer uppercase tracking-wider flex items-center justify-center space-x-1.5 disabled:opacity-60 disabled:cursor-wait"
                      >
                        <span>{isSubmitting ? (currentLanguage === 'en' ? 'Signing in…' : 'Виконується вхід…') : t.submitLogin}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  </motion.div>
                ) : (
                  <motion.div
                    key="otp"
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -15 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                  >
                    {/* SECURE OTP STEP FOR MULTI-FACTOR */}
                    <form onSubmit={handleOtpVerifySubmit} aria-busy={isSubmitting} className="space-y-4">
                      <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl text-xs text-slate-600 space-y-2">
                        <p className="font-bold text-slate-800">{currentLanguage === 'en' ? 'Confirm your sign-in' : 'Підтвердження входу'}</p>
                        <p className="leading-relaxed font-semibold">
                          {mfaChallenge?.factor?.includes('TOTP')
                            ? (currentLanguage === 'en' ? 'Enter the 6-digit code from your authenticator app.' : 'Введіть 6-значний код із застосунку автентифікації.')
                            : (currentLanguage === 'en' ? 'Enter the 6-digit confirmation code for your account.' : 'Введіть 6-значний код підтвердження для вашого облікового запису.')}
                        </p>
                        {mfaChallenge?.maskedDestination && (
                          <p className="font-mono text-slate-500">{mfaChallenge.maskedDestination}</p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="login-otp" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          {t.otpLabel}
                        </label>
                        <input 
                          id="login-otp"
                          type="text" 
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          required
                          disabled={isSubmitting}
                          pattern="[0-9]{6}"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                          placeholder={t.otpPlaceholder}
                          className="w-full text-sm py-3 px-4 bg-white border border-slate-200 rounded-xl focus:border-slate-800 focus:outline-none font-mono text-center tracking-[0.5em] font-black placeholder:tracking-normal transition-all"
                        />
                      </div>

                      <div className="flex space-x-3">
                        <button 
                          type="button"
                          onClick={returnToLogin}
                          disabled={isSubmitting}
                          className="w-1/3 py-3 border border-slate-200 rounded-xl text-slate-600 font-bold text-xs hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          {t.backBtn}
                        </button>
                        <button 
                          type="submit"
                          disabled={isSubmitting}
                          className="w-2/3 py-3 bg-slate-900 text-white font-extrabold rounded-xl text-xs hover:bg-slate-800 transition-colors shadow-sm cursor-pointer uppercase tracking-wider disabled:opacity-60 disabled:cursor-wait"
                        >
                          {isSubmitting ? (currentLanguage === 'en' ? 'Verifying…' : 'Перевірка…') : t.submitOtp}
                        </button>
                      </div>
                    </form>
                  </motion.div>
              )}
            </AnimatePresence>
          </div>

          {onOpenAccount && !otpStep && <div className="border-t border-slate-100 pt-5">
            <p className="mb-3 text-xs leading-relaxed text-slate-500">{currentLanguage === 'en' ? 'New company? Apply to open your business account online.' : 'Нова компанія? Подайте заявку на відкриття бізнес-рахунку онлайн.'}</p>
            <button type="button" disabled={isSubmitting} onClick={onOpenAccount} className="flex w-full items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-bold text-orange-700 transition-colors hover:bg-orange-100 disabled:opacity-50">
              {currentLanguage === 'en' ? 'Open a company account' : 'Відкрити рахунок компанії'}<ArrowRight className="h-4 w-4" />
            </button>
          </div>}

        </div>

        {/* Footer layout aligned with the modern photo look */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-[10px] font-semibold text-slate-400">
          <span>{currentLanguage === 'en' ? '© 2026 mint-Banking. All rights reserved.' : '© 2026 mint-Banking. Усі права захищені.'}</span>
          
          <div className="flex items-center space-x-4 select-none">
            <button 
              id="btn-trigger-support"
              onClick={() => setActiveModal('support')}
              className="hover:text-slate-700 transition-colors underline decoration-2 decoration-orange-200 underline-offset-4 cursor-pointer"
            >
              {t.support}
            </button>
            <button 
              id="btn-trigger-legal"
              onClick={() => setActiveModal('legal')}
              className="hover:text-slate-700 transition-colors underline decoration-2 decoration-orange-200 underline-offset-4 cursor-pointer"
            >
              {t.legalInfo}
            </button>
          </div>
        </div>

      </div>

      <aside className="order-2 relative flex min-h-[740px] flex-col overflow-hidden border-t border-orange-100 bg-[#FFF4ED] p-6 sm:p-8 lg:order-1 lg:min-h-screen lg:min-w-0 lg:w-[56%] lg:border-r lg:border-t-0 lg:p-10 xl:w-[58%] xl:p-12">
        <LoginShowcase currentLanguage={currentLanguage} />
      </aside>

      {/* 3. MODALS SYSTEM */}
      <AnimatePresence>
        {activeModal && (
          <div id="modal-overlay" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md">
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-white border border-slate-100 p-6 md:p-8 max-w-lg w-full relative rounded-2xl shadow-2xl text-slate-800"
            >
              <h3 className="text-xs font-bold tracking-wider mb-4 uppercase text-slate-900 border-b border-slate-100 pb-2.5">
                {activeModal === 'support' ? t.support : t.legalInfo}
              </h3>
              
              <div className="text-xs space-y-3.5 text-slate-500 max-h-64 overflow-y-auto pr-2 leading-relaxed font-medium">
                {activeModal === 'support' ? (
                  <>
                    <p className="font-bold text-slate-800 text-[13px]">
                      {currentLanguage === 'en' 
                        ? 'Need technical support with DBO gateway or JWT sign-in?' 
                        : 'Потрібна технічна допомога щодо логіну або сертифікатів?'}
                    </p>
                    <p>
                      {currentLanguage === 'en'
                        ? 'Verify that your corporate gateway has whitelisted your IP address and that your KEP/UEP key contains valid NBU Root CA certs. Safe operation is provided via Port 3000 TLS encryption.'
                        : 'Будь ласка, переконайтеся, що ваш бізнес-провайдер ввів IP-адресу у білий список, а сертифікат КЕП містить актуальні ланцюжки довірених Центрів Сертифікації.'}
                    </p>
                    <p className="text-xs text-slate-400 mt-2 font-mono">
                      {currentLanguage === 'en' 
                        ? 'Service: support@mint-banking.ua'
                        : 'Технічна пошта: support@mint-banking.ua'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-bold text-slate-800 text-[13px]">
                      {currentLanguage === 'en' ? 'Regulatory Disclosures & REST Guidelines' : 'Регуляторна інформація та розкриття даних'}
                    </p>
                    <p>
                      {currentLanguage === 'en'
                        ? 'All information displayed in the sandbox environment represents realistic banking structures safely processed through containerized dev architectures. Bearer JWT tokens hold short 15-minute expirations. No raw keys are accessible client-side.'
                        : 'Вся інформація в робочій області DBO є ліцензованим симуляційним представленням банківської діяльності. Токени доступу JWT мають термін дії 15 хвилин та повністю захищені від стороннього зчитування.'}
                    </p>
                  </>
                )}
              </div>

              <div className="mt-6 flex justify-end">
                <button 
                  id="modal-close"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2.5 bg-slate-900 text-white font-bold text-xs uppercase tracking-wider hover:bg-slate-800 rounded-xl shadow-xs cursor-pointer transition-colors"
                >
                  {currentLanguage === 'en' ? 'Close Panel' : 'Закрити'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
};
