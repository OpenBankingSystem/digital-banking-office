// OBS Account service. Monetary fields are signed minor units, not decimal amounts.
import { api, ApiError } from './client';

export interface AccountDataResponse {
  clientId: string;
  providerCode: string;
  bankAccountId: string;
  companyName: string;
  accountName: string;
  bankClientId: string | null;
  accountNumber: string;
  balanceAccountCode: string | null;
  currencyCode: string;
  currencyNumericCode: number;
  status: 'ACTIVE' | 'BLOCKED' | 'CLOSED';
  accountTypeName: string | null;
  bankAccountType: string;
  branchName: string | null;
  balance: number;
  blockedAmount: number;
  overdraftLimit: number;
  balanceBeginDay: number;
  turnoverDebit: number;
  turnoverCredit: number;
  openedDate: string | null;
  dateLastMove: string | null;
  dateFirstMove: string | null;
  lastSyncedAt: string | null;
  mainAccount: boolean;
  closedDate: string | null;
  requisites?: AccountRequisitesResponse | null;
  overdraftAvailableBalance?: number | null;
  overdraftUsedAmount?: number | null;
}

export interface AccountResponse {
  id: string;
  data: AccountDataResponse;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccountPageResponse {
  accounts: AccountResponse[];
  nextPageToken: string | null;
}

/** Follow even an empty page: access policies may hide a whole candidate batch. */
export async function listAccounts(signal?: AbortSignal): Promise<AccountResponse[]> {
  const accounts = new Map<string, AccountResponse>();
  const seenCursors = new Set<string>();
  let pageToken = '';
  do {
    signal?.throwIfAborted();
    const page = await api.get<AccountPageResponse>('/api/v1/accounts', {
      query: { pageSize: 100, pageToken },
      signal,
    });
    signal?.throwIfAborted();
    if (!page || !Array.isArray(page.accounts)) {
      throw new ApiError(502, 'INVALID_ACCOUNT_RESPONSE');
    }
    for (const account of page.accounts) accounts.set(account.id, account);
    pageToken = page.nextPageToken || '';
    if (pageToken && seenCursors.has(pageToken)) {
      throw new ApiError(502, 'INVALID_ACCOUNT_PAGINATION');
    }
    if (pageToken) seenCursors.add(pageToken);
  } while (pageToken);
  return [...accounts.values()];
}

export function getAccount(id: string, signal?: AbortSignal): Promise<AccountResponse> {
  return api.get<AccountResponse>(`/api/v1/accounts/${encodeURIComponent(id)}`, { signal });
}

export interface AccountSummaryResponse {
  id: string;
  iban: string;
  name: string;
  currency: string;
  status: AccountDataResponse['status'];
  mainAccount: boolean;
  revision: number;
}

export interface AccountRequisitesResponse {
  accountId?: string;
  iban?: string;
  currencyCode?: string;
  recipientName: string;
  recipientTaxId: string | null;
  bankName: string | null;
  bankCode: string | null;
  bankSwift: string | null;
  branchName?: string | null;
}

export async function listAccountSummaries(signal?: AbortSignal): Promise<AccountSummaryResponse[]> {
  const accounts = new Map<string, AccountSummaryResponse>();
  const seenCursors = new Set<string>();
  let pageToken = '';
  do {
    signal?.throwIfAborted();
    const page = await api.get<{ accounts: AccountSummaryResponse[]; nextPageToken: string | null }>(
      '/api/v1/accounts/search', { query: { pageSize: 100, pageToken }, signal });
    signal?.throwIfAborted();
    if (!page || !Array.isArray(page.accounts)) throw new ApiError(502, 'INVALID_ACCOUNT_RESPONSE');
    for (const account of page.accounts) accounts.set(account.id, account);
    pageToken = page.nextPageToken || '';
    if (pageToken && seenCursors.has(pageToken)) throw new ApiError(502, 'INVALID_ACCOUNT_PAGINATION');
    if (pageToken) seenCursors.add(pageToken);
  } while (pageToken);
  return [...accounts.values()];
}

/** Overlay shared UI settings on bank snapshots; keep bank-supplied balances intact. */
export async function listAccountViews(signal?: AbortSignal): Promise<AccountResponse[]> {
  const [snapshots, summaries] = await Promise.all([listAccounts(signal), listAccountSummaries(signal)]);
  signal?.throwIfAborted();
  const settings = new Map(summaries.map(summary => [summary.id, summary]));
  return snapshots.filter(snapshot => settings.has(snapshot.id)).map(snapshot => {
    const summary = settings.get(snapshot.id)!;
    return { ...snapshot, revision: summary.revision, data: { ...snapshot.data,
      accountName: summary.name, mainAccount: summary.mainAccount } };
  });
}

export function renameAccount(id: string, displayName: string, expectedRevision?: number, signal?: AbortSignal): Promise<AccountSummaryResponse> {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
    return Promise.reject(new ApiError(400, 'ACCOUNT_REVISION_REQUIRED'));
  }
  return api.patch(`/api/v1/accounts/${encodeURIComponent(id)}/name`, { name: displayName, expectedRevision }, { signal });
}

export function setMainAccount(id: string, mainAccount: boolean, expectedRevision: number, signal?: AbortSignal): Promise<AccountSummaryResponse> {
  return api.patch(`/api/v1/accounts/${encodeURIComponent(id)}/main`, { mainAccount, expectedRevision }, { signal });
}

export function getAccountRequisites(id: string, signal?: AbortSignal): Promise<AccountRequisitesResponse> {
  return api.get(`/api/v1/accounts/${encodeURIComponent(id)}/requisites`, { signal });
}

export async function getAccountRequisitesQr(id: string, signal?: AbortSignal): Promise<Blob> {
  const response = await api.get<Response>(`/api/v1/accounts/${encodeURIComponent(id)}/requisites/qr`, { raw: true, signal });
  return response.blob();
}

export async function getAccountRequisitesText(id: string, signal?: AbortSignal): Promise<Blob> {
  const response = await api.get<Response>(`/api/v1/accounts/${encodeURIComponent(id)}/requisites/share`, { raw: true, signal });
  return response.blob();
}
