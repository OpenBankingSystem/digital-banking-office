export type Language = 'en' | 'uk';

export interface PhoneContact {
  label: string;
  number: string;
}

export interface BankAccount {
  id: string;
  name: string;
  iban: string;
  balance: number;
  currency: 'UAH' | 'USD' | 'EUR' | 'GBP' | 'PLN';
  type: string;
  activeLimit: number;
  blockedAmount?: number;
  balanceBeginDay?: number;
  turnoverDebit?: number;
  turnoverCredit?: number;
  status?: 'ACTIVE' | 'BLOCKED' | 'CLOSED';
  lastSyncedAt?: string | null;
  mainAccount?: boolean;
  revision?: number;
  openedDate?: string | null;
  branchName?: string | null;
}

export interface LegalEntity {
  id: string;
  name: string;
  code: string; // EDRPOU code for Ukrainian corporate registry
  accounts: BankAccount[];
}

export type TransactionStatus = 
  | 'AwaitingSignature' 
  | 'Signed' 
  | 'SentToBank' 
  | 'Processed' 
  | 'Rejected';

export type TransactionType = 'Replenishment' | 'Debit';

export interface Transaction {
  id: string;
  accountId: string;
  accountName: string;
  iban: string;
  date: string;
  counterParty: string;
  counterPartyIban: string;
  purpose: string;
  amount: number;
  currency: 'UAH' | 'USD' | 'EUR' | 'GBP' | 'PLN';
  status: TransactionStatus;
  type: TransactionType;
}

export interface CurrencyRate {
  id: string;
  base: string; // e.g. USD
  target: string; // e.g. UAH
  buy: number;
  sell: number;
  isCustom?: boolean;
}

export interface NotificationItem {
  id: string;
  titleEn: string;
  titleUk: string;
  time: string;
  read: boolean;
  type: 'alert' | 'info' | 'success';
}
