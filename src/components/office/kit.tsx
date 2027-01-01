import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { ApiError } from '../../api/client';

/** Small parts shared by the sections of the office, so that they look and fail the same way. */
export const INPUT = 'w-full rounded-xl border border-slate-200 bg-white p-3 text-sm outline-none focus:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-200';
export const BUTTON = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed';
export const PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed';

const FIELDS: Record<string, [string, string]> = {
  account: ['payee IBAN', 'IBAN отримувача'], iban: ['IBAN', 'IBAN'], name: ['name', 'назва'], taxId: ['tax ID', 'ЄДРПОУ або РНОКПП'], bankName: ['bank name', 'назва банку'], bankCode: ['bank code', 'МФО банку'], purpose: ['purpose', 'призначення'], amountMinor: ['amount', 'сума'],
  documentNumber: ['document number', 'номер документа'], sourceAccountId: ['debit account', 'рахунок списання'], startDate: ['first payment', 'перший платіж'], endDate: ['last day', 'останній день'], termDays: ['term', 'строк'], fundingAccountId: ['debit account', 'рахунок списання'], returnAccountId: ['account to return to', 'рахунок повернення'], contractDate: ['contract date', 'дата договору'], service: ['service', 'послуга'],
  beneficiaryBic: ['SWIFT/BIC', 'SWIFT/BIC'], beneficiaryBankAddress: ['bank address', 'адреса банку'], country: ['country', 'країна'], address: ['address', 'адреса'], city: ['city', 'місто'], street: ['street', 'вулиця'], bic: ['BIC of the correspondent bank', 'BIC банку-кореспондента'],
  debitAccountId: ['debit account', 'рахунок списання'], creditAccountId: ['credit account', 'рахунок зарахування'], fixedRate: ['rate', 'курс'], settlementDate: ['agreed date', 'узгоджена дата'], groundCode: ['ground', 'підстава'], operationCode: ['operation code', 'код операції'], contract: ['contract', 'договір'], documents: ['documents', 'документи'], number: ['number of the contract or document', 'номер договору або документа'], date: ['date of the contract or document', 'дата договору або документа'], documentDate: ['date of the order', 'дата заявки'], ownFundsExemption: ['why buy the currency you already hold', 'чому потрібна купівля, якщо валюта вже є'],
};
const CODES: Record<string, [string, string]> = {
  ACCESS_DENIED: ['You do not have permission for this action.', 'Недостатньо прав для цієї дії.'],
  BENEFICIARY_ALREADY_EXISTS: ['A payee with this account is already in the directory.', 'Отримувач із таким рахунком уже є в довіднику.'],
  SIGNATURE_REQUIRED: ['The document is not signed yet.', 'Документ ще не підписано.'],
  SIGNED_CONDITIONS_CHANGED: ['The account has changed since signing. Cancel and prepare the document again.', 'Рахунок змінився після підпису. Скасуйте документ і підготуйте його знову.'],
  SIGNING_REQUEST_CHANGED: ['Open the signing again.', 'Відкрийте підпис знову.'],
  SIGNATURE_MATRIX_REQUIRED: ['Set up the signature matrix of the company first.', 'Спершу налаштуйте матрицю підписів компанії.'],
  SIGNATURE_MATRIX_NOT_CONFIGURED: ['Set up the signature matrix of the company first.', 'Спершу налаштуйте матрицю підписів компанії.'],
  ACCOUNT_NUMBER_CHANGED: ['The account number has changed since signing. Cancel the order and prepare it again.', 'Номер рахунку змінився після підпису. Скасуйте заявку й підготуйте її знову.'],
  DOCUMENT_NUMBER_USED: ['An order with this number already exists.', 'Заявка з таким номером уже є.'],
  NO_OFFICIAL_RATE: ['The National Bank has no rate for this currency.', 'НБУ не встановлює курс цієї валюти.'],
  REFUND_EXCEEDS_PAYMENT: ['The refunds together would exceed the payment.', 'Разом повернення перевищать оплату.'],
  PAYMENT_NOT_REFUNDABLE: ['This payment cannot be refunded.', 'Цю оплату не можна повернути.'],
  INVALID_CALLBACK_URL: ['Enter a public https address.', 'Вкажіть публічну адресу https.'],
  INVALID_SITE_URL: ['Enter the https address of the site.', 'Вкажіть адресу сайту, що починається з https.'],
  INVALID_PERIOD: ['Choose a shorter period.', 'Оберіть коротший період.'],
  INVALID_AMOUNT: ['Check the amount.', 'Перевірте суму.'],
  INVALID_REASON: ['Enter the reason.', 'Вкажіть причину.'],
  TOO_MANY_KEYS: ['Revoke an unused key first.', 'Спершу відкличте непотрібний ключ.'],
  SIGNATURE_CODE_REQUIRED: ['Enter the code from your authenticator.', 'Введіть код з автентифікатора.'],
  SIGNATURE_CODE_INVALID: ['The code is wrong or already used.', 'Код неправильний або вже використаний.'],
  INVALID_SIGNATURE_CODE_FORMAT: ['The code has six digits.', 'Код складається із шести цифр.'],
  SIGNATURE_CODE_LOCKED: ['Too many wrong codes. Try again later.', 'Забагато неправильних кодів. Спробуйте пізніше.'],
  SIGNATURE_CODE_NOT_ENROLLED: ['Connect an authenticator first.', 'Спершу підключіть автентифікатор.'],
  SIGNATURE_CODE_NOT_EXPECTED: ['No code is needed here. Leave the field empty.', 'Тут код не потрібен. Залиште поле порожнім.'],
  SIGNATURE_GROUP_NOT_AVAILABLE: ['Another group has to sign first.', 'Спершу має підписати інша група.'],
  ACCOUNT_CURRENCY_MISMATCH: ['Choose a hryvnia account.', 'Оберіть гривневий рахунок.'],
  ACCOUNT_NOT_ACTIVE: ['The account is not active.', 'Рахунок не активний.'],
  INVALID_MCC: ['The activity code has four digits.', 'Код діяльності складається з чотирьох цифр.'],
  EXPORT_TOO_LARGE: ['Too many payments for one file. Choose a shorter period.', 'Забагато оплат для одного файлу. Оберіть коротший період.'],
  PRODUCT_CHANGED: ['The bank has changed the terms. Prepare the instruction again.', 'Банк змінив умови. Підготуйте доручення знову.'],
  RATE_LIMITED: ['Too many requests. Wait a minute and try again.', 'Забагато запитів. Зачекайте хвилину й повторіть.'],
  PLAN_CHANGED: ['The plan has changed. Refresh and try again.', 'План уже змінився. Оновіть дані й повторіть.'],
};
export const errorCode = (error: unknown) => error instanceof ApiError ? String((error.body as { code?: string } | null)?.code ?? '') : '';
export const codeText = (code: string, uk: boolean) => CODES[code]?.[uk ? 1 : 0] ?? code;
export function errorText(error: unknown, uk: boolean): string {
  const issues = error instanceof ApiError ? (error.body as { issues?: { field: string; code: string; severity?: string }[] } | null)?.issues?.filter(item => item.severity !== 'WARNING') : undefined;
  if (issues?.length) return `${uk ? 'Перевірте' : 'Check'}: ${[...new Set(issues.map(item => FIELDS[item.field.split('.').at(-1)!]?.[uk ? 1 : 0] ?? item.code))].join(', ')}.`;
  const known = CODES[errorCode(error)];
  if (known) return known[uk ? 1 : 0];
  if (error instanceof ApiError) {
    if (error.status === 403) return uk ? 'Недостатньо прав для цієї дії.' : 'You do not have permission for this action.';
    if (error.status === 404) return uk ? 'Дані недоступні у вибраній компанії.' : 'The data are unavailable in the selected company.';
    if (error.status === 409) return uk ? 'Дані вже змінилися. Оновіть сторінку й повторіть.' : 'The data have changed. Refresh and try again.';
    if (error.status === 400 || error.status === 422) return (uk ? 'Перевірте введені дані' : 'Check the entered data') + (errorCode(error) ? ` (${errorCode(error)}).` : '.');
  }
  if (error instanceof Error && error.name === 'SigningLibraryMissing') return uk ? error.message : 'The IIT signing library is not installed. Contact the bank.';
  return uk ? 'Не вдалося виконати запит. Спробуйте ще раз.' : 'The request failed. Please try again.';
}
const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

export interface Loaded<T> { data: T | null; error: string; loading: boolean; reload: () => void }
/** load must be wrapped in useCallback: a new function means a new request. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, uk: boolean): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: '', loading: true });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState(previous => ({ ...previous, error: '', loading: true }));
    load(controller.signal).then(data => { if (!controller.signal.aborted) setState({ data, error: '', loading: false }); })
      .catch(error => { if (!controller.signal.aborted && !isAbort(error)) setState({ data: null, error: errorText(error, uk), loading: false }); });
    return () => controller.abort();
  }, [load, turn, uk]);
  return { ...state, reload: useCallback(() => setTurn(previous => previous + 1), []) };
}

/** Runs one action at a time. A repeated press after a lost answer sends the same key, so nothing is done twice. */
export function useAction(uk: boolean) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const keys = useRef(new Map<string, string>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = async <T,>(name: string, action: (key: string) => Promise<T>, done?: (result: T) => void) => {
    if (busy) return;
    if (!keys.current.has(name)) keys.current.set(name, crypto.randomUUID());
    setBusy(name); setError('');
    try {
      const result = await action(keys.current.get(name)!);
      keys.current.delete(name);
      if (alive.current) done?.(result);
    } catch (failure) {
      // The server has refused: the next press is a new attempt.
      if (failure instanceof ApiError && failure.status < 500) keys.current.delete(name);
      if (alive.current && !isAbort(failure)) setError(errorText(failure, uk));
    } finally { if (alive.current) setBusy(''); }
  };
  return { busy, error, run, setError };
}

export const money = (minor: number | string | null | undefined, currency: string, uk = true) => {
  if (minor === null || minor === undefined) return '—';
  const digits = currencyDigits(currency);
  return new Intl.NumberFormat(uk ? 'uk-UA' : 'en-US', { style: 'currency', currency }).format(Number(minor) / 10 ** digits);
};
export const currencyDigits = (currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
/** Null when the text is not an amount. */
export function toMinor(text: string, digits = 2): number | null {
  const match = new RegExp(digits ? `^(\\d{1,12})(?:[.,](\\d{1,${digits}}))?$` : '^(\\d{1,12})$').exec(text.replace(/\s/g, ''));
  return match ? Number(match[1]) * 10 ** digits + Number((match[2] ?? '').padEnd(digits, '0') || 0) : null;
}
export const day = (value: string | null | undefined, uk = true) => value ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString(uk ? 'uk-UA' : 'en-GB', { timeZone: 'Europe/Kyiv' }) : '—';
export const moment = (value: string | null | undefined, uk = true) => value ? new Date(value).toLocaleString(uk ? 'uk-UA' : 'en-GB', { timeZone: 'Europe/Kyiv', dateStyle: 'short', timeStyle: 'short' }) : '—';
export const kyivDay = (shift = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date(Date.now() + shift * 86_400_000));

export type Tone = 'muted' | 'wait' | 'move' | 'good' | 'bad';
const TONES: Record<Tone, string> = { muted: 'bg-slate-100 text-slate-600', wait: 'bg-amber-50 text-amber-700', move: 'bg-blue-50 text-blue-700', good: 'bg-emerald-50 text-emerald-700', bad: 'bg-red-50 text-red-600' };
export type States = Record<string, [en: string, uk: string, tone: Tone]>;
export const Badge = ({ state, states, uk }: { state: string; states: States; uk: boolean }) =>
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${TONES[states[state]?.[2] ?? 'muted']}`}>{states[state]?.[uk ? 1 : 0] ?? state}</span>;

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="block space-y-1.5">
  <span className="text-xs font-semibold text-slate-500">{label}</span>{children}{hint && <span className="block text-xs text-slate-500">{hint}</span>}</label>;
export const Problem = ({ text }: { text: string }) => text ? <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50 p-3 text-sm text-amber-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{text}</div> : null;
export const Note = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{children}</p>;
export const Rows = ({ items }: { items: [string, ReactNode][] }) => <dl className="divide-y divide-slate-100">{items.map(([name, value]) =>
  <div key={name} className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr] sm:gap-4"><dt className="text-xs text-slate-500">{name}</dt><dd className="min-w-0 break-words text-sm font-medium">{value ?? '—'}</dd></div>)}</dl>;
export const Table = ({ head, children }: { head: (string | [string, 'right'])[]; children: ReactNode }) => <div className="overflow-x-auto rounded-2xl border border-slate-100">
  <table className={`w-full text-left text-sm ${head.length > 3 ? 'min-w-[640px]' : ''}`}><thead className="bg-slate-50 text-xs text-slate-500"><tr>{head.map(cell => typeof cell === 'string'
    ? <th key={cell} className="px-4 py-3 font-semibold">{cell}</th> : <th key={cell[0]} className="px-4 py-3 text-right font-semibold">{cell[0]}</th>)}</tr></thead>
    <tbody className="divide-y divide-slate-100">{children}</tbody></table></div>;
export const CELL = 'px-4 py-3 align-top';
export const NUMBER = 'px-4 py-3 align-top text-right font-mono whitespace-nowrap';

/** Loading, failure and emptiness of a list; children only when there is something to show. */
export function Content<T>({ of, uk, empty, children }: { of: Loaded<T>; uk: boolean; empty?: string | false; children: (data: T) => ReactNode }) {
  if (of.error) return <div className="space-y-3"><Problem text={of.error} /><button className={BUTTON} onClick={of.reload}><RefreshCw className="h-4 w-4" />{uk ? 'Спробувати ще раз' : 'Try again'}</button></div>;
  if (!of.data) return <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />{uk ? 'Завантаження…' : 'Loading…'}</div>;
  return <>{empty ? <Note>{empty}</Note> : children(of.data)}</>;
}
export function Tabs<T extends string>({ items, value, onChange, label }: { items: [T, string][]; value: T; onChange: (value: T) => void; label: string }) {
  return <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-slate-100">{items.map(([id, name]) =>
    <button key={id} role="tab" aria-selected={value === id} onClick={() => onChange(id)}
      className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold ${value === id ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{name}</button>)}</div>;
}
export const Heading = ({ title, text, children }: { title?: string; text?: string; children?: ReactNode }) => <div className="flex flex-wrap items-start justify-between gap-3">
  <div className="min-w-0">{title && <h2 className="mb-1 text-xl font-bold text-slate-900">{title}</h2>}{text && <p className="max-w-2xl text-sm text-slate-500">{text}</p>}</div><div className="flex flex-wrap gap-2">{children}</div></div>;
