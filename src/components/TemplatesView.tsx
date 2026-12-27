import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { PagePanel } from './PagePanel';
import { usePageBack } from '../navigation';
import { Filter, Loader2, Plus, Trash2, AlertCircle } from 'lucide-react';
import { BankAccount, Language } from '../types';
import { templatesApi, isAuthenticated } from '../api';
import type { PaymentTemplateKind, PaymentTemplateResponse } from '../api/templates';

interface TemplatesViewProps {
  currentLanguage: Language;
  currentAccountsList: BankAccount[];
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

const KINDS: PaymentTemplateKind[] = ['DOMESTIC', 'SWIFT', 'INTERNAL'];

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  currentLanguage,
  currentAccountsList,
  addNotification,
}) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [templates, setTemplates] = useState<PaymentTemplateResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // create form
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PaymentTemplateKind>('DOMESTIC');
  const [payerAccountId, setPayerAccountId] = useState<string>(currentAccountsList[0]?.id || '');
  const [amount, setAmount] = useState<number>(0);
  const [counterpartyName, setCounterpartyName] = useState('');
  const [counterpartyIban, setCounterpartyIban] = useState('');
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reload = async () => {
    if (!live) {
      setError(uk ? 'Шаблони доступні після входу в систему.' : 'Templates are available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setTemplates(await templatesApi.listTemplates());
    } catch {
      setError(uk ? 'Не вдалося завантажити шаблони.' : 'Could not load templates.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const acc = currentAccountsList.find((a) => a.id === payerAccountId);
    setSubmitting(true);
    try {
      await templatesApi.createTemplate({
        name: name.trim(),
        kind,
        payerAccountId: payerAccountId || null,
        amount: amount || null,
        currency: acc?.currency || null,
        payload: {
          counterpartyName: counterpartyName || undefined,
          counterpartyIban: counterpartyIban || undefined,
          purpose: purpose || undefined,
        },
      });
      addNotification(
        `Payment template "${name}" saved.`,
        `Шаблон платежу "${name}" збережено.`,
        'success',
      );
      setCreating(false);
      setName(''); setAmount(0); setCounterpartyName(''); setCounterpartyIban(''); setPurpose('');
      await reload();
    } catch {
      addNotification('Could not save template.', 'Не вдалося зберегти шаблон.', 'alert');
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (t: PaymentTemplateResponse) => {
    try {
      await templatesApi.deleteTemplate(t.id);
      setTemplates((prev) => prev.filter((x) => x.id !== t.id));
      addNotification(`Template "${t.name}" deleted.`, `Шаблон "${t.name}" видалено.`, 'info');
    } catch {
      addNotification('Could not delete template.', 'Не вдалося видалити шаблон.', 'alert');
    }
  };

  usePageBack(Boolean(creating), () => setCreating(false));

  if (creating) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Новий шаблон' : 'New template'} onBack={() => setCreating(false)} busy={submitting}>
        <form onSubmit={submit} className="max-w-4xl space-y-5">
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Назва' : 'Name'}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Тип' : 'Kind'}</label>
              <select value={kind} onChange={(e) => setKind(e.target.value as PaymentTemplateKind)}
                className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
                {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Сума' : 'Amount'}</label>
              <input type="number" min={0} value={amount} onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
            </div>
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Рахунок списання' : 'Payer account'}</label>
            <select value={payerAccountId} onChange={(e) => setPayerAccountId(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
              {currentAccountsList.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Контрагент' : 'Counterparty'}</label>
            <input value={counterpartyName} onChange={(e) => setCounterpartyName(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium mb-2" placeholder={uk ? 'Назва' : 'Name'} />
            <input value={counterpartyIban} onChange={(e) => setCounterpartyIban(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" placeholder="IBAN" />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Призначення' : 'Purpose'}</label>
            <input value={purpose} onChange={(e) => setPurpose(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>

          <button type="submit" disabled={submitting}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {uk ? 'Зберегти шаблон' : 'Save template'}
          </button>
        </form>
      </PagePanel>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4 gap-3 flex-wrap">
        <div className="flex items-center space-x-3">
          <Filter className="w-8 h-8 text-blue-600" />
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
              {uk ? 'Мої шаблони' : 'My Templates'}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              {uk ? 'Збережені пресети платіжної форми' : 'Saved payment-form presets'}
            </p>
          </div>
        </div>
        <button
          onClick={() => setCreating(true)}
          disabled={!live}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
        >
          <Plus className="w-4 h-4" /> {uk ? 'Новий шаблон' : 'New template'}
        </button>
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

      {!loading && templates.length === 0 && !error ? (
        <p className="text-xs text-slate-400 font-medium">
          {uk ? 'Ще немає збережених шаблонів.' : 'No saved templates yet.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.map((t) => (
            <div key={t.id} className="p-4 border border-slate-100 rounded-2xl bg-white shadow-sm flex justify-between items-start">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-extrabold text-slate-800">{t.name}</span>
                  <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{t.kind}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {t.amount != null ? `${t.amount.toLocaleString()} ${t.currency || ''}` : (uk ? 'Без суми' : 'No amount')}
                  {t.payload?.counterpartyName ? ` • ${String(t.payload.counterpartyName)}` : ''}
                </p>
              </div>
              <button
                onClick={() => remove(t)}
                className="p-1.5 text-slate-300 hover:text-red-500 cursor-pointer transition-colors"
                title={uk ? 'Видалити' : 'Delete'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

    </motion.div>
  );
};
