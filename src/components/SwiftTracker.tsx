import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type { Language } from '../types';
import { formatOperationMinor } from '../api/accountOperations';
import { getSwiftTracking, swiftFeeTotals } from '../api/swiftTracking';
import type { SwiftTracking, SwiftTrackingStatus } from '../api/swiftTracking';

const STATUS: Record<SwiftTrackingStatus, [en: string, uk: string, dot: string]> = {
  SENT: ['Sent by the bank', 'Відправлено банком', 'bg-blue-500'],
  ACSP: ['In progress', 'Виконується', 'bg-blue-500'],
  PDNG: ['On hold at a bank', 'Очікує в банку', 'bg-amber-500'],
  ACCC: ['Credited to the payee', 'Зараховано отримувачу', 'bg-emerald-500'],
  RJCT: ['Rejected', 'Відхилено', 'bg-red-500'],
  RETN: ['Funds are being returned', 'Кошти повертаються', 'bg-red-500'],
};
const REASON: Record<string, [en: string, uk: string]> = {
  G000: ['Passed to the next bank', 'Передано наступному банку'],
  G001: ['Passed to a bank without tracking', 'Передано банку без відстеження'],
  G002: ['Credit may not be confirmed today', 'Зарахування можуть підтвердити не сьогодні'],
  G003: ['The bank is waiting for documents', 'Банк очікує документи'],
  G004: ['The bank is waiting for funds', 'Банк очікує надходження коштів'],
};

export const SwiftTracker: React.FC<{ paymentId: string; language: Language }> = ({ paymentId, language }) => {
  const uk = language === 'uk';
  const [tracking, setTracking] = useState<SwiftTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setLoading(true); setFailed(false);
    void getSwiftTracking(paymentId, request.signal)
      .then(value => { if (!request.signal.aborted) setTracking(value); })
      .catch(() => { if (!request.signal.aborted) setFailed(true); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [paymentId, reload]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(tracking!.uetr!); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* the identifier stays selectable */ }
  };
  const fees = tracking ? swiftFeeTotals(tracking.events) : [];
  const text = 'text-xs text-slate-500';
  return <section className="border-t border-slate-100 pt-4" aria-label={uk ? 'Відстеження SWIFT' : 'SWIFT tracking'}>
    <div className="mb-3 flex items-center justify-between gap-3">
      <h4 className="text-sm font-bold text-slate-700">{uk ? 'Відстеження SWIFT' : 'SWIFT tracking'}</h4>
      <button type="button" disabled={loading} onClick={() => setReload(value => value + 1)} aria-label={uk ? 'Оновити відстеження' : 'Refresh tracking'} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /></button>
    </div>
    {failed ? <p role="alert" className="text-xs text-red-600">{uk ? 'Відстеження тимчасово недоступне. Спробуйте оновити.' : 'Tracking is temporarily unavailable. Try refreshing.'}</p>
      : !tracking ? <p role="status" className={text}>{uk ? 'Завантаження…' : 'Loading…'}</p>
        : !tracking.uetr ? <p className={text}>{uk ? 'Відстеження з’явиться після відправлення платежу в банк.' : 'Tracking starts once the payment is sent to the bank.'}</p>
          : <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs"><span className="text-slate-500">UETR</span><span className="break-all font-mono text-slate-800">{tracking.uetr}</span>
              <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1 text-blue-600 hover:underline">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? (uk ? 'Скопійовано' : 'Copied') : (uk ? 'Копіювати' : 'Copy')}</button></div>
            {tracking.events[0]?.reasonCode === 'G001' && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{uk ? 'Платіж передано банку, який не повідомляє про рух коштів. Оновлень може більше не бути, навіть якщо гроші вже зараховано.' : 'The payment was passed to a bank that does not report tracking. There may be no further updates even if the money has been credited.'}</p>}
            {!tracking.events.length ? <p className={text}>{uk ? 'Банки ще не повідомили про рух платежу.' : 'No bank has reported progress yet.'}</p>
              : <ol className="space-y-4">{tracking.events.map(event => {
                const status = STATUS[event.status];
                const reason = event.reasonCode ? REASON[event.reasonCode] : undefined;
                return <li key={event.id} className="flex gap-3 text-sm">
                  <span aria-hidden="true" className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${status[2]}`} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-800">{status[uk ? 1 : 0]}</p>
                    {event.reasonCode && <p className={text}>{reason ? `${reason[uk ? 1 : 0]} (${event.reasonCode})` : `${uk ? 'Код банку' : 'Bank code'} ${event.reasonCode}`}</p>}
                    <p className="mt-0.5 font-mono text-xs text-slate-500">{event.agentBic}{event.nextAgentBic ? ` → ${event.nextAgentBic}` : ''}</p>
                    {(event.amountMinor != null || event.feeMinor != null) && <p className={`mt-0.5 ${text}`}>{[
                      event.amountMinor != null ? `${uk ? 'Сума' : 'Amount'} ${formatOperationMinor(event.amountMinor, event.currency!, language)}` : '',
                      event.feeMinor != null ? `${uk ? 'комісія' : 'fee'} ${formatOperationMinor(event.feeMinor, event.feeCurrency!, language)}` : '',
                    ].filter(Boolean).join(', ')}</p>}
                  </div>
                  <time className="shrink-0 text-xs text-slate-500">{new Date(event.reportedAt).toLocaleString(uk ? 'uk-UA' : 'en-GB', { timeZone: 'Europe/Kyiv', dateStyle: 'short', timeStyle: 'short' })}</time>
                </li>;
              })}</ol>}
            {fees.length > 0 && <p className={text}>{uk ? 'Утримано банками' : 'Deducted by banks'}: <strong className="text-slate-800">{fees.map(fee => formatOperationMinor(fee.minor, fee.currency, language)).join(' + ')}</strong></p>}
          </div>}
  </section>;
};
