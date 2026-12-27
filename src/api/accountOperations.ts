import { api, ApiError } from './client';

export type OperationDirection = 'ALL' | 'INCOMING' | 'OUTGOING';
export interface AccountOperation {
  id: string; accountId: string; direction: Exclude<OperationDirection, 'ALL'>;
  amountMinor: number; currency: string; occurredAt: string;
  counterpartyIban: string | null; counterpartyName: string | null; purpose: string | null;
}
export interface AccountOperationPage {
  accountId: string; currency: string; operations: AccountOperation[]; page: number; size: number; hasNext: boolean;
}
export interface AccountOperationSummary {
  accountId: string; currency: string; direction: OperationDirection;
  incomingCount: number; outgoingCount: number; totalCount: number;
  incomingMinor: string; outgoingMinor: string; totalMinor: string; netMinor: string;
}
export interface OperationQuery { direction?: OperationDirection; from?: string; to?: string; page?: number; size?: number }
const path = (id: string) => `/api/v1/payments/accounts/${encodeURIComponent(id)}/operations`;

export async function listAccountOperations(id: string, query: OperationQuery = {}, signal?: AbortSignal): Promise<AccountOperationPage> {
  const page = await api.get<AccountOperationPage>(path(id), { query: { ...query, page: query.page ?? 0, size: query.size ?? 20 }, signal });
  signal?.throwIfAborted();
  if (!page || page.accountId !== id || !/^[A-Z]{3}$/.test(page.currency) || !Array.isArray(page.operations) || page.page !== (query.page ?? 0) ||
      typeof page.hasNext !== 'boolean' || page.operations.some(value => !value || value.accountId !== id ||
        typeof value.id !== 'string' || typeof value.occurredAt !== 'string' ||
        !Number.isSafeInteger(value.amountMinor) || value.amountMinor < 0 || value.currency !== page.currency ||
        !['INCOMING', 'OUTGOING'].includes(value.direction))) throw new ApiError(502, 'INVALID_ACCOUNT_OPERATIONS');
  return page;
}
export async function getAccountOperationSummary(id: string, query: OperationQuery = {}, signal?: AbortSignal): Promise<AccountOperationSummary> {
  const { direction, from, to } = query;
  const summary = await api.get<AccountOperationSummary>(path(id) + '/summary', { query: { direction, from, to }, signal });
  signal?.throwIfAborted();
  if (!summary || summary.accountId !== id || !/^[A-Z]{3}$/.test(summary.currency) || ['incomingMinor', 'outgoingMinor', 'totalMinor', 'netMinor'].some(
    key => typeof summary[key] !== 'string' || !/^-?\d+$/.test(summary[key]))) throw new ApiError(502, 'INVALID_OPERATION_SUMMARY');
  return summary;
}

/** Totals arrive as decimal strings; never round them through JavaScript Number. */
export function formatOperationMinor(value: string | number, currency: string, language: 'uk' | 'en'): string {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('UNSAFE_OPERATION_AMOUNT');
  const amount = BigInt(value);
  const locale = language === 'uk' ? 'uk-UA' : 'en-US';
  const digits = new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  const divisor = 10n ** BigInt(digits);
  const magnitude = amount < 0n ? -amount : amount;
  const whole = (magnitude / divisor).toLocaleString(locale);
  const separator = new Intl.NumberFormat(locale).formatToParts(1.1).find(part => part.type === 'decimal')?.value || '.';
  return `${amount < 0n ? '−' : ''}${whole}${digits ? separator + (magnitude % divisor).toString().padStart(digits, '0') : ''} ${currency}`;
}
