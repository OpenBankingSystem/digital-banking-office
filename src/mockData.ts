import { LegalEntity, Transaction, CurrencyRate, NotificationItem, BankAccount } from './types';

// Let's create realistic businesses
export const mockLegalEntities: LegalEntity[] = [
  {
    id: 'ent-1',
    name: 'Tech Solutions LLC / ТОВ "Тех-Солюшнс"',
    code: '38291048',
    accounts: [
      {
        id: 'acc-101',
        name: 'Main Settlement Account UAH',
        iban: 'UA8230000100000000001234567',
        balance: 14250900.50,
        currency: 'UAH',
        type: 'Settlement Account',
        activeLimit: 1500000.00,
      },
      {
        id: 'acc-102',
        name: 'Treasury Working Capital USD',
        iban: 'UA6130000100000000007654321',
        balance: 240500.00,
        currency: 'USD',
        type: 'Foreign Currency Account',
        activeLimit: 50000.00,
      },
      {
        id: 'acc-103',
        name: 'EU Export Escrow EUR',
        iban: 'UA2330000100000000009876543',
        balance: 85200.75,
        currency: 'EUR',
        type: 'Escrow Account',
        activeLimit: 100000.00,
      }
    ]
  },
  {
    id: 'ent-2',
    name: 'AgroTrade Group PJSC / ПрАТ "АгроТрейд Груп"',
    code: '19482055',
    accounts: [
      {
        id: 'acc-201',
        name: 'Agro Central Settlement UAH',
        iban: 'UA5430000200000000005511223',
        balance: 48150400.00,
        currency: 'UAH',
        type: 'Corporate Account',
        activeLimit: 5000000.00,
      },
      {
        id: 'acc-202',
        name: 'Grain Export Margin EUR',
        iban: 'UA9130000200000000003344556',
        balance: 412000.00,
        currency: 'EUR',
        type: 'Special Purpose Account',
        activeLimit: 250000.00,
      }
    ]
  },
  {
    id: 'ent-3',
    name: 'AquaHoldings Ltd. / ТОВ "АкваХолдинг"',
    code: '41029481',
    accounts: [
      {
        id: 'acc-301',
        name: 'Operating Expense Ledger UAH',
        iban: 'UA1030000300000000009988776',
        balance: 3210000.25,
        currency: 'UAH',
        type: 'Operating Account',
        activeLimit: 800000.00,
      },
      {
        id: 'acc-302',
        name: 'Import Logistics Margin PLN',
        iban: 'UA4930000300000000006655443',
        balance: 910000.00,
        currency: 'PLN',
        type: 'Customs Margin Account',
        activeLimit: 300000.00,
      }
    ]
  }
];

// Let's create an individual profile client to switch to
export const mockIndividualAccount: BankAccount[] = [
  {
    id: 'acc-ind-1',
    name: 'Standard Card UAH (Картка для виплат)',
    iban: 'UA4432200011111111000222333',
    balance: 45200.80,
    currency: 'UAH',
    type: 'Debit Card Profile',
    activeLimit: 100000.00,
  },
  {
    id: 'acc-ind-2',
    name: 'Savings Portfolio USD (Скарбничка)',
    iban: 'UA8832200011111111000444555',
    balance: 3400.00,
    currency: 'USD',
    type: 'Savings Deposit',
    activeLimit: 10000.00,
  }
];

export const initialCurrencyRates: CurrencyRate[] = [
  { id: 'rate-1', base: 'USD', target: 'UAH', buy: 40.25, sell: 40.85, isCustom: false },
  { id: 'rate-2', base: 'EUR', target: 'UAH', buy: 43.15, sell: 43.95, isCustom: false },
  { id: 'rate-3', base: 'GBP', target: 'UAH', buy: 50.80, sell: 51.90, isCustom: false },
];

export const mockTransactions: Transaction[] = [
  {
    id: 'tx-001',
    accountId: 'acc-101',
    accountName: 'Main Settlement Account UAH',
    iban: 'UA8230000100000000001234567',
    date: '2026-06-15 11:20',
    counterParty: 'KyivEnergo PJSC / ПАТ "Київенерго"',
    counterPartyIban: 'UA3330000100000000009988771',
    purpose: 'Commercial energy service fees for Head Office block (June 2026) // Оплата за електроенергію відповідно до договору №491-A',
    amount: -85400.00,
    currency: 'UAH',
    status: 'Processed',
    type: 'Debit'
  },
  {
    id: 'tx-002',
    accountId: 'acc-101',
    accountName: 'Main Settlement Account UAH',
    iban: 'UA8230000100000000001234567',
    date: '2026-06-15 09:45',
    counterParty: 'State Tax Service / Державна податкова служба',
    counterPartyIban: 'UA1122200000000000000999999',
    purpose: 'VAT (ПДВ) Corporate tax submission for Q2 filings',
    amount: -320000.00,
    currency: 'UAH',
    status: 'SentToBank',
    type: 'Debit'
  },
  {
    id: 'tx-003',
    accountId: 'acc-101',
    accountName: 'Main Settlement Account UAH',
    iban: 'UA8230000100000000001234567',
    date: '2026-06-14 17:15',
    counterParty: 'SoftStream Partners LLC / ТОВ "СофтСтрім"',
    counterPartyIban: 'UA0930000100000000004455663',
    purpose: 'Advanced CRM module system engineering & consultancy // Консалтингові послуги з розгортання ПЗ',
    amount: -125000.00,
    currency: 'UAH',
    status: 'AwaitingSignature',
    type: 'Debit'
  },
  {
    id: 'tx-004',
    accountId: 'acc-101',
    accountName: 'Main Settlement Account UAH',
    iban: 'UA8230000100000000001234567',
    date: '2026-06-14 14:00',
    counterParty: 'UkrAgroChem Corp',
    counterPartyIban: 'UA1129300002123456700012345',
    purpose: 'Supply payment receipt for grain elevators margin',
    amount: 1450000.00,
    currency: 'UAH',
    status: 'Processed',
    type: 'Replenishment'
  },
  {
    id: 'tx-005',
    accountId: 'acc-102',
    accountName: 'Treasury Working Capital USD',
    iban: 'UA6130000100000000007654321',
    date: '2026-06-14 11:30',
    counterParty: 'Global Logistics Solutions Inc',
    counterPartyIban: 'CH8900100200030004000',
    purpose: 'Inter-carrier logistic fees for batch container forwarding',
    amount: -25000.00,
    currency: 'USD',
    status: 'Processed',
    type: 'Debit'
  },
  {
    id: 'tx-006',
    accountId: 'acc-102',
    accountName: 'Treasury Working Capital USD',
    iban: 'UA6130000100000000007654321',
    date: '2026-06-13 15:40',
    counterParty: 'Alpha Digital Europe LLC',
    counterPartyIban: 'DE4455006600770088000',
    purpose: 'Contract proceeds - License agreement settlement',
    amount: 120500.00,
    currency: 'USD',
    status: 'Processed',
    type: 'Replenishment'
  },
  {
    id: 'tx-007',
    accountId: 'acc-103',
    accountName: 'EU Export Escrow EUR',
    iban: 'UA2330000100000000009876543',
    date: '2026-06-13 13:00',
    counterParty: 'Rotterdam Grain Silos Ltd',
    counterPartyIban: 'NL12ABNA0000112233',
    purpose: 'Advanced handling escrows deposit // Гарантійний заставний платіж за елеватор',
    amount: -18000.00,
    currency: 'EUR',
    status: 'AwaitingSignature',
    type: 'Debit'
  },
  {
    id: 'tx-008',
    accountId: 'acc-201',
    accountName: 'Agro Central Settlement UAH',
    iban: 'UA5430000200000000005511223',
    date: '2026-06-15 10:10',
    counterParty: 'FuelSupply LLC / ТОВ "ПаливоСнаб"',
    counterPartyIban: 'UA3310000211112222333344445',
    purpose: 'Batch purchasing of heavy machinery diesel fuel (30,000 liters) // Оплата за дизельне паливо',
    amount: -1500000.00,
    currency: 'UAH',
    status: 'Processed',
    type: 'Debit'
  },
  {
    id: 'tx-009',
    accountId: 'acc-201',
    accountName: 'Agro Central Settlement UAH',
    iban: 'UA5430000200000000005511223',
    date: '2026-06-15 08:30',
    counterParty: 'NBU Treasury Dept / Міністерство Фінансів',
    counterPartyIban: 'UA0230000100998877661122334',
    purpose: 'UAH government war bond yield returns // Купонний дохід за військовими облігаціями',
    amount: 345000.00,
    currency: 'UAH',
    status: 'Processed',
    type: 'Replenishment'
  },
  {
    id: 'tx-010',
    accountId: 'acc-202',
    accountName: 'Grain Export Margin EUR',
    iban: 'UA9130000200000000003344556',
    date: '2026-06-14 16:30',
    counterParty: 'WestPort terminal GMBH',
    counterPartyIban: 'DE2912480009912189000',
    purpose: 'Wharfage customs loading clearing tariff',
    amount: -45000.00,
    currency: 'EUR',
    status: 'Signed',
    type: 'Debit'
  },
  {
    id: 'tx-011',
    accountId: 'acc-301',
    accountName: 'Operating Expense Ledger UAH',
    iban: 'UA1030000300000000009988776',
    date: '2026-06-15 12:00',
    counterParty: 'Kyiv Vodokanal Corp',
    counterPartyIban: 'UA293021921312389123',
    purpose: 'Utilities municipal water supply bill // Послуги водопостачання',
    amount: -12100.00,
    currency: 'UAH',
    status: 'AwaitingSignature',
    type: 'Debit'
  },
  {
    id: 'tx-012',
    accountId: 'acc-302',
    accountName: 'Import Logistics Margin PLN',
    iban: 'UA4930000300000000006655443',
    date: '2026-06-14 09:00',
    counterParty: 'Polish Cargo Express sp. z o.o.',
    counterPartyIban: 'PL19238912389123891',
    purpose: 'Freight forwarding tariff Warsaw - Lviv',
    amount: -35000.00,
    currency: 'PLN',
    status: 'Processed',
    type: 'Debit'
  },
  // Individual account transactions
  {
    id: 'tx-ind-001',
    accountId: 'acc-ind-1',
    accountName: 'Standard Card UAH',
    iban: 'UA4432200011111111000222333',
    date: '2026-06-15 11:30',
    counterParty: 'Silpo Supermarket / Сільпо',
    counterPartyIban: 'UA9932200000000000000123456',
    purpose: 'Grocery payment // Оплата за продукти',
    amount: -1250.00,
    currency: 'UAH',
    status: 'Processed',
    type: 'Debit'
  },
  {
    id: 'tx-ind-002',
    accountId: 'acc-ind-1',
    accountName: 'Standard Card UAH',
    iban: 'UA4432200011111111000222333',
    date: '2026-06-15 10:00',
    counterParty: 'Tech Solutions LLC / ПАТ Роботодавець',
    counterPartyIban: 'UA8230000100000000001234567',
    purpose: 'Salary payout June // Виплата заробітної плати за 1-шу половину червня',
    amount: 32400.00,
    currency: 'UAH',
    status: 'Processed',
    type: 'Replenishment'
  }
];

export const initialNotifications: NotificationItem[] = [
  {
    id: 'notif-1',
    titleEn: '1 new debit payment requires security corporate signature (KEP)',
    titleUk: '1 новий платіж потребує накладення кваліфікованого підпису (КЕП)',
    time: '5m ago',
    read: false,
    type: 'alert'
  },
  {
    id: 'notif-2',
    titleEn: 'Corporate profile tax records successfully filed to State Registry',
    titleUk: 'Звітність юридичної особи успішно зареєстрована в ДПС для ПДВ',
    time: '2h ago',
    read: false,
    type: 'success'
  },
  {
    id: 'notif-3',
    titleEn: 'Daily transaction limit for USD Treasury increased due to scheduled trade',
    titleUk: 'Добовий ліміт списання валюти USD збільшено відповідно до контракту',
    time: '1d ago',
    read: true,
    type: 'info'
  }
];

// Let's generate a history of balances over the last 14 days for statistics (recharts)
export const mockAnalyticsData = [
  { day: '02 Jun', inflows: 120000, outflows: 85000, balance: 14000000 },
  { day: '03 Jun', inflows: 145000, outflows: 110000, balance: 14035000 },
  { day: '04 Jun', inflows: 95000,  outflows: 154000, balance: 13976000 },
  { day: '05 Jun', inflows: 210000, outflows: 70000,  balance: 14116000 },
  { day: '06 Jun', inflows: 0,      outflows: 45000,  balance: 14071000 },
  { day: '07 Jun', inflows: 0,      outflows: 12000,  balance: 14059000 },
  { day: '08 Jun', inflows: 540000, outflows: 300000, balance: 14299000 },
  { day: '09 Jun', inflows: 110000, outflows: 180000, balance: 14229000 },
  { day: '10 Jun', inflows: 65000,  outflows: 120000, balance: 14174000 },
  { day: '11 Jun', inflows: 1450000,outflows: 450000, balance: 15174000 },
  { day: '12 Jun', inflows: 345000, outflows: 1500000,balance: 14019000 },
  { day: '13 Jun', inflows: 120500, outflows: 88000,  balance: 14051500 },
  { day: '14 Jun', inflows: 1450000,outflows: 383000, balance: 15118500 },
  { day: '15 Jun', inflows: 345000, outflows: 1918500,balance: 13545000 },
];
