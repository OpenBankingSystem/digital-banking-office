// Sign keys — register/list КЕП/УЕП certificates read on the client (/v1/sign/keys).

import { api } from './client';
import type { CertInfo } from '../signing';

export type SignatureProviderType = 'IIT' | 'CIPHER';
export type SignatureLevel = 'QUALIFIED' | 'ADVANCED'; // КЕП / УЕП
export type KeyType = 'FILE' | 'TOKEN';
export type KeyStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'REVOKED' | 'BLOCKED' | string;

export interface SignKeyResponse {
  id: string;
  provider: SignatureProviderType;
  companyName: string | null;
  aliasName: string;
  keyType: KeyType;
  status: KeyStatus;
  signatureLevel: SignatureLevel;
  subjectDn: string | null;
  issuerDn: string | null;
  serialNumber: string | null;
  thumbprint: string | null;
  validFrom: string | null;
  validTo: string | null;
  subjCn: string | null;
  subjFullName: string | null;
  subjOrg: string | null;
  subjEdrpouCode: string | null;
  subjDrfoCode: string | null;
  subjEmail: string | null;
  createdAt: string;
  approvedAt: string | null;
  rejectReason: string | null;
}

export interface RegisterSignKeyRequest {
  provider: SignatureProviderType;
  signatureLevel: SignatureLevel;
  companyName?: string;
  aliasName: string;
  keyType: KeyType;
  subjectDn?: string;
  issuerDn?: string;
  serialNumber?: string;
  thumbprint?: string;
  issuerCn?: string;
  serial?: string;
  subjCn?: string;
  subjOrg?: string;
  subjOrgUnit?: string;
  subjTitle?: string;
  subjState?: string;
  subjLocality?: string;
  subjFullName?: string;
  subjAddress?: string;
  subjPhone?: string;
  subjEmail?: string;
  subjEdrpouCode?: string;
  subjDrfoCode?: string;
  tokenSerial?: string;
  deviceLabel?: string;
  readerName?: string;
}

const opt = (v: string | null | undefined): string | undefined => (v && v.length > 0 ? v : undefined);

/** Map client-read certificate info + user choices into the register request. */
export function certToRegisterRequest(
  cert: CertInfo,
  opts: {
    provider: SignatureProviderType;
    signatureLevel: SignatureLevel;
    keyType: KeyType;
    aliasName: string;
    deviceLabel?: string;
  },
): RegisterSignKeyRequest {
  return {
    provider: opts.provider,
    signatureLevel: opts.signatureLevel,
    keyType: opts.keyType,
    aliasName: opts.aliasName,
    companyName: opt(cert.subjectOrg),
    subjectDn: opt(cert.subjectDN),
    issuerDn: opt(cert.issuer),
    serialNumber: opt(cert.serial),
    thumbprint: opt(cert.fingerprintSha1 || cert.fingerprint),
    issuerCn: opt(cert.issuerCN),
    serial: opt(cert.serial),
    subjCn: opt(cert.subjectCN),
    subjOrg: opt(cert.subjectOrg),
    subjOrgUnit: opt(cert.subjectOrgUnit),
    subjTitle: opt(cert.subjectTitle),
    subjState: opt(cert.subjectState),
    subjLocality: opt(cert.subjectLocality),
    subjFullName: opt(cert.subjectFullName),
    subjAddress: opt(cert.subjectAddress),
    subjPhone: opt(cert.subjectPhone),
    subjEmail: opt(cert.subjectEMail),
    subjEdrpouCode: opt(cert.subjectEDRPOU),
    subjDrfoCode: opt(cert.subjectDRFO),
    deviceLabel: opt(opts.deviceLabel),
  };
}

export function listMyKeys(): Promise<SignKeyResponse[]> {
  return api.get<SignKeyResponse[]>('/v1/sign/keys');
}

export function listCompanyKeys(): Promise<SignKeyResponse[]> {
  return api.get<SignKeyResponse[]>('/v1/sign/keys/company');
}

export function registerKey(body: RegisterSignKeyRequest): Promise<SignKeyResponse> {
  return api.post<SignKeyResponse>('/v1/sign/keys', body);
}

export function revokeKey(id: string, reason?: string): Promise<SignKeyResponse> {
  return api.post<SignKeyResponse>(`/v1/sign/keys/${id}/revoke`, { reason });
}
