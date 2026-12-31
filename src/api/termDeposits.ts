import { api } from './client';
import type { Signing } from './acquiring';

const root = '/api/v1/deposits';
const id = encodeURIComponent;
const keyed = (key: string) => ({ headers: { 'Idempotency-Key': key } });

export interface Conditions { payout: 'MONTHLY' | 'AT_MATURITY' | 'CAPITALIZED'; replenishable: boolean; minReplenishmentMinor: number; withdrawable: boolean; minBalanceMinor: number; earlyClosure: boolean; earlyRate?: number | null; renewable: boolean }
export interface Product { code: string; version: number; name: string; description?: string | null; currency: string; minAmountMinor: number; maxAmountMinor?: number | null; minTermDays: number; maxTermDays: number; rates: { minTermDays: number; minAmountMinor: number; annualRate: number }[]; conditions: Conditions }
export interface Forecast { from: string; to: string; annualRate: number; principalMinor: number; interestMinor: number; periods: { from: string; to: string; baseMinor: number; interestMinor: number }[] }
export interface Deposit {
  id: string; state: 'ACTIVE' | 'MATURED' | 'CLOSED'; agreementNumber: string; productName: string; currency: string; annualRate: number; conditions: Conditions; principalMinor: number; accruedInterestMinor: number; paidInterestMinor: number;
  valueDate: string; maturityDate: string; closedOn?: string | null; autoRenewal: boolean; returnIban?: string | null;
}
export type Kind = 'OPEN' | 'REPLENISH' | 'WITHDRAW' | 'CLOSE' | 'RENEWAL';
export interface Terms { kind: Kind; documentNumber: string; documentDate: string; depositId?: string; productCode?: string; productVersion?: number; termDays?: number; amountMinor?: number; fundingAccountId?: string; returnAccountId?: string; interestAccountId?: string; autoRenewal?: boolean }
export type InstructionState = 'DRAFT' | 'READY' | 'AUTHORIZED' | 'QUEUED' | 'SENDING' | 'OUTCOME_UNKNOWN' | 'IN_BANK' | 'EXECUTED' | 'REJECTED' | 'FAILED' | 'CANCELLED';
export interface Instruction { id: string; state: InstructionState; revision: number; terms: Terms; agreed?: { productName?: string | null; currency: string; annualRate?: number | null; agreementNumber?: string | null }; forecast?: Forecast; signing?: Signing; failureCode?: string; retryable: boolean; createdAt: string }

export const products = (signal?: AbortSignal) => api.get<Product[]>(`${root}/products`, { signal });
export const forecast = (code: string, amountMinor: number, termDays: number, signal?: AbortSignal) => api.get<Forecast>(`${root}/products/${id(code)}/forecast`, { query: { amountMinor, termDays }, signal });
export const deposits = async (signal?: AbortSignal) => (await api.get<{ deposits: Deposit[] }>(root, { query: { size: 100 }, signal })).deposits;
export const deposit = (depositId: string, signal?: AbortSignal) => api.get<Deposit>(`${root}/${id(depositId)}`, { signal });
export const instructionsOf = (depositId: string, signal?: AbortSignal) => api.get<Instruction[]>(`${root}/${id(depositId)}/instructions`, { signal });
export const instructions = async (signal?: AbortSignal) => (await api.get<{ instructions: Instruction[] }>(`${root}/instructions`, { query: { size: 50 }, signal })).instructions;
export const instruction = (instructionId: string, signal?: AbortSignal) => api.get<Instruction>(`${root}/instructions/${id(instructionId)}`, { signal });
export const create = (terms: Terms, key: string) => api.post<Instruction>(`${root}/instructions`, terms, keyed(key));
export const step = (value: Instruction, name: 'ready' | 'signing' | 'authorize' | 'submit' | 'retry' | 'cancel', key: string) => api.post<Instruction>(`${root}/instructions/${id(value.id)}/${name}`, { expectedRevision: value.revision }, keyed(key));
