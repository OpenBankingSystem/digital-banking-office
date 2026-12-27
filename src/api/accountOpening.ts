import { apiUrl } from './config';

/** Applicant sessions are deliberately independent of the corporate Auth session. */
export class AccountOpeningError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message); this.name = 'AccountOpeningError';
  }
}
export interface OpeningConsent { personalData: boolean; bankSecrecy: boolean; terms: boolean; version: string }
export interface OpeningSelection { tariff: string; currencies: string[]; consents: OpeningConsent }
export interface OpeningOwner { fullName: string; taxId: string; country: string; ownershipPercent: number; pep: boolean }
export interface OpeningQuestionnaire {
  company: { name: string; email: string; phone: string; registeredAddress: string; actualAddress: string; website: string };
  director: { fullName: string; taxId: string; dateOfBirth: string; citizenship: string; position: string; pep: boolean };
  founders: OpeningOwner[];
  beneficiaries: OpeningOwner[];
  activity: { kveds: string[]; description: string; countries: string[] };
  finances: { annualRevenue: string; monthlyTurnover: string; sourceOfFunds: string; purposeOfAccount: string };
  taxResidencyCountries: string[];
}
export interface OpeningExternalSession { status: string; redirectUrl?: string; expiresAt?: string; reference?: string }
export interface OpeningDocument { id: string; name: string; contentType: string; size: number; source: string; sha256: string }
export interface OpeningAccount { id: string; iban: string; currency: string }
export interface OpeningApplication {
  id: string; revision: number; state: string; phone: string; edrpou: string;
  selection?: OpeningSelection | null; questionnaire?: OpeningQuestionnaire | null;
  identity?: OpeningExternalSession | null; signing?: OpeningExternalSession | null;
  documents: OpeningDocument[]; accounts: OpeningAccount[];
  failureCode?: string | null; corporateId?: string | null; activeOperation?: string | null; updatedAt: string;
}
export interface OpeningCatalog {
  tariffs: Array<{ id: string; name: string }>;
  currencies: string[];
  integrationConfigured: boolean;
  consentVersion: string; requiredDocumentTypes: string[];
  maximumDocumentBytes: number; otpMaximumAttempts: number; otpLifetimeSeconds: number;
}
export interface OpeningSession { token: string | null; expiresAt: string; application: OpeningApplication }
const BASE = '/api/public/v1/account-opening';

async function request<T>(path: string, options: { method?: string; body?: unknown; token?: string; signal?: AbortSignal; binary?: boolean; idempotencyKey?: string } = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (method !== 'GET') headers['Idempotency-Key'] = options.idempotencyKey!;
  const timeout = AbortSignal.timeout(30000);
  const response = await fetch(apiUrl(BASE + path), {
    method, headers, credentials: 'omit', cache: 'no-store',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) {
    let value: { code?: string; message?: string } = {};
    try { value = await response.json(); } catch { /* Do not expose an upstream HTML response. */ }
    throw new AccountOpeningError(response.status, value.code ?? 'REQUEST_FAILED', value.message ?? 'Account opening request failed');
  }
  return (options.binary ? await response.blob() : await response.json()) as T;
}

export function getOpeningCatalog(signal?: AbortSignal): Promise<OpeningCatalog> {
  return request('/catalog', { signal });
}
type PendingMutation = { body: string; key: string };
async function keyedMutation<T>(pending: Map<string, PendingMutation>, path: string, body: unknown, options: { method?: string; token?: string; signal?: AbortSignal } = {}): Promise<T> {
  const serializedBody = JSON.stringify(body);
  let attempt = pending.get(path);
  if (!attempt || attempt.body !== serializedBody) {
    attempt = { body: serializedBody, key: crypto.randomUUID() }; pending.set(path, attempt);
  }
  const key = attempt.key;
  const clear = () => { if (pending.get(path)?.key === key) pending.delete(path); };
  try {
    const result = await request<T>(path, { ...options, method: options.method ?? 'POST', body, idempotencyKey: key });
    clear(); return result;
  } catch (cause) {
    // Unknown outcomes retain their key. A retry can recover the committed result without
    // issuing another OTP, identity request, signing request or bank submission.
    if (cause instanceof AccountOpeningError && cause.status < 500 && cause.status !== 408) clear();
    throw cause;
  }
}
const sessionAttempts = new Map<string, PendingMutation>();
export function clearOpeningSessionAttempts(): void { sessionAttempts.clear(); }
export function startOpeningSession(phone: string, edrpou: string, signal?: AbortSignal): Promise<OpeningSession> {
  return keyedMutation(sessionAttempts, '/sessions', { phone, edrpou }, { signal });
}
/** This closure owns only an applicant bearer. It never reads or writes browser storage. */
export function createAccountOpeningClient(token: string) {
  const pending = new Map<string, PendingMutation>();
  const read = <T>(path: string, signal?: AbortSignal, binary = false) => request<T>(path, { token, signal, binary });
  const mutate = (path: string, body: unknown, signal?: AbortSignal, method = 'POST') => keyedMutation<OpeningApplication>(pending, path, body, { method, token, signal });
  return {
    get: (signal?: AbortSignal) => read<OpeningApplication>('/application', signal),
    verify: (revision: number, code: string, signal?: AbortSignal) => keyedMutation<OpeningSession>(pending, '/sessions/verify', { revision, code }, { token, signal }),
    selection: (revision: number, selection: OpeningSelection, signal?: AbortSignal) => mutate('/application/selection', { revision, ...selection }, signal, 'PUT'),
    questionnaire: (revision: number, questionnaire: OpeningQuestionnaire, signal?: AbortSignal) => mutate('/application/questionnaire', { revision, questionnaire }, signal, 'PUT'),
    identity: (revision: number, signal?: AbortSignal) => mutate('/application/identity', { revision }, signal),
    pollIdentity: (revision: number, signal?: AbortSignal) => mutate('/application/identity/poll', { revision }, signal),
    generateDocuments: (revision: number, signal?: AbortSignal) => mutate('/application/documents/generate', { revision }, signal),
    upload: (revision: number, name: string, contentType: string, contentBase64: string, signal?: AbortSignal) => mutate('/application/documents', { revision, name, contentType, contentBase64 }, signal),
    removeDocument: (revision: number, id: string, signal?: AbortSignal) => mutate(`/application/documents/${encodeURIComponent(id)}`, { revision }, signal, 'DELETE'),
    document: (id: string, signal?: AbortSignal) => read<Blob>(`/application/documents/${encodeURIComponent(id)}`, signal, true),
    signing: (revision: number, signal?: AbortSignal) => mutate('/application/signing', { revision }, signal),
    pollSigning: (revision: number, signal?: AbortSignal) => mutate('/application/signing/poll', { revision }, signal),
    submit: (revision: number, signal?: AbortSignal) => mutate('/application/submit', { revision }, signal),
    status: (revision: number, signal?: AbortSignal) => mutate('/application/status', { revision }, signal),
  };
}
export type AccountOpeningClient = ReturnType<typeof createAccountOpeningClient>;

export function emptyOpeningQuestionnaire(phone = ''): OpeningQuestionnaire {
  return {
    company: { name: '', email: '', phone, registeredAddress: '', actualAddress: '', website: '' },
    director: { fullName: '', taxId: '', dateOfBirth: '', citizenship: 'UA', position: 'Директор', pep: false },
    founders: [{ fullName: '', taxId: '', country: 'UA', ownershipPercent: 100, pep: false }],
    beneficiaries: [{ fullName: '', taxId: '', country: 'UA', ownershipPercent: 100, pep: false }],
    activity: { kveds: [], description: '', countries: ['UA'] },
    finances: { annualRevenue: '', monthlyTurnover: '', sourceOfFunds: '', purposeOfAccount: '' },
    taxResidencyCountries: ['UA'],
  };
}
/** Only server-issued HTTPS / Diia links can leave the wizard. */
export function openingExternalLink(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['https:', 'diia:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
