import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowDownLeft, ArrowUpRight, Download, Loader2 } from 'lucide-react';
import type { BankAccount, Language } from '../types';
import { ApiError } from '../api/client';
import { formatOperationMinor } from '../api/accountOperations';
import { bankToday, getStatement, getStatementCsv, listStatementOperations } from '../api/statements';
import type { Statement, StatementOperation, StatementPeriod } from '../api/statements';

interface StatementsViewProps {
  currentLanguage: Language;
  currentAccountsList: BankAccount[];
}

function errorText(error: unknown, uk: boolean): string {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 400) return uk ? 'Перевірте період: не довше 366 днів і не пізніше за сьогодні.' : 'Check the period: at most 366 days and not later than today.';
  if (status === 403) return uk ? 'Немає доступу до виписок за цим рахунком.' : 'You do not have access to statements for this account.';
  return uk ? 'Виписки тимчасово недоступні. Спробуйте пізніше.' : 'Statements are temporarily unavailable. Try again later.';
}

export const StatementsView: React.FC<StatementsViewProps> = ({ currentLanguage, currentAccountsList }) => {
  const uk = currentLanguage === 'uk';
  const today = bankToday();
  const [accountId, setAccountId] = useState(() => (currentAccountsList.find(account => account.mainAccount) ?? currentAccountsList[0])?.id ?? '');
  const [period, setPeriod] = useState<StatementPeriod>(() => ({ from: `${today.slice(0, 7)}-01`, to: today }));
  const [statement, setStatement] = useState<Statement | null>(null);
  const [operations, setOperations] = useState<StatementOperation[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<'statement' | 'more' | 'csv' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const start = () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    return controller.signal;
  };
  const generate = async (event: React.FormEvent) => {
    event.preventDefault();
    const signal = start();
    setBusy('statement'); setStatement(null); setOperations([]); setNextPageToken(null);
    try {
      const value = await getStatement(accountId, period, signal);
      const page = await listStatementOperations(accountId, period, value.currency, undefined, signal);
      setStatement(value); setOperations(page.operations); setNextPageToken(page.nextPageToken);
    } catch (reason) { if (!signal.aborted) setError(reason); }
    finally { if (!signal.aborted) setBusy(null); }
  };
  // The loaded statement, not the form, defines what is continued or exported.
  const loadMore = async () => {
    if (!statement || !nextPageToken) return;
    const signal = start();
    setBusy('more');
    try {
      const page = await listStatementOperations(statement.accountId, statement, statement.currency, nextPageToken, signal);
      setOperations(previous => [...previous, ...page.operations]); setNextPageToken(page.nextPageToken);
    } catch (reason) { if (!signal.aborted) setError(reason); }
    finally { if (!signal.aborted) setBusy(null); }
  };
  const download = async () => {
    if (!statement) return;
    const signal = start();
    setBusy('csv');
    try {
      const url = URL.createObjectURL(await getStatementCsv(statement.accountId, statement));
      if (!signal.aborted) {
        const link = document.createElement('a');
        link.href = url;
        link.download = `statement_${statement.accountNumber}_${statement.from}_${statement.to}.csv`;
        document.body.appendChild(link); link.click(); link.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) { if (!signal.aborted) setError(reason); }
    finally { if (!signal.aborted) setBusy(null); }
  };

  const money = (value: number | null) => value === null || value === undefined || !statement ? '—' : formatOperationMinor(value, statement.currency, currentLanguage);
  const day = (value: string) => value.split('-').reverse().join('.');
  const label = 'block text-[11px] font-bold text-slate-500 mb-1.5';
  const field = 'w-full text-xs p-3 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium';
  const secondary = 'inline-flex items-center gap-2 px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold disabled:opacity-50';
  const summary = statement ? [
    { title: uk ? 'Вхідний залишок' : 'Opening balance', value: money(statement.openingBalanceMinor), tone: 'text-slate-800' },
    { title: `${uk ? 'Надходження' : 'Incoming'} · ${statement.credit.count}`, value: money(statement.credit.amountMinor), tone: 'text-emerald-700' },
    { title: `${uk ? 'Списання' : 'Outgoing'} · ${statement.debit.count}`, value: money(statement.debit.amountMinor), tone: 'text-slate-800' },
    { title: uk ? 'Вихідний залишок' : 'Closing balance', value: money(statement.closingBalanceMinor), tone: 'text-slate-800' },
  ] : [];

  return <div className="space-y-6">
    <form onSubmit={generate} className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
      <div className="md:col-span-2">
        <label htmlFor="statement-account" className={label}>{uk ? 'Рахунок' : 'Account'}</label>
        <select id="statement-account" required value={accountId} onChange={event => setAccountId(event.target.value)} className={field}>
          {currentAccountsList.map(account => <option key={account.id} value={account.id}>{account.name} · {account.iban} ({account.currency})</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="statement-from" className={label}>{uk ? 'З дати' : 'From'}</label>
        <input id="statement-from" type="date" required max={period.to || today} value={period.from} onChange={event => setPeriod(previous => ({ ...previous, from: event.target.value }))} className={field} />
      </div>
      <div>
        <label htmlFor="statement-to" className={label}>{uk ? 'По дату' : 'To'}</label>
        <input id="statement-to" type="date" required min={period.from} max={today} value={period.to} onChange={event => setPeriod(previous => ({ ...previous, to: event.target.value }))} className={field} />
      </div>
      <button type="submit" disabled={busy !== null || !accountId} className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2">
        {busy === 'statement' && <Loader2 className="w-4 h-4 animate-spin" />}{uk ? 'Сформувати' : 'Generate'}
      </button>
    </form>

    {error !== null && <p role="alert" className="p-4 bg-red-50 text-red-700 rounded-xl text-xs font-medium flex items-start gap-2">
      <AlertCircle className="w-4 h-4 shrink-0" />{errorText(error, uk)}
    </p>}

    {statement && <section className="space-y-5" aria-label={uk ? 'Виписка' : 'Statement'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">{day(statement.from)} — {day(statement.to)}</h3>
          <p className="text-[11px] font-mono text-slate-500 mt-1">{statement.accountNumber}</p>
        </div>
        <button type="button" onClick={download} disabled={busy !== null} className={secondary}>
          {busy === 'csv' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}CSV
        </button>
      </div>
      {statement.status === 'PRELIMINARY' && <p className="p-3 bg-amber-50 text-amber-800 rounded-xl text-xs">
        {uk ? 'Попередня виписка: банк ще не закрив останній день періоду, тож дані можуть змінитися.' : 'Preliminary statement: the bank has not closed the last day of the period, so figures may change.'}
      </p>}
      {statement.reconciliation === 'DISCREPANCY' && <p role="alert" className="p-3 bg-red-50 text-red-700 rounded-xl text-xs">
        {uk ? 'Обороти не збігаються із залишками банку. Зверніться до підтримки, перш ніж використовувати цю виписку.' : 'Turnovers do not match the bank balances. Contact support before using this statement.'}
      </p>}
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {summary.map(item => <div key={item.title} className="p-3 bg-slate-50 rounded-xl">
          <dt className="text-[11px] text-slate-500">{item.title}</dt>
          <dd className={`text-sm font-bold mt-1 ${item.tone}`}>{item.value}</dd>
        </div>)}
      </dl>
      {!operations.length ? <p className="py-6 text-center text-xs text-slate-500">{uk ? 'За цей період операцій немає.' : 'No operations in this period.'}</p>
        : <div className="overflow-x-auto rounded-2xl border border-slate-100">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500"><tr>
              <th className="p-3">{uk ? 'Дата' : 'Date'}</th>
              <th className="p-3">{uk ? 'Контрагент' : 'Counterparty'}</th>
              <th className="p-3">{uk ? 'Призначення' : 'Purpose'}</th>
              <th className="p-3 text-right">{uk ? 'Сума' : 'Amount'}</th>
            </tr></thead>
            <tbody>{operations.map(operation => {
              const incoming = operation.direction === 'INCOMING';
              return <tr key={`${operation.bookingDate}:${operation.bankOperationId}`} className="border-t border-slate-100 align-top">
                <td className="p-3 whitespace-nowrap">{day(operation.bookingDate)}{operation.documentNumber && <span className="block text-[11px] text-slate-500 mt-1">№ {operation.documentNumber}</span>}</td>
                <td className="p-3 font-semibold">{operation.counterpartyName || '—'}{operation.counterpartyIban && <span className="block text-[11px] font-mono font-normal text-slate-500 mt-1">{operation.counterpartyIban}</span>}</td>
                <td className="p-3 text-slate-600 min-w-48 break-words">{operation.purpose || '—'}</td>
                <td className={`p-3 text-right font-bold whitespace-nowrap ${incoming ? 'text-emerald-700' : ''}`}>
                  {incoming ? <ArrowDownLeft className="w-3 h-3 inline mr-1" /> : <ArrowUpRight className="w-3 h-3 inline mr-1" />}
                  {incoming ? '+' : '−'}{money(operation.amountMinor)}
                </td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      {nextPageToken && <div className="text-center"><button type="button" onClick={loadMore} disabled={busy !== null} className={secondary}>
        {busy === 'more' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{uk ? 'Показати ще' : 'Show more'}
      </button></div>}
    </section>}
  </div>;
};
