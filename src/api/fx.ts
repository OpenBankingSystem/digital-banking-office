// FX rate endpoints (/v1/fx).

import { api } from './client';

export interface FxQuoteResponse {
  baseCurrency: string;
  quoteCurrency: string;
  midRate: number;
  buyRate: number;
  sellRate: number;
  quoteDate: string;
  feed: string;
}

export interface ConversionPreviewResponse {
  from: string;
  to: string;
  amount: number;
  result: number;
  date: string;
}

export function listRates(date?: string): Promise<FxQuoteResponse[]> {
  return api.get<FxQuoteResponse[]>('/v1/fx/rates', { query: { date } });
}

export function convert(from: string, to: string, amount: number): Promise<ConversionPreviewResponse> {
  return api.get<ConversionPreviewResponse>('/v1/fx/convert', { query: { from, to, amount } });
}
