// Corporate client self-service: my companies, representatives, employees, and the
// in-company access rules (rights + limits). Only the owner/director or a holder of
// MANAGE_ACCESS may grant/revoke — enforced server-side; canManage() drives the UI.

import { api, ApiError } from './client';

export interface CorporateAddress {
  countryCode: string;
  region: string | null;
  city: string | null;
  fullAddress: string | null;
  postalCode: string | null;
  street: string | null;
  building: string | null;
}

/** Metadata from Corporate; image bytes are available on the protected /logo resource. */
export interface CorporateLogoResponse {
  mediaType: string;
  size: number;
  digest: string;
}

/** OBS client-channel projection. Corporate context is resolved by the backend. */
export interface CurrentCorporateResponse {
  summary: {
    kind: string;
    legalName: string;
    shortName: string | null;
    state: string;
    resident: boolean;
    description: string | null;
    logo: CorporateLogoResponse | null;
  };
  contacts: {
    email: string | null;
    phone: string | null;
    website: string | null;
    legalAddress: CorporateAddress | null;
    postalAddress: CorporateAddress | null;
  };
  registration: {
    identifier: { countryCode: string; scheme: string; value: string };
    registration: { number: string | null; date: string | null; place: string | null } | null;
    taxation: { taxId: string | null; registrationNumber: string | null; registrationDate: string | null } | null;
  };
  economicActivities: {
    primaryActivity: { code: string; name: string } | null;
    additionalActivities: { code: string; name: string }[];
  };
}

export async function getCurrent(signal?: AbortSignal): Promise<CurrentCorporateResponse> {
  const company = await api.get<CurrentCorporateResponse>('/api/web/v1/corporate/current', { signal });
  if (!company?.summary || !company.contacts || !company.registration?.identifier || !company.economicActivities) {
    throw new ApiError(502, 'INVALID_CORPORATE_RESPONSE');
  }
  return company;
}

/** Uses the selected corporate bearer, including the client's normal refresh handling. */
export async function getCurrentLogo(signal?: AbortSignal): Promise<Blob> {
  const response = await api.get<Response>('/api/web/v1/corporate/current/logo', { signal, raw: true });
  const image = await response.blob();
  signal?.throwIfAborted();
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || image.size === 0 || image.size > 512 * 1024) {
    throw new ApiError(502, 'INVALID_CORPORATE_LOGO_RESPONSE');
  }
  return image;
}

export type AccountPermission =
  | 'VIEW' | 'VIEW_HISTORY' | 'EXPORT_STATEMENT'
  | 'INITIATE_PAYMENT' | 'SIGN_PAYMENT' | 'APPROVE_PAYMENT'
  | 'MANAGE_CARDS' | 'MANAGE_DEPOSITS' | 'MANAGE_LOANS' | 'MANAGE_SALARY_PROJECTS'
  | 'MANAGE_ACCESS';

export type RepresentativeRole =
  | 'SOLE_OWNER' | 'DIRECTOR' | 'FOUNDER' | 'SIGNATORY' | 'BENEFICIARY' | 'ACCOUNTANT';

export interface CorpClientResponse {
  id: string;
  bankClientId: string;
  displayName: string;
  legal: { legalName?: string; edrpouCode?: string; taxId?: string } | null;
  status: string;
}

export interface RepresentativeResponse {
  id: string;
  corpClientId: string;
  customerSysUserId: string;
  role: RepresentativeRole;
  singleSignatureLimit: number | null;
  active: boolean;
}

export interface PaymentLimits {
  singleAny?: number | null;
  singleDomestic?: number | null;
  singleSwift?: number | null;
  dailyAny?: number | null;
  monthlyAny?: number | null;
  approvalThreshold?: number | null;
  [k: string]: number | null | undefined;
}

export interface AccountAccessRuleResponse {
  id: string;
  corpClientId: string;
  customerSysUserId: string;
  accountId: string;
  permissions: AccountPermission[];
  limits: PaymentLimits | null;
  grantedAt: string;
  revokedAt: string | null;
}

export interface EmployeeResponse {
  id: string;
  corpClientId: string;
  customerSysUserId: string;
  positionTitle: string | null;
  status: string;
}

interface Page<T> { content: T[]; totalElements: number }

export function listMine(): Promise<CorpClientResponse[]> {
  return api.get<CorpClientResponse[]>('/v1/corp-clients/mine');
}

export function listRepresentatives(corpClientId: string): Promise<RepresentativeResponse[]> {
  return api.get<RepresentativeResponse[]>(`/v1/corp-clients/${corpClientId}/representatives`);
}

export async function listEmployees(corpClientId: string): Promise<EmployeeResponse[]> {
  const page = await api.get<Page<EmployeeResponse>>(`/v1/corp-clients/${corpClientId}/employees`, {
    query: { size: 100 },
  });
  return page.content ?? [];
}

export function listAccessRules(corpClientId: string): Promise<AccountAccessRuleResponse[]> {
  return api.get<AccountAccessRuleResponse[]>(`/v1/corp-clients/${corpClientId}/access-rules`);
}

export async function canManage(corpClientId: string): Promise<boolean> {
  const res = await api.get<{ canManage: boolean }>(`/v1/corp-clients/${corpClientId}/access-rules/can-manage`);
  return !!res.canManage;
}

export interface GrantAccessBody {
  customerSysUserId: string;
  accountId: string;
  permissions: AccountPermission[];
  limits?: PaymentLimits | null;
}

export function grantAccess(corpClientId: string, body: GrantAccessBody): Promise<AccountAccessRuleResponse> {
  return api.post<AccountAccessRuleResponse>(`/v1/corp-clients/${corpClientId}/access-rules`, body);
}

export function revokeAccess(corpClientId: string, ruleId: string): Promise<AccountAccessRuleResponse> {
  return api.post<AccountAccessRuleResponse>(`/v1/corp-clients/${corpClientId}/access-rules/${ruleId}/revoke`);
}
