// OBS Statement service. Amounts are exact integers in currency minor units; days are Europe/Kyiv bank days.
import { api, ApiError } from './client';

export type StatementStatus = 'FINAL' | 'PRELIMINARY';
export type StatementReconciliation = 'RECONCILED' | 'DISCREPANCY' | 'PENDING_DAY_CLOSE' | 'BALANCES_UNAVAILABLE';
export interface StatementTurnover { count: number; amountMinor: number }
export interface Statement {
  accountId: string;
  accountNumber: string;
  accountName: string | null;
  companyName: string | null;
  currency: string;
  from: string;
  to: string;
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
  computedClosingBalanceMinor: number | null;
  credit: StatementTurnover;
  debit: StatementTurnover;
  status: StatementStatus;
  reconciliation: StatementReconciliation;
}
export interface StatementOperation {
  bankOperationId: string;
  direction: 'INCOMING' | 'OUTGOING';
  amountMinor: number;
  currency: string;
  bookingDate: string;
  valueDate: string | null;
  occurredAt: string;
  counterpartyIban: string | null;
  counterpartyName: string | null;
  counterpartyTaxId: string | null;
  purpose: string | null;
  documentNumber: string | null;
  paymentId: string | null;
}
export interface StatementOperationPage {
  accountId: string;
  from: string;
  to: string;
  operations: StatementOperation[];
  nextPageToken: string | null;
}
export interface StatementPeriod { from: string; to: string }

const path = (accountId: string) => `/api/v1/statements/accounts/${encodeURIComponent(accountId)}/statement`;
const minor = (value: unknown) => Number.isSafeInteger(value);
const optionalMinor = (value: unknown) => value === null || value === undefined || minor(value);
const turnover = (value: StatementTurnover) => !!value && minor(value.count) && minor(value.amountMinor) && value.amountMinor >= 0;

/** The service refuses periods that end after the current bank day. */
export function bankToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(value => value.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export async function getStatement(accountId: string, { from, to }: StatementPeriod, signal?: AbortSignal): Promise<Statement> {
  const value = await api.get<Statement>(path(accountId), { query: { from, to }, signal });
  signal?.throwIfAborted();
  if (!value || value.accountId !== accountId || value.from !== from || value.to !== to || !/^[A-Z]{3}$/.test(value.currency) ||
      !optionalMinor(value.openingBalanceMinor) || !optionalMinor(value.closingBalanceMinor) ||
      !turnover(value.credit) || !turnover(value.debit)) throw new ApiError(502, 'INVALID_STATEMENT');
  return value;
}

export async function listStatementOperations(accountId: string, { from, to }: StatementPeriod, currency: string,
  pageToken?: string, signal?: AbortSignal): Promise<StatementOperationPage> {
  const page = await api.get<StatementOperationPage>(`${path(accountId)}/operations`, { query: { from, to, size: 50, pageToken }, signal });
  signal?.throwIfAborted();
  if (!page || page.accountId !== accountId || page.from !== from || page.to !== to || !Array.isArray(page.operations) ||
      (pageToken && page.nextPageToken === pageToken) ||
      page.operations.some(value => !value || typeof value.bankOperationId !== 'string' || typeof value.bookingDate !== 'string' ||
        !minor(value.amountMinor) || value.amountMinor < 0 || value.currency !== currency ||
        !['INCOMING', 'OUTGOING'].includes(value.direction))) throw new ApiError(502, 'INVALID_STATEMENT_OPERATIONS');
  return page;
}

/** The whole period is streamed, so a long statement needs more than the default request timeout. */
export async function getStatementCsv(accountId: string, { from, to }: StatementPeriod): Promise<Blob> {
  const response = await api.get<Response>(`${path(accountId)}.csv`, { query: { from, to }, raw: true, signal: AbortSignal.timeout(300000) });
  return response.blob();
}
