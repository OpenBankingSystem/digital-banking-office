// OBS Payment service: corporate context comes from the Bearer token.
import { api, ApiError } from './client';

export type PaymentKind = 'DOMESTIC' | 'SWIFT' | 'INTERNAL' | 'INSTANT' | 'DOMESTIC_FX';
export type PaymentState = 'DRAFT' | 'READY' | 'AUTHORIZED' | 'QUEUED' | 'SENDING' | 'IN_BANK'
  | 'EXECUTED' | 'REJECTED' | 'FAILED' | 'CANCELLED' | 'UNDER_REVIEW' | 'OUTCOME_UNKNOWN';
export type PaymentStatus = PaymentState;
const PAYMENT_STATES: readonly string[] = ['DRAFT', 'READY', 'AUTHORIZED', 'QUEUED', 'SENDING', 'IN_BANK', 'EXECUTED', 'REJECTED', 'FAILED', 'CANCELLED', 'UNDER_REVIEW', 'OUTCOME_UNKNOWN'];
const PAYMENT_KINDS: readonly string[] = ['DOMESTIC', 'SWIFT', 'INTERNAL', 'INSTANT', 'DOMESTIC_FX'];

export interface PaymentParty {
  account?: string | null; name?: string | null; taxId?: string | null; bankCode?: string | null;
  bankName?: string | null; country?: string | null; address?: string | null;
  type?: 'U' | 'F' | 'URO' | 'FZO' | null;
  structuredAddress?: { country?: string | null; region?: string | null; city?: string | null; street?: string | null;
    building?: string | null; room?: string | null; postalCode?: string | null } | null;
}
export interface Correspondent {
  bic: string; bankName: string; country: string; account?: string | null; address?: string | null;
  clearingSystemCode?: string | null; clearingBankId?: string | null;
}
export interface ForeignTrade {
  contractNumber?: string | null; contractDate?: string | null; contractCurrency?: string | null;
  invoiceNumber?: string | null; invoiceDate?: string | null;
}
export interface PaymentTax {
  code?: string | null; additionalInfo?: string | null; amountMinor?: number | null;
  notification?: string | null; taxType?: string | null; account?: string | null; budgetCode?: string | null;
}
export interface SwiftDetails {
  beneficiaryBic: string; beneficiaryBankAddress: string;
  chargeBearer: 'CRED' | 'SHAR' | 'DEBT'; feeAccountId?: string | null; operationCode: string;
  correspondents?: Correspondent[];
}
export interface DomesticDetails {
  category: 'COUNTERPARTY' | 'BUDGET' | 'OWN_ACCOUNTS';
  transferPriority: 'STANDARD' | 'URGENT'; currencyCode: string;
  vatIncluded: boolean; vatRatePercent?: number | null; vatAmountMinor?: number | null;
}
export interface PaymentData {
  type: PaymentKind; sourceAccountId?: string | null; destinationAccountId?: string | null;
  documentNumber?: string | null; documentDate?: string | null; valueDate?: string | null;
  amountMinor?: number | null; currency?: string | null; purpose?: string | null;
  beneficiary?: PaymentParty | null; taxes?: PaymentTax[]; actualPayer?: PaymentParty | null;
  actualBeneficiary?: PaymentParty | null; swift?: SwiftDetails | null; domestic?: DomesticDetails | null;
  regulatory?: { purposeDetails?: unknown; foreignTrade?: ForeignTrade | null; documents?: unknown[] } | null;
}
export interface PaymentSnapshot {
  id: string; clientId: string; createdBy: string; data: PaymentData; state: PaymentState;
  revision: number; contentHash: string; authorizationReference: string | null;
  bankPaymentId: string | null; failureCode: string | null; uetr?: string | null; createdAt: string; updatedAt: string;
}
export type PaymentSummaryResponse = PaymentSnapshot;
export interface PaymentPage { payments: PaymentSnapshot[]; page: number; size: number; hasNext: boolean }
export interface RegistryQuery { state?: PaymentState; size?: number; page?: number }
export interface PaymentHistory {
  id: string; fromState: PaymentState | null; toState: PaymentState; revision: number;
  operation: string; caller: string; code: string | null; occurredAt: string;
}
export interface ValidationIssue { field: string; code: string }
export interface PaymentValidation {
  valid: boolean; issues: ValidationIssue[]; warnings?: ValidationIssue[];
  accountRevision: number | null; policyRevision: number | null;
}
export interface PaymentMutationOptions { idempotencyKey?: string; signal?: AbortSignal }
export const newPaymentRequestKey = (): string => crypto.randomUUID();

export function paymentAmountDigits(currency: string): number {
  const code = currency.toUpperCase();
  const normalized = ({ '980': 'UAH', '840': 'USD', '978': 'EUR', '826': 'GBP', '985': 'PLN',
    '392': 'JPY', '414': 'KWD' } as Record<string, string>)[code] || code;
  if (!/^[A-Z]{3}$/.test(normalized)) throw new Error('INVALID_PAYMENT_CURRENCY');
  return new Intl.NumberFormat('en', { style: 'currency', currency: normalized }).resolvedOptions().maximumFractionDigits;
}

/** Parse decimal input as integers, so e.g. 0.29 never becomes 28 kopecks. */
export function paymentAmountToMinor(value: string, currency: string): number {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(value.trim());
  const digits = paymentAmountDigits(currency);
  if (!match || (match[2]?.length || 0) > digits) throw new Error('INVALID_PAYMENT_AMOUNT');
  const minor = BigInt(match[1]) * 10n ** BigInt(digits)
    + BigInt((match[2] || '').padEnd(digits, '0') || '0');
  if (minor <= 0n || minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('INVALID_PAYMENT_AMOUNT');
  return Number(minor);
}

export function paymentMinorToDecimal(amountMinor: number, currency: string): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new Error('UNSAFE_PAYMENT_AMOUNT');
  const digits = paymentAmountDigits(currency);
  const minor = BigInt(amountMinor);
  const factor = 10n ** BigInt(digits);
  return (minor / factor).toString() + (digits ? '.' + (minor % factor).toString().padStart(digits, '0') : '');
}

/** ISO 13616 check digits; does not prove that the account exists. */
export function ibanChecksumValid(iban: string): boolean {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  let remainder = 0;
  for (const digit of [...iban.slice(4) + iban.slice(0, 4)].map(char => parseInt(char, 36).toString()).join('')) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

export function paymentIncludedVatMinor(amountMinor: number, rate: number): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !Number.isInteger(rate) || rate < 0 || rate > 100) throw new Error('INVALID_PAYMENT_VAT');
  const denominator = BigInt(100 + rate);
  return Number((BigInt(amountMinor) * BigInt(rate) + denominator / 2n) / denominator);
}

export function formatPaymentAmount(amountMinor: number | null | undefined, currency = 'UAH', language = 'uk'): string {
  if (amountMinor == null) return '—';
  if (!Number.isSafeInteger(amountMinor)) throw new Error('UNSAFE_PAYMENT_AMOUNT');
  const digits = paymentAmountDigits(currency);
  const minor = BigInt(amountMinor);
  const magnitude = minor < 0n ? -minor : minor;
  const factor = 10n ** BigInt(digits);
  const integer = (magnitude / factor).toLocaleString(language === 'uk' ? 'uk-UA' : 'en-US');
  const fraction = digits ? (language === 'uk' ? ',' : '.') + (magnitude % factor).toString().padStart(digits, '0') : '';
  return (minor < 0n ? '-' : '') + integer + fraction;
}

export function assertPaymentSnapshot(value: unknown): asserts value is PaymentSnapshot {
  const p = value as PaymentSnapshot;
  if (!p || typeof p.id !== 'string' || !p.data || !PAYMENT_STATES.includes(p.state) || !PAYMENT_KINDS.includes(p.data.type)
      || !Number.isSafeInteger(p.revision) || p.revision <= 0) throw new ApiError(502, 'INVALID_PAYMENT_RESPONSE');
  const amounts = [p.data.amountMinor, p.data.domestic?.vatAmountMinor, ...(p.data.taxes || []).map(t => t.amountMinor)];
  if (amounts.some(amount => amount != null && !Number.isSafeInteger(amount))) throw new ApiError(502, 'UNSAFE_PAYMENT_AMOUNT');
}

export async function listPaymentPage(q: RegistryQuery = {}, signal?: AbortSignal): Promise<PaymentPage> {
  const page = await api.get<PaymentPage>('/api/v1/payments', { query: { ...q, page: q.page ?? 0, size: q.size ?? 50 }, signal });
  signal?.throwIfAborted();
  if (!page || !Array.isArray(page.payments) || typeof page.hasNext !== 'boolean'
      || page.page !== (q.page ?? 0) || !Number.isInteger(page.size) || page.size < 1) throw new ApiError(502, 'INVALID_PAYMENT_PAGE');
  page.payments.forEach(assertPaymentSnapshot);
  return page;
}

/** Used by dashboard summaries; follows all pages instead of truncating at 100. */
export async function listPayments(q: RegistryQuery = {}, signal?: AbortSignal): Promise<PaymentSnapshot[]> {
  const payments = new Map<string, PaymentSnapshot>();
  let pageNumber = q.page ?? 0;
  let hasNext: boolean;
  do {
    signal?.throwIfAborted();
    if (pageNumber > 10000) throw new ApiError(502, 'INVALID_PAYMENT_PAGINATION');
    const page = await listPaymentPage({ ...q, page: pageNumber }, signal);
    for (const payment of page.payments) payments.set(payment.id, payment);
    hasNext = page.hasNext;
    pageNumber++;
  } while (hasNext);
  return [...payments.values()];
}

export async function getPayment(id: string, signal?: AbortSignal): Promise<PaymentSnapshot> {
  const result = await api.get<PaymentSnapshot>('/api/v1/payments/' + encodeURIComponent(id), { signal });
  signal?.throwIfAborted();
  assertPaymentSnapshot(result);
  return result;
}

export function paymentMutationHeaders(options: PaymentMutationOptions = {}): Record<string, string> {
  return { 'Idempotency-Key': options.idempotencyKey || newPaymentRequestKey() };
}
export async function createPayment(data: PaymentData, options: PaymentMutationOptions = {}): Promise<PaymentSnapshot> {
  const result = await api.post<PaymentSnapshot>('/api/v1/payments', { data }, {
    headers: paymentMutationHeaders(options), signal: options.signal,
  });
  assertPaymentSnapshot(result);
  return result;
}
export async function replacePayment(id: string, expectedRevision: number, data: PaymentData, options: PaymentMutationOptions = {}): Promise<PaymentSnapshot> {
  const result = await api.put<PaymentSnapshot>('/api/v1/payments/' + encodeURIComponent(id), { expectedRevision, data }, {
    headers: paymentMutationHeaders(options), signal: options.signal,
  });
  assertPaymentSnapshot(result);
  return result;
}
export async function getPaymentHistory(id: string, page = 0, signal?: AbortSignal): Promise<PaymentHistory[]> {
  const result = await api.get<PaymentHistory[]>('/api/v1/payments/' + encodeURIComponent(id) + '/history', {
    query: { page, size: 50 }, signal,
  });
  signal?.throwIfAborted();
  if (!Array.isArray(result)) throw new ApiError(502, 'INVALID_PAYMENT_HISTORY');
  return result;
}
