import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ExternalLink, FileText, Loader2, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  AccountOpeningError, clearOpeningSessionAttempts, createAccountOpeningClient, emptyOpeningQuestionnaire, getOpeningCatalog,
  openingExternalLink, startOpeningSession,
  type AccountOpeningClient, type OpeningApplication, type OpeningCatalog, type OpeningDocument,
  type OpeningOwner, type OpeningQuestionnaire, type OpeningSelection, type OpeningSession,
} from '../api/accountOpening';

const steps = ['Контакти', 'Рахунок', 'Анкета', 'Ідентифікація', 'Документи', 'Підпис', 'Рішення банку'];
const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-50';
const primaryClass = 'inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const frozenStates = new Set(['SIGNING_PENDING', 'SIGNED', 'UNDER_REVIEW', 'APPROVED', 'OPENING', 'OPENED', 'REJECTED']);
const waitingStates = new Set(['IDENTITY_PENDING', 'SIGNING_PENDING', 'UNDER_REVIEW', 'APPROVED', 'OPENING']);
const stateLabels: Record<string, string> = {
  OTP_PENDING: 'Підтвердьте телефон', DRAFT: 'Чернетка заявки', IDENTITY_PENDING: 'Очікуємо документи з Дії',
  IDENTITY_VERIFIED: 'Особу підтверджено', DOCUMENTS_READY: 'Документи підготовлено', SIGNING_PENDING: 'Очікуємо підпис',
  SIGNED: 'Документи підписано', UNDER_REVIEW: 'Банк розглядає заявку', APPROVED: 'Заявку погоджено',
  OPENING: 'Відкриваємо рахунки', OPENED: 'Рахунки відкрито', REJECTED: 'Заявку відхилено', NEEDS_CORRECTION: 'Потрібні уточнення',
};
function applicationStep(application: OpeningApplication): number {
  switch (application.state) {
    case 'OTP_PENDING': return 0;
    case 'DRAFT': return application.selection ? (application.questionnaire ? 3 : 2) : 1;
    case 'IDENTITY_PENDING': return 3;
    case 'IDENTITY_VERIFIED': return 4;
    case 'DOCUMENTS_READY': return 4;
    case 'SIGNING_PENDING': case 'SIGNED': return 5;
    case 'NEEDS_CORRECTION': return 2;
    default: return 6;
  }
}
const normalizePhone = (value: string) => `+${value.replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '380')}`;
const isAborted = (error: unknown) => error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError');

function Field({ label, help, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; help?: string }) {
  return <label className="block space-y-1.5 text-sm font-semibold text-slate-700">
    <span>{label}{props.required && <span className="text-orange-600" aria-hidden="true"> *</span>}</span>
    <input {...props} className={inputClass} />
    {help && <span className="block text-xs font-normal leading-relaxed text-slate-500">{help}</span>}
  </label>;
}
function TextField({ label, value, onChange, required = true, maxLength = 2000 }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; maxLength?: number }) {
  return <label className="block space-y-1.5 text-sm font-semibold text-slate-700"><span>{label}{required && ' *'}</span>
    <textarea required={required} maxLength={maxLength} rows={3} value={value} onChange={event => onChange(event.target.value)} className={inputClass} />
  </label>;
}
function CheckField({ label, checked, onChange, required = false }: { label: ReactNode; checked: boolean; onChange: (value: boolean) => void; required?: boolean; key?: string }) {
  return <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-600">
    <input type="checkbox" required={required} checked={checked} onChange={event => onChange(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-orange-600" />
    <span>{label}</span>
  </label>;
}
function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="space-y-4 rounded-2xl border border-slate-200 p-4 sm:p-6">
    <div><h3 className="font-bold text-slate-900">{title}</h3>{description && <p className="mt-1 text-sm leading-relaxed text-slate-500">{description}</p>}</div>
    {children}
  </section>;
}
function OwnerFields({ owners, onChange, beneficiaries = false }: { owners: OpeningOwner[]; onChange: (owners: OpeningOwner[]) => void; beneficiaries?: boolean }) {
  const update = (index: number, values: Partial<OpeningOwner>) => onChange(owners.map((owner, current) => current === index ? { ...owner, ...values } : owner));
  return <div className="space-y-5">
    {owners.map((owner, index) => <div key={index} className="space-y-4 rounded-xl bg-slate-50 p-4">
      <div className="flex items-center justify-between gap-3"><p className="text-sm font-bold">{beneficiaries ? 'Бенефіціар' : 'Засновник'} {index + 1}</p>
        {owners.length > 1 && <button type="button" className="text-slate-500 hover:text-red-600" aria-label={`Видалити ${beneficiaries ? 'бенефіціара' : 'засновника'} ${index + 1}`} onClick={() => onChange(owners.filter((_, current) => current !== index))}><Trash2 size={16} /></button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field required label={beneficiaries ? 'ПІБ' : 'ПІБ або найменування'} maxLength={250} value={owner.fullName} onChange={event => update(index, { fullName: event.target.value })} />
        <Field required label="РНОКПП / ЄДРПОУ / іноземний податковий номер" pattern="[A-Za-z0-9-]{5,30}" maxLength={30} value={owner.taxId} onChange={event => update(index, { taxId: event.target.value })} />
        <Field required label="Країна (код ISO)" maxLength={2} pattern="[A-Z]{2}" value={owner.country} onChange={event => update(index, { country: event.target.value.toUpperCase() })} help="Наприклад, UA — Україна" />
        <Field required label="Частка власності, %" type="number" min="0.0001" max="100" step="0.0001" value={owner.ownershipPercent || ''} onChange={event => update(index, { ownershipPercent: Number(event.target.value) })} />
      </div>
      <CheckField label="Публічна особа (PEP), член сім’ї або пов’язана особа" checked={owner.pep} onChange={value => update(index, { pep: value })} />
    </div>)}
    <button type="button" className={secondaryClass} disabled={owners.length >= 50} onClick={() => onChange([...owners, { fullName: '', taxId: '', country: 'UA', ownershipPercent: 0, pep: false }])}><Plus size={16} />Додати {beneficiaries ? 'бенефіціара' : 'засновника'}</button>
  </div>;
}

export function AccountOpeningView({ onExit }: { onExit: () => void }) {
  const [catalog, setCatalog] = useState<OpeningCatalog | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [phone, setPhone] = useState('');
  const [edrpou, setEdrpou] = useState('');
  const [otp, setOtp] = useState('');
  const [session, setSession] = useState<OpeningSession | null>(null);
  const [application, setApplication] = useState<OpeningApplication | null>(null);
  const [step, setStep] = useState(0);
  const [selection, setSelection] = useState<OpeningSelection>({ tariff: '', currencies: ['UAH'], consents: { personalData: false, bankSecrecy: false, terms: false, version: '' } });
  const [questionnaire, setQuestionnaire] = useState<OpeningQuestionnaire>(emptyOpeningQuestionnaire);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pollPaused, setPollPaused] = useState(false);
  const [preview, setPreview] = useState<{ document: OpeningDocument; url: string; text?: string } | null>(null);
  const [reviewedDocuments, setReviewedDocuments] = useState(false);
  const actionRef = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const appRef = useRef(application);
  appRef.current = application;
  const client = useRef<AccountOpeningClient | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const editable = application ? !frozenStates.has(application.state) && !application.activeOperation : true;
  const pending = application ? waitingStates.has(application.state) || !!application.activeOperation : false;

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; actionRef.current?.abort(); client.current = null; clearOpeningSessionAttempts(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    void getOpeningCatalog(controller.signal).then(value => {
      setCatalog(value);
      setSelection(previous => ({ ...previous, tariff: previous.tariff || value.tariffs[0]?.id || '', consents: { ...previous.consents, version: value.consentVersion }, currencies: value.currencies.includes('UAH') ? ['UAH'] : value.currencies.slice(0, 1) }));
    }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [catalogAttempt]);
  useEffect(() => { titleRef.current?.focus(); }, [step]);
  useEffect(() => {
    setReviewedDocuments(false);
    setPreview(null);
  }, [application?.documents?.map(document => document.sha256).join(',')]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  function adopt(next: OpeningApplication, chooseStep = false, resetForms = false) {
    setApplication(next);
    appRef.current = next;
    if (resetForms) {
      if (next.selection) {
        const changedTerms = catalog && next.selection.consents.version !== catalog.consentVersion && !frozenStates.has(next.state);
        setSelection(changedTerms ? { ...next.selection, consents: { personalData: false, bankSecrecy: false, terms: false, version: catalog.consentVersion } } : next.selection);
        if (changedTerms) { setStep(1); setNotice('Умови подання заявки оновились. Перегляньте та підтвердьте згоди ще раз.'); }
      }
      setQuestionnaire(next.questionnaire ?? emptyOpeningQuestionnaire(next.phone));
    }
    if (chooseStep && !(resetForms && next.selection && catalog && next.selection.consents.version !== catalog.consentVersion && !frozenStates.has(next.state))) setStep(applicationStep(next));
    setPollPaused(false);
  }
  function errorMessage(cause: unknown): string {
    if (cause instanceof AccountOpeningError) {
      if (cause.status === 401) return 'Сесія заявки завершилась. Підтвердьте телефон ще раз, щоб продовжити.';
      if (cause.status === 409) return 'Стан заявки змінився. Оновлено останню версію; перевірте дані перед продовженням.';
      if (cause.code === 'SMS_TOTAL_LIMITED') return 'Зараз ми не можемо надіслати SMS-код. Спробуйте пізніше або зверніться до банку.';
      if (cause.code === 'SMS_SENDER_LIMITED') return 'З вашої мережі вже надіслано забагато SMS-кодів. Спробуйте пізніше або з іншої мережі.';
      if (cause.status === 429) return 'Забагато спроб. Зачекайте перед повторним запитом.';
      if (['INVALID_OTP', 'OTP_INVALID', 'OTP_REJECTED'].includes(cause.code)) return 'Невірний або прострочений SMS-код. Перевірте код або запросіть новий.';
      const validation: Record<string, string> = {
        CURRENT_CONSENTS_REQUIRED: 'Умови подання заявки оновилися. Поверніться до вибору рахунку та підтвердьте актуальні згоди.',
        INVALID_DIRECTOR_BIRTH_DATE: 'Керівник або уповноважена особа має бути повнолітньою. Перевірте дату народження.',
        INVALID_COMPANY_EMAIL: 'Перевірте контактний email компанії.',
        INVALID_PHONE: 'Вкажіть телефон у форматі +380671234567.',
        COMPANY_ADDRESS_REQUIRED: 'Вкажіть юридичну та фактичну адресу компанії (до 1000 символів кожна).',
        INVALID_OWNERSHIP_TOTAL: 'Перевірте частки власності: засновники мають разом 100%, бенефіціари — не більше 100%.',
        INVALID_FINANCIAL_AMOUNT: 'Фінансові суми мають бути невід’ємними та містити не більше двох десяткових знаків.',
        DOCUMENT_PDF_REQUIRED: 'Додайте документ у форматі PDF.', INVALID_PDF_DOCUMENT: 'Цей файл не є коректним PDF. Оберіть інший документ.',
        TOO_MANY_DOCUMENTS: 'До заявки можна додати не більше 10 документів.', DOCUMENT_TOTAL_TOO_LARGE: 'Загальний розмір доданих документів не може перевищувати 15 МБ.',
        IDENTITY_EXPIRED: 'Строк дії ідентифікації завершився. Оновіть стан заявки; якщо документи вже підписано, зверніться до банку.',
      };
      if (validation[cause.code]) return validation[cause.code];
      if (cause.status === 400 || cause.status === 422) return 'Перевірте заповнені поля та поточний етап заявки. Усі обов’язкові дані мають бути коректними.';
      if (cause.status === 503) return 'Сервіс відкриття рахунків тимчасово недоступний. Спробуйте пізніше.';
    }
    if (isAborted(cause)) return 'Запит не завершився вчасно. Оновіть стан заявки перед повторенням.';
    return 'Не вдалося виконати запит. Перевірте з’єднання та спробуйте ще раз.';
  }
  async function handleFailure(cause: unknown, controller: AbortController) {
    if (!alive.current || controller.signal.aborted) return;
    if (cause instanceof AccountOpeningError && cause.status === 401) {
      client.current = null; setSession(null); setApplication(null); setOtp(''); setStep(0);
      setQuestionnaire(emptyOpeningQuestionnaire()); setPreview(null);
    } else if (cause instanceof AccountOpeningError && cause.status === 409 && client.current) {
      try { adopt(await client.current.get(controller.signal), true, true); } catch { /* The refresh button remains available. */ }
    }
    if (!controller.signal.aborted) setError(errorMessage(cause));
  }
  async function runAction(action: (api: AccountOpeningClient, current: OpeningApplication, signal: AbortSignal) => Promise<OpeningApplication>, nextStep?: number) {
    if (busy || !client.current || !application) return;
    const controller = new AbortController();
    actionRef.current?.abort(); actionRef.current = controller;
    setBusy(true); setError(null); setNotice(null);
    try {
      const next = await action(client.current, application, controller.signal);
      if (!alive.current || controller.signal.aborted) return;
      adopt(next);
      if (nextStep !== undefined) setStep(nextStep);
      else setStep(applicationStep(next));
    } catch (cause) { await handleFailure(cause, controller); }
    finally { if (alive.current && !controller.signal.aborted) setBusy(false); }
  }

  // Poll only outstanding external operations. Cleanup stops stale requests on navigation/unmount.
  useEffect(() => {
    if (!pending || pollPaused || busy || !client.current) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const current = appRef.current;
      if (!current || !client.current || controller.signal.aborted) return;
      try {
        const next = current.state === 'IDENTITY_PENDING'
          ? await client.current.pollIdentity(current.revision, controller.signal)
          : current.state === 'SIGNING_PENDING'
            ? await client.current.pollSigning(current.revision, controller.signal)
            : await client.current.status(current.revision, controller.signal);
        if (controller.signal.aborted || !alive.current) return;
        const changed = next.state !== current.state;
        setApplication(next); appRef.current = next;
        if (changed) setStep(applicationStep(next));
        if (waitingStates.has(next.state) || next.activeOperation) timer = setTimeout(poll, 5000);
      } catch (cause) {
        if (!controller.signal.aborted) { setPollPaused(true); await handleFailure(cause, controller); }
      }
    };
    timer = setTimeout(poll, 5000);
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [application?.state, application?.activeOperation, pending, pollPaused, busy, session?.token]);

  async function sendOtp(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    const normalizedPhone = normalizePhone(phone);
    if (!/^\+380\d{9}$/.test(normalizedPhone) || !/^\d{8}$/.test(edrpou)) { setError('Вкажіть український номер телефону та 8 цифр ЄДРПОУ.'); return; }
    const controller = new AbortController(); actionRef.current?.abort(); actionRef.current = controller;
    setBusy(true); setError(null); setNotice(null);
    try {
      const next = await startOpeningSession(normalizedPhone, edrpou, controller.signal);
      if (!alive.current || controller.signal.aborted) return;
      if (!next.token || !next.application) throw new Error('Invalid applicant session');
      client.current = createAccountOpeningClient(next.token);
      setSession(next); setOtp(''); setPhone(normalizedPhone);
      setNotice('SMS-код надіслано. Якщо вже маєте заявку, після підтвердження відновимо її.');
    } catch (cause) { if (!controller.signal.aborted) setError(errorMessage(cause)); }
    finally { if (alive.current && !controller.signal.aborted) setBusy(false); }
  }
  async function verifyOtp(event: FormEvent) {
    event.preventDefault();
    if (busy || !session || !client.current) return;
    const controller = new AbortController(); actionRef.current?.abort(); actionRef.current = controller;
    setBusy(true); setError(null);
    try {
      const next = await client.current.verify(session.application.revision, otp, controller.signal);
      if (!alive.current || controller.signal.aborted) return;
      if (!next.token) {
        setSession(previous => previous ? { ...previous, application: next.application } : previous);
        setError('Невірний або прострочений SMS-код. Перевірте код або запросіть новий.'); return;
      }
      client.current = createAccountOpeningClient(next.token);
      setSession(next); setOtp('');
      setNotice('Телефон підтверджено. Прогрес заявки зберігається на сервері.');
      adopt(next.application, true, true);
    } catch (cause) { await handleFailure(cause, controller); }
    finally { if (alive.current && !controller.signal.aborted) setBusy(false); }
  }
  function updateQuestionnaire<K extends keyof OpeningQuestionnaire>(key: K, value: OpeningQuestionnaire[K]) {
    setQuestionnaire(previous => ({ ...previous, [key]: value }));
  }
  async function previewDocument(document: OpeningDocument) {
    if (busy || !client.current) return;
    const controller = new AbortController(); actionRef.current?.abort(); actionRef.current = controller;
    setBusy(true); setError(null);
    try {
      const blob = await client.current.document(document.id, controller.signal);
      const text = document.contentType === 'text/plain' ? await blob.text() : undefined;
      if (!alive.current || controller.signal.aborted) return;
      // Provider file metadata cannot cause an HTML/SVG document to execute in the browser.
      const safeTypes = new Set(['application/pdf', 'text/plain', 'image/jpeg', 'image/png']);
      const safeBlob = new Blob([blob], { type: safeTypes.has(document.contentType) ? document.contentType : 'application/octet-stream' });
      setPreview({ document, url: URL.createObjectURL(safeBlob), text });
    } catch (cause) { await handleFailure(cause, controller); }
    finally { if (alive.current && !controller.signal.aborted) setBusy(false); }
  }
  async function uploadDocument(file: File) {
    if (!catalog || busy) return;
    if (file.type !== 'application/pdf' || file.size <= 5 || file.size > catalog.maximumDocumentBytes) {
      setError(`Оберіть PDF до ${Math.floor(catalog.maximumDocumentBytes / 1024 / 1024)} МБ.`); return;
    }
    await runAction(async (api, current, signal) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      let binary = ''; for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
      return api.upload(current.revision, file.name, file.type, btoa(binary), signal);
    }, 2);
  }
  const submitQuestionnaire = (event: FormEvent) => {
    event.preventDefault();
    const total = questionnaire.founders.reduce((sum, owner) => sum + Math.round(owner.ownershipPercent * 10000), 0);
    if (total !== 1000000) { setError('Сумарна частка засновників має становити рівно 100%.'); return; }
    const beneficiariesTotal = questionnaire.beneficiaries.reduce((sum, owner) => sum + Math.round(owner.ownershipPercent * 10000), 0);
    if (beneficiariesTotal > 1000000) { setError('Сумарна частка бенефіціарів не може перевищувати 100%.'); return; }
    if (!questionnaire.activity.kveds.length || !questionnaire.activity.kveds.every(code => /^\d{2}\.\d{2}$/.test(code))) { setError('Вкажіть КВЕД у форматі 62.01.'); return; }
    const countries = [...questionnaire.activity.countries, ...questionnaire.taxResidencyCountries];
    if (!countries.length || !countries.every(country => /^[A-Z]{2}$/.test(country)) || !questionnaire.taxResidencyCountries.length) { setError('Вкажіть країни дволітерними кодами, наприклад UA.'); return; }
    void runAction((api, current, signal) => api.questionnaire(current.revision, questionnaire, signal), 3);
  };

  function nextButton(text: string) {
    return <button type="submit" className={primaryClass} disabled={busy}>{busy ? <Loader2 className="animate-spin" size={17} /> : <ArrowRight size={17} />}{text}</button>;
  }
  const activeExternal = step === 3 ? application?.identity : application?.signing;
  const externalLink = openingExternalLink(activeExternal?.redirectUrl);
  return <div id="account-opening" className="min-h-screen bg-[#FAFBFD] text-slate-800">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-8">
      <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-sm font-extrabold text-white">mB</div><div><p className="font-extrabold text-slate-900">mint-Banking</p><p className="text-xs text-slate-500">Рахунок для бізнесу</p></div></div>
      <button type="button" onClick={onExit} className={secondaryClass}><ArrowLeft size={16} />До входу</button>
    </div></header>
    <main className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:py-12">
      <aside><div className="lg:sticky lg:top-8"><div className="mb-6 inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-700"><Building2 size={14} />Для юридичних осіб</div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Відкрийте рахунок компанії онлайн</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-500">Заповніть анкету, передайте документи та підпишіть заявку. Банк перевірить дані й повідомить рішення.</p>
        <ol aria-label="Етапи відкриття рахунку" className="mt-8 flex flex-wrap gap-3 lg:flex-col lg:gap-0">
          {steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={`flex items-center gap-3 py-2.5 text-sm ${step === index ? 'font-bold text-slate-900' : 'text-slate-500'}`}><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step === index ? 'bg-slate-900 text-white' : index < step ? 'bg-orange-100 text-orange-700' : 'border border-slate-200 bg-white'}`}>{index < step ? <Check size={14} /> : index + 1}</span>{label}</li>)}
        </ol>
        <div className="mt-7 flex items-start gap-2 text-xs leading-relaxed text-slate-500"><ShieldCheck size={16} className="shrink-0 text-orange-600" /><p>Для продовження після закриття сторінки підтвердьте той самий телефон та ЄДРПОУ. Дані заявки зберігаються в банку.</p></div>
      </div></aside>
      <div className="min-w-0"><div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" aria-busy={busy}>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-orange-600">Крок {step + 1} із {steps.length}</p><h2 ref={titleRef} tabIndex={-1} className="mt-2 text-2xl font-extrabold text-slate-900 outline-none">{steps[step]}</h2></div>
          {application && <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{stateLabels[application.state] ?? 'Перевірка стану заявки'}</span>}
        </div>
        {error && <div role="alert" className="mb-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm leading-relaxed text-red-800">{error}</div>}
        {notice && <div role="status" className="mb-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm leading-relaxed text-emerald-800">{notice}</div>}
        {application?.state === 'NEEDS_CORRECTION' && <div role="status" className="mb-5 rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">Банк запросив уточнення. Перевірте анкету, оновіть потрібні відомості та підпишіть актуальні документи повторно.{application.failureCode && <span className="mt-2 block text-xs">Код запиту: {application.failureCode}</span>}</div>}
        {application?.activeOperation && <p role="status" className="mb-5 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" />Банк обробляє попередній запит. Оновіть стан перед наступною дією.</p>}
        {step === 0 && <div className="space-y-6">
          {!catalog && !error && <p role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" />Завантажуємо умови відкриття…</p>}
          {!catalog && error && <button type="button" className={secondaryClass} onClick={() => setCatalogAttempt(value => value + 1)}><RefreshCw size={16} />Завантажити умови знову</button>}
          {catalog && !catalog.integrationConfigured && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">Онлайн-відкриття рахунків ще не підключено. Приймання заявок буде доступне після налаштування банківського сервісу.</p>}
          {!session ? <form onSubmit={sendOtp} className="space-y-5"><p className="text-sm leading-relaxed text-slate-500">Вкажіть номер керівника або уповноваженої особи. Використовуйте ці самі дані, щоб повернутися до наявної заявки.</p>
            <div className="grid gap-5 sm:grid-cols-2"><Field required label="Мобільний телефон" type="tel" inputMode="tel" autoComplete="tel" maxLength={19} placeholder="+380 67 123 45 67" value={phone} disabled={busy} onChange={event => setPhone(event.target.value)} />
              <Field required label="ЄДРПОУ компанії" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} placeholder="8 цифр" value={edrpou} disabled={busy} onChange={event => setEdrpou(event.target.value.replace(/\D/g, ''))} /></div>
            <button type="submit" className={primaryClass} disabled={busy || !catalog?.integrationConfigured}>{busy ? <Loader2 size={17} className="animate-spin" /> : <ArrowRight size={17} />}Отримати SMS-код</button>
          </form> : <form onSubmit={verifyOtp} className="space-y-5"><p className="text-sm leading-relaxed text-slate-500">Введіть SMS-код для номера {phone}. Код діє {catalog ? Math.floor(catalog.otpLifetimeSeconds / 60) : 5} хвилин.</p>
            <Field required label="SMS-код" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} disabled={busy} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))} />
            <div className="flex flex-wrap gap-3">{nextButton('Підтвердити телефон')}<button type="button" className={secondaryClass} disabled={busy} onClick={() => { setSession(null); client.current = null; setOtp(''); setNotice(null); }}>Змінити контакти</button><button type="button" disabled={busy} className={secondaryClass} onClick={() => void sendOtp()}>Надіслати новий код</button></div>
          </form>}
        </div>}
        {step === 1 && catalog && <form onSubmit={event => { event.preventDefault(); if (!selection.currencies.includes('UAH')) { setError('Рахунок у гривні (UAH) є обов’язковим.'); return; } void runAction((api, current, signal) => api.selection(current.revision, selection, signal), 2); }} className="space-y-6">
          <fieldset disabled={busy || !editable} className="space-y-6"><Section title="Тарифний пакет" description="Доступні пакети й валюти надає банк."><div className="grid gap-3 sm:grid-cols-2">{catalog.tariffs.map(tariff => <label key={tariff.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm font-semibold ${selection.tariff === tariff.id ? 'border-orange-400 bg-orange-50' : 'border-slate-200'}`}><input required type="radio" name="opening-tariff" value={tariff.id} checked={selection.tariff === tariff.id} onChange={() => setSelection(previous => ({ ...previous, tariff: tariff.id }))} className="accent-orange-600" />{tariff.name}</label>)}</div></Section>
            <Section title="Валюти рахунків"><div className="flex flex-wrap gap-5">{catalog.currencies.map(currency => <CheckField key={currency} label={currency} checked={selection.currencies.includes(currency)} onChange={value => setSelection(previous => ({ ...previous, currencies: value ? [...previous.currencies, currency] : previous.currencies.filter(item => item !== currency) }))} />)}</div></Section>
            <Section title="Згоди та умови"><p className="text-sm leading-relaxed text-slate-500">Надаю банку згоду на обробку даних і перевірку відомостей для розгляду цієї заявки. Документи з повними умовами будуть доступні перед підписанням.</p>
              <CheckField required label="Погоджуюся на обробку персональних даних для ідентифікації та відкриття рахунків." checked={selection.consents.personalData} onChange={value => setSelection(previous => ({ ...previous, consents: { ...previous.consents, personalData: value } }))} />
              <CheckField required label="Надаю згоду на використання відомостей, що становлять банківську таємницю, для обробки заявки." checked={selection.consents.bankSecrecy} onChange={value => setSelection(previous => ({ ...previous, consents: { ...previous.consents, bankSecrecy: value } }))} />
              <CheckField required label="Погоджуюся з електронним порядком подання заявки та перевіркою даних банком." checked={selection.consents.terms} onChange={value => setSelection(previous => ({ ...previous, consents: { ...previous.consents, terms: value } }))} />
            </Section>
          </fieldset>{nextButton('Зберегти та продовжити')}
        </form>}
        {step === 3 && application && <div className="space-y-6"><Section title="Документи через Дію" description="Передайте документи керівника або уповноваженої особи через захищений запит банку. Перевірка також підтвердить повноваження діяти від імені компанії.">
          {application.state === 'IDENTITY_PENDING' ? <><p role="status" className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={17} className="animate-spin" />Очікуємо підтвердження від сервісу ідентифікації.</p>{externalLink ? <a href={externalLink} target="_blank" rel="noopener noreferrer" className={primaryClass}>Відкрити Дію<ExternalLink size={16} /></a> : <p className="text-sm text-slate-500">Посилання на підтвердження наразі недоступне. Оновіть стан заявки.</p>}{activeExternal?.expiresAt && <p className="text-xs text-slate-500">Запит діє до {new Date(activeExternal.expiresAt).toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' })}.</p>}</>
            : ['VERIFIED', 'COMPLETED'].includes(application.identity?.status ?? '') || application.state === 'IDENTITY_VERIFIED' ? <><p className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 size={18} />Особу та повноваження підтверджено.</p><button className={primaryClass} type="button" onClick={() => setStep(4)}>До документів<ArrowRight size={16} /></button></>
              : <button type="button" className={primaryClass} disabled={busy || !editable} onClick={() => void runAction((api, current, signal) => api.identity(current.revision, signal), 3)}><ShieldCheck size={17} />Створити запит у Дію</button>}
        </Section><p className="text-sm leading-relaxed text-slate-500">Поверніться на цю сторінку після передачі документів. Статус оновиться автоматично.</p></div>}
        {step === 2 && application && <form onSubmit={submitQuestionnaire} className="space-y-5"><fieldset disabled={busy || !editable} className="space-y-5">
          <Section title="Компанія"><div className="grid gap-4 sm:grid-cols-2">
            <Field required label="Повне найменування" maxLength={250} value={questionnaire.company.name} onChange={event => updateQuestionnaire('company', { ...questionnaire.company, name: event.target.value })} />
            <Field required label="Контактний email" type="email" maxLength={254} value={questionnaire.company.email} onChange={event => updateQuestionnaire('company', { ...questionnaire.company, email: event.target.value })} />
            <Field required label="Контактний телефон" type="tel" pattern="\+380[0-9]{9}" value={questionnaire.company.phone} onChange={event => updateQuestionnaire('company', { ...questionnaire.company, phone: event.target.value })} help="Формат +380671234567" />
            <Field label="Вебсайт" type="url" placeholder="https://" maxLength={500} value={questionnaire.company.website} onChange={event => updateQuestionnaire('company', { ...questionnaire.company, website: event.target.value })} />
          </div><TextField maxLength={1000} label="Юридична адреса" value={questionnaire.company.registeredAddress} onChange={value => updateQuestionnaire('company', { ...questionnaire.company, registeredAddress: value })} /><TextField maxLength={1000} label="Фактична адреса" value={questionnaire.company.actualAddress} onChange={value => updateQuestionnaire('company', { ...questionnaire.company, actualAddress: value })} /></Section>
          <Section title="Керівник / уповноважена особа"><div className="grid gap-4 sm:grid-cols-2">
            <Field required label="ПІБ" maxLength={250} value={questionnaire.director.fullName} onChange={event => updateQuestionnaire('director', { ...questionnaire.director, fullName: event.target.value })} />
            <Field required label="РНОКПП" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={questionnaire.director.taxId} onChange={event => updateQuestionnaire('director', { ...questionnaire.director, taxId: event.target.value.replace(/\D/g, '') })} />
            <Field required label="Дата народження" type="date" max={new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Kyiv' })} value={questionnaire.director.dateOfBirth} onChange={event => updateQuestionnaire('director', { ...questionnaire.director, dateOfBirth: event.target.value })} />
            <Field required label="Громадянство (код країни)" maxLength={2} pattern="[A-Z]{2}" value={questionnaire.director.citizenship} onChange={event => updateQuestionnaire('director', { ...questionnaire.director, citizenship: event.target.value.toUpperCase() })} />
            <Field required label="Посада" maxLength={120} value={questionnaire.director.position} onChange={event => updateQuestionnaire('director', { ...questionnaire.director, position: event.target.value })} />
          </div><CheckField label="Публічна особа (PEP), член сім’ї або пов’язана особа" checked={questionnaire.director.pep} onChange={value => updateQuestionnaire('director', { ...questionnaire.director, pep: value })} /></Section>
          <Section title="Засновники" description="Вкажіть усіх засновників; загальна частка має становити 100%."><OwnerFields owners={questionnaire.founders} onChange={value => updateQuestionnaire('founders', value)} /></Section>
          <Section title="Кінцеві бенефіціари" description="Вкажіть фізичних осіб, що є кінцевими бенефіціарними власниками."><OwnerFields beneficiaries owners={questionnaire.beneficiaries} onChange={value => updateQuestionnaire('beneficiaries', value)} /></Section>
          <Section title="Діяльність та податкове резидентство"><Field required label="КВЕДи (через кому)" placeholder="62.01, 62.02" value={questionnaire.activity.kveds.join(', ')} onChange={event => updateQuestionnaire('activity', { ...questionnaire.activity, kveds: event.target.value.split(',').map(value => value.trim()) })} />
            <TextField label="Опис діяльності" value={questionnaire.activity.description} onChange={value => updateQuestionnaire('activity', { ...questionnaire.activity, description: value })} />
            <div className="grid gap-4 sm:grid-cols-2"><Field required label="Країни діяльності" placeholder="UA, PL" value={questionnaire.activity.countries.join(', ')} onChange={event => updateQuestionnaire('activity', { ...questionnaire.activity, countries: event.target.value.toUpperCase().split(',').map(value => value.trim()) })} help="Дволітерні коди країн через кому" />
              <Field required label="Країни податкового резидентства" placeholder="UA" value={questionnaire.taxResidencyCountries.join(', ')} onChange={event => updateQuestionnaire('taxResidencyCountries', event.target.value.toUpperCase().split(',').map(value => value.trim()))} help="Дволітерні коди країн через кому" /></div>
          </Section>
          <Section title="Фінансова інформація"><div className="grid gap-4 sm:grid-cols-2"><Field required label="Річний дохід, грн" type="number" min="0" step="0.01" value={questionnaire.finances.annualRevenue} onChange={event => updateQuestionnaire('finances', { ...questionnaire.finances, annualRevenue: event.target.value })} />
            <Field required label="Очікуваний місячний оборот, грн" type="number" min="0" step="0.01" value={questionnaire.finances.monthlyTurnover} onChange={event => updateQuestionnaire('finances', { ...questionnaire.finances, monthlyTurnover: event.target.value })} /></div>
            <TextField label="Джерела коштів" value={questionnaire.finances.sourceOfFunds} onChange={value => updateQuestionnaire('finances', { ...questionnaire.finances, sourceOfFunds: value })} />
            <TextField label="Мета відкриття рахунку" value={questionnaire.finances.purposeOfAccount} onChange={value => updateQuestionnaire('finances', { ...questionnaire.finances, purposeOfAccount: value })} />
          </Section>
          <Section title="Додаткові документи" description={`За потреби додайте статут, довіреність або документи, які запросив банк.${catalog?.requiredDocumentTypes?.length ? ` Перелік документів: ${catalog.requiredDocumentTypes.join(", ")}.` : ""}`}><label className="block text-sm font-semibold text-slate-700">PDF · до {Math.floor((catalog?.maximumDocumentBytes ?? 0) / 1024 / 1024)} МБ<input type="file" accept="application/pdf" disabled={busy} className="mt-3 block w-full text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:font-semibold file:text-slate-700" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadDocument(file); }} /></label>{application.documents.some(document => document.source === 'APPLICANT') && <ul className="space-y-2">{application.documents.filter(document => document.source === 'APPLICANT').map(document => <li key={document.id} className="flex items-start gap-2 text-sm text-slate-600"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" /><span className="min-w-0 flex-1 break-all">{document.name} · {Math.ceil(document.size / 1024)} КБ · додано</span><button type="button" disabled={busy || !editable} className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50" aria-label={`Видалити ${document.name}`} onClick={() => void runAction((api, current, signal) => api.removeDocument(current.revision, document.id, signal), 2)}><Trash2 size={16} /></button></li>)}</ul>}</Section>
        </fieldset>{nextButton('Зберегти анкету')}
        </form>}
        {step === 4 && application && <div className="space-y-6"><Section title="Пакет документів" description="Банк сформує документи за вашою анкетою. Перегляньте весь пакет перед підписанням.">
          {!application.documents.some(document => document.source === 'BANK') && <button type="button" className={primaryClass} disabled={busy || !editable || !application.questionnaire} onClick={() => void runAction((api, current, signal) => api.generateDocuments(current.revision, signal), 4)}><FileText size={17} />Сформувати документи</button>}
          {application.documents.length > 0 && <ul className="divide-y divide-slate-100">{application.documents.map(document => <li key={document.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="flex min-w-0 items-center gap-3"><FileText size={20} className="shrink-0 text-orange-600" /><div className="min-w-0"><p className="break-words text-sm font-semibold">{document.name}</p><p className="mt-1 text-xs text-slate-500">{document.source === 'BANK' ? 'Документ банку' : 'Доданий документ'} · {Math.ceil(document.size / 1024)} КБ</p></div></div><button type="button" disabled={busy} className={secondaryClass} onClick={() => void previewDocument(document)}>Переглянути</button></li>)}</ul>}
          {preview && <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex flex-wrap justify-between gap-3"><p className="break-words text-sm font-bold">{preview.document.name}</p><a download={preview.document.name} href={preview.url} className="text-sm font-bold text-orange-700">Завантажити</a>{preview.document.contentType === 'application/pdf' && <a href={preview.url} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-orange-700">Відкрити PDF у вкладці</a>}<button type="button" className="text-sm text-slate-500" onClick={() => setPreview(null)}>Закрити</button></div>
            {preview.text !== undefined ? <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-4 text-xs leading-relaxed">{preview.text}</pre>
              : preview.document.contentType === 'application/pdf' ? <iframe title={`Перегляд ${preview.document.name}`} sandbox="" src={preview.url} className="h-[480px] w-full rounded-lg bg-white" />
                : ['image/png', 'image/jpeg'].includes(preview.document.contentType) ? <img src={preview.url} alt={preview.document.name} className="max-h-96 w-full object-contain" /> : <p className="text-sm text-slate-500">Цей формат можна завантажити для перегляду.</p>}
          </div>}
        </Section>
          {editable && <button type="button" className={secondaryClass} disabled={busy} onClick={() => { setStep(2); setNotice('Додайте документи до анкети. Змінений пакет потребуватиме повторної ідентифікації та підписання.'); }}>Додати документ до анкети<Plus size={16} /></button>}
          <CheckField label="Переглянув/ла всі сформовані документи та перевірив/ла правильність даних." checked={reviewedDocuments} onChange={setReviewedDocuments} />
          <button type="button" className={primaryClass} disabled={busy || !reviewedDocuments || application.state !== 'DOCUMENTS_READY'} onClick={() => setStep(5)}>До підписання<ArrowRight size={17} /></button>
        </div>}
        {step === 5 && application && <div className="space-y-6"><Section title="Електронний підпис" description="Підпишіть підготовлений пакет документів через банківський сервіс підписання. Після початку підписання редагування заявки недоступне.">
          {application.state === 'SIGNED' ? <><p className="flex items-center gap-2 font-semibold text-emerald-700"><CheckCircle2 size={20} />Підпис підтверджено банком.</p><button type="button" className={primaryClass} disabled={busy || !!application.activeOperation} onClick={() => void runAction((api, current, signal) => api.submit(current.revision, signal))}>Передати заявку в банк<ArrowRight size={17} /></button></>
            : application.state === 'SIGNING_PENDING' ? <><p role="status" className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={17} className="animate-spin" />Очікуємо результат підписання.</p>{externalLink ? <a href={externalLink} target="_blank" rel="noopener noreferrer" className={primaryClass}>Відкрити підписання<ExternalLink size={16} /></a> : <p className="text-sm text-slate-500">Посилання на підписання наразі недоступне. Оновіть стан заявки.</p>}</>
              : <button type="button" className={primaryClass} disabled={busy || !editable || application.state !== 'DOCUMENTS_READY' || !reviewedDocuments} onClick={() => void runAction((api, current, signal) => api.signing(current.revision, signal), 5)}><ShieldCheck size={17} />Почати підписання</button>}
        </Section>{!reviewedDocuments && application.state === 'DOCUMENTS_READY' && <button type="button" className={secondaryClass} onClick={() => setStep(4)}>Переглянути документи</button>}</div>}
        {step === 6 && application && <div className="space-y-6"><Section title={stateLabels[application.state] ?? 'Стан заявки'}>
          {application.state === 'OPENED' ? <><div className="flex items-start gap-3 text-emerald-700"><CheckCircle2 size={26} className="shrink-0" /><p className="text-sm leading-relaxed">Банк підтвердив відкриття рахунків компанії. Дані для доступу до корпоративного кабінету надає банк.</p></div><div className="space-y-3">{application.accounts.map(account => <div key={account.id || account.iban} className="rounded-xl border border-emerald-100 bg-emerald-50 p-4"><p className="text-xs font-bold text-emerald-700">{account.currency}</p><p className="mt-2 break-all font-mono text-sm font-semibold">{account.iban}</p></div>)}</div><button type="button" className={primaryClass} onClick={onExit}>До корпоративного кабінету<ArrowRight size={16} /></button></>
            : application.state === 'REJECTED' ? <p className="text-sm leading-relaxed text-slate-600">Банк відхилив заявку. Для уточнення рішення зверніться до банку, вказавши номер заявки нижче.</p>
              : application.state === 'NEEDS_CORRECTION' ? <><p className="text-sm leading-relaxed text-slate-600">Банк запросив уточнення. Перевірте дані анкети, сформуйте актуальні документи й підпишіть заявку повторно.</p><button type="button" className={primaryClass} onClick={() => setStep(2)}>Уточнити анкету<ArrowRight size={16} /></button></>
                : <><p role="status" className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Loader2 size={18} className="animate-spin" />{stateLabels[application.state] ?? 'Очікуємо актуальний стан заявки'}</p><p className="text-sm leading-relaxed text-slate-500">{['UNDER_REVIEW', 'APPROVED', 'OPENING'].includes(application.state) ? 'Заявка передана банку. Можна закрити сторінку й повернутися пізніше, підтвердивши телефон. Статус змінюється після відповіді банку.' : 'Оновіть стан заявки, щоб продовжити.'}</p></>}
          {application.failureCode && <p className="break-all text-xs text-slate-500">Код рішення: {application.failureCode}</p>}
        </Section><p className="break-all text-xs text-slate-500">Номер заявки: {application.id}</p></div>}
        {application && <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
          {step > 1 && step < 6 && <button type="button" className={secondaryClass} disabled={busy || !editable || pending} onClick={() => { setStep(previous => previous - 1); setError(null); setNotice(null); }}><ArrowLeft size={16} />Назад</button>}
          <button type="button" className={secondaryClass} disabled={busy} onClick={() => { setPollPaused(false); void runAction((api, current, signal) => current.state === 'IDENTITY_PENDING' ? api.pollIdentity(current.revision, signal) : current.state === 'SIGNING_PENDING' ? api.pollSigning(current.revision, signal) : (waitingStates.has(current.state) || current.activeOperation) ? api.status(current.revision, signal) : api.get(signal)); }}><RefreshCw size={16} />Оновити стан</button>
          <span className="text-xs text-slate-400">ЄДРПОУ {application.edrpou}</span>
        </div>}
      </div></div>
    </main>
    <footer className="mx-auto max-w-7xl px-4 pb-7 text-xs text-slate-400 sm:px-8">© 2026 mint-Banking</footer>
  </div>;
}
