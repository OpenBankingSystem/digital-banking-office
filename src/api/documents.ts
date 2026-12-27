// Document file storage (/v1/documents): upload, list, linked, download, delete.

import { api } from './client';
import { API_BASE_URL } from './config';
import { loadTokens } from './tokens';

export type DocumentKind =
  | 'KYC_DOCUMENT' | 'KYB_DOCUMENT' | 'ACCOUNT_STATEMENT' | 'PAYMENT_RECEIPT'
  | 'CONTRACT' | 'INVOICE_ATTACHMENT' | 'PAYROLL_STATEMENT' | 'AVATAR'
  | 'BUSINESS_LOGO' | 'OTHER';

export type AccessLevel = 'PRIVATE' | 'CORP_SHARED' | 'PUBLIC';

export interface DocumentResponse {
  id: string;
  ownerSysUserId: string | null;
  kind: DocumentKind;
  linkedAggregateType: string | null;
  linkedAggregateId: string | null;
  filename: string | null;
  mimeType: string | null;
  sizeBytes: number;
  accessLevel: AccessLevel;
  virusScanStatus: string;
  status: string;
  downloadable: boolean;
  uploadedAt: string;
}

interface Page<T> { content: T[]; totalElements: number }

export async function listDocuments(kind?: DocumentKind): Promise<DocumentResponse[]> {
  const page = await api.get<Page<DocumentResponse>>('/v1/documents', {
    query: { kind, size: 100 },
  });
  return page.content ?? [];
}

export function listLinked(aggregateType: string, aggregateId: string): Promise<DocumentResponse[]> {
  return api.get<DocumentResponse[]>('/v1/documents/linked', {
    query: { aggregateType, aggregateId },
  });
}

export interface UploadOptions {
  kind?: DocumentKind;
  linkedAggregateType?: string;
  linkedAggregateId?: string;
  accessLevel?: AccessLevel;
}

export async function uploadDocument(file: File, opts: UploadOptions = {}): Promise<DocumentResponse> {
  const token = loadTokens()?.accessToken;
  const form = new FormData();
  form.append('file', file);
  const params = new URLSearchParams();
  if (opts.kind) params.set('kind', opts.kind);
  if (opts.linkedAggregateType) params.set('linkedAggregateType', opts.linkedAggregateType);
  if (opts.linkedAggregateId) params.set('linkedAggregateId', opts.linkedAggregateId);
  if (opts.accessLevel) params.set('accessLevel', opts.accessLevel);
  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/v1/documents${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  return res.json();
}

export async function downloadDocument(id: string, filename: string): Promise<void> {
  const token = loadTokens()?.accessToken;
  const res = await fetch(`${API_BASE_URL}/v1/documents/${id}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'document';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function deleteDocument(id: string): Promise<void> {
  return api.delete<void>(`/v1/documents/${id}`);
}
