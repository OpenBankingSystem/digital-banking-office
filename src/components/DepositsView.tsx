import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { PagePanel } from './PagePanel';
import { usePageBack } from '../navigation';
import { Coins, Loader2, AlertCircle, CheckCircle, CalendarClock, PenLine } from 'lucide-react';
import { BankAccount, Language } from '../types';
import { depositsApi, isAuthenticated } from '../api';
import type { AccrualScheduleResponse } from '../api/deposits';
import { SignDialog } from '../signing';
import type { SignResult } from '../signing';
import type { DepositProductResponse, DepositResponse } from '../api/deposits';

interface DepositsViewProps {
  currentLanguage: Language;
  currentAccountsList: BankAccount[];
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

function money(n: number | null | undefined, currency: string): string {
  if (n == null) return '—';
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${currency}`;
}

export const DepositsView: React.FC<DepositsViewProps> = ({
  currentLanguage,
  currentAccountsList,
  addNotification,
}) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [products, setProducts] = useState<DepositProductResponse[]>([]);
  const [deposits, setDeposits] = useState<DepositResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [openProduct, setOpenProduct] = useState<DepositProductResponse | null>(null);
  const [amount, setAmount] = useState<number>(0);
  const [principalIban, setPrincipalIban] = useState<string>(currentAccountsList[0]?.iban || '');
  const [submitting, setSubmitting] = useState(false);

  // schedule + sign
  const [scheduleDeposit, setScheduleDeposit] = useState<DepositResponse | null>(null);
  const [schedule, setSchedule] = useState<AccrualScheduleResponse[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [signTarget, setSignTarget] = useState<DepositResponse | null>(null);

  const openSchedule = async (d: DepositResponse) => {
    setScheduleDeposit(d);
    setSchedule([]);
    setScheduleLoading(true);
    try {
      setSchedule(await depositsApi.depositSchedule(d.id));
    } catch {
      addNotification('Could not load schedule.', 'Не вдалося завантажити графік.', 'alert');
    } finally {
      setScheduleLoading(false);
    }
  };

  const handleSigned = async (result: SignResult) => {
    if (!signTarget) return;
    const cert = result.certInfo;
    await depositsApi.signDeposit(signTarget.id, result.signature, {
      subjectDn: cert.subjectDN || undefined,
      serial: cert.serial || undefined,
      issuer: cert.issuer || undefined,
    });
    addNotification(
      `Deposit application signed (${result.engine}).`,
      `Заявку на депозит підписано (${result.engine}).`,
      'success',
    );
  };

  const reload = async () => {
    if (!live) {
      setError(uk ? 'Депозити доступні після входу в систему.' : 'Deposits are available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [prods, mine] = await Promise.all([
        depositsApi.listProducts(),
        depositsApi.listDeposits(),
      ]);
      setProducts(prods);
      setDeposits(mine);
    } catch {
      setError(uk ? 'Не вдалося завантажити дані депозитів.' : 'Could not load deposit data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const startOpen = (p: DepositProductResponse) => {
    setOpenProduct(p);
    setAmount(p.minAmount ?? 0);
    setPrincipalIban(currentAccountsList.find((a) => a.currency === p.currency)?.iban
      || currentAccountsList[0]?.iban || '');
  };

  const submitOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openProduct || !principalIban || amount <= 0) return;
    setSubmitting(true);
    try {
      const created = await depositsApi.openDeposit({
        productId: openProduct.id,
        amount,
        principalIban,
      });
      await depositsApi.submitDeposit(created.id);
      addNotification(
        `Deposit application for ${money(amount, openProduct.currency)} submitted.`,
        `Заявку на депозит ${money(amount, openProduct.currency)} подано.`,
        'success',
      );
      setOpenProduct(null);
      await reload();
    } catch {
      addNotification('Deposit application failed.', 'Не вдалося подати заявку на депозит.', 'alert');
    } finally {
      setSubmitting(false);
    }
  };

  usePageBack(Boolean(openProduct || scheduleDeposit), () => { setOpenProduct(null); setScheduleDeposit(null); });

  if (openProduct) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Відкриття депозиту' : 'Open deposit'} onBack={() => setOpenProduct(null)} busy={submitting}>
        <form onSubmit={submitOpen} className="max-w-4xl space-y-5">
          <p className="text-xs font-bold text-slate-700">{openProduct.name} • {openProduct.interestRate}% • {openProduct.termDays} {uk ? 'дн.' : 'days'}</p>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Сума' : 'Amount'}</label>
            <input type="number" min={0} value={amount} onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Рахунок списання' : 'Principal account'}</label>
            <select value={principalIban} onChange={(e) => setPrincipalIban(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
              {currentAccountsList.map((a) => (
                <option key={a.id} value={a.iban}>{a.name} • {a.iban} ({a.currency})</option>
              ))}
            </select>
          </div>

          <button type="submit" disabled={submitting}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            {uk ? 'Підписати та відкрити' : 'Submit application'}
          </button>
        </form>
      </PagePanel>
    );
  }

  if (scheduleDeposit) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Графік нарахування %' : 'Interest accrual schedule'} onBack={() => setScheduleDeposit(null)}>
        <div className="space-y-5">
          {scheduleLoading ? (
            <div className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> {uk ? 'Завантаження…' : 'Loading…'}</div>
          ) : schedule.length === 0 ? (
            <p className="text-xs text-slate-400">{uk ? 'Графік недоступний.' : 'No schedule available.'}</p>
          ) : (
            <div className="border border-slate-100 rounded-xl overflow-hidden">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 text-slate-500"><tr className="text-left">
                  <th className="p-2 font-bold">#</th><th className="p-2 font-bold">{uk ? 'Період з' : 'From'}</th>
                  <th className="p-2 font-bold">{uk ? 'по' : 'To'}</th>
                  <th className="p-2 font-bold text-right">{uk ? 'Нараховано %' : 'Accrued'}</th>
                </tr></thead>
                <tbody>
                  {schedule.map((s) => (
                    <tr key={s.number} className="border-t border-slate-100">
                      <td className="p-2 font-mono">{s.number}</td>
                      <td className="p-2 font-mono">{s.periodFrom}</td>
                      <td className="p-2 font-mono">{s.periodTo}</td>
                      <td className="p-2 text-right font-bold text-emerald-600">{money(s.accruedInterest, scheduleDeposit.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </PagePanel>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-7">
      <div className="flex items-center space-x-3 border-b border-slate-100 pb-4">
        <Coins className="w-8 h-8 text-blue-600" />
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
            {uk ? 'Депозити та заощадження' : 'Deposits & Savings'}
          </h2>
          <p className="text-xs text-slate-500 font-medium">
            {uk ? 'Ваші депозити та доступні депозитні продукти' : 'Your deposits and available deposit products'}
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

      {deposits.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {uk ? 'Мої депозити' : 'My deposits'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {deposits.map((d) => (
              <div key={d.id} className="p-4 border border-slate-100 rounded-2xl bg-white shadow-sm">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-extrabold text-slate-800">{d.productName || d.productCode}</span>
                  <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{d.status}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Залишок' : 'Balance'}</span>
                    <span className="font-bold text-slate-700">{money(d.balance?.currentBalance ?? d.balance?.initialAmount, d.currency)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Ставка' : 'Rate'}</span>
                    <span className="font-bold text-slate-700">{d.conditions?.interestRate != null ? `${d.conditions.interestRate}%` : '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Нараховані %' : 'Accrued'}</span>
                    <span className="font-bold text-emerald-600">{money(d.balance?.accruedInterest, d.currency)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Закриття' : 'Closes'}</span>
                    <span className="font-bold text-slate-700">{d.term?.expectedCloseDate || '—'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3 flex-wrap">
                  <button onClick={() => openSchedule(d)} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-[10px] font-bold cursor-pointer">
                    <CalendarClock className="w-3 h-3" /> {uk ? 'Графік нарахувань' : 'Accruals'}
                  </button>
                  <button onClick={() => setSignTarget(d)} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold cursor-pointer">
                    <PenLine className="w-3 h-3" /> {uk ? 'Підписати' : 'Sign'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {uk ? 'Доступні продукти' : 'Available products'}
        </h3>
        {products.length === 0 && !loading ? (
          <p className="text-xs text-slate-400 font-medium">
            {uk ? 'Немає доступних депозитних продуктів.' : 'No deposit products available.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {products.map((p) => (
              <div key={p.id} className="p-4 border border-slate-150 rounded-2xl bg-slate-50/40 flex flex-col">
                <span className="text-xs font-extrabold text-slate-900">{p.name}</span>
                <span className="text-[10px] text-slate-500 mt-1 line-clamp-2 flex-grow">{p.description || ''}</span>
                <div className="grid grid-cols-2 gap-2 text-[10.5px] my-3">
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Ставка' : 'Rate'}</span>
                    <span className="font-bold text-blue-600">{p.interestRate}%</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Термін' : 'Term'}</span>
                    <span className="font-bold text-slate-700">{p.termDays} {uk ? 'дн.' : 'days'}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-400 block">{uk ? 'Сума' : 'Amount'}</span>
                    <span className="font-bold text-slate-700">{money(p.minAmount, p.currency)} – {money(p.maxAmount, p.currency)}</span>
                  </div>
                </div>
                <button
                  onClick={() => startOpen(p)}
                  disabled={!live}
                  className="mt-auto py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold rounded-xl uppercase tracking-wider cursor-pointer transition-all"
                >
                  {uk ? 'Відкрити депозит' : 'Open deposit'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <SignDialog
        currentLanguage={currentLanguage}
        open={!!signTarget}
        title={uk ? 'Підписання заявки на депозит' : 'Sign deposit application'}
        payload={signTarget ? `deposit:${signTarget.id}` : ''}
        onClose={() => setSignTarget(null)}
        onSigned={handleSigned}
      />
    </motion.div>
  );
};
