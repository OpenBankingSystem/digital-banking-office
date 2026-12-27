// Payment templates (/v1/templates/payments) — saved payment-form presets per user.

import { api } from './client';

export type PaymentTemplateKind = 'DOMESTIC' | 'SWIFT' | 'INTERNAL';

export interface PaymentTemplateResponse {
  id: string;
  name: string;
  description: string | null;
  kind: PaymentTemplateKind;
  payerAccountId: string | null;
  amount: number | null;
  currency: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface Page<T> {
  content: T[];
  totalElements: number;
}

export async function listTemplates(search?: string): Promise<PaymentTemplateResponse[]> {
  const page = await api.get<Page<PaymentTemplateResponse>>('/v1/templates/payments', {
    query: { search, size: 100 },
  });
  return page.content ?? [];
}

export interface SaveTemplateBody {
  name: string;
  description?: string;
  kind: PaymentTemplateKind;
  payerAccountId?: string | null;
  amount?: number | null;
  currency?: string | null;
  payload?: Record<string, unknown>;
}

export function createTemplate(body: SaveTemplateBody): Promise<PaymentTemplateResponse> {
  return api.post<PaymentTemplateResponse>('/v1/templates/payments', body);
}

export function deleteTemplate(id: string): Promise<void> {
  return api.delete<void>(`/v1/templates/payments/${id}`);
}
