// Provider-agnostic signing contract.
//
// Browser signing providers produce detached CMS and signer certificate metadata.
// Signature qualification and payment authorization are determined by the backend.

export type SignatureProviderId = 'IIT' | 'CIPHER';

/** How the user provided the key for a sign operation. */
export type SignMethod = 'FILE' | 'TOKEN' | 'CLOUD';

/** Cloud KSP slug (hardware-less remote key custody). */
export type CloudKsp = 'IIT' | 'DIIA' | 'PB';

/** Parsed X.509 certificate info surfaced to host code. */
export interface CertInfo {
  // SUBJECT
  subjectCN: string;
  subjectFullName: string;
  subjectOrg: string;
  subjectOrgUnit: string;
  subjectCountry: string;
  subjectState: string;
  subjectLocality: string;
  subjectAddress: string;
  subjectTitle: string;
  subjectPhone: string;
  subjectEDRPOU: string;
  subjectDRFO: string;
  subjectEMail: string;
  subjectDN: string;

  // ISSUER
  issuer: string;
  issuerCN: string;
  issuerOrg: string;
  issuerCountry: string;
  issuerLocality: string;
  issuerSerialNumber: string;

  // BASIC CERT
  serial: string;
  certBegin: string | null;
  certEnd: string | null;

  // FINGERPRINTS
  fingerprint: string;
  fingerprintSha1: string;
  fingerprintSha256: string;
  /** DER X.509 certificate, encoded as base64. */
  certificateBase64: string;
  /** Untrusted certificate hints; qualification requires independent server policy. */
  isQSCD?: boolean;
  certificatePolicies?: string;

  // TECH
  publicKeyType: string;
  publicKeyBits: number | null;
  keyUsage: string;
  extKeyUsages: string;
  crlUrl: string;
  ocspUrl: string;
  tspUrl: string;
}

/** Result of a successful sign — carries the engine so the backend knows how to verify. */
export interface SignResult {
  /** Base64-encoded CAdES (detached) signature. */
  signature: string;
  certInfo: CertInfo;
  /** Which engine produced the signature. */
  engine: SignatureProviderId;
  /** Best-effort: how the key was supplied. */
  method?: SignMethod;
  /** Cloud KSP slug when method === 'CLOUD'. */
  cloudKsp?: CloudKsp;
}

/** Inputs for a sign / read-certificate call. Engines use the subset they support. */
export interface SignOptions {
  method?: SignMethod;
  /** Encoding of the server-provided payload. BASE64 is decoded before signing. */
  payloadEncoding?: 'UTF-8' | 'BASE64';
  // FILE
  keyFile?: File;
  password?: string;
  // TOKEN (hardware) — ІІТ enumerates media as (typeIndex, deviceIndex)
  tokenKey?: string;
  tokenTypeIndex?: number;
  tokenDeviceIndex?: number;
  // CLOUD
  cloudKsp?: CloudKsp;
  cloudIdentifier?: string;
}

export interface ReadCertificateOptions extends SignOptions {}

/**
 * A pluggable signing engine. Implementations use ІІТ (euscp) or Cipher.
 */
export interface SignatureProvider {
  readonly id: SignatureProviderId;
  /** Human-readable name for the engine selector. */
  readonly displayName: string;

  /** True once the engine's library/assets are present and usable in this build. */
  isAvailable(): Promise<boolean>;

  /** Idempotent one-time engine init (load library, settings). */
  init(): Promise<void>;

  /** Sign a UTF-8 text payload, returning a detached CAdES signature + cert info. */
  sign(payload: string, options?: SignOptions): Promise<SignResult>;

  /** Read certificate info without producing a document signature. */
  readCertificate(options?: ReadCertificateOptions): Promise<CertInfo>;
}

/** Thrown when a provider is selected but its real implementation is not wired yet. */
export class SignatureUnavailableError extends Error {
  readonly providerId: SignatureProviderId;
  constructor(providerId: SignatureProviderId, message?: string) {
    super(message ?? `Signature provider "${providerId}" is not available yet.`);
    this.name = 'SignatureUnavailableError';
    this.providerId = providerId;
  }
}
