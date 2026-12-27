// Contracts (/v1/contracts) and document templates (/v1/templates/documents).
// Signing (POST /{id}/sign) is intentionally NOT wired here — it requires the
// ІІТ/КЕП signature integration, which is deferred.

import { api } from './client';

export type ContractStatus =
  | 'DRAFT' | 'SENT' | 'PARTIALLY_SIGNED' | 'SIGNED' | 'CANCELLED' | 'EXPIRED';

export type ContractCategory =
  | 'FINANCIAL' | 'OBLIGATION' | 'COOPERATION' | 'SERVICES' | 'PROPERTY_LEASE'
  | 'INTERMEDIARY' | 'EMPLOYMENT' | 'CIVIL_LAW' | 'CORPORATE' | 'SALE_SUPPLY'
  | 'NDA' | 'OTHER';

export type PartyRole = 'INITIATOR' | 'COUNTERPARTY';
export type PartyType = 'LEGAL' | 'NATURAL';
export type SignerType = 'INTERNAL' | 'EXTERNAL';

export interface ContractResponse {
  id: string;
  title: string;
  number: string | null;
  category: ContractCategory;
  subtype: string | null;
  documentId: string | null;
  body: string | null;
  status: ContractStatus;
  expiresAt: string | null;
}

export interface PartyResponse {
  id: string;
  role: PartyRole;
  partyType: PartyType;
  signerType: SignerType;
  name: string;
  identCode: string | null;
  email: string | null;
  phone: string | null;
  signed: boolean;
  signedAt: string | null;
}

export interface SigningLinkResponse {
  partyId: string;
  partyName: string;
  token: string;
  expiresAt: string;
}

export interface DocumentTemplateResponse {
  id: string;
  name: string;
  description: string | null;
  kind: string;
}

interface Page<T> { content: T[]; totalElements: number }

export async function listContracts(status?: ContractStatus): Promise<ContractResponse[]> {
  const page = await api.get<Page<ContractResponse>>('/v1/contracts', {
    query: { status, size: 100 },
  });
  return page.content ?? [];
}

export function getContract(id: string): Promise<ContractResponse> {
  return api.get<ContractResponse>(`/v1/contracts/${id}`);
}

export function getParties(id: string): Promise<PartyResponse[]> {
  return api.get<PartyResponse[]>(`/v1/contracts/${id}/parties`);
}

export function getLinks(id: string): Promise<SigningLinkResponse[]> {
  return api.get<SigningLinkResponse[]>(`/v1/contracts/${id}/links`);
}

export function sendContract(id: string): Promise<ContractResponse> {
  return api.post<ContractResponse>(`/v1/contracts/${id}/send`);
}

export function cancelContract(id: string): Promise<ContractResponse> {
  return api.post<ContractResponse>(`/v1/contracts/${id}/cancel`);
}

export interface CertificateData {
  name?: string;
  edrpou?: string;
  inn?: string;
  passport?: string;
  serial?: string;
  issuer?: string;
}

export interface InternalSignResponse {
  contract: ContractResponse;
  issuedLinks: SigningLinkResponse[];
}

/** Internal КЕП/УЕП sign. signaturePayload = base64 CAdES from the signature provider. */
export function signContract(
  id: string,
  signaturePayload: string,
  certificate: CertificateData,
): Promise<InternalSignResponse> {
  return api.post<InternalSignResponse>(`/v1/contracts/${id}/sign`, { signaturePayload, certificate });
}

export interface PartyInput {
  role: PartyRole;
  partyType: PartyType;
  signerType: SignerType;
  name: string;
  identCode?: string;
  email?: string;
  phone?: string;
  sysUserId?: string;
}

export interface CreateFromTemplateBody {
  templateId: string;
  fieldValues?: Record<string, string>;
  title?: string;
  number?: string;
  category: ContractCategory;
  subtype?: string;
  expiresInDays?: number;
  parties: PartyInput[];
}

export function createFromTemplate(body: CreateFromTemplateBody): Promise<ContractResponse> {
  return api.post<ContractResponse>('/v1/contracts/from-template', body);
}

export async function listDocumentTemplates(): Promise<DocumentTemplateResponse[]> {
  const page = await api.get<Page<DocumentTemplateResponse>>('/v1/templates/documents', {
    query: { size: 100 },
  });
  return page.content ?? [];
}
