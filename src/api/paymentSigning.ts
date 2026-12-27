// HTTP lifecycle supported by OBS. Authorization is performed by the signing
// workload via gRPC; there are no publish/sign/approve HTTP endpoints.
import { api } from './client';
import { assertPaymentSnapshot, PaymentMutationOptions, PaymentSnapshot, PaymentValidation, paymentMutationHeaders } from './payments';

const path = (id: string, operation: string): string => '/api/v1/payments/' + encodeURIComponent(id) + '/' + operation;
export function validate(id: string, expectedRevision: number, signal?: AbortSignal): Promise<PaymentValidation> {
  return api.post<PaymentValidation>(path(id, 'validate'), { expectedRevision }, { signal });
}
async function transition(id: string, operation: string, expectedRevision: number, options: PaymentMutationOptions): Promise<PaymentSnapshot> {
  const result = await api.post<PaymentSnapshot>(path(id, operation), { expectedRevision }, {
    headers: paymentMutationHeaders(options), signal: options.signal,
  });
  assertPaymentSnapshot(result);
  return result;
}
export const markReady = (id: string, revision: number, options: PaymentMutationOptions = {}) => transition(id, 'ready', revision, options);
export const submit = (id: string, revision: number, options: PaymentMutationOptions = {}) => transition(id, 'submit', revision, options);
export const cancel = (id: string, revision: number, options: PaymentMutationOptions = {}) => transition(id, 'cancel', revision, options);
export const retry = (id: string, revision: number, options: PaymentMutationOptions = {}) => transition(id, 'retry', revision, options);
