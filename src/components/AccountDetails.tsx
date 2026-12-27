import React, { useEffect, useRef, useState } from 'react';
import { Clipboard, Download, Star } from 'lucide-react';
import type { BankAccount, Language } from '../types';
import { accountsApi, ApiError } from '../api';
import type { AccountRequisitesResponse, AccountSummaryResponse } from '../api/accounts';
import { AccountOperations } from './AccountOperations';
import { PagePanel } from './PagePanel';

interface Props {
  account: BankAccount;
  currentLanguage: Language;
  isDarkMode: boolean;
  onClose: () => void;
  onUpdated: (summary: AccountSummaryResponse) => void;
}

export const AccountDetails: React.FC<Props> = ({ account, currentLanguage, isDarkMode, onClose, onUpdated }) => {
  const uk = currentLanguage === 'uk';
  const [requisites, setRequisites] = useState<AccountRequisitesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(account.name);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    void accountsApi.getAccountRequisites(account.id, request.signal)
      .then(value => { if (!request.signal.aborted) setRequisites(value); })
      .catch(reason => { if (!request.signal.aborted) setError(reason); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [account.id]);
  useEffect(() => () => { if (qr) URL.revokeObjectURL(qr); }, [qr]);
  useEffect(() => { setName(account.name); }, [account.name]);


  const money = (value: number | undefined) => value === undefined ? '—' : new Intl.NumberFormat(uk ? 'uk-UA' : 'en-US', {
    style: 'currency', currency: account.currency,
  }).format(value);
  const date = (value?: string | null) => value ? new Date(value).toLocaleString(uk ? 'uk-UA' : 'en-GB') : '—';
  const row = (label: string, value?: string | null) => <div key={label} className={`py-3 border-b last:border-0 grid sm:grid-cols-2 gap-2 ${isDarkMode ? 'border-slate-800' : 'border-slate-100'}`}>
    <dt className="text-xs text-slate-500">{label}</dt><dd className="text-sm font-medium break-words">{value || '—'}</dd>
  </div>;
  const perform = async (action: (signal: AbortSignal) => Promise<void>) => {
    const request = controller.current;
    if (!request || request.signal.aborted || busy) return;
    setBusy(true); setError(null);
    try { await action(request.signal); }
    catch (reason) { if (!request.signal.aborted) setError(reason); }
    finally { if (!request.signal.aborted) setBusy(false); }
  };
  const errorMessage = error instanceof ApiError && error.status === 403
    ? (uk ? 'Немає дозволу на цю дію.' : 'You do not have permission for this action.')
    : error instanceof ApiError && error.status === 409
      ? (uk ? 'Рахунок змінився. Поверніться до списку й оновіть дані.' : 'The account has changed. Return to the list and refresh the data.')
      : (uk ? 'Не вдалося виконати дію. Спробуйте ще раз.' : 'Could not complete the action. Please try again.');
  const button = 'rounded-xl px-3 py-2.5 border border-slate-200 text-xs font-semibold flex items-center gap-2 disabled:opacity-50';

  return <PagePanel title={account.name} onBack={onClose} backLabel={uk ? 'До рахунків' : 'Back to accounts'}>
    <div className="grid gap-6 xl:grid-cols-2">
    <section className={`min-w-0 rounded-2xl border p-4 sm:p-6 ${isDarkMode ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-100 text-slate-800'}`}>
      {error && <p role="alert" className="rounded-xl bg-red-50 text-red-700 p-3 text-xs mb-3">{errorMessage}</p>}
      <form onSubmit={event => { event.preventDefault(); void perform(async signal => {
        const summary = await accountsApi.renameAccount(account.id, name.trim(), account.revision, signal);
        if (!signal.aborted) onUpdated(summary);
      }); }} className="flex gap-2 mb-4">
        <input aria-label={uk ? 'Назва рахунку' : 'Account name'} required maxLength={255} value={name} onChange={event => setName(event.target.value)} className="min-w-0 flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm bg-transparent" />
        <button disabled={busy || !name.trim() || name.trim() === account.name || !account.revision} className={`${button} bg-blue-600 border-blue-600 text-white`}>{uk ? 'Зберегти' : 'Save'}</button>
      </form>
      <dl>
        {row('IBAN', account.iban)}{row(uk ? 'Тип' : 'Type', account.type)}
        {row(uk ? 'Баланс' : 'Balance', money(account.balance))}{row(uk ? 'Заблоковано' : 'Blocked', money(account.blockedAmount))}
        {row(uk ? 'Овердрафт' : 'Overdraft', money(account.activeLimit))}{row(uk ? 'Баланс на початок дня' : 'Opening balance', money(account.balanceBeginDay))}
        {row(uk ? 'Оборот дебет' : 'Debit turnover', money(account.turnoverDebit))}{row(uk ? 'Оборот кредит' : 'Credit turnover', money(account.turnoverCredit))}
        {row(uk ? 'Дата відкриття' : 'Opened', date(account.openedDate))}{row(uk ? 'Остання синхронізація' : 'Last sync', date(account.lastSyncedAt))}
      </dl>
      <h3 className="font-bold text-sm mt-6 mb-2">{uk ? 'Реквізити' : 'Requisites'}</h3>
      {loading ? <p role="status" className="text-sm text-slate-500">{uk ? 'Завантаження…' : 'Loading…'}</p> : requisites && <dl>
        {row(uk ? 'Отримувач' : 'Recipient', requisites.recipientName)}{row(uk ? 'ЄДРПОУ / РНОКПП' : 'Tax ID', requisites.recipientTaxId)}
        {row(uk ? 'Банк' : 'Bank', requisites.bankName)}{row(uk ? 'МФО' : 'Bank code', requisites.bankCode)}
        {row('SWIFT / BIC', requisites.bankSwift)}{row(uk ? 'Відділення' : 'Branch', requisites.branchName)}
      </dl>}
      <div className="flex flex-wrap gap-2 mt-5">
        <button disabled={busy} className={button} onClick={() => void perform(async () => {
          await navigator.clipboard.writeText(account.iban); setCopied(true);
        })}><Clipboard className="w-4 h-4" />{copied ? (uk ? 'Скопійовано' : 'Copied') : (uk ? 'Копіювати IBAN' : 'Copy IBAN')}</button>
        <button disabled={busy || !requisites} className={button} onClick={() => void perform(async signal => {
          const blob = await accountsApi.getAccountRequisitesText(account.id, signal);
          if (signal.aborted) return;
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a'); link.href = url; link.download = `requisites-${account.iban}.txt`; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        })}><Download className="w-4 h-4" />{uk ? 'Завантажити реквізити' : 'Download requisites'}</button>
        <button disabled={busy || !requisites} className={button} onClick={() => void perform(async signal => {
          const blob = await accountsApi.getAccountRequisitesQr(account.id, signal);
          if (!signal.aborted) setQr(URL.createObjectURL(blob));
        })}>QR</button>
        <button disabled={busy || !account.revision} className={button} onClick={() => void perform(async signal => {
          const summary = await accountsApi.setMainAccount(account.id, !account.mainAccount, account.revision!, signal);
          if (!signal.aborted) onUpdated(summary);
        })}><Star className={`w-4 h-4 ${account.mainAccount ? 'fill-amber-400 text-amber-500' : ''}`} />{account.mainAccount ? (uk ? 'Основний рахунок' : 'Main account') : (uk ? 'Зробити основним' : 'Set as main')}</button>
      </div>
      {qr && <img src={qr} alt={uk ? 'QR реквізитів рахунку' : 'Account requisites QR'} className="w-52 h-52 mt-4 mx-auto rounded-xl" />}
    </section>
    <section className="min-w-0">
      <AccountOperations key={account.id} accountId={account.id} currentLanguage={currentLanguage} isDarkMode={isDarkMode} />
    </section>
    </div>
  </PagePanel>;
};
