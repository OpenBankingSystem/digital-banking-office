import { api } from './client';

const root = '/api/v1/budgets';
const id = encodeURIComponent;
export type Flow = 'INCOME' | 'EXPENSE';
export interface Article { id: string; code: string; name: string; kind: Flow; archived: boolean; revision: number }
export interface Line { articleId?: string | null; code?: string | null; name?: string | null; kind: Flow; currency: string; plannedMinor?: number | null; actualMinor: number; pendingMinor: number; remainingMinor?: number | null; over: boolean }
export interface Report { month: string; lines: Line[]; factsFrom?: string | null; pendingComplete: boolean }
export interface PlanItem { articleId: string; currency: string; amountMinor: number }
export interface Plan { month: string; revision: number; items: PlanItem[] }
export interface Operation { id: string; accountId: string; kind: Flow; amountMinor: number; currency: string; bookingDate: string; counterpartyName?: string | null; purpose?: string | null; articleId?: string | null }

export const articles = (signal?: AbortSignal) => api.get<Article[]>(`${root}/articles`, { signal });
export const createArticle = (code: string, name: string, kind: Flow) => api.post<Article>(`${root}/articles`, { code, name, kind });
export const changeArticle = (value: Article, name: string, archived: boolean) => api.put<Article>(`${root}/articles/${id(value.id)}`, { expectedRevision: value.revision, name, archived });
export const report = (month: string, signal?: AbortSignal) => api.get<Report>(`${root}/report`, { query: { month }, signal });
export const companies = (month: string, signal?: AbortSignal) => api.get<{ month: string; totals: Line[]; companies: { companyId: string; name: string; report: Report }[] }>(`${root}/companies/report`, { query: { month }, signal });
export const plan = (month: string, signal?: AbortSignal) => api.get<Plan>(`${root}/plans/${id(month)}`, { signal });
export const replacePlan = (value: Plan, items: PlanItem[]) => api.put<Plan>(`${root}/plans/${id(value.month)}`, { expectedRevision: value.revision, items });
export const copyPlan = (month: string, from: string) => api.post<Plan>(`${root}/plans/${id(month)}/copy`, undefined, { query: { from } });
export const operations = (month: string, withoutArticle: boolean, pageToken?: string, signal?: AbortSignal) => api.get<{ operations: Operation[]; hiddenAccounts: number; next?: string | null }>(`${root}/operations`, { query: { month, withoutArticle, pageToken, size: 50 }, signal });
export const assign = (operationId: string, articleId: string | null) => articleId ? api.put<Operation>(`${root}/operations/${id(operationId)}/article`, { articleId }) : api.delete<Operation>(`${root}/operations/${id(operationId)}/article`);
