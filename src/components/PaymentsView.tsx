import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Loader2, AlertCircle, Plus, CheckCircle2, Ban, RefreshCw, ArrowLeft, ArrowRight, Eye, PenLine } from 'lucide-react';
import { BankAccount, Language } from '../types';
import { ApiError } from '../api/client';
import * as paymentsApi from '../api/payments';
import * as lifecycle from '../api/paymentSigning';
import { createDomestic, CreateDomesticPaymentBody } from '../api/domesticPayments';
import { createSwift, CreateSwiftPaymentBody } from '../api/swiftPayments';
import { PagePanel } from './PagePanel';
import { SwiftTracker } from './SwiftTracker';
import { usePageBack } from '../navigation';
import { authorizePayment, createPaymentRequest, type SigningRequest } from '../api/esign';
import { SigningCard } from './office/SigningCard';
import { RecipientForm, RecipientList, RecipientPage, RecipientPicker, RequisitesChanged } from './office/Recipients';
import { BatchPage, ImportForm, ImportList } from './office/PaymentImport';
import { Tabs } from './office/kit';
import { swiftAddress, type Recipient } from '../api/beneficiaries';
import type { Correspondent, DomesticDetails, ForeignTrade, PaymentHistory, PaymentKind, PaymentSnapshot, PaymentState, PaymentValidation, ValidationIssue } from '../api/payments';

interface PaymentsViewProps {
  currentLanguage: Language;
  currentAccountsList: BankAccount[];
  addNotification?: (en: string, uk: string, type: 'alert' | 'info' | 'success') => void;
  onChanged?: () => void;
}
const STATES: Record<PaymentState, [string, string, string]> = {
  DRAFT: ['Draft', 'Чернетка', 'bg-slate-100 text-slate-600'],
  READY: ['Awaiting authorization', 'Очікує підписання', 'bg-amber-50 text-amber-700'],
  AUTHORIZED: ['Authorized', 'Підписано', 'bg-blue-50 text-blue-700'],
  UNDER_REVIEW: ['Checked by the bank', 'Перевіряє банк', 'bg-amber-50 text-amber-700'],
  QUEUED: ['Queued', 'У черзі', 'bg-indigo-50 text-indigo-700'],
  SENDING: ['Sending', 'Надсилається', 'bg-indigo-50 text-indigo-700'],
  IN_BANK: ['In bank', 'У банку', 'bg-indigo-50 text-indigo-700'],
  OUTCOME_UNKNOWN: ['Being confirmed with the bank. Do not pay again', 'Уточнюється в банку. Не платіть повторно', 'bg-amber-50 text-amber-700'],
  EXECUTED: ['Executed', 'Виконано', 'bg-emerald-50 text-emerald-700'],
  REJECTED: ['Rejected', 'Відхилено', 'bg-red-50 text-red-600'],
  FAILED: ['Failed', 'Помилка', 'bg-red-50 text-red-600'],
  CANCELLED: ['Cancelled', 'Скасовано', 'bg-slate-100 text-slate-500'],
};
const TYPES: Record<PaymentKind, [string, string]> = {
  DOMESTIC: ['Domestic (UAH)', 'Гривневий'], INSTANT: ['Instant (UAH)', 'Миттєвий гривневий'], INTERNAL: ['Own accounts', 'Між власними рахунками'],
  DOMESTIC_FX: ['Foreign currency within Ukraine', 'У валюті в межах України'], SWIFT: ['International (SWIFT)', 'Міжнародний SWIFT'],
};
const typeLabel = (type: PaymentKind, uk: boolean) => TYPES[type]?.[uk ? 1 : 0] || type;
const LATIN = '[ -~]+';
const stateLabel = (state: PaymentState, uk: boolean) => STATES[state]?.[uk ? 1 : 0] || state;
const StateBadge = ({ state, uk }: { state: PaymentState; uk: boolean }) => (
  <span className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-bold ${STATES[state]?.[2] || 'bg-slate-100 text-slate-600'}`}>{stateLabel(state, uk)}</span>
);
const INP = 'w-full rounded-xl border border-slate-200 bg-white p-3 text-sm outline-none focus:border-blue-400';
const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed';
const PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed';
const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';
const dateToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const fieldLabel = (field: string, uk: boolean): string => {
  const labels: Record<string, [string, string]> = {
    sourceAccountId: ['Debit account', 'Рахунок списання'], destinationAccountId: ['Destination account', 'Рахунок зарахування'],
    amount: ['Amount', 'Сума'], amountMinor: ['Amount', 'Сума'], currency: ['Currency', 'Валюта'], purpose: ['Purpose', 'Призначення'],
    documentNumber: ['Document number', 'Номер документа'], documentDate: ['Document date', 'Дата документа'], valueDate: ['Value date', 'Дата валютування'],
    'beneficiary.account': ['Payee IBAN', 'IBAN отримувача'], 'beneficiary.name': ['Payee name', 'Назва отримувача'],
    'beneficiary.taxId': ['Payee tax ID', 'ЄДРПОУ / РНОКПП отримувача'], 'beneficiary.bankCode': ['Bank code', 'МФО банку'],
    'beneficiary.bankName': ['Payee bank', 'Банк отримувача'], 'beneficiary.country': ['Payee country', 'Країна отримувача'],
    'beneficiary.address': ['Payee address', 'Адреса отримувача'], 'beneficiary.type': ['Payee type', 'Тип отримувача'],
    'swift.beneficiaryBic': ['SWIFT/BIC', 'SWIFT/BIC'], 'swift.beneficiaryBankAddress': ['Bank address', 'Адреса банку'],
    'swift.feeAccountId': ['Fee account', 'Рахунок комісії'], 'swift.operationCode': ['Operation code', 'Код операції'],
    'domestic.vatRatePercent': ['VAT rate', 'Ставка ПДВ'],
    'beneficiary.structuredAddress.city': ['Payee city', 'Місто отримувача'], 'beneficiary.structuredAddress.street': ['Payee address', 'Адреса отримувача'],
    'beneficiary.structuredAddress.country': ['Payee country', 'Країна отримувача'],
  };
  if (field.startsWith('swift.correspondents')) return uk ? 'Банк-кореспондент' : 'Correspondent bank';
  if (field.startsWith('regulatory.foreignTrade')) return uk ? 'Контракт та інвойс' : 'Contract and invoice';
  if (field.startsWith('taxes')) return uk ? 'Податкова інформація' : 'Tax details';
  return labels[field]?.[uk ? 1 : 0] || (uk ? 'Реквізити платежу' : 'Payment details');
};
const issuesText = (issues: ValidationIssue[], uk: boolean) => [...new Set(issues.map(({ field, code }) => fieldLabel(field, uk) + (
  code === 'LATIN_CHARACTERS_REQUIRED' ? (uk ? ' (лише латиниця)' : ' (Latin characters only)')
    : code === 'INVALID_IBAN_CHECKSUM' || code === 'INVALID_UA_IBAN' ? (uk ? ' (помилка в номері)' : ' (mistyped number)') : '')))].join(', ');
function errorText(error: unknown, uk: boolean): string {
  if (error instanceof ApiError) {
    const issues = (error.body as { issues?: { field: string; code: string }[] })?.issues;
    if (issues?.length) return (uk ? 'Перевірте поля: ' : 'Check fields: ') + issuesText(issues as ValidationIssue[], uk);
    if (error.status === 403) return uk ? 'Недостатньо прав для цієї дії.' : 'You do not have permission for this action.';
    if (error.status === 409) return uk ? 'Платіж уже змінився. Оновіть дані та повторіть дію.' : 'The payment has changed. Refresh and try again.';
    if (error.status === 404) return uk ? 'Платіж недоступний у вибраній компанії.' : 'This payment is unavailable in the selected company.';
    if (error.status === 422) return uk ? 'Перевірте реквізити, валюту та доступний залишок.' : 'Check payment details, currency, and available balance.';
  }
  return uk ? 'Не вдалося виконати запит. Повторіть спробу.' : 'The request failed. Please try again.';
}
const ErrorNotice = ({ text }: { text: string }) => <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50 p-3 text-sm text-amber-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{text}</div>;

export const PaymentsView: React.FC<PaymentsViewProps> = ({ currentLanguage, currentAccountsList, addNotification, onChanged }) => {
  const uk = currentLanguage === 'uk';
  const [rows, setRows] = useState<PaymentSnapshot[]>([]);
  const [state, setState] = useState<PaymentState | ''>('');
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<PaymentSnapshot | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [tab, setTab] = useState<'payments' | 'imports' | 'recipients'>('payments');
  const [batch, setBatch] = useState<string | null>(null);
  const [recipient, setRecipient] = useState<string | null>(null);
  const [payee, setPayee] = useState<Recipient | null>(null);
  const [recipientNotice, setRecipientNotice] = useState('');
  const [signing, setSigning] = useState<{ payment: PaymentSnapshot; request: SigningRequest } | null>(null);
  const loadController = useRef<AbortController | null>(null);
  const lifetime = useRef(new AbortController());
  const requestKeys = useRef(new Map<string, string>());
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => { controller.abort(); loadController.current?.abort(); };
  }, []);
  const reload = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setLoading(true); setError('');
    try {
      const result = await paymentsApi.listPaymentPage({ state: state || undefined, page, size: 25 }, controller.signal);
      if (controller.signal.aborted) return;
      setRows(result.payments); setHasNext(result.hasNext);
    } catch (e) {
      if (isAbort(e) || controller.signal.aborted) return;
      setRows([]); setHasNext(false); setError(errorText(e, uk));
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, [page, state, uk]);
  useEffect(() => { void reload(); return () => loadController.current?.abort(); }, [reload]);
  const closePage = () => {
    setCreating(false);
    setPayee(null);
    setRecipient(null);
    setBatch(null);
    setDetail(null);
    setSigning(null);
    onChanged?.();
    void reload();
  };
  // One entry for every page: going from a payee straight to a payment must not step back.
  usePageBack(creating || !!detail || !!signing || !!recipient || !!batch, closePage);
  const pay = (item: Recipient) => { setRecipientNotice(''); setRecipient(null); setEditing(null); setPayee(item); setCreating(true); };

  const act = async (payment: PaymentSnapshot, action: 'ready' | 'submit' | 'cancel') => {
    if (busy) return;
    const signal = lifetime.current.signal;
    const key = `${payment.id}:${payment.revision}:${action}`;
    if (!requestKeys.current.has(key)) requestKeys.current.set(key, paymentsApi.newPaymentRequestKey());
    const options = { idempotencyKey: requestKeys.current.get(key), signal };
    setBusy(payment.id); setError('');
    try {
      const perform = action === 'ready' ? lifecycle.markReady : action === 'submit' ? lifecycle.submit : lifecycle.cancel;
      const result = await perform(payment.id, payment.revision, options);
      if (signal.aborted) return;
      setRows(prev => prev.map(p => p.id === result.id ? result : p));
      addNotification?.('Payment updated.', 'Платіж оновлено.', 'success');
      onChanged?.();
      await reload();
    } catch (e) {
      if (isAbort(e) || signal.aborted) return;
      if (e instanceof ApiError && e.status === 409) {
        await reload();
      }
      if (!signal.aborted) setError(errorText(e, uk));
    } finally { if (!signal.aborted) setBusy(null); }
  };
  const openSigning = async (payment: PaymentSnapshot) => {
    if (busy) return;
    const key = `${payment.id}:${payment.revision}:sign`;
    if (!requestKeys.current.has(key)) requestKeys.current.set(key, paymentsApi.newPaymentRequestKey());
    setBusy(payment.id); setError('');
    try { const request = await createPaymentRequest(payment.id, requestKeys.current.get(key)!); if (!lifetime.current.signal.aborted) setSigning({ payment, request }); }
    catch (e) { if (!isAbort(e) && !lifetime.current.signal.aborted) setError(errorText(e, uk)); }
    finally { if (!lifetime.current.signal.aborted) setBusy(null); }
  };
  const authorize = async () => {
    if (!signing || busy) return;
    setBusy(signing.payment.id); setError('');
    try { await authorizePayment(signing.request.id); if (!lifetime.current.signal.aborted) closePage(); }
    catch (e) { if (!isAbort(e) && !lifetime.current.signal.aborted) setError(errorText(e, uk)); }
    finally { if (!lifetime.current.signal.aborted) setBusy(null); }
  };
  const actions = (p: PaymentSnapshot) => <div className="flex flex-wrap justify-end gap-1.5">
    {p.state === 'DRAFT' && <button className={BTN} disabled={!!busy} onClick={() => { setEditing(p); setCreating(true); }}><PenLine className="h-3.5 w-3.5" />{uk ? 'Змінити' : 'Edit'}</button>}
    {p.state === 'DRAFT' && <button className={PRIMARY} disabled={!!busy} onClick={() => void act(p, 'ready')}><CheckCircle2 className="h-3.5 w-3.5" />{uk ? 'На підпис' : 'Prepare'}</button>}
    {p.state === 'READY' && <button className={PRIMARY} disabled={!!busy} onClick={() => void openSigning(p)}><PenLine className="h-3.5 w-3.5" />{uk ? 'Підписати' : 'Sign'}</button>}
    {p.state === 'AUTHORIZED' && <button className={PRIMARY} disabled={!!busy} onClick={() => void act(p, 'submit')}><Send className="h-3.5 w-3.5" />{uk ? 'Надіслати' : 'Send'}</button>}
    {['DRAFT', 'READY', 'AUTHORIZED'].includes(p.state) && <button className={BTN} disabled={!!busy} onClick={() => void act(p, 'cancel')}><Ban className="h-3.5 w-3.5" />{uk ? 'Скасувати' : 'Cancel'}</button>}
    {busy === p.id && <Loader2 className="h-4 w-4 animate-spin text-blue-500" />}
  </div>;
  if (signing) return <PagePanel title={uk ? 'Підписання платежу' : 'Signing the payment'} onBack={closePage} busy={!!busy}>
    <SigningCard requestId={signing.request.id} uk={uk} onSigned={request => setSigning({ payment: signing.payment, request })} />
    {error && <ErrorNotice text={error} />}
    {['VERIFIED', 'TEST_VERIFIED'].includes(signing.request.state) && <button className={PRIMARY} disabled={!!busy} onClick={() => void authorize()}><CheckCircle2 className="h-3.5 w-3.5" />{uk ? 'Підтвердити платіж' : 'Authorize the payment'}</button>}
  </PagePanel>;
  if (creating) return <CreatePaymentPage language={currentLanguage} accounts={currentAccountsList} initialPayment={editing} payee={payee}
    onClose={closePage} onCreated={() => { setTab('payments'); closePage(); }} />;
  if (batch === 'new') return <ImportForm uk={uk} onClose={closePage} onCreated={setBatch} />;
  if (batch) return <BatchPage key={batch} id={batch} uk={uk} onClose={closePage} />;
  if (recipient === 'new') return <RecipientForm uk={uk} onClose={closePage} onSaved={saved => { setRecipientNotice(saved.warnings.length ? (uk ? 'Отримувача збережено, але звірити його банк із довідником НБУ зараз не вдалося.' : 'The payee is saved, but its bank could not be checked in the National Bank directory now.') : ''); closePage(); }} />;
  if (recipient) return <RecipientPage key={recipient} id={recipient} uk={uk} onClose={closePage} onPay={pay} />;
  if (detail) return <PaymentDetailsPage id={detail} language={currentLanguage} accounts={currentAccountsList} onClose={closePage} />;
  const tabs = <Tabs<typeof tab> label={uk ? 'Платежі' : 'Payments'} value={tab} onChange={value => { setRecipientNotice(''); setTab(value); }} items={[['payments', uk ? 'Платежі' : 'Payments'], ['imports', uk ? 'З файлу' : 'From a file'], ['recipients', uk ? 'Отримувачі' : 'Payees']]} />;
  if (tab === 'imports') return <div className="space-y-5">{tabs}<ImportList uk={uk} onOpen={setBatch} /></div>;
  if (tab === 'recipients') return <div className="space-y-5">{tabs}<RecipientList uk={uk} notice={recipientNotice} onOpen={id => { setRecipientNotice(''); setRecipient(id); }} onPay={pay} /></div>;
  return <div className="space-y-5">
    {tabs}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-bold text-slate-900">{uk ? 'Платежі' : 'Payments'}</h2><p className="mt-1 text-sm text-slate-500">{uk ? 'Гривневі, миттєві, валютні та міжнародні SWIFT-платежі' : 'Domestic, instant, foreign currency, and international SWIFT payments'}</p></div>
      <button className={PRIMARY} disabled={!currentAccountsList.some(a => a.status === 'ACTIVE')} onClick={() => { setEditing(null); setCreating(true); }}><Plus className="h-4 w-4" />{uk ? 'Новий платіж' : 'New payment'}</button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label className="flex min-w-0 max-w-full items-center gap-2 text-sm text-slate-500">{uk ? 'Статус' : 'Status'}<select aria-label={uk ? 'Статус платежу' : 'Payment status'} value={state} disabled={!!busy} onChange={e => { setState(e.target.value as PaymentState | ''); setPage(0); }} className="min-w-0 max-w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-700"><option value="">{uk ? 'Усі' : 'All'}</option>{Object.keys(STATES).map(s => <option key={s} value={s}>{stateLabel(s as PaymentState, uk)}</option>)}</select></label>
      <button className={BTN} onClick={() => void reload()} disabled={loading || !!busy}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{uk ? 'Оновити' : 'Refresh'}</button>
    </div>
    {error && <ErrorNotice text={error} />}
    {loading ? <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />{uk ? 'Завантаження платежів…' : 'Loading payments…'}</div> : !error && rows.length === 0 ? <div className="rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">{uk ? 'Платежів за цим фільтром немає.' : 'No payments match this filter.'}</div> : rows.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{[uk ? 'Документ' : 'Document', uk ? 'Отримувач / рахунок' : 'Payee / account', uk ? 'Сума' : 'Amount', uk ? 'Статус' : 'Status', uk ? 'Дії' : 'Actions'].map(h => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead><tbody>{rows.map(p => {
      const account = currentAccountsList.find(a => a.id === p.data.sourceAccountId);
      const own = currentAccountsList.find(a => a.id === p.data.destinationAccountId);
      return <tr key={p.id} className="border-t border-slate-100 align-top hover:bg-slate-50/50"><td className="px-4 py-4"><button className="flex items-center gap-1.5 font-semibold text-blue-600 hover:underline" onClick={() => setDetail(p.id)}><Eye className="h-3.5 w-3.5" />{p.data.documentNumber || '—'}</button><span className="mt-1 block text-xs text-slate-400">{p.data.documentDate || '—'} · {typeLabel(p.data.type, uk)}</span></td><td className="px-4 py-4"><div className="max-w-[260px] truncate font-medium text-slate-700">{p.data.beneficiary?.name || own?.name || '—'}</div><div className="mt-1 max-w-[260px] truncate text-xs text-slate-400">{account?.name || account?.iban || '—'}</div></td><td className="whitespace-nowrap px-4 py-4 font-semibold text-slate-800">{paymentsApi.formatPaymentAmount(p.data.amountMinor, p.data.currency || 'UAH', currentLanguage)} {p.data.currency || ''}</td><td className="px-4 py-4"><StateBadge state={p.state} uk={uk} /></td><td className="px-4 py-4">{actions(p)}</td></tr>;
    })}</tbody></table></div>}
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500"><span>{uk ? 'Сторінка' : 'Page'} {page + 1}</span><div className="flex flex-wrap gap-2"><button className={BTN} disabled={page === 0 || loading || !!busy} onClick={() => setPage(p => p - 1)}><ArrowLeft className="h-4 w-4" />{uk ? 'Попередня' : 'Previous'}</button><button className={BTN} disabled={!hasNext || loading || !!busy} onClick={() => setPage(p => p + 1)}>{uk ? 'Наступна' : 'Next'}<ArrowRight className="h-4 w-4" /></button></div></div>

  </div>;
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block space-y-1.5"><span className="text-xs font-semibold text-slate-500">{label}</span>{children}</label>;


type FormKind = 'DOMESTIC' | 'INSTANT' | 'OWN_FX' | 'DOMESTIC_FX' | 'SWIFT';
const isUah = (kind: FormKind) => kind === 'DOMESTIC' || kind === 'INSTANT';

function CreatePaymentPage({ language, accounts, initialPayment, payee, onClose, onCreated }: { language: Language; accounts: BankAccount[]; initialPayment: PaymentSnapshot | null; payee: Recipient | null; onClose: () => void; onCreated: () => void }) {
  const uk = language === 'uk';
  const initial = initialPayment?.data;
  const [kind, setKind] = useState<FormKind>(!initial || initial.type === 'DOMESTIC' ? 'DOMESTIC' : initial.type !== 'INTERNAL' ? initial.type
    : !initial.currency || ['UAH', '980'].includes(initial.currency) ? 'DOMESTIC' : 'OWN_FX');
  // Details of the payee that have no field here (for example, a scheme of the account); they belong to one account only.
  const [party, setParty] = useState<paymentsApi.PaymentParty | null>(initial?.beneficiary ?? null);
  const [picked, setPicked] = useState<Recipient | null>(null);
  const [category, setCategory] = useState<DomesticDetails['category']>(initial?.domestic?.category || (initial?.type === 'INTERNAL' ? 'OWN_ACCOUNTS' : initial?.taxes?.length ? 'BUDGET' : 'COUNTERPARTY'));
  const [sourceAccountId, setSource] = useState(initial?.sourceAccountId || accounts.find(a => a.status === 'ACTIVE' && a.currency === 'UAH')?.id || '');
  const [destinationAccountId, setDestination] = useState(initial?.destinationAccountId || '');
  const [documentNumber, setDocumentNumber] = useState(initial?.documentNumber || `PAY-${Date.now()}`);
  const [documentDate, setDocumentDate] = useState(initial?.documentDate || dateToday());
  const [valueDate, setValueDate] = useState(initial?.valueDate || dateToday());
  const [amount, setAmount] = useState(initial?.amountMinor == null ? '' : paymentsApi.paymentMinorToDecimal(initial.amountMinor, initial.currency || 'UAH'));
  const [purpose, setPurpose] = useState(initial?.purpose || '');
  const [account, setAccount] = useState(initial?.beneficiary?.account || '');
  const [name, setName] = useState(initial?.beneficiary?.name || '');
  const [taxId, setTaxId] = useState(initial?.beneficiary?.taxId || '');
  const [partyType, setPartyType] = useState<'U' | 'F'>(initial?.beneficiary?.type === 'F' ? 'F' : 'U');
  const [bankName, setBankName] = useState(initial?.beneficiary?.bankName || '');
  const [country, setCountry] = useState(initial?.beneficiary?.country || '');
  const [street, setStreet] = useState(initial?.beneficiary?.structuredAddress?.street || (initial?.beneficiary?.structuredAddress ? '' : initial?.beneficiary?.address) || '');
  const [city, setCity] = useState(initial?.beneficiary?.structuredAddress?.city || '');
  const [postalCode, setPostalCode] = useState(initial?.beneficiary?.structuredAddress?.postalCode || '');
  const [correspondents, setCorrespondents] = useState<Correspondent[]>(initial?.swift?.correspondents || []);
  const [trade, setTrade] = useState<ForeignTrade>(initial?.regulatory?.foreignTrade || {});
  const [priority, setPriority] = useState<DomesticDetails['transferPriority']>(initial?.domestic?.transferPriority || 'STANDARD');
  const [bic, setBic] = useState(initial?.swift?.beneficiaryBic || '');
  const [bankAddress, setBankAddress] = useState(initial?.swift?.beneficiaryBankAddress || '');
  const [chargeBearer, setChargeBearer] = useState<'CRED' | 'SHAR' | 'DEBT'>(initial?.swift?.chargeBearer || 'SHAR');
  const [feeAccountId, setFeeAccount] = useState(initial?.swift?.feeAccountId || '');
  const [operationCode, setOperationCode] = useState(initial?.swift?.operationCode || '');
  const [vatIncluded, setVatIncluded] = useState(initial?.domestic?.vatIncluded || false);
  const [vatRate, setVatRate] = useState(String(initial?.domestic?.vatRatePercent ?? 20));
  const [taxCode, setTaxCode] = useState(initial?.taxes?.[0]?.code || '101');
  const [taxInfo, setTaxInfo] = useState(initial?.taxes?.[0]?.additionalInfo || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<PaymentSnapshot | null>(null);
  const submitIntent = useRef(false);
  const requests = useRef(new Map<string, string>());
  const controller = useRef(new AbortController());
  useEffect(() => { const c = new AbortController(); controller.current = c; return () => c.abort(); }, []);
  const pick = (item: Recipient) => {
    const { beneficiary: value, swift } = item.details;
    setPicked(item); setParty(value); setAccount(value.account || ''); setName(value.name || ''); setTaxId(value.taxId || ''); setPartyType(value.type === 'F' ? 'F' : 'U'); setBankName(value.bankName || '');
    if (!swift) return;
    setCountry(value.country || ''); setCity(value.structuredAddress?.city || ''); setStreet(value.structuredAddress ? value.structuredAddress.street || '' : value.address || ''); setPostalCode(value.structuredAddress?.postalCode || '');
    setBic(swift.beneficiaryBic); setBankAddress(swift.beneficiaryBankAddress || ''); setCorrespondents(swift.correspondents || []);
  };
  const changeKind = (next: FormKind) => {
    // A payee in Ukraine does not fit an international payment, and the other way round.
    if ((next === 'SWIFT') !== (kind === 'SWIFT')) { setPicked(null); setParty(null); }
    setKind(next); setDestination(''); setSource(accounts.find(a => a.status === 'ACTIVE' && (a.currency === 'UAH') === isUah(next))?.id || '');
  };
  useEffect(() => { if (payee) { if (payee.details.type === 'SWIFT') changeKind('SWIFT'); pick(payee); } }, [payee]);
  const eligible = accounts.filter(a => a.status === 'ACTIVE' && (a.currency === 'UAH') === isUah(kind));
  const source = eligible.find(a => a.id === sourceAccountId);
  const own = kind === 'OWN_FX' || kind === 'DOMESTIC' && category === 'OWN_ACCOUNTS';
  const updateCorrespondent = (index: number, change: Partial<Correspondent>) => setCorrespondents(previous => previous.map((value, i) => i === index ? { ...value, ...change } : value));
  const latin = kind === 'SWIFT' ? { pattern: LATIN, title: uk ? 'Лише латинські літери, цифри та розділові знаки' : 'Latin letters, digits, and punctuation only' } : {};
  const latinHint = kind === 'SWIFT' ? (uk ? ' (латиницею)' : ' (Latin)') : '';
  const keyFor = (body: unknown) => {
    const value = JSON.stringify(body);
    if (!requests.current.has(value)) requests.current.set(value, paymentsApi.newPaymentRequestKey());
    return requests.current.get(value)!;
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    const signal = controller.current.signal;
    try {
      if (!source) throw new Error('SOURCE');
      const amountMinor = paymentsApi.paymentAmountToMinor(amount, source.currency);
      if (valueDate < documentDate) { setError(uk ? 'Дата валютування має бути не раніше дати документа.' : 'Value date must be on or after the document date.'); return; }
      const payeeAccount = account.replace(/ /g, '').toUpperCase();
      const payeeBic = bic.trim().toUpperCase();
      // An account that starts with the bank's own country code and check digits is an IBAN.
      if (!own && (kind !== 'SWIFT' || new RegExp(`^${payeeBic.slice(4, 6)}[0-9]{2}[A-Z0-9]{11,30}$`).test(payeeAccount)) && !paymentsApi.ibanChecksumValid(payeeAccount)) {
        setError(uk ? 'Перевірте IBAN отримувача: у номері є помилка.' : 'Check the payee IBAN: the number is mistyped.'); return;
      }
      if (kind === 'SWIFT' && !/^[ -~]*$/.test(purpose.trim())) { setError(uk ? 'Для SWIFT вкажіть призначення латиницею в один рядок.' : 'For SWIFT, enter the purpose in Latin characters on one line.'); return; }
      setBusy(true);
      const common = { sourceAccountId, documentNumber: documentNumber.trim(), documentDate, valueDate, purpose: purpose.trim() };
      let result = created;
      if (!result) {
        if (kind === 'DOMESTIC') {
          const body: CreateDomesticPaymentBody = { ...common, category, destinationAccountId: own ? destinationAccountId : undefined,
            beneficiary: own ? undefined : { account: payeeAccount, name: name.trim(), taxId: taxId.trim(), bankName: bankName.trim(), type: partyType, country: 'UA' },
            amount: amount.trim().replace(',', '.'), currency: 'UAH', currencyCode: '980', transferPriority: priority,
            vatIncluded, vatRatePercent: vatIncluded ? Number(vatRate) : undefined,
            taxes: category === 'BUDGET' ? [{ ...initial?.taxes?.[0], code: taxCode || undefined, additionalInfo: taxInfo.trim() }, ...(initial?.taxes?.slice(1) || [])] : [],
          };
          if (initialPayment) {
            const destination = accounts.find(a => a.id === destinationAccountId);
            const data: paymentsApi.PaymentData = {
              ...initial, ...common, type: own ? 'INTERNAL' : 'DOMESTIC', amountMinor, currency: 'UAH',
              destinationAccountId: own ? destinationAccountId : undefined,
              beneficiary: own ? { name: destination?.name, account: destination?.iban } : {
                ...party, ...body.beneficiary, bankCode: body.beneficiary?.account?.slice(4, 10),
              },
              taxes: body.taxes,
              domestic: { category, transferPriority: priority, currencyCode: '980',
                vatIncluded, vatRatePercent: vatIncluded ? Number(vatRate) : 0,
                vatAmountMinor: vatIncluded ? paymentsApi.paymentIncludedVatMinor(amountMinor, Number(vatRate)) : 0 },
            };
            result = await paymentsApi.replacePayment(initialPayment.id, initialPayment.revision, data, {
              idempotencyKey: keyFor({ id: initialPayment.id, revision: initialPayment.revision, data }), signal,
            });
          } else {
            result = await createDomestic(body, { idempotencyKey: keyFor(body), signal });
          }
        } else if (kind !== 'SWIFT') {
          const data: paymentsApi.PaymentData = { ...initial, ...common, type: kind === 'OWN_FX' ? 'INTERNAL' : kind, amountMinor, currency: source.currency,
            destinationAccountId: own ? destinationAccountId : undefined,
            beneficiary: own ? undefined : { ...party, account: payeeAccount, name: name.trim(), taxId: taxId.trim(),
              bankCode: payeeAccount.slice(4, 10), bankName: bankName.trim(), type: partyType, country: 'UA' } };
          result = initialPayment
            ? await paymentsApi.replacePayment(initialPayment.id, initialPayment.revision, data, {
              idempotencyKey: keyFor({ id: initialPayment.id, revision: initialPayment.revision, data }), signal,
            })
            : await paymentsApi.createPayment(data, { idempotencyKey: keyFor(data), signal });
        } else {
          const foreignTrade = Object.fromEntries(Object.entries(trade as Record<string, string | null | undefined>).map(([key, value]) => [key, value?.trim()]).filter(([, value]) => value));
          const regulatory = initial?.regulatory || Object.keys(foreignTrade).length
            ? { ...initial?.regulatory, foreignTrade: Object.keys(foreignTrade).length ? foreignTrade : undefined } : undefined;
          const body: CreateSwiftPaymentBody = { ...initial, ...common, type: 'SWIFT', amountMinor, currency: source.currency,
            regulatory,
            beneficiary: { ...party, account: payeeAccount, name: name.trim(), bankName: bankName.trim(), ...swiftAddress(party, country, city, street, postalCode) },
            swift: { ...initial?.swift, beneficiaryBic: payeeBic, beneficiaryBankAddress: bankAddress.trim(), chargeBearer,
              feeAccountId: chargeBearer === 'CRED' ? undefined : feeAccountId, operationCode: operationCode.trim(), correspondents: correspondents.map(value => ({ ...value,
                bic: value.bic.trim(), bankName: value.bankName.trim(), country: value.bic.trim().slice(4, 6), account: value.account?.trim() || undefined })) },
          };
          result = initialPayment
            ? await paymentsApi.replacePayment(initialPayment.id, initialPayment.revision, body, {
              idempotencyKey: keyFor({ id: initialPayment.id, revision: initialPayment.revision, data: body }), signal,
            })
            : await createSwift(body, { idempotencyKey: keyFor(body), signal });
        }
        if (signal.aborted) return;
        setCreated(result);
      }
      if (submitIntent.current) await lifecycle.markReady(result.id, result.revision, {
        idempotencyKey: keyFor({ id: result.id, revision: result.revision, action: 'ready' }), signal,
      });
      if (!signal.aborted) onCreated();
    } catch (e) {
      if (isAbort(e) || signal.aborted) return;
      setError(e instanceof ApiError ? errorText(e, uk) : uk ? 'Оберіть активний рахунок і введіть додатну суму з точністю до мінімальної одиниці валюти.' : 'Choose an active account and enter a positive amount with valid currency precision.');
    } finally { if (!signal.aborted) setBusy(false); }
  };
  return <PagePanel title={initialPayment ? (uk ? 'Редагування чернетки' : 'Edit draft') : (uk ? 'Новий платіж' : 'New payment')} onBack={onClose} backLabel={uk ? 'До платежів' : 'Back to payments'} busy={busy}><form onSubmit={submit} className="space-y-4">
    {error && <ErrorNotice text={error} />}
    {created && <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-700">{uk ? 'Чернетку вже збережено. Ви можете повторити подання на підпис або повернутися до платежів.' : 'The draft is saved. Retry preparing it for authorization or return to payments.'}</p>}
    <fieldset disabled={busy || !!created} className="space-y-4 disabled:opacity-60">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={uk ? 'Тип платежу' : 'Payment type'}><select className={INP} disabled={!!initialPayment} value={kind} onChange={e => changeKind(e.target.value as FormKind)}>{(['DOMESTIC', 'INSTANT', 'DOMESTIC_FX', 'OWN_FX', 'SWIFT'] as const).map(value => <option key={value} value={value}>{value === 'OWN_FX' ? (uk ? 'У валюті між власними рахунками' : 'Own accounts in foreign currency') : typeLabel(value, uk)}</option>)}</select></Field>{kind === 'DOMESTIC' && <Field label={uk ? 'Категорія' : 'Category'}><select className={INP} value={category} onChange={e => setCategory(e.target.value as DomesticDetails['category'])}><option value="COUNTERPARTY">{uk ? 'Контрагенту' : 'Counterparty'}</option><option value="OWN_ACCOUNTS">{uk ? 'Між власними рахунками' : 'Own accounts'}</option><option value="BUDGET">{uk ? 'До бюджету' : 'Budget'}</option></select></Field>}{kind === 'DOMESTIC' && <Field label={uk ? 'Терміновість' : 'Priority'}><select className={INP} value={priority} onChange={e => setPriority(e.target.value as DomesticDetails['transferPriority'])}><option value="STANDARD">{uk ? 'Звичайний' : 'Standard'}</option><option value="URGENT">{uk ? 'Терміновий' : 'Urgent'}</option></select></Field>}</div>
      <Field label={uk ? 'Рахунок списання' : 'Debit account'}><select className={INP} required value={sourceAccountId} onChange={e => { setSource(e.target.value); setDestination(''); }}><option value="">{uk ? 'Оберіть рахунок' : 'Select account'}</option>{eligible.map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency} · {a.iban}</option>)}</select></Field>
      {!eligible.length && <ErrorNotice text={uk ? 'Немає активного рахунку для цього типу платежу.' : 'No active account supports this payment type.'} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Field label={uk ? 'Номер документа' : 'Document number'}><input className={INP} required maxLength={35} pattern="[\p{L}\p{N}_\-]{1,35}" value={documentNumber} onChange={e => setDocumentNumber(e.target.value)} /></Field><Field label={uk ? 'Дата документа' : 'Document date'}><input className={INP} required type="date" value={documentDate} onChange={e => setDocumentDate(e.target.value)} /></Field><Field label={uk ? 'Дата валютування' : 'Value date'}><input className={INP} required type="date" min={documentDate} value={valueDate} onChange={e => setValueDate(e.target.value)} /></Field></div>
      {own ? <Field label={uk ? 'Рахунок зарахування' : 'Destination account'}><select className={INP} required value={destinationAccountId} onChange={e => setDestination(e.target.value)}><option value="">{uk ? 'Оберіть рахунок' : 'Select account'}</option>{eligible.filter(a => a.id !== sourceAccountId && a.currency === source?.currency).map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency} · {a.iban}</option>)}</select></Field> : <div className="space-y-3 rounded-xl border border-slate-100 p-4"><RecipientPicker uk={uk} type={kind === 'SWIFT' ? 'SWIFT' : 'DOMESTIC'} onPick={pick} />{picked && <RequisitesChanged item={picked} uk={uk} />}<div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={(uk ? 'Назва отримувача' : 'Payee name') + latinHint}><input className={INP} required {...latin} maxLength={140} value={name} onChange={e => setName(e.target.value)} /></Field><Field label={uk ? 'IBAN / рахунок отримувача' : 'Payee IBAN / account'}><input className={INP} required maxLength={42} value={account} onChange={e => { setAccount(e.target.value); setParty(null); setPicked(null); }} /></Field><Field label={(uk ? 'Банк отримувача' : 'Payee bank') + latinHint}><input className={INP} required {...latin} maxLength={140} value={bankName} onChange={e => setBankName(e.target.value)} /></Field>{kind !== 'SWIFT' ? <><Field label="ЄДРПОУ / РНОКПП"><input className={INP} required pattern="([0-9]{8}|[0-9]{10})" inputMode="numeric" value={taxId} onChange={e => setTaxId(e.target.value)} /></Field><Field label={uk ? 'Тип отримувача' : 'Payee type'}><select className={INP} value={partyType} onChange={e => setPartyType(e.target.value as 'U' | 'F')}><option value="U">{uk ? 'Юридична особа' : 'Legal entity'}</option><option value="F">{uk ? 'Фізична особа' : 'Individual'}</option></select></Field></> : <><Field label={uk ? 'Країна отримувача (2 літери)' : 'Payee country (2 letters)'}><input className={INP} required pattern="[A-Z]{2}" maxLength={2} value={country} onChange={e => setCountry(e.target.value.toUpperCase())} /></Field><Field label={uk ? 'Місто отримувача' : 'Payee city'}><input className={INP} required {...latin} maxLength={35} value={city} onChange={e => setCity(e.target.value)} /></Field><Field label={uk ? 'Вулиця, будинок' : 'Street and building'}><input className={INP} {...latin} maxLength={80} value={street} onChange={e => setStreet(e.target.value)} /></Field><Field label={uk ? 'Поштовий індекс' : 'Postal code'}><input className={INP} {...latin} maxLength={16} value={postalCode} onChange={e => setPostalCode(e.target.value)} /></Field><Field label="BIC / SWIFT"><input className={INP} required pattern="[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?" maxLength={11} value={bic} onChange={e => setBic(e.target.value.toUpperCase())} /></Field><Field label={uk ? 'Адреса банку отримувача' : 'Payee bank address'}><input className={INP} required {...latin} maxLength={140} value={bankAddress} onChange={e => setBankAddress(e.target.value)} /></Field><Field label={uk ? 'Код операції' : 'Operation code'}><input className={INP} required maxLength={32} value={operationCode} onChange={e => setOperationCode(e.target.value)} /></Field></>}</div></div>}
      {kind === 'SWIFT' && <div className="space-y-3 rounded-xl border border-slate-100 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-700">{uk ? 'Банки-кореспонденти (за потреби)' : 'Correspondent banks (if needed)'}</p>
          {correspondents.length < 2 && <button type="button" className={BTN} onClick={() => setCorrespondents(previous => [...previous, { bic: '', bankName: '', country: '' }])}><Plus className="h-3.5 w-3.5" />{uk ? 'Додати' : 'Add'}</button>}</div>
        {correspondents.map((value, index) => <div key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <Field label="BIC / SWIFT"><input className={INP} required pattern="[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?" maxLength={11} value={value.bic} onChange={e => updateCorrespondent(index, { bic: e.target.value.toUpperCase() })} /></Field>
          <Field label={(uk ? 'Назва банку' : 'Bank name') + latinHint}><input className={INP} required {...latin} maxLength={140} value={value.bankName} onChange={e => updateCorrespondent(index, { bankName: e.target.value })} /></Field>
          <Field label={uk ? 'Рахунок (за наявності)' : 'Account (optional)'}><input className={INP} maxLength={34} value={value.account || ''} onChange={e => updateCorrespondent(index, { account: e.target.value.toUpperCase() })} /></Field>
          <button type="button" className={`${BTN} h-11`} onClick={() => setCorrespondents(previous => previous.filter((_, i) => i !== index))}>{uk ? 'Прибрати' : 'Remove'}</button>
        </div>)}
        <p className="border-t border-slate-100 pt-3 text-sm font-semibold text-slate-700">{uk ? 'Підстава платежу (за наявності)' : 'Basis for payment (optional)'}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{([['contractNumber', 'Номер контракту', 'Contract number', 'text'], ['contractDate', 'Дата контракту', 'Contract date', 'date'], ['invoiceNumber', 'Номер інвойсу', 'Invoice number', 'text'], ['invoiceDate', 'Дата інвойсу', 'Invoice date', 'date']] as const)
          .map(([key, ukLabel, enLabel, type]) => <React.Fragment key={key}><Field label={uk ? ukLabel : enLabel}><input className={INP} type={type} maxLength={100} value={trade[key] || ''} onChange={e => setTrade(previous => ({ ...previous, [key]: e.target.value }))} /></Field></React.Fragment>)}</div>
      </div>}
      <Field label={(uk ? 'Сума' : 'Amount') + (source ? ` (${source.currency})` : '')}><input className={INP} required inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" /></Field>
      {kind === 'DOMESTIC' ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={uk ? 'ПДВ' : 'VAT'}><select className={INP} value={vatIncluded ? 'included' : 'none'} onChange={e => setVatIncluded(e.target.value === 'included')}><option value="none">{uk ? 'Без ПДВ' : 'No VAT'}</option><option value="included">{uk ? 'У т. ч. ПДВ' : 'VAT included'}</option></select></Field>{vatIncluded && <Field label={uk ? 'Ставка ПДВ, %' : 'VAT rate, %'}><input className={INP} required type="number" min={0} max={100} step={1} value={vatRate} onChange={e => setVatRate(e.target.value)} /></Field>}</div> : kind === 'SWIFT' && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={uk ? 'Комісію сплачує' : 'Charges paid by'}><select className={INP} value={chargeBearer} onChange={e => setChargeBearer(e.target.value as 'CRED' | 'SHAR' | 'DEBT')}><option value="SHAR">{uk ? 'Обидві сторони (SHA)' : 'Shared (SHA)'}</option><option value="DEBT">{uk ? 'Платник (OUR)' : 'Payer (OUR)'}</option><option value="CRED">{uk ? 'Отримувач (BEN)' : 'Payee (BEN)'}</option></select></Field>{chargeBearer !== 'CRED' && <Field label={uk ? 'Рахунок для комісії (UAH)' : 'Fee account (UAH)'}><select className={INP} required value={feeAccountId} onChange={e => setFeeAccount(e.target.value)}><option value="">{uk ? 'Оберіть рахунок' : 'Select account'}</option>{accounts.filter(a => a.status === 'ACTIVE' && a.currency === 'UAH').map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency} · {a.iban}</option>)}</select></Field>}</div>}
      {kind === 'DOMESTIC' && category === 'BUDGET' && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={uk ? 'Код виду сплати (за наявності)' : 'Tax code (optional)'}><input className={INP} pattern="[0-9]{3}" maxLength={3} value={taxCode} onChange={e => setTaxCode(e.target.value)} /></Field><Field label={uk ? 'Додаткова податкова інформація' : 'Additional tax information'}><input className={INP} required maxLength={140} value={taxInfo} onChange={e => setTaxInfo(e.target.value)} /></Field></div>}
      <Field label={(uk ? 'Призначення платежу' : 'Payment purpose') + latinHint}><textarea className={INP} required maxLength={420} rows={3} value={purpose} onChange={e => setPurpose(e.target.value)} /></Field>
    </fieldset>
    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className={BTN} disabled={busy} onClick={onClose}>{uk ? 'До платежів' : 'Back to payments'}</button>{!created && <button type="submit" className={BTN} disabled={busy || !source} onClick={() => { submitIntent.current = false; }}>{initialPayment ? (uk ? 'Зберегти зміни' : 'Save changes') : (uk ? 'Зберегти чернетку' : 'Save draft')}</button>}<button type="submit" className={PRIMARY} disabled={busy || !source} onClick={() => { submitIntent.current = true; }}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{uk ? 'На підпис' : 'Prepare for authorization'}</button></div>
  </form></PagePanel>;
}

function PaymentDetailsPage({ id, language, accounts, onClose }: { id: string; language: Language; accounts: BankAccount[]; onClose: () => void }) {
  const uk = language === 'uk';
  const [payment, setPayment] = useState<PaymentSnapshot | null>(null);
  const [history, setHistory] = useState<PaymentHistory[]>([]);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyMore, setHistoryMore] = useState(false);
  const [validation, setValidation] = useState<PaymentValidation | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef(new AbortController());
  useEffect(() => {
    const c = new AbortController(); controller.current = c;
    setLoading(true);
    void Promise.all([paymentsApi.getPayment(id, c.signal), paymentsApi.getPaymentHistory(id, 0, c.signal)]).then(([p, h]) => {
      if (c.signal.aborted) return;
      setPayment(p); setHistory(h); setHistoryMore(h.length === 50);
    }).catch(e => { if (!c.signal.aborted && !isAbort(e)) setError(errorText(e, uk)); }).finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [id, uk]);
  const validate = async () => {
    if (!payment || busy) return;
    const signal = controller.current.signal;
    setBusy(true); setError('');
    try { const result = await lifecycle.validate(id, payment.revision, signal); if (!signal.aborted) setValidation(result); }
    catch (e) { if (!isAbort(e) && !signal.aborted) setError(errorText(e, uk)); }
    finally { if (!signal.aborted) setBusy(false); }
  };
  const moreHistory = async () => {
    const signal = controller.current.signal;
    setBusy(true); setError('');
    try {
      const result = await paymentsApi.getPaymentHistory(id, historyPage + 1, signal);
      if (signal.aborted) return;
      setHistory(prev => [...new Map([...prev, ...result].map(h => [h.id, h])).values()]);
      setHistoryPage(p => p + 1); setHistoryMore(result.length === 50);
    } catch (e) { if (!isAbort(e) && !signal.aborted) setError(errorText(e, uk)); }
    finally { if (!signal.aborted) setBusy(false); }
  };
  const source = accounts.find(a => a.id === payment?.data.sourceAccountId);
  const destination = accounts.find(a => a.id === payment?.data.destinationAccountId);
  const item = (label: string, value: React.ReactNode) => <div><dt className="text-xs font-semibold text-slate-400">{label}</dt><dd className="mt-1 break-words text-sm text-slate-800">{value || '—'}</dd></div>;
  return <PagePanel title={payment?.data.documentNumber || (uk ? 'Деталі платежу' : 'Payment details')} onBack={onClose} backLabel={uk ? 'До платежів' : 'Back to payments'}>
    {error && <ErrorNotice text={error} />}
    {loading && <div role="status" className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>}
    {payment && <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><StateBadge state={payment.state} uk={uk} /><span className="text-lg font-bold">{paymentsApi.formatPaymentAmount(payment.data.amountMinor, payment.data.currency || 'UAH', language)} {payment.data.currency}</span></div>
      <dl className="grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">{item(uk ? 'Тип' : 'Type', typeLabel(payment.data.type, uk))}{item(uk ? 'Дата документа' : 'Document date', payment.data.documentDate)}{item(uk ? 'Рахунок списання' : 'Debit account', source?.iban || payment.data.sourceAccountId)}{item(uk ? 'Дата валютування' : 'Value date', payment.data.valueDate)}{item(uk ? 'Отримувач' : 'Payee', payment.data.beneficiary?.name || destination?.name)}{item(uk ? 'Рахунок отримувача' : 'Payee account', payment.data.beneficiary?.account || destination?.iban)}{item(uk ? 'Банк отримувача' : 'Payee bank', payment.data.beneficiary?.bankName)}{item('ЄДРПОУ / РНОКПП', payment.data.beneficiary?.taxId)}</dl>
      <div><p className="text-xs font-semibold text-slate-400">{uk ? 'Призначення' : 'Purpose'}</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{payment.data.purpose || '—'}</p></div>
      {payment.data.domestic && <div className="rounded-xl border border-slate-100 p-3 text-sm text-slate-600">{payment.data.domestic.vatIncluded ? `${uk ? 'У т. ч. ПДВ' : 'VAT included'} ${payment.data.domestic.vatRatePercent}%: ${paymentsApi.formatPaymentAmount(payment.data.domestic.vatAmountMinor, 'UAH', language)} UAH` : uk ? 'Без ПДВ' : 'No VAT'}</div>}
      {payment.data.swift && <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-100 p-4 sm:grid-cols-2">{item('BIC / SWIFT', payment.data.swift.beneficiaryBic)}{item(uk ? 'Адреса банку' : 'Bank address', payment.data.swift.beneficiaryBankAddress)}{item(uk ? 'Країна та адреса отримувача' : 'Payee country and address', [payment.data.beneficiary?.country, payment.data.beneficiary?.address].filter(Boolean).join(', '))}{item(uk ? 'Комісію сплачує' : 'Charges paid by', ({ SHAR: uk ? 'Обидві сторони (SHA)' : 'Shared (SHA)', DEBT: uk ? 'Платник (OUR)' : 'Payer (OUR)', CRED: uk ? 'Отримувач (BEN)' : 'Payee (BEN)' })[payment.data.swift.chargeBearer])}{payment.data.swift.correspondents?.map((value, index) => <React.Fragment key={index}>{item(uk ? 'Банк-кореспондент' : 'Correspondent bank', `${value.bankName}, ${value.bic}`)}</React.Fragment>)}{payment.data.regulatory?.foreignTrade?.contractNumber && item(uk ? 'Контракт' : 'Contract', [payment.data.regulatory.foreignTrade.contractNumber, payment.data.regulatory.foreignTrade.contractDate].filter(Boolean).join(', '))}{payment.data.regulatory?.foreignTrade?.invoiceNumber && item(uk ? 'Інвойс' : 'Invoice', [payment.data.regulatory.foreignTrade.invoiceNumber, payment.data.regulatory.foreignTrade.invoiceDate].filter(Boolean).join(', '))}</dl>}
      {payment.data.type === 'SWIFT' && <SwiftTracker paymentId={payment.id} language={language} />}
      {payment.state === 'READY' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{uk ? 'Платіж підготовлено та очікує підписання уповноваженою особою.' : 'The payment is prepared and awaits authorization by an authorized signer.'}</p>}
      {payment.state === 'DRAFT' && <button className={BTN} disabled={busy} onClick={() => void validate()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{uk ? 'Перевірити реквізити' : 'Validate details'}</button>}
      {validation && <div className={`rounded-xl p-3 text-sm ${validation.valid ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{validation.valid ? (uk ? 'Реквізити перевірено. Платіж можна подати на підпис.' : 'Details validated. The payment can be prepared for authorization.') : (uk ? 'Перевірте поля: ' : 'Check fields: ') + issuesText(validation.issues, uk)}</div>}
      <div className="border-t border-slate-100 pt-4"><h4 className="mb-3 text-sm font-bold text-slate-700">{uk ? 'Історія платежу' : 'Payment history'}</h4>{history.length === 0 ? <p className="text-sm text-slate-400">{uk ? 'Подій ще немає.' : 'No events yet.'}</p> : <ol className="space-y-3">{history.map(h => <li key={h.id} className="flex items-start justify-between gap-3 text-sm"><span>{h.fromState ? `${stateLabel(h.fromState, uk)} → ` : ''}{stateLabel(h.toState, uk)}</span><time className="shrink-0 text-xs text-slate-400">{new Date(h.occurredAt).toLocaleString(uk ? 'uk-UA' : 'en-GB', { timeZone: 'Europe/Kyiv' })}</time></li>)}</ol>}{historyMore && <button className={`${BTN} mt-4`} disabled={busy} onClick={() => void moreHistory()}>{uk ? 'Старіші події' : 'Older events'}</button>}</div>
    </div>}
  </PagePanel>;
}
