import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Building2, Check, CreditCard, FileText, LayoutDashboard, MessageSquare, Pause, Play, Send, Wallet } from 'lucide-react';
import type { Language } from '../types';

interface LoginShowcaseProps {
  currentLanguage: Language;
}

type SlideCopy = { badge: string; title: string; description: string; alt: string };

const SLIDES: { id: string; icon: typeof Wallet; uk: SlideCopy; en: SlideCopy }[] = [
  {
    id: 'overview', icon: LayoutDashboard,
    uk: { badge: 'Огляд компанії', title: 'Ваша компанія — перед очима.', description: 'Залишки на рахунках, поточна компанія та швидкий перехід до щоденних справ.', alt: 'Головна сторінка корпоративного кабінету з оглядом рахунків і компанії' },
    en: { badge: 'Company overview', title: 'Your company, at a glance.', description: 'See account balances, your current company and shortcuts to everyday banking.', alt: 'Corporate office dashboard with an overview of accounts and company information' },
  },
  {
    id: 'accounts', icon: Wallet,
    uk: { badge: 'Рахунки', title: 'Потрібний рахунок — поруч.', description: 'Знаходьте рахунки за назвою або IBAN, перевіряйте залишки та обирайте валюту.', alt: 'Список рахунків компанії з балансами, валютами та пошуком' },
    en: { badge: 'Company accounts', title: 'Find the account you need.', description: 'Search by name or IBAN, check balances and filter your company accounts by currency.', alt: 'Company account list with balances, currencies and search controls' },
  },
  {
    id: 'account-details', icon: CreditCard,
    uk: { badge: 'Реквізити та операції', title: 'Деталі кожного рахунку.', description: 'Переглядайте реквізити й історію операцій. Копіюйте IBAN або завантажуйте реквізити.', alt: 'Сторінка рахунку з банківськими реквізитами та історією операцій' },
    en: { badge: 'Details and transactions', title: 'Every account, in detail.', description: 'View bank details and transaction history. Copy the IBAN or download account details.', alt: 'Account page showing bank details and transaction history' },
  },
  {
    id: 'payments', icon: Send,
    uk: { badge: 'Платежі', title: 'Статуси платежів — на видноті.', description: 'Працюйте з чернетками та відстежуйте платежі від підготовки до виконання.', alt: 'Список платежів компанії з отримувачами, сумами та статусами' },
    en: { badge: 'Company payments', title: 'Keep payment statuses in view.', description: 'Work with drafts and follow your payments from preparation through execution.', alt: 'Company payment list showing payees, amounts and payment statuses' },
  },
  {
    id: 'new-payment', icon: FileText,
    uk: { badge: 'Створення платежу', title: 'Від реквізитів — до платежу.', description: 'Створюйте гривневі та SWIFT-платежі, зберігайте чернетки й готуйте їх до підписання.', alt: 'Форма створення платежу з рахунком списання та реквізитами отримувача' },
    en: { badge: 'Create a payment', title: 'From details to a payment.', description: 'Create domestic and SWIFT payments, save drafts and prepare them for authorization.', alt: 'New payment form with a debit account and payee details' },
  },
  {
    id: 'payment-details', icon: Check,
    uk: { badge: 'Деталі платежу', title: 'Уся історія одного платежу.', description: 'Перевіряйте суму, отримувача, призначення та послідовність змін статусу платежу.', alt: 'Деталі платежу з реквізитами, призначенням та історією статусів' },
    en: { badge: 'Payment details', title: 'A clear payment history.', description: 'Review the amount, payee and purpose, together with the history of status changes.', alt: 'Payment details with payee information, purpose and status history' },
  },
  {
    id: 'support', icon: MessageSquare,
    uk: { badge: 'Підтримка банку', title: 'Ваша розмова з банком.', description: 'Створюйте звернення, отримуйте відповіді та додавайте потрібні документи до розмови.', alt: 'Звернення до банку зі списком розмов, повідомленнями та полем відповіді' },
    en: { badge: 'Bank support', title: 'Your conversation with the bank.', description: 'Create support tickets, receive replies and attach the documents your conversation needs.', alt: 'Bank support tickets with a conversation list, messages and reply field' },
  },
  {
    id: 'company', icon: Building2,
    uk: { badge: 'Дані компанії', title: 'Кожна компанія — у своєму профілі.', description: 'Перемикайте доступні корпоративні профілі та переглядайте дані вибраної компанії.', alt: 'Профіль компанії з її логотипом, контактами та реєстраційними даними' },
    en: { badge: 'Company information', title: 'A profile for each company.', description: 'Switch between your available corporate profiles and view the selected company’s details.', alt: 'Company profile showing its logo, contacts and registration details' },
  },
];
const SLIDE_DURATION = 6500;
const screenshot = (id: string, language: Language) => `/images/login/${id}-${language}.webp`;
const controlClass = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-900/10 bg-white/70 text-slate-600 transition-colors hover:border-slate-900/25 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-default disabled:opacity-40';

/** Public, static product tour. It never reads a signed-in user's data. */
export function LoginShowcase({ currentLanguage }: LoginShowcaseProps) {
  const uk = currentLanguage === 'uk';
  const reducedMotion = useReducedMotion();
  const region = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState({ index: 0, cycle: 0 });
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');
  const progress = useMotionValue(0);
  const activeSlide = selection.index;
  const slide = SLIDES[activeSlide];
  const copy = slide[currentLanguage];
  const Icon = slide.icon;
  const playing = !userPaused && !hovered && !focused && visible && !reducedMotion;
  const chooseSlide = useCallback((index: number) => {
    setSelection(previous => ({ index: (index + SLIDES.length) % SLIDES.length, cycle: previous.cycle + 1 }));
  }, []);
  const advance = useCallback((offset: number) => {
    setSelection(previous => ({ index: (previous.index + offset + SLIDES.length) % SLIDES.length, cycle: previous.cycle + 1 }));
  }, []);

  useEffect(() => {
    const update = () => {
      const isVisible = document.visibilityState !== 'hidden';
      setVisible(isVisible);
      if (isVisible) setHovered(region.current?.matches(':hover') ?? false);
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  useEffect(() => { progress.set(0); }, [selection, currentLanguage, progress]);
  useEffect(() => {
    if (!playing) return;
    const animation = animate(progress, 1, {
      duration: (SLIDE_DURATION / 1000) * (1 - progress.get()),
      ease: 'linear',
      onComplete: () => advance(1),
    });
    return () => animation.stop();
  }, [playing, selection, currentLanguage, progress, advance]);
  useEffect(() => {
    const nextImage = new Image();
    nextImage.src = screenshot(SLIDES[(activeSlide + 1) % SLIDES.length].id, currentLanguage);
  }, [activeSlide, currentLanguage]);

  const handleKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    advance(event.key === 'ArrowRight' ? 1 : -1);
  };

  return <section ref={region} id="login-showcase" role="region" aria-roledescription={uk ? 'карусель' : 'carousel'}
    aria-label={uk ? 'Огляд корпоративного кабінету' : 'Corporate office overview'}
    data-active-slide={activeSlide + 1} data-playing={playing ? 'true' : 'false'}
    className="relative z-10 flex min-w-0 flex-1 flex-col gap-5"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)}
    onBlurCapture={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setFocused(false);
        // Resync hover after pointer jumps or a layout change during interaction.
        setHovered(event.currentTarget.matches(':hover'));
      }
    }}
    onKeyDown={handleKeys}>
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-sm font-extrabold text-white shadow-sm">mB</span>
        <div><span className="block text-sm font-extrabold tracking-tight text-slate-900">mint-Banking</span><span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-500">{uk ? 'Корпоративний кабінет' : 'Corporate office'}</span></div>
      </div>
      <span className="hidden rounded-full border border-white/90 bg-white/50 px-3 py-1.5 text-[10px] font-medium text-slate-500 sm:block">{uk ? 'Знайомство з кабінетом' : 'Explore your office'}</span>
    </div>

    <div className="flex min-w-0 flex-1 items-center py-1">
      <div className="mx-auto w-full max-w-[40rem]">
        <AnimatePresence initial={false} mode="wait">
          <motion.article id="login-showcase-slide" key={`${slide.id}-${currentLanguage}`} role="group"
            aria-roledescription={uk ? 'слайд' : 'slide'} aria-label={`${activeSlide + 1} / ${SLIDES.length}: ${copy.title}`}
            initial={reducedMotion ? false : { opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -7 }} transition={{ duration: reducedMotion ? 0 : 0.24, ease: 'easeOut' }}>
            <div className="mb-3 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white/75 px-2.5 py-1 text-[10px] font-bold text-slate-600"><Icon aria-hidden="true" className="h-3 w-3 text-blue-600" />{copy.badge}</span>
              <span className="h-px flex-1 bg-slate-900/5" aria-hidden="true" />
              <span className="font-mono text-[10px] text-slate-400" aria-hidden="true">{String(activeSlide + 1).padStart(2, '0')} / 08</span>
            </div>
            <h2 className="h-14 text-xl font-extrabold leading-7 tracking-tight text-slate-900 sm:text-2xl sm:leading-7">{copy.title}</h2>
            <p className="mt-2 h-[4.5rem] text-xs leading-6 text-slate-600 sm:h-12">{copy.description}</p>
            <figure className="mx-auto mt-4 w-full max-w-[clamp(28rem,calc((100svh-30rem)*1.55),40rem)]">
              <div className="relative isolate rounded-2xl border border-white/90 bg-white/80 p-1.5 shadow-[0_18px_55px_-22px_rgba(29,52,79,0.32)]">
                <div className="aspect-[1180/760] overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50">
                  <img key={screenshot(slide.id, currentLanguage)} src={screenshot(slide.id, currentLanguage)} alt={copy.alt}
                    width={1180} height={760} loading={activeSlide === 0 ? 'eager' : 'lazy'} fetchPriority={activeSlide === 0 ? 'high' : 'auto'} decoding="async"
                    className="h-full w-full object-contain" />
                </div>
                <span aria-hidden="true" className="pointer-events-none absolute -bottom-2 -right-2 -z-10 h-14 w-14 rounded-full border-[8px] border-emerald-100/80 bg-transparent sm:-right-3 sm:h-16 sm:w-16" />
              </div>
              <figcaption className="mt-3 text-center text-[10px] leading-4 text-slate-500">{uk ? 'Приклад інтерфейсу · демонстраційні дані' : 'Interface preview · demonstration data'}</figcaption>
            </figure>
          </motion.article>
        </AnimatePresence>
      </div>
    </div>

    <div className="mx-auto w-full max-w-[40rem] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1" role="group" aria-label={uk ? 'Оберіть слайд' : 'Choose a slide'}>
          {SLIDES.map((item, index) => <button key={item.id} type="button" onClick={() => chooseSlide(index)} aria-controls="login-showcase-slide"
            aria-label={`${uk ? 'Слайд' : 'Slide'} ${index + 1}: ${item[currentLanguage].title}`} aria-current={index === activeSlide ? 'true' : undefined}
            className={`flex h-8 w-7 items-center justify-center rounded-lg text-[10px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-8 ${index === activeSlide ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:bg-white/80 hover:text-slate-900'}`}>{String(index + 1).padStart(2, '0')}</button>)}
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => advance(-1)} aria-label={uk ? 'Попередній слайд' : 'Previous slide'} aria-controls="login-showcase-slide" className={controlClass}><ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => setUserPaused(value => !value)} disabled={!!reducedMotion} aria-pressed={userPaused || !!reducedMotion}
            aria-label={reducedMotion ? (uk ? 'Автопоказ вимкнено налаштуваннями руху' : 'Slideshow disabled by reduced motion settings') : userPaused ? (uk ? 'Відновити показ' : 'Resume slideshow') : (uk ? 'Призупинити показ' : 'Pause slideshow')}
            className={controlClass}>{userPaused || reducedMotion ? <Play aria-hidden="true" className="h-3.5 w-3.5" /> : <Pause aria-hidden="true" className="h-3.5 w-3.5" />}</button>
          <button type="button" onClick={() => advance(1)} aria-label={uk ? 'Наступний слайд' : 'Next slide'} aria-controls="login-showcase-slide" className={controlClass}><ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <div className="h-0.5 overflow-hidden rounded-full bg-slate-900/10" aria-hidden="true"><motion.div className="h-full origin-left bg-slate-700" style={{ scaleX: progress }} /></div>
      <p className="sr-only" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">{`${uk ? 'Слайд' : 'Slide'} ${activeSlide + 1} / ${SLIDES.length}: ${copy.title}`}</p>
    </div>
  </section>;
}
