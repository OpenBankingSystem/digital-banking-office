import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { PagePanel } from './PagePanel';
import { usePageBack } from '../navigation';
import { Layers, Loader2, AlertCircle, CheckCircle, CalendarClock, PenLine } from 'lucide-react';
import { BankAccount, Language } from '../types';
import { creditsApi, isAuthenticated } from '../api';
import type { CreditProductResponse, CreditResponse, InstallmentResponse } from '../api/credits';
import { SignDialog } from '../signing';
import type { SignResult } from '../signing';

interface CreditsViewProps {
  currentLanguage: Language;
  currentAccountsList: BankAccount[];
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

function money(n: number | null | undefined, currency: string): string {
  if (n == null) return '—';
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${currency}`;
}

export const CreditsView: React.FC<CreditsViewProps> = ({
  currentLanguage,
  currentAccountsList,
  addNotification,
}) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [products, setProducts] = useState<CreditProductResponse[]>([]);
  const [credits, setCredits] = useState<CreditResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Application page
  const [applyProduct, setApplyProduct] = useState<CreditProductResponse | null>(null);
  const [amount, setAmount] = useState<number>(0);
  const [termMonths, setTermMonths] = useState<number>(12);
  const [disbursementIban, setDisbursementIban] = useState<string>(currentAccountsList[0]?.iban || '');
  const [submitting, setSubmitting] = useState(false);

  // schedule + repayment
  const [scheduleCredit, setScheduleCredit] = useState<CreditResponse | null>(null);
  const [schedule, setSchedule] = useState<InstallmentResponse[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [repayAmount, setRepayAmount] = useState<number>(0);
  // sign
  const [signTarget, setSignTarget] = useState<CreditResponse | null>(null);

  const openSchedule = async (c: CreditResponse) => {
    setScheduleCredit(c);
    setSchedule([]);
    setRepayAmount(0);
    setScheduleLoading(true);
    try {
      setSchedule(await creditsApi.creditSchedule(c.id));
    } catch {
      addNotification('Could not load schedule.', 'Не вдалося завантажити графік.', 'alert');
    } finally {
      setScheduleLoading(false);
    }
  };

  const doRepay = async () => {
    if (!scheduleCredit || repayAmount <= 0) return;
    try {
      await creditsApi.registerRepayment(scheduleCredit.id, repayAmount);
      addNotification('Repayment registered.', 'Погашення зареєстровано.', 'success');
      setSchedule(await creditsApi.creditSchedule(scheduleCredit.id));
      setRepayAmount(0);
      await reload();
    } catch (err) {
      const forbidden = (err as { status?: number })?.status === 403;
      addNotification(
        forbidden ? 'Repayment is a bank-side action (no permission).' : 'Could not register repayment.',
        forbidden ? 'Реєстрація погашення — дія банку (немає прав).' : 'Не вдалося зареєструвати погашення.',
        'alert',
      );
    }
  };

  const handleSigned = async (result: SignResult) => {
    if (!signTarget) return;
    const cert = result.certInfo;
    await creditsApi.signCredit(signTarget.id, result.signature, {
      subjectDn: cert.subjectDN || undefined,
      serial: cert.serial || undefined,
      issuer: cert.issuer || undefined,
    });
    addNotification(
      `Credit application signed (${result.engine}).`,
      `Заявку на кредит підписано (${result.engine}).`,
      'success',
    );
  };

  const reload = async () => {
    if (!live) {
      setError(uk
        ? 'Кредити доступні після входу в систему.'
        : 'Credits are available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [prods, mine] = await Promise.all([
        creditsApi.listProducts(),
        creditsApi.listCredits(),
      ]);
      setProducts(prods);
      setCredits(mine);
    } catch {
      setError(uk ? 'Не вдалося завантажити дані кредитів.' : 'Could not load credit data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const openApply = (p: CreditProductResponse) => {
    setApplyProduct(p);
    setAmount(p.minAmount ?? 0);
    setTermMonths(p.minTermMonths ?? 12);
    setDisbursementIban(currentAccountsList.find((a) => a.currency === p.currency)?.iban
      || currentAccountsList[0]?.iban || '');
  };

  const submitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyProduct || !disbursementIban || amount <= 0) return;
    setSubmitting(true);
    try {
      const created = await creditsApi.applyCredit({
        productId: applyProduct.id,
        amount,
        termMonths,
        disbursementIban,
      });
      await creditsApi.submitCredit(created.id);
      addNotification(
        `Credit application for ${money(amount, applyProduct.currency)} submitted.`,
        `Заявку на кредит ${money(amount, applyProduct.currency)} подано.`,
        'success',
      );
      setApplyProduct(null);
      await reload();
    } catch {
      addNotification(
        'Credit application failed.',
        'Не вдалося подати заявку на кредит.',
        'alert',
      );
    } finally {
      setSubmitting(false);
    }
  };

  usePageBack(Boolean(applyProduct || scheduleCredit), () => { setApplyProduct(null); setScheduleCredit(null); });

  if (applyProduct) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Заявка на кредит' : 'Credit application'} onBack={() => setApplyProduct(null)} busy={submitting}>
        <form onSubmit={submitApplication} className="max-w-4xl space-y-5">
          <p className="text-xs font-bold text-slate-700">{applyProduct.name} • {applyProduct.interestRate}% • {applyProduct.currency}</p>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Сума' : 'Amount'}</label>
            <input type="number" min={0} value={amount} onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Термін (місяців)' : 'Term (months)'}</label>
            <input type="number" min={1} value={termMonths} onChange={(e) => setTermMonths(Number(e.target.value))}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Рахунок зарахування' : 'Disbursement account'}</label>
            <select value={disbursementIban} onChange={(e) => setDisbursementIban(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
              {currentAccountsList.map((a) => (
                <option key={a.id} value={a.iban}>{a.name} • {a.iban} ({a.currency})</option>
              ))}
            </select>
          </div>

          <button type="submit" disabled={submitting}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            {uk ? 'Підписати та подати' : 'Submit application'}
          </button>
        </form>
      </PagePanel>
    );
  }

  if (scheduleCredit) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Графік погашення' : 'Repayment schedule'} onBack={() => setScheduleCredit(null)}>
        <div className="space-y-5">
          {scheduleLoading ? (
            <div className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> {uk ? 'Завантаження…' : 'Loading…'}</div>
          ) : schedule.length === 0 ? (
            <p className="text-xs text-slate-400">{uk ? 'Графік недоступний (кредит ще не видано).' : 'No schedule (credit not disbursed yet).'}</p>
          ) : (
            <div className="border border-slate-100 rounded-xl overflow-hidden">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 text-slate-500"><tr className="text-left">
                  <th className="p-2 font-bold">#</th><th className="p-2 font-bold">{uk ? 'Дата' : 'Date'}</th>
                  <th className="p-2 font-bold text-right">{uk ? 'Тіло' : 'Principal'}</th>
                  <th className="p-2 font-bold text-right">{uk ? '%' : 'Interest'}</th>
                  <th className="p-2 font-bold text-right">{uk ? 'Разом' : 'Total'}</th>
                  <th className="p-2 font-bold">{uk ? 'Статус' : 'Status'}</th>
                </tr></thead>
                <tbody>
                  {schedule.map((i) => (
                    <tr key={i.id} className="border-t border-slate-100">
                      <td className="p-2 font-mono">{i.installmentNumber}</td>
                      <td className="p-2 font-mono">{i.dueDate}</td>
                      <td className="p-2 text-right">{money(i.principalDue, scheduleCredit.currency)}</td>
                      <td className="p-2 text-right">{money(i.interestDue, scheduleCredit.currency)}</td>
                      <td className="p-2 text-right font-bold">{money(i.totalDue, scheduleCredit.currency)}</td>
                      <td className="p-2">{i.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-slate-100 pt-3 flex items-end gap-2">
            <div className="flex-grow">
              <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Сума погашення' : 'Repayment amount'}</label>
              <input type="number" min={0} value={repayAmount} onChange={(e) => setRepayAmount(Number(e.target.value))} className="w-full text-xs p-2.5 border border-slate-200 rounded-xl bg-white font-medium" />
            </div>
            <button onClick={doRepay} disabled={repayAmount <= 0} className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer">
              {uk ? 'Погасити' : 'Repay'}
            </button>
          </div>
        </div>
      </PagePanel>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-7">
      <div className="flex items-center space-x-3 border-b border-slate-100 pb-4">
        <Layers className="w-8 h-8 text-blue-600" />
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
            {uk ? 'Комерційні кредити' : 'Commercial Loans'}
          </h2>
          <p className="text-xs text-slate-500 font-medium">
            {uk ? 'Ваші кредити та доступні кредитні продукти' : 'Your credits and available credit products'}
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

      {/* My credits */}
      {credits.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {uk ? 'Мої кредити' : 'My credits'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {credits.map((c) => (
              <div key={c.id} className="p-4 border border-slate-100 rounded-2xl bg-white shadow-sm">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-extrabold text-slate-800">{c.productName || c.productCode || c.creditType}</span>
                  <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {c.status}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Заборгованість' : 'Outstanding'}</span>
                    <span className="font-bold text-slate-700">{money(c.balance?.outstandingPrincipal ?? c.balance?.principalAmount, c.currency)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Ставка' : 'Rate'}</span>
                    <span className="font-bold text-slate-700">{c.terms?.interestRate != null ? `${c.terms.interestRate}%` : '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Термін' : 'Term'}</span>
                    <span className="font-bold text-slate-700">{c.terms?.termMonths ? `${c.terms.termMonths} ${uk ? 'міс.' : 'mo'}` : '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{uk ? 'Погашення до' : 'Maturity'}</span>
                    <span className="font-bold text-slate-700">{c.maturityDate || '—'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3 flex-wrap">
                  <button onClick={() => openSchedule(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-[10px] font-bold cursor-pointer">
                    <CalendarClock className="w-3 h-3" /> {uk ? 'Графік' : 'Schedule'}
                  </button>
                  <button onClick={() => setSignTarget(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold cursor-pointer">
                    <PenLine className="w-3 h-3" /> {uk ? 'Підписати' : 'Sign'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Product catalogue */}
      <div className="space-y-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {uk ? 'Доступні продукти' : 'Available products'}
        </h3>
        {products.length === 0 && !loading ? (
          <p className="text-xs text-slate-400 font-medium">
            {uk ? 'Немає доступних кредитних продуктів.' : 'No credit products available.'}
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
                    <span className="text-slate-400 block">{uk ? 'Валюта' : 'Currency'}</span>
                    <span className="font-bold text-slate-700">{p.currency}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-400 block">{uk ? 'Сума' : 'Amount'}</span>
                    <span className="font-bold text-slate-700">
                      {money(p.minAmount, p.currency)} – {money(p.maxAmount, p.currency)}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => openApply(p)}
                  disabled={!live}
                  className="mt-auto py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold rounded-xl uppercase tracking-wider cursor-pointer transition-all"
                >
                  {uk ? 'Подати заявку' : 'Apply'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Schedule + repayment */}

      <SignDialog
        currentLanguage={currentLanguage}
        open={!!signTarget}
        title={uk ? 'Підписання заявки на кредит' : 'Sign credit application'}
        payload={signTarget ? `credit:${signTarget.id}` : ''}
        onClose={() => setSignTarget(null)}
        onSigned={handleSigned}
      />
    </motion.div>
  );
};
