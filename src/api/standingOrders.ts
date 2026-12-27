import { api } from './client';
import type { PaymentData, PaymentState } from './payments';

const root = '/api/v1/payments/standing-orders';
const id = encodeURIComponent;
export type State = 'DRAFT' | 'READY' | 'AUTHORIZED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
export interface Schedule { cadence: 'WEEKLY' | 'MONTHLY'; interval: number; startDate: string; endDate: string; nonWorkingDay: 'NEXT' | 'PREVIOUS' | 'SAME' }
export interface StandingOrder { id: string; name: string; data: { payment: PaymentData; schedule: Schedule }; state: State; revision: number; totalPayments: number; totalAmountMinor: string; nextDate?: string | null; pauseReason?: string | null }
export interface Run { number: number; nominalDate: string; paymentId?: string | null; paymentState?: PaymentState | null; failureCode?: string | null; waitingFor?: string | null }
export const list = async (signal?: AbortSignal) => (await api.get<{ items: StandingOrder[] }>(root, { query: { size: 100 }, signal })).items;
export const get = (orderId: string, signal?: AbortSignal) => api.get<StandingOrder>(`${root}/${id(orderId)}`, { signal });
export const runs = (orderId: string, signal?: AbortSignal) => api.get<Run[]>(`${root}/${id(orderId)}/payments`, { signal });
export const create = (name: string, data: StandingOrder['data'], key: string) => api.post<StandingOrder>(root, { name, data }, { headers: { 'Idempotency-Key': key } });
export const step = (order: StandingOrder, name: 'ready' | 'activate' | 'pause' | 'cancel') => api.post<StandingOrder>(`${root}/${id(order.id)}/${name}`, { expectedRevision: order.revision });
