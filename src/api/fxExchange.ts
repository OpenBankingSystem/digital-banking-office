// FX exchange operations (/v1/payments/fx) — buy/sell/convert as PaymentKind.FX.

import { api } from './client';

export type FxDealType = 'BUY' | 'SELL' | 'CONVERT';
export type FxRateType = 'FIX' | 'MARKET';

export interface CreateFxExchangeBody {
  dealType: FxDealType;
  debitAccountId: string;
  debitAmount: number;
  debitCurrency: string;
  counterAccountId: string;
  counterCurrency: string;
  counterAmount?: number;
  rateType?: FxRateType;
  rateValue?: number;
  documentNo: string;
  documentDate: string; // YYYY-MM-DD
  purpose: string;
  balanceCheckExempt?: boolean;
}

export interface FxExchangeResponse {
  id: string;
  status: string;
  dealType: FxDealType;
  debitAccountIban: string;
  debitAmount: number;
  debitCurrency: string;
  counterAccountIban: string;
  counterCurrency: string;
  counterAmount: number | null;
  rateValue: number | null;
  documentNo: string;
  documentDate: string;
  purpose: string;
  signsRequired: number;
  signsCurrent: number;
}

interface Page<T> { content: T[]; totalElements: number }

export function createExchange(body: CreateFxExchangeBody): Promise<FxExchangeResponse> {
  return api.post<FxExchangeResponse>('/v1/payments/fx', body);
}

export async function listExchanges(status?: string): Promise<FxExchangeResponse[]> {
  const page = await api.get<Page<FxExchangeResponse>>('/v1/payments/fx', {
    query: { status, size: 100 },
  });
  return page.content ?? [];
}
