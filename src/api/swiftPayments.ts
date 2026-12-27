import { createPayment, PaymentData, PaymentMutationOptions, PaymentParty, PaymentSnapshot, SwiftDetails } from './payments';

export type ChargeBearer = SwiftDetails['chargeBearer'];
export interface CreateSwiftPaymentBody extends PaymentData {
  type: 'SWIFT'; sourceAccountId: string; beneficiary: PaymentParty; amountMinor: number;
  currency: string; documentNumber: string; documentDate: string; valueDate: string;
  purpose: string; swift: SwiftDetails;
}
export function createSwift(body: CreateSwiftPaymentBody, options: PaymentMutationOptions = {}): Promise<PaymentSnapshot> {
  return createPayment(body, options);
}
