import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { FolderKanban, Loader2, AlertCircle, ArrowRight } from 'lucide-react';
import { Language } from '../types';
import { creditsApi, depositsApi, isAuthenticated } from '../api';
import type { CreditResponse } from '../api/credits';
import type { DepositResponse } from '../api/deposits';

interface ApplicationsViewProps {
  currentLanguage: Language;
  onNavigate: (tab: string) => void;
}

// Lifecycle states that still represent an open application (not a live product).
const CREDIT_APPLICATION_STATES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELED'];
const DEPOSIT_APPLICATION_STATES = ['DRAFT', 'SUBMITTED', 'REJECTED', 'CANCELED'];

function badgeClass(status: string): string {
  const s = status.toUpperCase();
  if (s === 'REJECTED' || s === 'CANCELED') return 'bg-red-50 border border-red-100 text-red-700';
  if (s === 'APPROVED') return 'bg-emerald-50 border border-emerald-100 text-emerald-700';
  if (s === 'SUBMITTED') return 'bg-amber-50 border border-amber-100 text-amber-700';
  return 'bg-slate-100 text-slate-600';
}

export const ApplicationsView: React.FC<ApplicationsViewProps> = ({ currentLanguage, onNavigate }) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [credits, setCredits] = useState<CreditResponse[]>([]);
  const [deposits, setDeposits] = useState<DepositResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!live) {
      setError(uk ? 'Заявки доступні після входу в систему.' : 'Requests are available after signing in.');
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [c, d] = await Promise.all([creditsApi.listCredits(), depositsApi.listDeposits()]);
        if (cancelled) return;
        setCredits(c.filter((x) => CREDIT_APPLICATION_STATES.includes(x.status.toUpperCase())));
        setDeposits(d.filter((x) => DEPOSIT_APPLICATION_STATES.includes(x.status.toUpperCase())));
      } catch {
        if (!cancelled) setError(uk ? 'Не вдалося завантажити заявки.' : 'Could not load requests.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-7">
      <div className="flex items-center space-x-3 border-b border-slate-100 pb-4">
        <FolderKanban className="w-8 h-8 text-blue-600" />
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
            {uk ? 'Кредитні / Депозитні заявки' : 'Loan & Deposit Requests'}
          </h2>
          <p className="text-xs text-slate-500 font-medium">
            {uk ? 'Статус ваших поданих заявок' : 'Status of your submitted applications'}
          </p>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
          <Loader2 className="w-4 h-4 animate-spin" /> {uk ? 'Завантаження…' : 'Loading…'}
        </div>
      )}

      {error && (
        <div className="p-4 border border-amber-100 bg-amber-50/40 text-amber-800 rounded-xl text-xs font-medium flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Credit requests */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {uk ? 'Кредитні заявки' : 'Credit requests'}
          </h3>
          <button onClick={() => onNavigate('loans')} className="text-[11px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer flex items-center gap-1">
            {uk ? 'Подати нову' : 'New'} <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        {credits.length === 0 && !loading ? (
          <p className="text-xs text-slate-400 font-medium">{uk ? 'Немає активних кредитних заявок.' : 'No active credit requests.'}</p>
        ) : (
          <div className="space-y-2">
            {credits.map((c) => (
              <div key={c.id} className="flex justify-between items-center p-3 border border-slate-100 rounded-xl bg-white">
                <span className="text-xs font-bold text-slate-700">{c.productName || c.productCode || c.creditType}</span>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {c.balance?.principalAmount != null ? `${c.balance.principalAmount.toLocaleString()} ${c.currency}` : ''}
                  </span>
                  <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${badgeClass(c.status)}`}>{c.status}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Deposit requests */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {uk ? 'Депозитні заявки' : 'Deposit requests'}
          </h3>
          <button onClick={() => onNavigate('deposits')} className="text-[11px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer flex items-center gap-1">
            {uk ? 'Подати нову' : 'New'} <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        {deposits.length === 0 && !loading ? (
          <p className="text-xs text-slate-400 font-medium">{uk ? 'Немає активних депозитних заявок.' : 'No active deposit requests.'}</p>
        ) : (
          <div className="space-y-2">
            {deposits.map((d) => (
              <div key={d.id} className="flex justify-between items-center p-3 border border-slate-100 rounded-xl bg-white">
                <span className="text-xs font-bold text-slate-700">{d.productName || d.productCode}</span>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {d.balance?.initialAmount != null ? `${d.balance.initialAmount.toLocaleString()} ${d.currency}` : ''}
                  </span>
                  <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${badgeClass(d.status)}`}>{d.status}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
};
