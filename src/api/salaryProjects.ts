// Salary projects (/v1/salary-projects).

import { api } from './client';

export interface SalaryProjectResponse {
  id: string;
  name: string;
  fundingIban: string | null;
  currency: string | null;
  status: string;
  createdAt: string;
}

export function listProjects(): Promise<SalaryProjectResponse[]> {
  return api.get<SalaryProjectResponse[]>('/v1/salary-projects');
}
