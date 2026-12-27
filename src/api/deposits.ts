// Deposits (/v1/deposits) and deposit-product catalogue (/v1/deposit-products).

import { api } from './client';

export interface DepositProductResponse {
  id: string;
  bankProductCode: string;
  name: string;
  description: string | null;
  currency: string;
  termDays: number;
  interestRate: number;
  interestPayout: string;
  minAmount: number | null;
  maxAmount: number | null;
  replenishable: boolean;
  withdrawable: boolean;
  earlyWithdrawalAllowed: boolean;
  status: string;
}

export interface DepositBalance {
  initialAmount?: number;
  currentBalance?: number;
  accruedInterest?: number;
  blockedAmount?: number;
}

export interface DepositTerm {
  termDays?: number;
  valueDate?: string;
  expectedCloseDate?: string;
}

export interface DepositConditions {
  interestRate?: number;
  replenishable?: boolean;
  withdrawable?: boolean;
  earlyWithdrawalAllowed?: boolean;
}

export interface DepositResponse {
  id: string;
  productName: string | null;
  productCode: string | null;
  currency: string;
  status: string;
  balance: DepositBalance | null;
  term: DepositTerm | null;
  conditions: DepositConditions | null;
  createdAt: string;
}

interface Page<T> {
  content: T[];
  totalElements: number;
}

export function listProducts(currency?: string): Promise<DepositProductResponse[]> {
  return api.get<DepositProductResponse[]>('/v1/deposit-products', { query: { currency } });
}

export async function listDeposits(): Promise<DepositResponse[]> {
  const page = await api.get<Page<DepositResponse>>('/v1/deposits', { query: { size: 100 } });
  return page.content ?? [];
}

export interface OpenDepositBody {
  productId: string;
  amount: number;
  principalIban: string;
  interestIban?: string;
  returnIban?: string;
}

export function openDeposit(body: OpenDepositBody): Promise<DepositResponse> {
  return api.post<DepositResponse>('/v1/deposits', body);
}

export function submitDeposit(id: string): Promise<DepositResponse> {
  return api.post<DepositResponse>(`/v1/deposits/${id}/submit`);
}

export interface AccrualScheduleResponse {
  number: number;
  periodFrom: string;
  periodTo: string;
  accruedInterest: number;
}

export function depositSchedule(id: string): Promise<AccrualScheduleResponse[]> {
  return api.get<AccrualScheduleResponse[]>(`/v1/deposits/${id}/schedule`);
}

export interface SignCertificate {
  subjectDn?: string;
  serial?: string;
  issuer?: string;
}

/** Store the client-side КЕП/УЕП signature (base64 CAdES) of the application. */
export function signDeposit(id: string, signaturePayload: string, certificate: SignCertificate): Promise<DepositResponse> {
  return api.post<DepositResponse>(`/v1/deposits/${id}/sign`, { signaturePayload, certificate });
}
