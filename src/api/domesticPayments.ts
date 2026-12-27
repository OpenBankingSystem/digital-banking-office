import { api } from './client';
import { assertPaymentSnapshot, DomesticDetails, PaymentMutationOptions, PaymentParty, PaymentSnapshot, PaymentTax, paymentMutationHeaders } from './payments';

export interface CreateDomesticPaymentBody {
  category: DomesticDetails['category']; sourceAccountId: string; destinationAccountId?: string;
  beneficiary?: PaymentParty;
  // UAH form accepts decimal hryvnias; all stored/read amounts are minor units.
  amount: string; currency: 'UAH'; currencyCode: '980'; documentNumber: string;
  documentDate: string; valueDate: string; purpose: string;
  transferPriority: DomesticDetails['transferPriority']; vatIncluded: boolean;
  vatRatePercent?: number; taxes: PaymentTax[];
}
export async function createDomestic(body: CreateDomesticPaymentBody, options: PaymentMutationOptions = {}): Promise<PaymentSnapshot> {
  const result = await api.post<PaymentSnapshot>('/api/v1/payments/uah', body, {
    headers: paymentMutationHeaders(options), signal: options.signal,
  });
  assertPaymentSnapshot(result);
  return result;
}
