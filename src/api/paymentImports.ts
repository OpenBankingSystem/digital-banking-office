import { api } from './client';
import type { PaymentSnapshot, PaymentState } from './payments';
import type { Batch, Issue } from './payouts';

const root = '/api/v1/payments/batches';
const id = encodeURIComponent;
export const MAXIMUM_BYTES = 2 * 1024 * 1024;

export type ImportType = 'DOMESTIC' | 'INTERNAL' | 'SWIFT';
export interface ImportRow { line: number; documentNumber?: string | null; status: 'VALID' | 'IMPORTED' | 'INVALID' | 'DUPLICATE'; paymentId?: string | null; issues: Issue[]; warnings: Issue[] }
export interface ImportReport { dryRun: boolean; batchId?: string | null; total: number; imported: number; invalid: number; duplicates: number; rows: ImportRow[] }
export interface BatchPage { items: Batch[]; page: number; size: number; hasNext: boolean }

/** The bytes go as they are: the service itself recognizes UTF-8, Windows-1251 and the separator. */
export const importFile = (type: ImportType, name: string, content: Blob, dryRun: boolean, key?: string) => api.post<ImportReport>(`${root}/import`, content, {
  query: { type, name, dryRun }, headers: { 'Content-Type': 'text/csv', ...(key ? { 'Idempotency-Key': key } : {}) }, signal: AbortSignal.timeout(120_000) });
export const batches = (page: number, signal?: AbortSignal) => api.get<BatchPage>(root, { query: { page, size: 50 }, signal });
export const batch = (batchId: string, signal?: AbortSignal) => api.get<Batch>(`${root}/${id(batchId)}`, { signal });
export const batchPayments = (batchId: string, page: number, signal?: AbortSignal) => api.get<{ payments: PaymentSnapshot[]; hasNext: boolean }>(`${root}/${id(batchId)}/payments`, { query: { page, size: 50 }, signal });
export const paymentsIn = async (batchId: string, page: number, state: PaymentState) => { const found = await batchPayments(batchId, page); return { payments: found.payments.filter(item => item.state === state).map(item => item.id), hasNext: found.hasNext }; };

/** The first column list is required, the second is optional. The service refuses a file with any other column. */
export const COLUMNS: Record<ImportType, [required: string[], optional: string[]]> = {
  DOMESTIC: [['documentNo', 'documentDate', 'payerIban', 'amount', 'purpose', 'payeeAccount'], ['payeeName', 'payeeIdCode', 'payeeBankName', 'payeeType', 'vatRate', 'valueDate', 'comment']],
  INTERNAL: [['documentNo', 'documentDate', 'payerIban', 'payeeIban', 'amount', 'purpose'], ['currency', 'valueDate', 'comment']],
  SWIFT: [['documentNo', 'documentDate', 'payerIban', 'amount', 'currency', 'purpose', 'payeeAccount', 'chargeBearer'], ['payeeName', 'payeeCountry', 'payeeAddress', 'payeeBankBic', 'payeeBankName', 'payeeBankAddress', 'payerFeeAccount', 'operationCode', 'valueDate', 'comment']],
};
/** Only the heading: an example line could be sent to the bank by mistake. The mark at the start makes Excel read it as UTF-8. */
export const template = (type: ImportType) => `\uFEFF${COLUMNS[type].flat().join(';')}\r\n`;
