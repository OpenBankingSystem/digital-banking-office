import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, RefreshCw } from 'lucide-react';
import { ApiError } from '../api/client';
import { formatOperationMinor, getAccountOperationSummary, listAccountOperations } from '../api/accountOperations';
import type { AccountOperationPage, AccountOperationSummary, OperationDirection } from '../api/accountOperations';
import type { Language } from '../types';

export const AccountOperations: React.FC<{ accountId: string; currentLanguage: Language; isDarkMode: boolean }> = ({ accountId, currentLanguage, isDarkMode }) => {
  const uk = currentLanguage === 'uk';
  const [direction, setDirection] = useState<OperationDirection>('ALL');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<AccountOperationPage | null>(null);
  const [summary, setSummary] = useState<AccountOperationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setLoading(true); setError(null); setResult(null); setSummary(null);
    void Promise.all([listAccountOperations(accountId, { direction, page }, request.signal),
      getAccountOperationSummary(accountId, { direction }, request.signal)])
      .then(([operations, totals]) => { if (!request.signal.aborted) { setResult(operations); setSummary(totals); } })
      .catch(reason => { if (!request.signal.aborted) setError(reason); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [accountId, direction, page, reload]);
  const money = (value: string | number, currency: string) => formatOperationMinor(value, currency, currentLanguage);
  const button = 'border border-slate-200 rounded-lg px-2 py-1.5 text-xs disabled:opacity-40';
  return <section className="mt-6">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
      <h3 className="font-bold text-sm">{uk ? 'Операції за рахунком' : 'Posted account operations'}</h3>
      <div className="flex items-center gap-2">
        <select aria-label={uk ? 'Напрямок операцій' : 'Operation direction'} value={direction} onChange={event => { setDirection(event.target.value as OperationDirection); setPage(0); }} className={`border rounded-lg p-1.5 text-xs ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'}`}>
          <option value="ALL">{uk ? 'Усі' : 'All'}</option><option value="INCOMING">{uk ? 'Надходження' : 'Incoming'}</option><option value="OUTGOING">{uk ? 'Списання' : 'Outgoing'}</option>
        </select>
        <button aria-label={uk ? 'Оновити операції' : 'Refresh operations'} disabled={loading} className={button} onClick={() => setReload(value => value + 1)}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /></button>
      </div>
    </div>
    {loading ? <p role="status" className="text-xs text-slate-500">{uk ? 'Завантаження операцій…' : 'Loading operations…'}</p>
      : error ? <p role="alert" className="text-xs text-red-600">{error instanceof ApiError && error.status === 403
        ? (uk ? 'Немає доступу до операцій цього рахунку.' : 'You do not have access to these operations.')
        : (uk ? 'Операції тимчасово недоступні. Спробуйте оновити.' : 'Operations are unavailable. Try refreshing.')}</p>
        : <>
          {summary && <div className={`grid sm:grid-cols-2 gap-2 mb-3 text-xs rounded-xl p-3 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-50'}`}>
            <p>{uk ? 'Надходження' : 'Incoming'}: <strong className="block mt-1 text-emerald-600">{money(summary.incomingMinor, summary.currency)}</strong></p>
            <p>{uk ? 'Списання' : 'Outgoing'}: <strong className="block mt-1">{money(summary.outgoingMinor, summary.currency)}</strong></p>
          </div>}
          {!result?.operations.length ? <p className="text-xs text-slate-500 py-3">{uk ? 'Операцій за цим фільтром немає.' : 'No operations match this filter.'}</p>
            : <ul className="divide-y divide-slate-200/50">{result.operations.map(operation => <li key={operation.id} className="flex gap-2.5 py-3">
              {operation.direction === 'INCOMING' ? <ArrowDownLeft className="w-4 h-4 text-emerald-600 mt-1 shrink-0" /> : <ArrowUpRight className="w-4 h-4 text-slate-500 mt-1 shrink-0" />}
              <div className="min-w-0 flex-1"><p className="text-xs font-semibold">{operation.counterpartyName || '—'}</p>
                <p className="text-[11px] text-slate-500 mt-1 break-words">{operation.purpose || '—'}</p>
                <p className="text-[10px] text-slate-400 mt-1">{new Date(operation.occurredAt).toLocaleString(uk ? 'uk-UA' : 'en-GB', { timeZone: 'Europe/Kyiv' })}</p>
              </div>
              <strong className={`text-xs shrink-0 ${operation.direction === 'INCOMING' ? 'text-emerald-600' : ''}`}>{operation.direction === 'INCOMING' ? '+' : '−'}{money(operation.amountMinor, operation.currency)}</strong>
            </li>)}</ul>}
          <div className="flex justify-between items-center gap-2 mt-3 text-xs text-slate-500">
            <span>{uk ? 'Сторінка' : 'Page'} {page + 1}</span><div className="flex gap-2"><button disabled={page === 0} className={button} onClick={() => setPage(value => value - 1)}>{uk ? 'Назад' : 'Previous'}</button>
              <button disabled={!result?.hasNext} className={button} onClick={() => setPage(value => value + 1)}>{uk ? 'Далі' : 'Next'}</button></div>
          </div>
        </>}
  </section>;
};
