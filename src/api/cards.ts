// Cards — company cards list + salary assignment (/v1/cards).

import { api } from './client';

export interface SalaryAssignmentResponse {
  enabled: boolean;
  programId: string | null;
  productCode: string | null;
}

export interface CardResponse {
  id: string;
  bankCardId: string;
  cardAccountId: string;
  panMask: string | null;
  panLast4: string | null;
  ownerName: string | null;
  sysUserId: string | null;
  brand: string;
  kind: string;
  status: string;
  salary: SalaryAssignmentResponse | null;
}

/** Cards of the caller's corporate client (employees' cards at THIS bank). */
export function listCompanyCards(): Promise<CardResponse[]> {
  return api.get<CardResponse[]>('/v1/cards/company');
}

export function assignSalary(cardId: string, programId: string, productCode: string): Promise<CardResponse> {
  return api.put<CardResponse>(`/v1/cards/${cardId}/salary`, { programId, productCode });
}

export function unassignSalary(cardId: string): Promise<CardResponse> {
  return api.delete<CardResponse>(`/v1/cards/${cardId}/salary`);
}
