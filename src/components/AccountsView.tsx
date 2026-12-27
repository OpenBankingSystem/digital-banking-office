import React, { useState, useMemo, useEffect } from 'react';
import { 
  CreditCard, Search, Lock, Clipboard, Check, Database, 
  Send, Download, CheckSquare, Terminal, Cpu, RefreshCw, 
  PlusCircle, Clock, Trash2, ArrowRight, Info
} from 'lucide-react';
import { BankAccount, Transaction } from '../types';
import { PagePanel } from './PagePanel';
import { usePageBack } from '../navigation';

export interface CorrespondentBank {
  name: string;
  swift: string;
  nostroAccount: string;
  countryCode: string;
}

export interface CompleteAccountDetails {
  iban: string;
  bic: string;
  recipientName: string;
  bankName: string;
  currency: 'UAH' | 'USD' | 'EUR' | 'GBP' | 'PLN';
  correspondentBank: CorrespondentBank | null;
  dateOpened: string;
  internalAccountNumber: string;
  currentBalance: number;
  activeLimit: number;
  type: string;
}

export interface SimulatedPayment {
  id: string;
  kind: 'DOMESTIC' | 'SWIFT' | 'SEPA';
  status: 'DRAFT' | 'EDIT' | 'PUBLISHED' | 'ON_SIGN' | 'SIGNED' | 'SCHEDULED' | 'SENT_TO_BANK' | 'IN_BANK' | 'COMPLETED' | 'CANCELLED';
  payerAccountId: string;
  payerAccountIban: string;
  counterpartyName: string;
  counterpartyAccount: string;
  amount: number;
  currency: 'UAH' | 'USD' | 'EUR' | 'GBP' | 'PLN';
  documentNo: string;
  documentDate: string;
  purpose: string;
  signsRequired: number;
  signsCurrent: number;
  createdAt: string;
  updatedAt: string;
  valueDate: string;
  mfaRequired: boolean;
  ordered: boolean;
  signersMet: string[];
}

export interface HttpLogEntry {
  id: string;
  timestamp: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  requestBody: any;
  responseStatus: number;
  responseBody: any;
}

interface AccountsViewProps {
  currentLanguage: 'en' | 'uk';
  userRole: 'legal' | 'individual';
  currentAccountsList: BankAccount[];
  activeCompanyName: string;
  transactionsState: Transaction[];
  onExecutePayment: (
    iban: string,
    amount: number,
    counterParty: string,
    counterPartyIban: string,
    purpose: string,
    currency: 'UAH' | 'USD' | 'EUR' | 'GBP' | 'PLN'
  ) => boolean;
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

// Fixed representators of approvals
const CORP_REPRESENTATIVES = [
  { id: 'rep-ceo-001', name: 'Oleksandr Kovalenko (CEO / Director)', role: 'First Signature Required' },
  { id: 'rep-cfo-002', name: 'Tetiana Moroz (Chief Accountant)', role: 'Second Signature Required' }
];

const INDIVIDUAL_REPRESENTATIVES = [
  { id: 'rep-ind-001', name: 'Mariia Shevchenko (Owner)', role: 'Sole Signature Required' }
];

export const AccountsView: React.FC<AccountsViewProps> = ({
  currentLanguage,
  userRole,
  currentAccountsList,
  activeCompanyName,
  transactionsState,
  onExecutePayment,
  addNotification
}) => {
  const [selectedIban, setSelectedIban] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | 'UAH' | 'USD' | 'EUR' | 'PLN'>('ALL');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<'spec' | 'payment-flow' | 'statement' | 'json'>('spec');

  // Multi-step Payment Simulator States (Persisted in LocalStorage for durability)
  const [payments, setPayments] = useState<SimulatedPayment[]>(() => {
    const saved = localStorage.getItem('sim_payments');
    if (saved) return JSON.parse(saved);
    return [
      {
        id: "p0000000-aaaa-4000-8000-000000000001",
        kind: "DOMESTIC",
        status: "ON_SIGN",
        payerAccountId: "acc-101",
        payerAccountIban: "UA213223130000026007233566001",
        counterpartyName: "LLC 'Counterparty'",
        counterpartyAccount: "UA803223130000026005000000123",
        amount: 15000.50,
        currency: "UAH",
        documentNo: "123",
        documentDate: "2026-06-21",
        purpose: "Payment under Contract No. 77...",
        signsRequired: 2,
        signsCurrent: 1,
        createdAt: "2026-06-21T10:00:00Z",
        updatedAt: "2026-06-21T10:05:00Z",
        valueDate: "2026-06-21",
        mfaRequired: true,
        ordered: true,
        signersMet: ["rep-ceo-001"]
      }
    ];
  });

  const [httpLogs, setHttpLogs] = useState<HttpLogEntry[]>(() => {
    const saved = localStorage.getItem('sim_http_logs');
    if (saved) return JSON.parse(saved);
    return [
      {
        id: 'l-0',
        timestamp: '10:05:00',
        method: 'GET',
        url: '/v1/payments?page=0&size=25&sort=createdAt,desc',
        requestBody: null,
        responseStatus: 200,
        responseBody: { info: "API Sandbox initialized." }
      }
    ];
  });

  // Persistent storage helper
  useEffect(() => {
    localStorage.setItem('sim_payments', JSON.stringify(payments));
  }, [payments]);

  useEffect(() => {
    localStorage.setItem('sim_http_logs', JSON.stringify(httpLogs));
  }, [httpLogs]);

  // Active terminal selection dropdown
  const [terminalView, setTerminalView] = useState<'traffic' | 'schema' | 'spec'>('traffic');

  // Draft Creation Form States
  const [payeeName, setPayeeName] = useState('Contractor Ukraine LLC');
  const [payeeIban, setPayeeIban] = useState('UA803223130000026005000000123');
  const [payeeCode, setPayeeCode] = useState('39184213');
  const [payeeBic, setPayeeBic] = useState('PBANUA2X');
  const [payeeBank, setPayeeBank] = useState('PrivatBank JSC');
  const [payAmount, setPayAmount] = useState('15000.50');
  const [payDocNo, setPayDocNo] = useState('245');
  const [payPurpose, setPayPurpose] = useState('Payment/Settlement for dev services contract #15');

  // Active signing sandbox state variables
  const [activePaymentId, setActivePaymentId] = useState<string | null>("p0000000-aaaa-4000-8000-000000000001");
  const [generatedChallenge, setGeneratedChallenge] = useState<{ challengeId: string; otp: string } | null>(null);
  const [mfaProofInput, setMfaProofInput] = useState('');
  const [selectedRepId, setSelectedRepId] = useState('');
  const [scheduleTimeInput, setScheduleTimeInput] = useState('2026-06-22T08:00:00Z');

  // General accounts dictionary mapping
  const enrichedDetailsMap = useMemo<Record<string, Partial<CompleteAccountDetails>>>(() => {
    return {
      'acc-101': { bic: 'PBANUA2X', recipientName: 'Export-Import LLC', bankName: 'Kyiv — Khreshchatyk', correspondentBank: null, dateOpened: '2023-01-15' },
      'acc-102': { 
        bic: 'PBANUA2X', recipientName: 'Export-Import LLC', bankName: 'Chase Kiev Representative Office', 
        correspondentBank: { name: 'JPMorgan Chase Bank, N.A., New York', swift: 'CHASUS33', nostroAccount: '001-1-000080', countryCode: 'US' },
        dateOpened: '2023-05-10' 
      },
      'acc-103': { 
        bic: 'PBANUA2X', recipientName: 'Export-Import LLC', bankName: 'Deutsche Bank Representative Kyiv', 
        correspondentBank: { name: 'Deutsche Bank AG, Frankfurt', swift: 'DEUTDEDD', nostroAccount: '994-3-812040', countryCode: 'DE' },
        dateOpened: '2024-02-18' 
      },
      'acc-201': { bic: 'PBANUA2X', recipientName: 'AgroTrade Group PJSC', bankName: 'Kyiv — Pechersk', correspondentBank: null, dateOpened: '2022-11-04' },
      'acc-202': { 
        bic: 'PBANUA2X', recipientName: 'AgroTrade Group PJSC', bankName: 'Kyiv International Hub bank', 
        correspondentBank: { name: 'Societe Generale S.A., Paris', swift: 'SOGEFR2P', nostroAccount: '302-8-192038', countryCode: 'FR' },
        dateOpened: '2023-08-22' 
      },
      'acc-ind-1': { bic: 'PBANUA2X', recipientName: 'Mariia Shevchenko (Individual)', bankName: 'PrivatBank Kyiv Central', correspondentBank: null, dateOpened: '2025-01-20' },
      'acc-ind-2': { 
        bic: 'PBANUA2X', recipientName: 'Mariia Shevchenko (Individual)', bankName: 'JPMorgan Kyiv Representative', 
        correspondentBank: { name: 'JPMorgan Chase, NY', swift: 'CHASUS33', nostroAccount: '001-1-000080', countryCode: 'US' },
        dateOpened: '2025-03-14' 
      }
    };
  }, []);

  const getAccountCompleteDetails = (account: BankAccount): CompleteAccountDetails => {
    const extra = enrichedDetailsMap[account.id] || {
      bic: 'PBANUA2X',
      recipientName: activeCompanyName,
      bankName: account.currency === 'UAH' ? 'Kyiv Settlements Hub' : 'International Operations Kiev Office',
      correspondentBank: null,
      dateOpened: '2024-01-01'
    };
    return {
      iban: account.iban,
      bic: extra.bic || 'PBANUA2X',
      recipientName: extra.recipientName || activeCompanyName,
      bankName: extra.bankName || '...',
      currency: account.currency,
      correspondentBank: extra.correspondentBank || null,
      dateOpened: extra.dateOpened || '2024-01-01',
      internalAccountNumber: account.id,
      currentBalance: account.balance,
      activeLimit: account.activeLimit,
      type: account.type
    };
  };

  const accountsData = useMemo(() => {
    return currentAccountsList.map(getAccountCompleteDetails);
  }, [currentAccountsList, enrichedDetailsMap]);

  const filteredAccounts = useMemo(() => {
    return accountsData.filter(acc => {
      const matchSearch = acc.iban.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          acc.recipientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          acc.bankName.toLowerCase().includes(searchQuery.toLowerCase());
      const matchCurrency = currencyFilter === 'ALL' ? true : acc.currency === currencyFilter;
      return matchSearch && matchCurrency;
    });
  }, [accountsData, searchQuery, currencyFilter]);

  const activeDetails = useMemo(() => {
    if (!selectedIban) return null;
    return accountsData.find(a => a.iban === selectedIban) || null;
  }, [accountsData, selectedIban]);

  // Log dynamic HTTP details helper
  const addHttpLog = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, reqBody: any, status: number, respBody: any) => {
    const freshLog: HttpLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toTimeString().substring(0, 8),
      method,
      url,
      requestBody: reqBody,
      responseStatus: status,
      responseBody: respBody
    };
    setHttpLogs(prev => [freshLog, ...prev.slice(0, 49)]);
  };

  // Open the account detail page
  const openAccountDetails = (iban: string) => {
    setSelectedIban(iban);
    setActiveDetailTab('spec');
    setGeneratedChallenge(null);
    setMfaProofInput('');
    const matchedAcc = accountsData.find(a => a.iban === iban);
    if (matchedAcc) {
      // Find or bind active payment for this account
      const relativeTx = payments.find(p => p.payerAccountId === matchedAcc.internalAccountNumber);
      if (relativeTx) {
        setActivePaymentId(relativeTx.id);
      } else {
        setActivePaymentId(null);
      }
    }
  };

  // Trigger copies with visual notifications
  const triggerCopy = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 1500);
    addNotification(`Copied: ${text.slice(0, 24)}...`, `Елемент успішно скопійовано: ${text.slice(0, 24)}...`, 'success');
  };

  const translateKey = (en: string, uk: string) => currentLanguage === 'en' ? en : uk;

  // Active targeted payment object
  const activeSimPayment = useMemo(() => {
    return payments.find(p => p.id === activePaymentId) || null;
  }, [payments, activePaymentId]);

  // ==================== STEP 1: CREATE DRAFT (POST /v1/payments/domestic) ====================
  const handleCreateDomesticDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetails) return;

    const amountNum = parseFloat(payAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      alert(translateKey('Invalid transaction amount', 'Вказано недійсну суму переказу'));
      return;
    }

    const payload = {
      payerAccountId: activeDetails.internalAccountNumber,
      payee: {
        account: payeeIban.toUpperCase().trim(),
        name: payeeName,
        idCode: payeeCode,
        bankBic: payeeBic,
        bankName: payeeBank,
        type: "LEGAL_ENTITY"
      },
      amount: amountNum,
      currency: activeDetails.currency,
      documentNo: payDocNo,
      documentDate: new Date().toISOString().substring(0, 10),
      purpose: payPurpose,
      valueDate: new Date().toISOString().substring(0, 10),
      taxInfo: []
    };

    const newPaymentId = `p0000000-user-${Date.now().toString().slice(-8)}`;
    const signsReq = userRole === 'legal' ? 2 : 1;

    const newDraft: SimulatedPayment = {
      id: newPaymentId,
      kind: 'DOMESTIC',
      status: 'DRAFT',
      payerAccountId: activeDetails.internalAccountNumber,
      payerAccountIban: activeDetails.iban,
      counterpartyName: payeeName,
      counterpartyAccount: payeeIban.toUpperCase().trim(),
      amount: amountNum,
      currency: activeDetails.currency as any,
      documentNo: payDocNo,
      documentDate: payload.documentDate,
      purpose: payPurpose,
      signsRequired: signsReq,
      signsCurrent: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      valueDate: payload.valueDate,
      mfaRequired: true,
      ordered: true,
      signersMet: []
    };

    setPayments(prev => [newDraft, ...prev]);
    setActivePaymentId(newPaymentId);

    addHttpLog('POST', '/v1/payments/domestic', payload, 200, {
      ...newDraft,
      "notice": "Draft creation successful. Proceed to step 2 (/v1/payments/{PID}/publish)"
    });

    addNotification(
      `Created Payment Draft: ${amountNum.toLocaleString()} ${activeDetails.currency}`,
      `Створено чернетку платежу: ${amountNum.toLocaleString()} ${activeDetails.currency}`,
      'info'
    );
  };

  // ==================== STEP 2: PUBLISH & SUBMIT FOR SIGNING ====================
  const handlePublishPayment = () => {
    if (!activeSimPayment) return;
    const pid = activeSimPayment.id;
    
    // Publish: DRAFT -> PUBLISHED
    setPayments(prev => prev.map(p => {
      if (p.id === pid) {
        return { ...p, status: 'PUBLISHED', updatedAt: new Date().toISOString() };
      }
      return p;
    }));
    addHttpLog('POST', `/v1/payments/${pid}/publish`, null, 204, { status: "PUBLISHED" });
    addNotification('Executed POST /publish', 'Платіж опубліковано для узгодження', 'success');
  };

  const handleSubmitForSigning = () => {
    if (!activeSimPayment) return;
    const pid = activeSimPayment.id;

    // Submit: PUBLISHED -> ON_SIGN
    setPayments(prev => prev.map(p => {
      if (p.id === pid) {
        return { ...p, status: 'ON_SIGN', updatedAt: new Date().toISOString() };
      }
      return p;
    }));
    addHttpLog('POST', `/v1/payments/${pid}/submit-for-signing`, null, 204, { status: "ON_SIGN", policy: "Frozen KEP key signature policy active" });
    addNotification('Executed POST /submit-for-signing', 'Платіж скеровано на підпис клієнта (MFA OTP)', 'success');
  };

  // ==================== STEP 3: OTP CHALLENGE & SIGN ====================
  const handleRequestChallenge = () => {
    if (!activeSimPayment) return;
    const codeGen = Math.floor(100000 + Math.random() * 900000).toString();
    const challengeId = `ch00-${Math.random().toString(36).substring(2, 6)}-4000-8000-000000000001`;

    setGeneratedChallenge({ challengeId, otp: codeGen });

    addHttpLog('POST', `/v1/payments/${activeSimPayment.id}/sign/challenge`, null, 200, {
      challengeId,
      method: "SMS",
      ttlSeconds: 120,
      note: `DEVELOPER_BYPASS: OTP sent code is ${codeGen}`
    });

    addNotification(
      `MFA Challenge Active. Code is: ${codeGen}`,
      `Сгенеровано пароль для підпису КЕП: ${codeGen}`,
      'alert'
    );
  };

  const handlePostSignature = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSimPayment || !generatedChallenge) return;

    if (mfaProofInput !== generatedChallenge.otp) {
      alert(translateKey('Invalid MFA verification code supplied.', 'Неправильний код авторизації OTP КЕП'));
      return;
    }

    if (!selectedRepId) {
      alert(translateKey('Please pick a Representative signer keys id.', 'Будь ласка, оберіть представника підпису'));
      return;
    }

    const pid = activeSimPayment.id;
    let autoCompletedToBank = false;

    setPayments(prev => prev.map(p => {
      if (p.id === pid) {
        if (p.signersMet.includes(selectedRepId)) {
          alert(translateKey('This representative has already signed this payment document.', 'Цей підписант вже засвідчив цей платіж своїм ключем.'));
          return p;
        }

        const updatedSigners = [...p.signersMet, selectedRepId];
        const updatedCurrent = p.signsCurrent + 1;
        let nextStatus = p.status;

        if (updatedCurrent >= p.signsRequired) {
          nextStatus = 'SIGNED';
          autoCompletedToBank = true;
        }

        return {
          ...p,
          signersMet: updatedSigners,
          signsCurrent: updatedCurrent,
          status: nextStatus,
          updatedAt: new Date().toISOString()
        };
      }
      return p;
    }));

    addHttpLog('POST', `/v1/payments/${pid}/sign`, {
      representativeId: selectedRepId,
      signaturePayload: `base64-KEP-sign-proof-${Date.now()}`,
      mfaChallengeId: generatedChallenge.challengeId,
      mfaProof: mfaProofInput
    }, 204, { message: "Signature certified successfully." });

    setMfaProofInput('');
    setGeneratedChallenge(null);
    addNotification('Signature verified', 'Підпис КЕП успішно імпортовано', 'success');

    // If completely signed, simulate automatically moving SENT_TO_BANK -> IN_BANK -> COMPLETED after 4 seconds
    if (autoCompletedToBank) {
      setTimeout(() => {
        setPayments(prev => prev.map(pt => {
          if (pt.id === pid && pt.status === 'SIGNED') {
            // Subtract from balance
            if (activeDetails) {
              onExecutePayment(activeDetails.iban, pt.amount, pt.counterpartyName, pt.counterpartyAccount, pt.purpose, pt.currency);
            }
            return { ...pt, status: 'COMPLETED', updatedAt: new Date().toISOString() };
          }
          return pt;
        }));
        addHttpLog('GET', `/v1/payments/${pid}/status`, null, 200, { status: "COMPLETED", routing: "Clearance finished" });
        addNotification(
          `Payment cleared & executed completely: -${activeSimPayment.amount.toLocaleString()} ${activeSimPayment.currency}`,
          `Платіж повністю проведено банком: -${activeSimPayment.amount.toLocaleString()} ${activeSimPayment.currency}`,
          'success'
        );
      }, 3500);
    }
  };

  // ==================== STEP 4: SCHEDULE SUBMISSION ====================
  const handleScheduleSubmission = () => {
    if (!activeSimPayment || activeSimPayment.status !== 'SIGNED') return;
    const pid = activeSimPayment.id;

    setPayments(prev => prev.map(p => {
      if (p.id === pid) {
        return { ...p, status: 'SCHEDULED', updatedAt: new Date().toISOString() };
      }
      return p;
    }));

    addHttpLog('POST', `/v1/payments/${pid}/schedule`, { sendAt: scheduleTimeInput }, 204, { status: "SCHEDULED" });
    addNotification('Scheduled POST successful', 'Платіж заплановано у системі СЕП', 'success');
  };

  // ==================== SUPPORTING TRANSITIONS: TAKE-EDIT / RELEASE-EDIT / CANCEL / RETURN-DRAFT ====================
  const handleTakeForEdit = () => {
    if (!activeSimPayment) return;
    const pid = activeSimPayment.id;
    setPayments(prev => prev.map(p => {
      if (p.id === pid) return { ...p, status: 'EDIT', updatedAt: new Date().toISOString() };
      return p;
    }));
    addHttpLog('POST', `/v1/payments/${pid}/take-for-edit`, null, 204, { status: "EDIT" });
    addNotification('Moved to edit', 'Переведено у режим редагування', 'info');
  };

  const handleReleaseEdit = () => {
    if (!activeSimPayment) return;
    const pid = activeSimPayment.id;
    setPayments(prev => prev.map(p => {
      if (p.id === pid) return { ...p, status: 'DRAFT', updatedAt: new Date().toISOString() };
      return p;
    }));
    addHttpLog('POST', `/v1/payments/${pid}/release-edit`, null, 204, { status: "DRAFT" });
    addNotification('Released draft', 'Збережено зміни у чернетку', 'success');
  };

  const handleReturnToDraft = () => {
    if (!activeSimPayment) return;
    const pid = activeSimPayment.id;
    setPayments(prev => prev.map(p => {
      if (p.id === pid) {
        return { 
          ...p, 
          status: 'DRAFT', 
          signsCurrent: 0, 
          signersMet: [], 
          updatedAt: new Date().toISOString() 
        };
      }
      return p;
    }));
    addHttpLog('POST', `/v1/payments/${pid}/return-to-draft`, null, 204, { status: "DRAFT", actions: "Resetted all signatures" });
    addNotification('Resetted signatures', 'Підписи анульовано. Статус: Чернетка', 'info');
  };

  const handleCancelPayment = () => {
    if (!activeSimPayment) return;
    const pid = activeSimPayment.id;
    setPayments(prev => prev.map(p => {
      if (p.id === pid) return { ...p, status: 'CANCELLED', updatedAt: new Date().toISOString() };
      return p;
    }));
    addHttpLog('POST', `/v1/payments/domestic/${pid}/cancel`, null, 204, { status: "CANCELLED" });
    addNotification('Payment Cancelled', 'Платіж скасовано клієнтом', 'alert');
  };

  // CSV Statement Generator
  const activeStatementTransactions = useMemo(() => {
    if (!selectedIban) return [];
    return transactionsState.filter(tx => tx.iban === selectedIban);
  }, [transactionsState, selectedIban]);

  const generateAndDownloadCsv = () => {
    if (!activeDetails) return;
    const headers = 'Date,Counterparty,Counterparty IBAN,Description,Amount,Currency,Status,Type\n';
    const rows = activeStatementTransactions.map(tx => {
      return `"${tx.date}","${tx.counterParty.replace(/"/g, '""')}","${tx.counterPartyIban}","${tx.purpose.replace(/"/g, '""')}",${tx.amount},"${tx.currency}","${tx.status}","${tx.type}"`;
    }).join('\n');
    
    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(headers + rows);
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    link.setAttribute('download', `Statement_${activeDetails.iban}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addNotification(`Statement downloaded!`, `Виписку успішно вивантажено у форматі CSV!`, 'success');
  };

  // Filter payments specifically for active account to render relative list
  const relativeSimPayments = useMemo(() => {
    if (!activeDetails) return [];
    return payments.filter(p => p.payerAccountId === activeDetails.internalAccountNumber);
  }, [payments, activeDetails]);

  usePageBack(Boolean(selectedIban && activeDetails), () => setSelectedIban(null));

  if (selectedIban && activeDetails) {
    return (
      <PagePanel backLabel={translateKey('Back', 'Назад')} title={translateKey('Account details', 'Деталі рахунку')} onBack={() => setSelectedIban(null)}>
        <div className="w-full bg-white border border-slate-150 rounded-2xl overflow-hidden flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-slate-150">
          {/* LEFT SIDEBAR: BANK ACCOUNT CARD AND DETAILS (5/12 width) */}
          <div className="w-full md:w-4/12 p-6 bg-slate-50 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              {/* Account Entity Identity Card */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center space-x-2">
                  <div className="p-2 bg-slate-900 text-white rounded-xl">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-wider">REST Account Object</h3>
                    <p className="text-xs font-black text-slate-850 uppercase">{activeDetails.type}</p>
                  </div>
                </div>
                <span className="text-xs font-black bg-blue-600 text-white px-2.5 py-0.5 rounded-lg font-mono">
                  {activeDetails.currency}
                </span>
              </div>

              {/* Ledger Balance Information */}
              <div className="p-5 bg-slate-900 rounded-3xl text-white shadow-lg relative overflow-hidden">
                <div className="absolute right-2 bottom-1 opacity-5 font-black text-6xl select-none">{activeDetails.currency}</div>
                <span className="text-[9px] uppercase font-mono tracking-wider text-slate-450 text-slate-450 text-slate-450 block text-slate-400 font-bold">
                  {translateKey('CORE CLEARING BALANCE CAPACITY', 'ПОТОЧНИЙ БАЛАНС ЧИСТОЇ КАСИ')}
                </span>
                <div className="text-2xl font-black font-mono mt-1 text-slate-100">
                  {activeDetails.currentBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  <span className="text-xs text-slate-400 font-sans ml-1">{activeDetails.currency}</span>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-800 flex justify-between text-[10px] text-slate-405 text-slate-400 font-mono">
                  <span>Limit: {activeDetails.activeLimit.toLocaleString()} {activeDetails.currency}</span>
                  <span>No: {activeDetails.internalAccountNumber}</span>
                </div>
              </div>

              {/* Quick copy attributes */}
              <div className="space-y-2.5 text-xs font-sans">
                <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
                  <span className="text-[9px] font-black text-slate-400 uppercase block tracking-wider mb-0.5">recipientName (Owner)</span>
                  <div className="flex justify-between items-center">
                    <span className="font-extrabold text-slate-850 text-slate-800">{activeDetails.recipientName}</span>
                    <button onClick={() => triggerCopy(activeDetails.recipientName, 'recipient')} className="p-1 hover:bg-slate-100 text-slate-400 rounded cursor-pointer">
                      {copiedField === 'recipient' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Clipboard className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
                  <span className="text-[9px] font-black text-slate-400 uppercase block tracking-wider mb-0.5">iban</span>
                  <div className="flex justify-between items-center font-mono">
                    <span className="font-bold text-slate-800 break-all">{activeDetails.iban}</span>
                    <button onClick={() => triggerCopy(activeDetails.iban, 'iban')} className="p-1 hover:bg-slate-100 text-slate-400 rounded cursor-pointer shrink-0 ml-2">
                      {copiedField === 'iban' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Clipboard className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
                  <span className="text-[9px] font-black text-slate-400 uppercase block tracking-wider mb-0.5">bic (SWIFT-BIC)</span>
                  <div className="flex justify-between items-center font-mono">
                    <span className="font-bold text-slate-755 text-slate-800">{activeDetails.bic}</span>
                    <button onClick={() => triggerCopy(activeDetails.bic, 'bic')} className="p-1 hover:bg-slate-100 text-slate-400 rounded cursor-pointer">
                      {copiedField === 'bic' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Clipboard className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
                  <span className="text-[9px] font-black text-slate-400 uppercase block tracking-wider mb-0.5">bankName</span>
                  <span className="font-bold text-slate-800 text-xs block">{activeDetails.bankName}</span>
                </div>
              </div>
            </div>

          </div>

          {/* RIGHT SIDEBAR: REST SIMULATOR WORKSPACES & API TERMINALS (8/12 width) */}
          <div className="w-full md:w-8/12 p-6 flex flex-col justify-between min-w-0 bg-white">
            <div className="space-y-4">
              {/* Tab selector */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex space-x-1 p-1 bg-slate-100 rounded-xl text-[10px] font-black uppercase w-full sm:w-auto">
                  {[
                    { id: 'spec', label: translateKey('Settle Core Parameters', 'Реквізити') },
                    { id: 'statement', label: translateKey('Download Ledger Statement', 'Виписка') }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveDetailTab(tab.id as any)}
                      className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg text-center cursor-pointer transition-all ${
                        activeDetailTab === tab.id ? 'bg-white text-slate-900 shadow-2xs font-extrabold' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

              </div>

              {/* TAB RENDERING */}
              <div className="min-h-[420px] py-1">

                {/* ---- TAB 1: PROPERTIES SPEC ---- */}
                {activeDetailTab === 'spec' && (
                  <div className="space-y-4 font-sans text-xs">
                    <div className="p-4 bg-blue-50 text-blue-900 border border-blue-150 rounded-2xl flex items-start space-x-2.5">
                      <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                      <p className="leading-relaxed">
                        {translateKey(
                          'Corporate and personal accounts are certified directly under the central clearing networks. Global SWIFT correspondent pathways are active for other reserve currencies (USD, EUR, PLN, GBP).',
                          'Мультивалютні рахунки клієнта авторизовані у системі електронних платежів НБУ (СЕП) та забезпечені кореспондентськими банками-партнерами для іноземної валюти.'
                        )}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl border space-y-2 text-slate-700">
                      <span className="text-[9.5px] font-black text-slate-450 text-slate-500 flex items-center mb-1">
                        <Database className="w-4 h-4 text-slate-400 mr-1.5" />
                        SWIFT CORRESPONDENT NETWORKS
                      </span>

                      {activeDetails.correspondentBank === null ? (
                        <div className="p-3 bg-slate-50 text-slate-500 border border-dashed rounded-xl font-medium">
                          {translateKey(
                            'Local UAH currency clearing operations bypass SWIFT networks and clear directly with legal reserves.',
                            'Гривневі операції проходять безпосередньо через розрахункову палату НБУ без додаткових зборів SWIFT.'
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <span className="text-[9px] text-slate-400 font-extrabold uppercase block font-mono">Nostro Partner Bank</span>
                            <span className="font-extrabold text-slate-800">{activeDetails.correspondentBank.name}</span>
                          </div>
                          <div>
                            <span className="text-[9px] text-slate-400 font-extrabold uppercase block font-mono">Country Region</span>
                            <span className="font-bold text-slate-700">{activeDetails.correspondentBank.countryCode}</span>
                          </div>
                          <div>
                            <span className="text-[9px] text-slate-400 font-extrabold uppercase block font-mono">SWIFT-BIC</span>
                            <span className="font-mono font-extrabold text-slate-700 select-all">{activeDetails.correspondentBank.swift}</span>
                          </div>
                          <div>
                            <span className="text-[9px] text-slate-400 font-extrabold uppercase block font-mono">Nostro Account Number</span>
                            <span className="font-mono font-extrabold text-slate-700 select-all">{activeDetails.correspondentBank.nostroAccount}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-205">
                        <span className="text-[9px] text-slate-400 font-black uppercase font-mono block">DATE OPENED</span>
                        <span className="font-extrabold text-slate-808 text-slate-800 mt-1 block">{activeDetails.dateOpened}</span>
                      </div>
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-205">
                        <span className="text-[9px] text-slate-400 font-black uppercase font-mono block">SETTLEMENT LIMIT</span>
                        <span className="font-extrabold text-slate-808 text-slate-800 mt-1 block">{activeDetails.activeLimit.toLocaleString()} {activeDetails.currency}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* ---- TAB 2: INTERACTIVE PROCESSOR (REAL TRANSITIONS SANDBOX) ---- */}
                {activeDetailTab === 'payment-flow' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

                    {/* Left: Core Actions Control Board (7/12 width) */}
                    <div className="lg:col-span-7 space-y-4">

                      {/* Selector of payment to inspect/operate */}
                      <div className="flex items-center justify-between p-3 bg-slate-50 border rounded-xl">
                        <div className="text-xs">
                          <span className="font-black text-slate-400 block uppercase text-[10px]">Active payment session</span>
                          <span className="font-mono font-bold text-slate-700">{activePaymentId || translateKey("No payment selected", "Не обрано документ")}</span>
                        </div>

                        <div className="flex space-x-2 items-center">
                          {relativeSimPayments.length > 0 && (
                            <select 
                              value={activePaymentId || ''} 
                              onChange={(e) => {
                                setActivePaymentId(e.target.value || null);
                                setGeneratedChallenge(null);
                              }}
                              className="text-xs p-1 font-mono border rounded bg-white text-slate-800"
                            >
                              <option value="">-- Choose --</option>
                              {relativeSimPayments.map(p => (
                                <option key={p.id} value={p.id}>
                                  {p.id.slice(-6)}: -{p.amount.toLocaleString()} ({p.status})
                                </option>
                              ))}
                            </select>
                          )}

                          <button 
                            onClick={() => {
                              setActivePaymentId(null);
                              setGeneratedChallenge(null);
                            }}
                            className="p-1 px-2 border hover:bg-white text-slate-600 rounded text-[10.5px] font-black uppercase flex items-center gap-1 cursor-pointer"
                          >
                            <PlusCircle className="w-3 h-3 text-emerald-600" />
                            <span>{translateKey('New Draft', 'Створити')}</span>
                          </button>
                        </div>
                      </div>

                      {/* CASE A: No active payment chosen -> Display creation form (Step 1) */}
                      {!activeSimPayment ? (
                        <form onSubmit={handleCreateDomesticDraft} className="space-y-3 p-4 border border-dashed rounded-2xl bg-slate-50/50">
                          <div className="border-b pb-1.5 flex items-center justify-between">
                            <h4 className="text-[10.5px] font-black uppercase text-slate-500 tracking-wider flex items-center">
                              <PlusCircle className="w-3.5 h-3.5 text-blue-600 mr-1.5" />
                              Step 1 — Create a Domestic wire draft
                            </h4>
                            <span className="text-[9.5px] font-mono text-slate-400">POST /v1/payments/domestic</span>
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Payee Name</label>
                              <input type="text" value={payeeName} onChange={e => setPayeeName(e.target.value)} required className="w-full p-2 border rounded-lg bg-white" />
                            </div>
                            <div>
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Payee IBAN</label>
                              <input type="text" value={payeeIban} onChange={e => setPayeeIban(e.target.value)} required className="w-full p-2 font-mono uppercase border rounded-lg bg-white" />
                            </div>
                            <div>
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Payee Code (EDRPOU / ID)</label>
                              <input type="text" value={payeeCode} onChange={e => setPayeeCode(e.target.value)} required className="w-full p-2 font-mono border rounded-lg bg-white" />
                            </div>
                            <div>
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Payee BIC</label>
                              <input type="text" value={payeeBic} onChange={e => setPayeeBic(e.target.value)} required className="w-full p-2 font-mono border rounded-lg bg-white" />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Payee Bank Name</label>
                              <input type="text" value={payeeBank} onChange={e => setPayeeBank(e.target.value)} required className="w-full p-2 border rounded-lg bg-white" />
                            </div>
                            <div>
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Amount volume ({activeDetails.currency})</label>
                              <input type="number" step="any" value={payAmount} onChange={e => setPayAmount(e.target.value)} required className="w-full p-2 font-mono font-extrabold border rounded-lg bg-white" />
                            </div>
                            <div>
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Document No.</label>
                              <input type="text" value={payDocNo} onChange={e => setPayDocNo(e.target.value)} required className="w-full p-2 font-mono border rounded-lg bg-white" />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[8.5px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Purpose of Payment Ledger</label>
                              <textarea rows={1} value={payPurpose} onChange={e => setPayPurpose(e.target.value)} required className="w-full p-2 border rounded-lg bg-white" />
                            </div>
                          </div>

                          <button type="submit" className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white text-[10.5px] font-black uppercase rounded-xl transition-all cursor-pointer flex items-center justify-center space-x-1 underline shadow">
                            <Send className="w-4 h-4" />
                            <span>POST /v1/payments/domestic (Generate Draft)</span>
                          </button>
                        </form>
                      ) : (
                        /* CASE B: Operating active chosen payment */
                        <div className="p-4 border rounded-2xl bg-white space-y-4">

                          {/* Visual Timeline Stepper */}
                          <div className="border-b pb-3 flex items-center justify-between">
                            <div>
                              <span className="text-[10px] font-mono text-slate-400">Payment ID: {activeSimPayment.id}</span>
                              <h4 className="text-xs font-black uppercase text-slate-800 mt-0.5">API State Machine Stepper</h4>
                            </div>

                            <span className={`text-[10px] font-black px-2.5 py-1 rounded-lg uppercase ${
                              activeSimPayment.status === 'DRAFT' ? 'bg-slate-100 text-slate-700 border' :
                              activeSimPayment.status === 'EDIT' ? 'bg-yellow-50 text-yellow-700 border border-yellow-100' :
                              activeSimPayment.status === 'PUBLISHED' ? 'bg-purple-50 text-purple-700 border border-purple-100' :
                              activeSimPayment.status === 'ON_SIGN' ? 'bg-orange-50 text-orange-700 border border-orange-100' :
                              activeSimPayment.status === 'SIGNED' ? 'bg-blue-50 text-blue-700 border border-blue-100 animate-pulse' :
                              activeSimPayment.status === 'SCHEDULED' ? 'bg-cyan-50 text-cyan-700 border border-cyan-100' :
                              'bg-emerald-50 text-emerald-700 border border-emerald-100'
                            }`}>
                              {activeSimPayment.status}
                            </span>
                          </div>

                          {/* Current progress timeline visual indicators */}
                          <div className="flex justify-between items-center text-[8.5px] font-extrabold text-slate-400 px-1 relative select-none">
                            <div className="absolute top-1.5 left-2 right-2 h-0.5 bg-slate-100 z-0" />
                            {[
                              { status: 'DRAFT', label: '1. Draft' },
                              { status: 'PUBLISHED', label: '2. Published' },
                              { status: 'ON_SIGN', label: '3. Signing (MFA)' },
                              { status: 'SIGNED', label: '4. Signed' },
                              { status: 'COMPLETED', label: '5. Cleared' }
                            ].map((step, idx) => {
                              const statuses = ['DRAFT', 'PUBLISHED', 'ON_SIGN', 'SIGNED', 'COMPLETED'];
                              const activeIdx = statuses.indexOf(activeSimPayment.status === 'EDIT' ? 'DRAFT' : activeSimPayment.status === 'SCHEDULED' ? 'SIGNED' : activeSimPayment.status);
                              const isPassed = idx <= activeIdx;
                              return (
                                <div key={idx} className="z-10 bg-white px-1 mt-[-2px] flex flex-col items-center">
                                  <div className={`w-4 h-4 rounded-full flex items-center justify-center text-[8px] border-2 ${
                                    isPassed ? 'border-blue-600 bg-blue-600 text-white font-bold' : 'border-slate-200 bg-white text-slate-400'
                                  }`}>
                                    {idx + 1}
                                  </div>
                                  <span className={`mt-0.5 ${isPassed ? 'text-blue-600 font-black' : ''}`}>{step.label}</span>
                                </div>
                              );
                            })}
                          </div>

                          {/* Details context */}
                          <div className="text-[11px] p-3 rounded-xl bg-slate-50 border space-y-1 font-mono">
                            <div className="flex justify-between"><span className="text-slate-400">Total:</span><span className="font-bold text-slate-800">{activeSimPayment.amount.toLocaleString()} {activeSimPayment.currency}</span></div>
                            <div className="flex justify-between"><span className="text-slate-400">Payee:</span><span className="font-bold text-slate-800 truncate max-w-[170px]">{activeSimPayment.counterpartyName}</span></div>
                            <div className="flex justify-between"><span className="text-slate-400">Purpose:</span><span className="text-slate-600 italic truncate max-w-[170px]">{activeSimPayment.purpose}</span></div>
                            <div className="flex justify-between"><span className="text-slate-400">Required approvals:</span><span className="font-bold text-slate-800">{activeSimPayment.signsCurrent} / {activeSimPayment.signsRequired} signers met</span></div>
                          </div>

                          {/* CONTROLS WORKSPACE FOR ACTIVE API STEP */}
                          <div className="space-y-2 mt-4 pt-4 border-t border-slate-100">

                            {/* STATUS = DRAFT or EDIT Controls */}
                            {activeSimPayment.status === 'DRAFT' && (
                              <div className="space-y-2">
                                <div className="flex gap-2">
                                  <button onClick={handlePublishPayment} className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-black uppercase cursor-pointer flex items-center justify-center gap-1.5 shadow">
                                    <Send className="w-3.5 h-3.5" />
                                    <span>Publish Draft</span>
                                  </button>
                                  <button onClick={handleTakeForEdit} className="py-2 px-3 border hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-bold uppercase cursor-pointer">
                                    Take for Edit
                                  </button>
                                </div>
                                <button onClick={handleCancelPayment} className="w-full py-1.5 bg-red-50 hover:bg-red-100 text-red-650 text-red-650 text-red-650 text-red-600 rounded-lg text-[10.5px] font-bold uppercase transition-all cursor-pointer">
                                  Cancel Draft
                                </button>
                              </div>
                            )}

                            {activeSimPayment.status === 'EDIT' && (
                              <div className="space-y-2">
                                <div className="p-2.5 bg-yellow-50 text-yellow-800 border border-yellow-100 text-[11px] rounded-xl font-medium">
                                  {translateKey('This draft has been grabbed for active changes and edits.', 'Документ заблоковано у процесі редагування.')}
                                </div>
                                <button onClick={handleReleaseEdit} className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-black uppercase cursor-pointer">
                                  Release & Return to Draft (Keep Edits)
                                </button>
                              </div>
                            )}

                            {/* STATUS = PUBLISHED Controls */}
                            {activeSimPayment.status === 'PUBLISHED' && (
                              <div className="space-y-2">
                                <button onClick={handleSubmitForSigning} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-black uppercase cursor-pointer flex items-center justify-center gap-1.5 shadow">
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Submit for Signatures (Freeze Policy)</span>
                                </button>
                                <button onClick={handleReturnToDraft} className="w-full py-1.5 border hover:bg-slate-50 text-slate-600 rounded-lg text-[10.5px] font-bold uppercase cursor-pointer">
                                  Return back to Draft
                                </button>
                              </div>
                            )}

                            {/* STATUS = ON_SIGN (OTP CHALLENGE AND SIGNING PROCESS) */}
                            {activeSimPayment.status === 'ON_SIGN' && (
                              <div className="space-y-3 p-3.5 border border-amber-200 bg-amber-50/10 rounded-2xl">
                                <div className="flex justify-between items-center pb-2 border-b">
                                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center">
                                    <Lock className="w-3.5 h-3.5 mr-1 text-amber-600" />
                                    Digital Signatures Sandbox (KEP)
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-500 font-extrabold">Active signers: {activeSimPayment.signsCurrent} / {activeSimPayment.signsRequired}</span>
                                </div>

                                {/* MFA Code generator block */}
                                {!generatedChallenge ? (
                                  <div className="space-y-2 text-xs">
                                    <div>
                                      <label className="block text-[8.5px] uppercase font-mono text-slate-400 font-black mb-1">Pick representative to sign with</label>
                                      <select
                                        value={selectedRepId}
                                        onChange={e => setSelectedRepId(e.target.value)}
                                        className="w-full p-2 border rounded-lg bg-white"
                                      >
                                        <option value="">-- Choose Corporate Key --</option>
                                        {(userRole === 'legal' ? CORP_REPRESENTATIVES : INDIVIDUAL_REPRESENTATIVES).map(rep => (
                                          <option key={rep.id} value={rep.id} disabled={activeSimPayment.signersMet.includes(rep.id)}>
                                            {rep.name} {activeSimPayment.signersMet.includes(rep.id) ? ' (Met-Signed)' : ''}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={handleRequestChallenge}
                                      disabled={!selectedRepId}
                                      className="w-full py-2 bg-slate-900 text-white hover:bg-slate-800 text-[10.5px] font-black uppercase rounded-xl transition-all cursor-pointer disabled:opacity-45"
                                    >
                                      STEP 3A: POST /sign/challenge (Trigger OTP SMS)
                                    </button>
                                  </div>
                                ) : (
                                  /* Signing post signature input key */
                                  <form onSubmit={handlePostSignature} className="space-y-3 text-xs">
                                    <div>
                                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block font-mono">OTP challengeId</span>
                                      <span className="font-mono text-[10px] font-bold text-slate-600">{generatedChallenge.challengeId}</span>
                                    </div>

                                    <div>
                                      <label className="block text-[9.5px] font-black text-slate-500 uppercase mb-1">Enter 6-digit SMS KEP MFA code</label>
                                      <input
                                        type="text"
                                        placeholder="e.g. 123456"
                                        required
                                        value={mfaProofInput}
                                        onChange={e => setMfaProofInput(e.target.value)}
                                        className="w-full p-2.5 text-center font-mono font-black text-sm uppercase tracking-widest border rounded-xl"
                                      />
                                      <p className="text-[9.5px] text-amber-700 italic mt-1 bg-amber-50 p-1.5 rounded">
                                        * Sandbox challenge active: Enter <strong>{generatedChallenge.otp}</strong> to simulate valid hardware certificate signature.
                                      </p>
                                    </div>

                                    <div className="flex gap-2">
                                      <button
                                        type="submit"
                                        className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white font-black uppercase text-[10px] rounded-xl transition-all cursor-pointer"
                                      >
                                        STEP 3B: POST /sign (Complete signatory card)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setGeneratedChallenge(null)}
                                        className="py-1 px-2.5 border hover:bg-slate-50 text-slate-700 rounded-xl"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </form>
                                )}

                                <button onClick={handleReturnToDraft} className="w-full py-1 border hover:bg-slate-50 text-slate-550 text-[10px] uppercase font-bold rounded-lg cursor-pointer">
                                  Withdraw from Signing (Resets signers)
                                </button>
                              </div>
                            )}

                            {/* STATUS = SIGNED (SCHEDULE OR TRIGGER COMPLETED) */}
                            {activeSimPayment.status === 'SIGNED' && (
                              <div className="space-y-3 p-3.5 border border-blue-200 bg-blue-50/20 rounded-2xl text-xs">
                                <div className="flex space-x-1.5 items-center">
                                  <CheckSquare className="w-4 h-4 text-emerald-600" />
                                  <h5 className="font-extrabold uppercase text-slate-800 leading-none pb-0.5">Payment fully signed and certified!</h5>
                                </div>
                                <p className="text-[11px] text-slate-500 leading-normal">
                                  {translateKey(
                                    'This document has been fully signed by all representatives. You can send it directly to the clearing bank or schedule it for future settlement.',
                                    'Платіж повністю завірено електронними підписами всіх сторін. Ви можете надіслати його у СЕП негайно або запланувати відправку.'
                                  )}
                                </p>

                                <div className="p-3 bg-white border rounded-xl space-y-2">
                                  <label className="block text-[8.5px] font-black uppercase text-slate-400 font-mono">Date-Time schedule threshold</label>
                                  <div className="flex gap-2 items-center">
                                    <input
                                      type="text"
                                      value={scheduleTimeInput}
                                      onChange={e => setScheduleTimeInput(e.target.value)}
                                      className="text-xs p-1.5 font-mono border rounded bg-slate-50 text-slate-800 flex-1"
                                    />
                                    <button onClick={handleScheduleSubmission} className="px-3 py-1.5 bg-slate-900 border text-white rounded text-[10px] uppercase font-bold cursor-pointer">
                                      Schedule
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* STATE = SCHEDULED */}
                            {activeSimPayment.status === 'SCHEDULED' && (
                              <div className="p-3.5 bg-cyan-50 text-cyan-800 border border-cyan-155 rounded-2xl text-xs space-y-2">
                                <div className="flex items-center space-x-1">
                                  <Clock className="w-4 h-4 text-cyan-600" />
                                  <span className="font-extrabold text-slate-900 uppercase">SCHEDULED FOR TRANSACTION</span>
                                </div>
                                <p className="text-[11px] leading-relaxed">
                                  Scheduled submission date: <strong>{scheduleTimeInput}</strong>.
                                </p>
                              </div>
                            )}

                            {/* COMPLETED / CLEARED STATUS INFO */}
                            {activeSimPayment.status === 'COMPLETED' && (
                              <div className="p-3.5 bg-emerald-50 text-emerald-800 border border-emerald-100 rounded-2xl text-xs text-center space-y-1.5">
                                <div className="inline-flex p-2 bg-emerald-600 text-white rounded-full">
                                  <CheckSquare className="w-5 h-5" />
                                </div>
                                <h5 className="font-black text-slate-900 uppercase">Payment Clearance Finished!</h5>
                                <p className="text-[10px] text-slate-500 leading-normal">
                                  Payment has cleared successfully with final interbank receipt. The funds are debited from organic ledger balance and sent to PrivatBank receiver.
                                </p>
                              </div>
                            )}

                            {activeSimPayment.status === 'CANCELLED' && (
                              <div className="p-3.5 bg-red-50 text-red-850 border border-red-100 rounded-2xl text-xs text-center">
                                <span className="font-black text-red-700 uppercase">PAYMENT BLOCK CANCELLED</span>
                                <p className="text-[10px] text-slate-500 leading-normal mt-1">This clearance workflow has been terminated.</p>
                              </div>
                            )}

                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right: Live REST API Log Inspector Terminal (5/12 width) */}
                    <div className="lg:col-span-5 flex flex-col justify-between space-y-3">
                      <div className="bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 shadow-xl flex flex-col justify-between h-full min-h-[460px]">
                        {/* Inspector header selector */}
                        <div className="p-3 bg-slate-900 border-b border-slate-800/80 flex items-center justify-between text-[10px] font-black uppercase text-slate-400 tracking-wider">
                          <span className="flex items-center space-x-1.5">
                            <Terminal className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                            <span>Developer Live HTTP Console</span>
                          </span>

                          <select
                            value={terminalView}
                            onChange={e => setTerminalView(e.target.value as any)}
                            className="text-[9px] bg-slate-950 font-mono p-1 border border-slate-800 text-emerald-300 rounded focus:outline-none"
                          >
                            <option value="traffic">Http Live Traffic Logs</option>
                            <option value="schema">Database State (GET /v1/payments)</option>
                            <option value="spec">REST OpenAPI Specification</option>
                          </select>
                        </div>

                        {/* Terminal screen panel */}
                        <div className="p-4 flex-1 overflow-y-auto max-h-[380px] font-mono text-[9px] leading-relaxed text-emerald-400 select-all space-y-3">

                          {/* Option A: LIVE HTTP TRAFFIC LOGS */}
                          {terminalView === 'traffic' && (
                            <div className="space-y-4 font-mono">
                              {httpLogs.length === 0 ? (
                                <div className="text-slate-500 italic text-center py-24 select-none">No requests captured in session.</div>
                              ) : (
                                httpLogs.map(log => (
                                  <div key={log.id} className="border-b border-slate-900 pb-3 space-y-1.5 font-mono">
                                    <div className="flex items-center justify-between">
                                      <div className="flex items-center space-x-1.5 select-none">
                                        <span className={`px-1 py-0.5 rounded text-[8px] font-black ${
                                          log.method === 'GET' ? 'bg-emerald-950 text-emerald-400' : 'bg-blue-950 text-blue-400'
                                        }`}>
                                          {log.method}
                                        </span>
                                        <span className="text-slate-200 font-extrabold">{log.url}</span>
                                      </div>
                                      <span className={`text-[8.5px] font-bold ${log.responseStatus < 300 ? 'text-emerald-400' : 'text-red-400'}`}>
                                        HTTP {log.responseStatus}
                                      </span>
                                    </div>

                                    {log.requestBody && (
                                      <div>
                                        <span className="text-slate-500 block uppercase select-none text-[8px]">Request Payload:</span>
                                        <pre className="bg-slate-900/40 p-2 border border-slate-900/60 rounded text-amber-300 whitespace-pre-wrap">{JSON.stringify(log.requestBody, null, 2)}</pre>
                                      </div>
                                    )}

                                    <div>
                                      <span className="text-slate-500 block uppercase select-none text-[8px]">Response Payload:</span>
                                      <pre className="bg-slate-900/40 p-2 border border-slate-900/60 rounded text-emerald-300 whitespace-pre-wrap">{JSON.stringify(log.responseBody, null, 2)}</pre>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          )}

                          {/* Option B: DATABASE STATE GET /v1/payments */}
                          {terminalView === 'schema' && (
                            <div className="space-y-2">
                              <p className="text-slate-500 text-[9.5px]">GET /v1/payments?page=0&size=25&sort=createdAt,desc</p>
                              <pre className="bg-slate-900/40 p-3 rounded-xl border border-slate-900/60 text-slate-200 whitespace-pre scrollbar-thin">
                                {JSON.stringify({
                                  content: payments,
                                  pageable: { pageNumber: 0, pageSize: 25, sort: { empty: false, sorted: true, unsorted: false } },
                                  totalPages: 1,
                                  totalElements: payments.length,
                                  last: true,
                                  first: true
                                }, null, 2)}
                              </pre>
                            </div>
                          )}

                          {/* Option C: OpenAPI Specifications */}
                          {terminalView === 'spec' && (
                            <div className="space-y-4 text-slate-350 text-slate-300">
                              <div>
                                <div className="font-extrabold text-slate-100 uppercase pb-0.5 border-b border-slate-800">1. List Payments</div>
                                <p className="text-slate-450 text-[10px] text-slate-400">GET /v1/payments?page=0&size=25&sort=createdAt,desc</p>
                                <p className="text-slate-500 text-[10px] mt-0.5">Supports optional query filters: accountId, status (ON_SIGN), kind, and dates</p>
                              </div>

                              <div>
                                <div className="font-extrabold text-slate-100 uppercase pb-0.5 border-b border-slate-800">2. Create draft</div>
                                <p className="text-slate-450 text-[10px] text-slate-400">POST /v1/payments/domestic</p>
                              </div>

                              <div>
                                <div className="font-extrabold text-slate-100 uppercase pb-0.5 border-b border-slate-800">3. Signature controls</div>
                                <p className="text-slate-450 text-[10px] text-slate-400">POST /v1/payments/&#123;PID&#125;/publish</p>
                                <p className="text-slate-450 text-[10px] text-slate-400">POST /v1/payments/&#123;PID&#125;/submit-for-signing</p>
                                <p className="text-slate-450 text-[10px] text-slate-400">POST /v1/payments/&#123;PID&#125;/sign/challenge</p>
                                <p className="text-slate-450 text-[10px] text-slate-400">POST /v1/payments/&#123;PID&#125;/sign</p>
                              </div>
                            </div>
                          )}

                        </div>

                        <div className="p-2.5 bg-slate-900 border-t border-slate-800 flex justify-between text-[7.5px] font-mono text-slate-500 select-none">
                          <span>Connection Secure (TLS 1.3)</span>
                          <span>REST API CLIENT SANDBOX</span>
                          <span>CPU ACTIVE</span>
                        </div>
                      </div>
                    </div>

                  </div>
                )}

                {/* ---- TAB 3: LEDGER STATEMENT LOGS ---- */}
                {activeDetailTab === 'statement' && (
                  <div className="space-y-4 text-xs font-sans">
                    <div className="flex justify-between items-center bg-slate-50 p-3 rounded-2xl border">
                      <div>
                        <span className="font-mono text-[9px] text-slate-400 uppercase tracking-widest block font-bold">SWIFT Depository Verification</span>
                        <span className="font-extrabold text-slate-800 truncate block max-w-[280px]">Ledger Statement of account: {activeDetails.iban}</span>
                      </div>

                      <button
                        onClick={generateAndDownloadCsv}
                        disabled={activeStatementTransactions.length === 0}
                        className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white transition-all rounded-lg text-[10px] font-black uppercase cursor-pointer disabled:opacity-40"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download CSV Statement</span>
                      </button>
                    </div>

                    <div className="border rounded-2xl overflow-hidden max-h-80 overflow-y-auto">
                      <table className="w-full text-left text-xs divide-y">
                        <thead>
                          <tr className="bg-slate-50 select-none text-[9px] font-black text-slate-400 uppercase border-b">
                            <th className="p-3">Date</th>
                            <th className="p-3">Counterparty & Description</th>
                            <th className="p-3 text-right font-mono">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y font-sans">
                          {activeStatementTransactions.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="text-center py-16 text-slate-400 italic">
                                No transaction records found on this account.
                              </td>
                            </tr>
                          ) : (
                            activeStatementTransactions.map(tx => {
                              const isDebit = tx.amount < 0 || tx.type === 'Debit';
                              return (
                                <tr key={tx.id} className="hover:bg-slate-50/50">
                                  <td className="p-3 font-mono text-[10px] text-slate-400 select-all shrink-0">{tx.date}</td>
                                  <td className="p-3">
                                    <div className="font-extrabold text-slate-850 text-slate-800 leading-normal">{tx.counterParty}</div>
                                    <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">{tx.purpose}</p>
                                  </td>
                                  <td className="p-3 text-right whitespace-nowrap font-mono">
                                    <span className={`font-mono font-black text-xs ${isDebit ? 'text-red-650 text-red-600' : 'text-emerald-700 font-bold'}`}>
                                      {isDebit ? '-' : '+'}{Math.abs(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-mono ml-1">{tx.currency}</span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ---- TAB 4: RAW REST API OBJECT JSON ---- */}
                {activeDetailTab === 'json' && (
                  <div className="space-y-3 font-mono text-xs">
                    <p className="text-slate-500 font-sans text-xs">
                      Direct payload schema of the Bank Account Entity returned by REST endpoints:
                    </p>

                    <div className="relative">
                      <pre className="text-[10px] p-4 bg-slate-950 text-emerald-400 font-mono rounded-2xl overflow-x-auto leading-relaxed border max-h-[360px] select-all">
                        {JSON.stringify(activeDetails, null, 2)}
                      </pre>

                      <button
                        onClick={() => triggerCopy(JSON.stringify(activeDetails, null, 2), 'fullJson')}
                        className="absolute top-3 right-3 p-1.5 bg-slate-800 text-slate-300 hover:text-white rounded-lg border border-slate-700 cursor-pointer"
                      >
                        {copiedField === 'fullJson' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Clipboard className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                )}

              </div>
            </div>

            {/* Secure bottom clearance banner */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-[8px] font-mono text-slate-400 tracking-wider">
              <span>TLS 1.3 SESSION ESTABLISHED</span>
              <span>SHA-256 INTERNAL KEY</span>
              <span>SYSTEM STABLE</span>
            </div>
          </div>
        </div>
      </PagePanel>
    );
  }

  return (
    <div className="space-y-6" id="sov-ledger-registry">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <h2 className="text-xl font-black text-slate-800 tracking-tight flex items-center uppercase">
            <CreditCard className="w-5 h-5 text-blue-600 mr-2 shrink-0" />
            <span>{translateKey('Bank Accounts Registry & API Clearance', 'Управління рахунками та КЕП-платежі')}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1 font-medium select-none">
            {translateKey(
              'Interactive multi-signer corporate payment clearance engine with live SMS/MFA challenge simulator',
              'Створення мультивалютних платіжних доручень, завірення КЕП представниками та СЕП-процесинг'
            )}
          </p>
        </div>
        <div className="flex items-center space-x-3 text-[10px] font-mono font-bold bg-slate-50 border px-3 py-1.5 rounded-xl uppercase shrink-0 text-slate-600">
          <span>{translateKey(`Entity: ${activeCompanyName}`, `Клієнт: ${activeCompanyName}`)}</span>
        </div>
      </div>

      {/* FILTER BUTTONS & CONTROLS */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-100">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input 
            type="text"
            placeholder={translateKey('Search by IBAN, Owner or Bank...', 'Пошук за банком або IBAN...')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full text-xs pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/10 font-sans font-medium"
          />
        </div>

        <div className="flex space-x-1.5 p-1 bg-slate-100 rounded-xl text-[10.5px] font-black uppercase">
          {(['ALL', 'UAH', 'USD', 'EUR', 'PLN'] as const).map(curr => (
            <button
              key={curr}
              onClick={() => setCurrencyFilter(curr)}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                currencyFilter === curr ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {curr}
            </button>
          ))}
        </div>
      </div>

      {/* ACCOUNTS LISTING INDEX */}
      <div className="bg-white border border-slate-150 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-sans text-xs">
            <thead>
              <tr className="bg-slate-50 text-[10px] font-black text-slate-400 tracking-wider uppercase border-b border-slate-100">
                <th className="py-4 px-5">{translateKey('Date Opened', 'Дата Відкриття')}</th>
                <th className="py-4 px-4">{translateKey('Internal ID', 'Код')}</th>
                <th className="py-4 px-4">{translateKey('Recipient Corporate Name', 'Організація-Отримувач')}</th>
                <th className="py-4 px-4">IBAN</th>
                <th className="py-4 px-4 text-right">{translateKey('Balance', 'Органічний Баланс')}</th>
                <th className="py-4 px-5 text-center">{translateKey('Currency', 'Валюта')}</th>
                <th className="py-4 px-5 text-center">{translateKey('Actions', 'Управління')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAccounts.map(acc => (
                <tr 
                  key={acc.iban}
                  onClick={() => openAccountDetails(acc.iban)}
                  className="hover:bg-slate-50/80 cursor-pointer transition-colors text-slate-700"
                >
                  <td className="py-4 px-5 font-mono text-[11px] text-slate-400">{acc.dateOpened}</td>
                  <td className="py-4 px-4 font-mono font-bold text-slate-655 text-slate-600">{acc.internalAccountNumber}</td>
                  <td className="py-4 px-4">
                    <div className="font-extrabold text-slate-900">{acc.recipientName}</div>
                    <span className="text-[10px] text-slate-400 block line-clamp-1">{acc.bankName}</span>
                  </td>
                  <td className="py-4 px-4 font-mono text-[11px] text-slate-500">{acc.iban}</td>
                  <td className="py-4 px-4 text-right font-black font-mono text-slate-900 text-[13px]">
                    {acc.currentBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-4 px-5 text-center">
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded ${
                      acc.currency === 'UAH' ? 'bg-amber-50 text-amber-700 border border-amber-100' :
                      acc.currency === 'USD' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
                      acc.currency === 'EUR' ? 'bg-blue-50 text-blue-700 border border-blue-100' :
                      'bg-slate-100 text-slate-700'
                    }`}>
                      {acc.currency}
                    </span>
                  </td>
                  <td className="py-4 px-5 text-center">
                    <button 
                      onClick={(e) => { e.stopPropagation(); openAccountDetails(acc.iban); }}
                      className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white transition-all rounded-lg text-[10.5px] font-black uppercase cursor-pointer"
                    >
                      {translateKey('Account details', 'Деталі рахунку')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
