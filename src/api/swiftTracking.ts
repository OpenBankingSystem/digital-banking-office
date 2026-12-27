// Route of a SWIFT payment as reported by the banks that handled it.
import { api, ApiError } from './client';

const STATUSES = ['SENT', 'ACSP', 'PDNG', 'ACCC', 'RJCT', 'RETN'] as const;
export type SwiftTrackingStatus = typeof STATUSES[number];
export interface SwiftTrackingEvent {
  id: string; status: SwiftTrackingStatus; reasonCode: string | null; agentBic: string; nextAgentBic: string | null;
  amountMinor: number | null; currency: string | null; feeMinor: number | null; feeCurrency: string | null; reportedAt: string;
}
export interface SwiftTracking {
  paymentId: string; uetr: string | null; status: SwiftTrackingStatus | null;
  /** Newest first. */
  events: SwiftTrackingEvent[];
}
const money = (minor: number | null, currency: string | null) => minor == null && currency == null
  || Number.isSafeInteger(minor) && typeof currency === 'string' && /^[A-Z]{3}$/.test(currency);

export async function getSwiftTracking(paymentId: string, signal?: AbortSignal): Promise<SwiftTracking> {
  const value = await api.get<SwiftTracking>(`/api/v1/payments/${encodeURIComponent(paymentId)}/swift-tracking`, { signal });
  signal?.throwIfAborted();
  if (!value || value.paymentId !== paymentId || !Array.isArray(value.events)
      || value.events.some(event => !event || typeof event.id !== 'string' || !STATUSES.includes(event.status)
        || typeof event.agentBic !== 'string' || typeof event.reportedAt !== 'string'
        || !money(event.amountMinor, event.currency) || !money(event.feeMinor, event.feeCurrency)))
    throw new ApiError(502, 'INVALID_SWIFT_TRACKING');
  return value;
}

/** Fees deducted along the route, kept apart per currency and summed without rounding. */
export function swiftFeeTotals(events: SwiftTrackingEvent[]): { currency: string; minor: string }[] {
  const totals = new Map<string, bigint>();
  for (const event of events) if (event.feeMinor != null && event.feeCurrency)
    totals.set(event.feeCurrency, (totals.get(event.feeCurrency) ?? 0n) + BigInt(event.feeMinor));
  return [...totals].map(([currency, minor]) => ({ currency, minor: minor.toString() }));
}
