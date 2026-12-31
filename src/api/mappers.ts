// Adapters mapping backend DTOs onto the frontend view-model types so the existing
// UI components keep working unchanged.

import {
  BankAccount,
  CurrencyRate,
  LegalEntity,
  NotificationItem,
  Transaction,
  TransactionStatus,
} from '../types';
import { AccountResponse } from './accounts';
import { FxQuoteResponse } from './fx';
import { NotificationView } from './notifications';
import { PaymentStatus, PaymentSummaryResponse } from './payments';

type UiCurrency = BankAccount['currency'];
// Preserve the server's ISO currency rather than silently relabeling it as UAH.
function asCurrency(code: string | null | undefined): UiCurrency {
  const value = (code || 'UAH').toUpperCase();
  return (({ '980': 'UAH', '840': 'USD', '978': 'EUR', '826': 'GBP', '985': 'PLN',
    '392': 'JPY', '414': 'KWD' } as Record<string, string>)[value] || value) as UiCurrency;
}

export function minorUnitsToAmount(amount: number, currencyCode: string): number {
  if (!Number.isSafeInteger(amount)) throw new Error('UNSAFE_ACCOUNT_AMOUNT');
  const digits = new Intl.NumberFormat('en', {
    style: 'currency', currency: currencyCode,
  }).resolvedOptions().maximumFractionDigits;
  return amount / (10 ** digits);
}

export function toBankAccount(a: AccountResponse): BankAccount {
  const d = a.data;
  const amount = (value: number) => minorUnitsToAmount(value, d.currencyCode);
  return {
    id: a.id,
    name: d.accountName,
    iban: d.accountNumber,
    balance: amount(d.balance),
    currency: asCurrency(d.currencyCode),
    type: d.accountTypeName || d.bankAccountType,
    activeLimit: amount(d.overdraftLimit),
    blockedAmount: amount(d.blockedAmount),
    balanceBeginDay: amount(d.balanceBeginDay),
    turnoverDebit: amount(d.turnoverDebit),
    turnoverCredit: amount(d.turnoverCredit),
    status: d.status,
    lastSyncedAt: d.lastSyncedAt,
    mainAccount: d.mainAccount,
    revision: a.revision,
    openedDate: d.openedDate,
    branchName: d.branchName,
  };
}

/** Account grouping uses the canonical client UUID, not the provider's bank client ID. */
export function groupAccountsIntoEntities(accounts: AccountResponse[]): LegalEntity[] {
  const byClient = new Map<string, LegalEntity>();
  for (const a of accounts) {
    const clientId = a.data.clientId;
    let entity = byClient.get(clientId);
    if (!entity) {
      entity = { id: clientId, name: a.data.companyName, code: '', accounts: [] };
      byClient.set(clientId, entity);
    }
    entity.accounts.push(toBankAccount(a));
  }
  return [...byClient.values()];
}

export function toCurrencyRate(q: FxQuoteResponse): CurrencyRate {
  return {
    id: `${q.baseCurrency}-${q.quoteCurrency}-${q.quoteDate}`,
    base: q.baseCurrency,
    target: q.quoteCurrency,
    buy: Number(q.buyRate ?? q.midRate ?? 0),
    sell: Number(q.sellRate ?? q.midRate ?? 0),
    isCustom: false,
  };
}

const STATUS_MAP: Record<PaymentStatus, TransactionStatus> = {
  DRAFT: 'AwaitingSignature',
  READY: 'AwaitingSignature',
  AUTHORIZED: 'Signed',
  UNDER_REVIEW: 'SentToBank',
  QUEUED: 'SentToBank',
  SENDING: 'SentToBank',
  IN_BANK: 'SentToBank',
  OUTCOME_UNKNOWN: 'SentToBank',
  EXECUTED: 'Processed',
  FAILED: 'Rejected',
  REJECTED: 'Rejected',
  CANCELLED: 'Rejected',
};

export function toTransaction(p: PaymentSummaryResponse, accounts: BankAccount[] = []): Transaction {
  // Registry rows are outgoing payment documents → represent as debits.
  const d = p.data;
  const currency = asCurrency(d.currency);
  const magnitude = Math.abs(minorUnitsToAmount(d.amountMinor ?? 0, currency));
  const account = accounts.find(item => item.id === d.sourceAccountId);
  const date = (d.documentDate || p.createdAt || '').replace('T', ' ').slice(0, 16);
  return {
    id: p.id,
    accountId: d.sourceAccountId || '',
    accountName: account?.name || '',
    iban: account?.iban || '',
    date,
    counterParty: d.beneficiary?.name || d.documentNumber || '—',
    counterPartyIban: d.beneficiary?.account || '',
    purpose: d.purpose || '',
    amount: -magnitude,
    currency,
    status: STATUS_MAP[p.state] ?? 'AwaitingSignature',
    type: 'Debit',
  };
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diffMs = Date.now() - then;
  const min = Math.round(diffMs / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

function notificationType(n: NotificationView): NotificationItem['type'] {
  const p = (n.priority || '').toUpperCase();
  if (p === 'HIGH' || p === 'CRITICAL' || p === 'URGENT') return 'alert';
  const cat = (n.category || '').toUpperCase();
  if (cat.includes('SUCCESS') || cat.includes('PAYMENT')) return 'success';
  return 'info';
}

export function toNotificationItem(n: NotificationView): NotificationItem {
  const title = n.title || n.text || '';
  return {
    id: n.id,
    titleEn: title,
    titleUk: title,
    time: relativeTime(n.createdAt),
    read: !!n.readAt || (n.status || '').toUpperCase() === 'READ',
    type: notificationType(n),
  };
}
