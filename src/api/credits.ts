// Credits (/v1/credits) and credit-product catalogue (/v1/credit-products).

import { api } from './client';

export interface CreditProductResponse {
  id: string;
  bankProductCode: string;
  name: string;
  description: string | null;
  creditType: string;
  currency: string;
  interestRate: number;
  repaymentType: string;
  minTermMonths: number | null;
  maxTermMonths: number | null;
  gracePeriodDays: number | null;
  minAmount: number | null;
  maxAmount: number | null;
  status: string;
}

export interface CreditBalance {
  principalAmount?: number;
  outstandingPrincipal?: number;
  accruedInterest?: number;
  overdueAmount?: number;
  totalRepaid?: number;
  availableLimit?: number;
}

export interface CreditTerms {
  interestRate?: number;
  termMonths?: number;
  gracePeriodDays?: number;
}

export interface CreditResponse {
  id: string;
  productName: string | null;
  productCode: string | null;
  creditType: string;
  currency: string;
  status: string;
  balance: CreditBalance | null;
  terms: CreditTerms | null;
  maturityDate: string | null;
  createdAt: string;
}

interface Page<T> {
  content: T[];
  totalElements: number;
}

export function listProducts(currency?: string): Promise<CreditProductResponse[]> {
  return api.get<CreditProductResponse[]>('/v1/credit-products', { query: { currency } });
}

export async function listCredits(): Promise<CreditResponse[]> {
  const page = await api.get<Page<CreditResponse>>('/v1/credits', { query: { size: 100 } });
  return page.content ?? [];
}

export interface ApplyCreditBody {
  productId: string;
  amount: number;
  termMonths: number;
  disbursementIban: string;
  repaymentIban?: string;
}

export function applyCredit(body: ApplyCreditBody): Promise<CreditResponse> {
  return api.post<CreditResponse>('/v1/credits', body);
}

export function submitCredit(id: string): Promise<CreditResponse> {
  return api.post<CreditResponse>(`/v1/credits/${id}/submit`);
}

export interface InstallmentResponse {
  id: string;
  installmentNumber: number;
  dueDate: string;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  outstandingAfter: number | null;
  principalPaid: number;
  interestPaid: number;
  status: 'SCHEDULED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | string;
}

export function creditSchedule(id: string): Promise<InstallmentResponse[]> {
  return api.get<InstallmentResponse[]>(`/v1/credits/${id}/schedule`);
}

/** Register a repayment. Note: typically a bank/back-office action — may be role-gated (403). */
export function registerRepayment(id: string, amount: number, paidOn?: string): Promise<CreditResponse> {
  return api.post<CreditResponse>(`/v1/credits/${id}/repayments`, { amount, paidOn });
}

export interface SignCertificate {
  subjectDn?: string;
  serial?: string;
  issuer?: string;
}

/** Store the client-side КЕП/УЕП signature (base64 CAdES) of the application. */
export function signCredit(id: string, signaturePayload: string, certificate: SignCertificate): Promise<CreditResponse> {
  return api.post<CreditResponse>(`/v1/credits/${id}/sign`, { signaturePayload, certificate });
}
