import { api } from './client';

const root = '/api/v1/acquiring';
const id = encodeURIComponent;
const keyed = (key: string) => ({ headers: { 'Idempotency-Key': key } });

export type Channel = 'ONLINE' | 'POS';
export type MerchantState = 'DRAFT' | 'READY' | 'SUBMITTED' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED' | 'CANCELLED' | 'CLOSED';
export interface MerchantTerms { channel: Channel; name: string; mcc: string; siteUrl?: string | null; address?: string | null; settlementAccountId: string }
export interface Signing { requestId: string; expiresAt: string; testSigning: boolean }
export interface Merchant {
  id: string; state: MerchantState; revision: number; terms: MerchantTerms; settlementIban?: string; signing?: Signing;
  tariff?: { rateBasisPoints: number; fixedFeeMinor: number }; decisionCode?: string; callbackUrl?: string; callbackSecretSet: boolean; updatedAt: string;
}
export interface MerchantKey { id: string; name: string; ending: string; createdAt: string; revokedAt?: string | null }
export interface Terminal { terminalId: string; merchantId: string; state: 'ACTIVE' | 'BLOCKED' | 'REMOVED'; model: string; address: string }
export type PaymentState = 'CREATED' | 'PAID' | 'DECLINED' | 'EXPIRED' | 'REVERSED';
export interface CardPayment {
  id: string; merchantId: string; channel: Channel; orderId?: string; terminalId?: string; state: PaymentState; amountMinor: number; currency: string; refundedMinor: number; description?: string;
  card?: { maskedNumber: string; scheme: string; rrn?: string | null; threeDSecure?: { version: string; status: string } | null }; declineCode?: string; createdAt: string; paidAt?: string;
}
export type RefundState = 'READY' | 'QUEUED' | 'SENDING' | 'OUTCOME_UNKNOWN' | 'IN_BANK' | 'EXECUTED' | 'REJECTED' | 'FAILED' | 'CANCELLED';
export interface Refund { id: string; paymentId: string; amountMinor: number; currency: string; reason?: string; state: RefundState; revision: number; signing?: Signing; failureCode?: string; retryable: boolean; createdAt: string }
export type Credit = 'NOTHING_DUE' | 'EXPECTED' | 'OVERDUE' | 'CREDITED' | 'MISMATCH';
export interface Settlement {
  id: string; merchantId: string; date: string; currency: string; grossMinor: number; returnedMinor: number; feeMinor: number; withheldMinor: number; netMinor: number; discrepancies: string[]; credit: Credit; creditedMinor?: number | null;
}
export interface SettlementDetails { settlement: Settlement; unknownItems: number; nextItem?: number | null; items: { type: string; reference: string; subjectId?: string | null; amountMinor: number; feeMinor: number; unknown: boolean }[] }
export interface Total { merchantId: string; currency: string; payments: number; paidMinor: number; refundedMinor: number }
export interface Period { from: string; to: string; merchantId?: string; state?: string }

export const merchants = (signal?: AbortSignal) => api.get<Merchant[]>(`${root}/merchants`, { signal });
export const merchant = (merchantId: string, signal?: AbortSignal) => api.get<Merchant>(`${root}/merchants/${id(merchantId)}`, { signal });
export const createMerchant = (terms: MerchantTerms, key: string) => api.post<Merchant>(`${root}/merchants`, terms, keyed(key));
export const replaceMerchant = (merchantId: string, expectedRevision: number, terms: MerchantTerms, key: string) => api.put<Merchant>(`${root}/merchants/${id(merchantId)}`, { expectedRevision, terms }, keyed(key));
export const merchantStep = (value: Merchant, step: 'ready' | 'signing' | 'submit' | 'cancel', key: string) => api.post<Merchant>(`${root}/merchants/${id(value.id)}/${step}`, { expectedRevision: value.revision }, keyed(key));
export const setCallback = (merchantId: string, url: string | null, key: string) => api.put<Merchant>(`${root}/merchants/${id(merchantId)}/callback`, { url }, keyed(key));
export const newCallbackSecret = (merchantId: string, key: string) => api.post<{ secret: string }>(`${root}/merchants/${id(merchantId)}/callback-secret`, undefined, keyed(key));
export const keys = (merchantId: string, signal?: AbortSignal) => api.get<MerchantKey[]>(`${root}/merchants/${id(merchantId)}/keys`, { signal });
/** The key itself comes only in this answer and only once. */
export const issueKey = (merchantId: string, name: string, key: string) => api.post<{ id: string; key?: string }>(`${root}/merchants/${id(merchantId)}/keys`, { name }, keyed(key));
export const revokeKey = (merchantId: string, keyId: string, key: string) => api.delete<void>(`${root}/merchants/${id(merchantId)}/keys/${id(keyId)}`, keyed(key));
export const terminals = (signal?: AbortSignal) => api.get<Terminal[]>(`${root}/terminals`, { signal });

export const payments = (period: Period, pageToken?: string, signal?: AbortSignal) => api.get<{ payments: CardPayment[]; nextPageToken?: string }>(`${root}/payments`, { query: { ...period, pageToken, size: 50 }, signal });
export const totals = ({ from, to, merchantId }: Period, signal?: AbortSignal) => api.get<Total[]>(`${root}/payments/summary`, { query: { from, to, merchantId }, signal });
export const paymentsCsv = (period: Period) => api.get<Response>(`${root}/payments.csv`, { query: { ...period }, raw: true, signal: AbortSignal.timeout(120_000) });
export const payment = (paymentId: string, signal?: AbortSignal) => api.get<CardPayment>(`${root}/payments/${id(paymentId)}`, { signal });
export const refundsOf = (paymentId: string, signal?: AbortSignal) => api.get<Refund[]>(`${root}/payments/${id(paymentId)}/refunds`, { signal });
export const createRefund = (paymentId: string, amountMinor: number, reason: string, key: string) => api.post<Refund>(`${root}/payments/${id(paymentId)}/refunds`, { amountMinor, reason }, keyed(key));
export const refunds = (pageToken?: string, signal?: AbortSignal) => api.get<{ refunds: Refund[]; nextPageToken?: string }>(`${root}/refunds`, { query: { pageToken, size: 50 }, signal });
export const refund = (refundId: string, signal?: AbortSignal) => api.get<Refund>(`${root}/refunds/${id(refundId)}`, { signal });
export const refundStep = (value: Refund, step: 'signing' | 'submit' | 'retry' | 'cancel', key: string) => api.post<Refund>(`${root}/refunds/${id(value.id)}/${step}`, { expectedRevision: value.revision }, keyed(key));
export const settlements = (from: string, to: string, merchantId?: string, page = 0, signal?: AbortSignal) => api.get<Settlement[]>(`${root}/settlements`, { query: { from, to, merchantId, page, size: 50 }, signal });
export const settlement = (settlementId: string, afterItem = 0, signal?: AbortSignal) => api.get<SettlementDetails>(`${root}/settlements/${id(settlementId)}`, { query: { afterItem, size: 100 }, signal });
