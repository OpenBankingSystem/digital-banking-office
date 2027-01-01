import { api } from './client';
import type { Correspondent, PaymentParty, ValidationIssue } from './payments';

const root = '/api/v1/payments/beneficiaries';
const id = encodeURIComponent;

export type RecipientType = 'DOMESTIC' | 'SWIFT';
export interface RecipientDetails { type: RecipientType; beneficiary: PaymentParty; swift?: { beneficiaryBic: string; beneficiaryBankAddress?: string | null; correspondents?: Correspondent[] } | null }
/** PAYMENT: remembered by itself after the bank executed a payment. requisitesChangedAt: the account or the bank was replaced. */
export interface Recipient {
  id: string; label?: string | null; details: RecipientDetails; source: 'MANUAL' | 'PAYMENT'; revision: number; createdAt: string; updatedAt: string;
  requisitesChangedAt?: string | null; useCount: number; lastUsedAt?: string | null; warnings: ValidationIssue[];
}
export interface RecipientPage { items: Recipient[]; page: number; size: number; hasNext: boolean }
export interface RecipientChange { id: string; revision: number; operation: 'CREATE' | 'UPDATE' | 'DELETE'; label?: string | null; details: RecipientDetails; occurredAt: string }

export const search = (query: string, type?: RecipientType, page = 0, size = 25, signal?: AbortSignal) => api.get<RecipientPage>(root, { query: { query: query.trim() || undefined, type, page, size }, signal });
export const recipient = (recipientId: string, signal?: AbortSignal) => api.get<Recipient>(`${root}/${id(recipientId)}`, { signal });
export const history = (recipientId: string, signal?: AbortSignal) => api.get<RecipientChange[]>(`${root}/${id(recipientId)}/history`, { query: { size: 50 }, signal });
export const create = (label: string, details: RecipientDetails) => api.post<Recipient>(root, { label: label.trim() || undefined, details });
export const replace = (value: Recipient, label: string, details: RecipientDetails) => api.put<Recipient>(`${root}/${id(value.id)}`, { expectedRevision: value.revision, label: label.trim() || undefined, details });
export const remove = (value: Recipient) => api.delete<void>(`${root}/${id(value.id)}`, { query: { expectedRevision: value.revision } });

export const accountCode = (text: string) => text.replace(/\s/g, '').toUpperCase();
/** The address line and its parts say the same, as in a SWIFT payment. */
export function swiftAddress(base: PaymentParty | null | undefined, country: string, city: string, street: string, postalCode: string): Pick<PaymentParty, 'country' | 'address' | 'structuredAddress'> {
  return { country, address: [street, postalCode, city].map(part => part.trim()).filter(Boolean).join(', '),
    structuredAddress: { ...base?.structuredAddress, country, city: city.trim(), street: street.trim() || undefined, postalCode: postalCode.trim() || undefined } };
}
