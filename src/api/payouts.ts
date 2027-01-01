import { api } from './client';
import type { PaymentState } from './payments';
import type { SigningRequest } from './esign';

const root = '/api/v1/payments';
const id = encodeURIComponent;
const keyed = (key: string) => ({ headers: { 'Idempotency-Key': key } });
export interface Issue { field: string; code: string }
export interface Details { name: string; taxId: string; iban: string; bankName: string; contractNumber: string; contractDate: string; service: string; defaultAmountMinor?: number | null; vatRatePercent?: number | null }
export interface Contractor { id: string; details: Details; revision: number; warnings?: Issue[] | null }
export interface Batch { id: string; name: string; source: string; createdAt: string; totals: { state: PaymentState; currency: string; count: number; amountMinor: string }[] }
export interface Line { position: number; paymentId: string; contractorName: string; documentNumber: string; amountMinor: number; actNumber: string; actDate: string; state: PaymentState; failureCode?: string | null; replacedBy?: string | null; reissuable: boolean }
export interface Order { name: string; sourceAccountId: string; documentDate: string; numberPrefix: string; items: { contractorId: string; amountMinor?: number; actNumber: string; actDate: string }[] }
export interface PayoutReport { dryRun: boolean; batchId?: string | null; totalMinor: number; newRecipients: number; rows: { position: number; contractorName?: string | null; amountMinor?: number | null; issues?: Issue[] | null; warnings?: Issue[] | null }[] }
export interface BatchItem { position: number; paymentId: string; outcome: 'DONE' | 'SKIPPED' | 'FAILED'; code?: string | null; issues?: Issue[] | null }
interface Step { items: BatchItem[]; nextAfterPosition?: number | null; interruptedBy?: string | null }
interface SigningItem { id: string; request?: SigningRequest | null; code?: string | null }

export const contractors = async (query: string, signal?: AbortSignal) => (await api.get<{ contractors: Contractor[] }>(`${root}/contractors`, { query: { query, size: 100 }, signal })).contractors;
export const createContractor = (details: Details) => api.post<Contractor>(`${root}/contractors`, { details });
export const replaceContractor = (value: Contractor, details: Details) => api.put<Contractor>(`${root}/contractors/${id(value.id)}`, { expectedRevision: value.revision, details });
export const deleteContractor = (value: Contractor) => api.delete<void>(`${root}/contractors/${id(value.id)}`, { query: { expectedRevision: value.revision } });
export const batches = async (signal?: AbortSignal) => (await api.get<{ items: Batch[] }>(`${root}/batches`, { query: { size: 100 }, signal })).items;
export const createPayout = (order: Order, dryRun: boolean, key: string) => api.post<PayoutReport>(`${root}/payouts`, order, { ...keyed(key), query: { dryRun } });
export const payout = (batchId: string, signal?: AbortSignal) => api.get<{ batch: Batch; newRecipients: number }>(`${root}/payouts/${id(batchId)}`, { signal });
export const lines = (batchId: string, page: number, state?: PaymentState, signal?: AbortSignal) => api.get<{ lines: Line[]; hasNext: boolean }>(`${root}/payouts/${id(batchId)}/lines`, { query: { state, page, size: 50 }, signal });
export const reissue = (batchId: string, order: Omit<Order, 'items'>, paymentIds: string[], key: string) => api.post<PayoutReport>(`${root}/payouts/${id(batchId)}/reissue`, { ...order, paymentIds }, keyed(key));

/** The server takes 50 payments at a time; a finished portion is safe to repeat. Returns what was refused. */
export async function runBatch(batchId: string, name: 'ready' | 'submit' | 'cancel'): Promise<BatchItem[]> {
  const refused: BatchItem[] = [];
  for (let afterPosition: number | null | undefined = 0; afterPosition != null; ) {
    const step: Step = await api.post<Step>(`${root}/batches/${id(batchId)}/${name}`, undefined, { query: { afterPosition }, signal: AbortSignal.timeout(120_000) });
    refused.push(...step.items.filter(item => item.outcome === 'FAILED'));
    if (step.interruptedBy) throw new Error('INTERRUPTED');
    afterPosition = step.nextAfterPosition;
  }
  return refused;
}
export const command = async (batchId: string, name: 'ready' | 'submit' | 'cancel') => (await runBatch(batchId, name)).map(item => item.code ?? 'FAILED');
export const openSigning = (paymentIds: string[], key: string) => api.post<SigningItem[]>('/api/v1/esign/batch/requests', { paymentIds }, { ...keyed(key), signal: AbortSignal.timeout(120_000) });
export const testSign = (requestIds: string[], code: string | undefined, key: string) => api.post<SigningItem[]>('/api/v1/esign/batch/test-signatures', { requestIds, ...(code ? { code } : {}) }, { ...keyed(key), signal: AbortSignal.timeout(120_000) });
export const uploadSignatures = (signatures: { requestId: string; keyId: string; signatureBase64: string }[], code: string | undefined, key: string) => api.post<SigningItem[]>('/api/v1/esign/batch/signatures', { signatures, ...(code ? { code } : {}) }, { ...keyed(key), signal: AbortSignal.timeout(120_000) });
export const authorize = (requestIds: string[]) => api.post<SigningItem[]>('/api/v1/esign/batch/authorize-payments', { requestIds }, { signal: AbortSignal.timeout(120_000) });
