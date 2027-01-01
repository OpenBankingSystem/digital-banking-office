import { api } from './client';
import type { Signing } from './acquiring';

const root = '/api/v1/currency-exchange';
const id = encodeURIComponent;
const keyed = (key: string) => ({ headers: { 'Idempotency-Key': key } });

export type DealType = 'BUY' | 'SELL' | 'CONVERT';
export type AmountSide = 'DEBIT' | 'CREDIT';
export type Settlement = 'TOD' | 'TOM' | 'SPOT' | 'FORWARD';
export type OrderState = 'DRAFT' | 'READY' | 'AUTHORIZED' | 'QUEUED' | 'SENDING' | 'OUTCOME_UNKNOWN' | 'IN_BANK' | 'EXECUTED' | 'REJECTED' | 'FAILED' | 'CANCELLED';
export interface SupportingDocument { type: string; number: string; date: string; amountMinor?: number | null; currency?: string | null; counterparty?: string | null }
export interface Terms {
  dealType: DealType; documentNumber: string; documentDate: string; debitAccountId: string; debitCurrency: string; creditAccountId: string; creditCurrency: string;
  amountSide: AmountSide; amountMinor: number; rateType: 'MARKET' | 'FIXED'; fixedRate?: number | null; settlement: Settlement; settlementDate?: string | null;
  groundCode?: string | null; operationCode?: string | null; contract?: { number: string; date: string } | null; documents: SupportingDocument[];
  purpose: string; ownFundsExemption?: string | null; contactName?: string | null; contactPhone?: string | null;
}
/** Hryvnia per unit when buying and selling, credit units per debit unit when converting. */
export interface Indication { debitMinor: number; creditMinor: number; rate: number; officialRate: number; officialRateDate: string }
export interface Execution { rate: number; debitedMinor: number; creditedMinor: number; commissionMinor?: number | null; commissionCurrency?: string | null; valueDate: string; executedAt: string; discrepancies: string[] }
export interface Order {
  id: string; state: OrderState; revision: number; terms: Terms; debitIban?: string; creditIban?: string; indication?: Indication; signing?: Signing;
  expectedValueDate?: string; bankOrderId?: string; execution?: Execution; failureCode?: string; retryable: boolean; createdAt: string; updatedAt: string;
}
export interface Issue { field: string; code: string; severity: 'ERROR' | 'WARNING' }
export interface Check { valid: boolean; issues: Issue[]; indication: Indication; expectedValueDate?: string }
export interface HistoryEntry { revision: number; from?: OrderState | null; to: OrderState; operation: string; code?: string | null; at: string }
export interface Ground { code: string; name: string; dealType: DealType; contractRequired: boolean }
export interface Rates { date: string; uahPerUnit: Record<string, number> }

export const dealOf = (debitCurrency: string, creditCurrency: string): DealType => debitCurrency === 'UAH' ? 'BUY' : creditCurrency === 'UAH' ? 'SELL' : 'CONVERT';

export const rates = (currencies: string[], signal?: AbortSignal) => api.get<Rates>(`${root}/rates`, { query: { currencies: currencies.join(',') }, signal });
export const quote = (debitCurrency: string, creditCurrency: string, amountSide: AmountSide, amountMinor: number, signal?: AbortSignal) => api.get<Indication>(`${root}/quote`, { query: { debitCurrency, creditCurrency, amountSide, amountMinor }, signal });
export const grounds = (dealType: DealType, signal?: AbortSignal) => api.get<Ground[]>(`${root}/grounds`, { query: { dealType }, signal });
export const orders = (dealType?: DealType, pageToken?: string, signal?: AbortSignal) => api.get<{ orders: Order[]; nextPageToken?: string }>(`${root}/orders`, { query: { dealType, pageToken, size: 50 }, signal });
export const order = (orderId: string, signal?: AbortSignal) => api.get<Order>(`${root}/orders/${id(orderId)}`, { signal });
export const check = (orderId: string, signal?: AbortSignal) => api.get<Check>(`${root}/orders/${id(orderId)}/check`, { signal });
export const history = (orderId: string, signal?: AbortSignal) => api.get<HistoryEntry[]>(`${root}/orders/${id(orderId)}/history`, { signal });
export const create = (terms: Terms, key: string) => api.post<Order>(`${root}/orders`, terms, keyed(key));
export const replace = (value: Order, terms: Terms, key: string) => api.put<Order>(`${root}/orders/${id(value.id)}`, { expectedRevision: value.revision, terms }, keyed(key));
export type Step = 'ready' | 'signing' | 'authorize' | 'submit' | 'retry' | 'cancel';
export const step = (value: Order, name: Step, key: string) => api.post<Order>(`${root}/orders/${id(value.id)}/${name}`, { expectedRevision: value.revision }, keyed(key));
