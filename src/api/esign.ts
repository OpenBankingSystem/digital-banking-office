import { api } from './client';
import type { SignatureProvider, SignatureProviderId, SignOptions, SignResult } from '../signing/types';

const root = '/api/v1/esign';
const resource = (id: string) => encodeURIComponent(id);
const idempotency = (key: string) => ({ headers: { 'Idempotency-Key': key } });

export interface SigningCapabilities {
  provider: SignatureProviderId;
  serverSigning: boolean;
  signatureVerification: boolean;
  uiSigningImplemented: boolean;
  /** Explicit server-side test mode; never inferred from the selected provider. */
  testSigning: boolean;
  verificationProvider: 'CIPHER';
}

export interface SigningKey {
  id: string;
  clientId: string;
  userId: string;
  thumbprint: string;
  subject: string;
  issuer: string;
  serialNumber: string;
  validFrom: string;
  validUntil: string;
  state: 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED' | 'REVOKED';
  revision: number;
  approvedBy: string | null;
  createdAt: string;
}

export interface SigningRequest {
  id: string;
  clientId: string;
  resourceType: string;
  resourceId: string;
  resourceRevision: number;
  contentHash: string;
  signingHash: string;
  contentBase64: string;
  displayJson: string;
  requiredSigners: string[];
  state: 'OPEN' | 'VERIFIED' | 'AUTHORIZING' | 'AUTHORIZED' | 'AUTHORIZATION_FAILED' | 'EXPIRED'
    | 'TEST_VERIFIED' | 'TEST_AUTHORIZING' | 'TEST_AUTHORIZED' | 'TEST_AUTHORIZATION_FAILED';
  signatureCount: number;
  expiresAt: string;
  testSigning: boolean;
}

export function capabilities(): Promise<SigningCapabilities> {
  return api.get(`${root}/capabilities`);
}

/** Only the public DER certificate leaves the browser. Server derives its metadata. */
export function registerCertificate(certificateBase64: string): Promise<SigningKey> {
  return api.post(`${root}/keys`, { certificateBase64 });
}

export function listKeys(page = 0, size = 50): Promise<SigningKey[]> {
  return api.get(`${root}/keys`, { query: { page, size } });
}

export function getKey(id: string): Promise<SigningKey> {
  return api.get(`${root}/keys/${resource(id)}`);
}

export function changeKey(id: string, expectedRevision: number,
  operation: 'approve' | 'reject' | 'block' | 'unblock' | 'revoke', reason?: string): Promise<SigningKey> {
  return api.post(`${root}/keys/${resource(id)}/${operation}`, { expectedRevision, reason });
}

export function createPaymentRequest(paymentId: string, key: string): Promise<SigningRequest> {
  return api.post(`${root}/payments/${resource(paymentId)}/requests`, undefined, idempotency(key));
}

export function getRequest(id: string): Promise<SigningRequest> {
  return api.get(`${root}/requests/${resource(id)}`);
}

export function uploadSignature(id: string, keyId: string, signatureBase64: string, key: string, code?: string): Promise<SigningRequest> {
  return api.post(`${root}/requests/${resource(id)}/signatures`, { keyId, signatureBase64, ...(code ? { code } : {}) }, idempotency(key));
}

/** Explicit test action: no crypto provider, certificate, private key or CMS is used. */
export async function testSignRequest(id: string, key: string, code?: string): Promise<SigningRequest> {
  const supported = await capabilities();
  if (supported.testSigning !== true) throw new Error('TEST_SIGNING_DISABLED');
  return api.post(`${root}/requests/${resource(id)}/test-signature`, code ? { code } : undefined, idempotency(key));
}

export function authorizePayment(id: string): Promise<SigningRequest> {
  return api.post(`${root}/requests/${resource(id)}/authorize-payment`);
}

/** Read the authoritative envelope and sign its exact decoded bytes, never a UI projection. */
export async function signRequest(id: string, keyId: string, provider: SignatureProvider,
  options: SignOptions): Promise<{ request: SigningRequest; result: SignResult }> {
  const supported = await capabilities();
  if (!supported.uiSigningImplemented || supported.provider !== provider.id) {
    throw new Error('BROWSER_SIGNING_PROVIDER_UNAVAILABLE');
  }
  const request = await getRequest(id);
  if (request.testSigning) throw new Error('TEST_REQUEST_REQUIRES_TEST_APPROVAL');
  if (request.state !== 'OPEN' || Date.parse(request.expiresAt) <= Date.now()) {
    throw new Error('SIGNING_REQUEST_NOT_OPEN');
  }
  const key = await getKey(keyId);
  if (key.state !== 'APPROVED') throw new Error('KEY_NOT_APPROVED');
  // Provider handles BASE64 as binary data; no reserialization or normalization.
  await provider.init();
  const result = await provider.sign(request.contentBase64, { ...options, payloadEncoding: 'BASE64' });
  if (result.engine !== provider.id || result.certInfo.fingerprintSha256.toLowerCase() !== key.thumbprint.toLowerCase()) {
    throw new Error('SIGNER_CERTIFICATE_MISMATCH');
  }
  return { request, result };
}

/** Separate user action after authorization. Uses the payment's current revision. */
export function submitPayment<T>(paymentId: string, expectedRevision: number, key: string): Promise<T> {
  return api.post(`/api/v1/payments/${resource(paymentId)}/submit`, { expectedRevision }, idempotency(key));
}

export interface PendingRequest { id: string; resourceType: string; resourceId: string; expiresAt: string; available: boolean; codeRequired: boolean }
export interface PendingSignatures { total: number; truncated: boolean; companies: { companyId: string; name: string; current: boolean; requests: PendingRequest[] }[] }
/** What waits for this person's signature in every company they belong to. */
export function pending(signal?: AbortSignal): Promise<PendingSignatures> { return api.get(`${root}/pending`, { signal }); }
export function createStandingOrderRequest(id: string, key: string): Promise<SigningRequest> {
  return api.post(`${root}/standing-orders/${resource(id)}/requests`, undefined, idempotency(key));
}
