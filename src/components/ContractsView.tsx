import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PagePanel } from './PagePanel';
import { usePageBack } from '../navigation';
import {
  FileCheck, Loader2, AlertCircle, Plus, Send, Ban, PenLine, Link2, ChevronDown, ChevronRight,
} from 'lucide-react';
import { Language } from '../types';
import { contractsApi, isAuthenticated } from '../api';
import type {
  ContractCategory, ContractResponse, ContractStatus, DocumentTemplateResponse,
  PartyResponse, SigningLinkResponse,
} from '../api/contracts';
import { SignDialog } from '../signing';
import type { CertInfo, SignResult } from '../signing';

interface ContractsViewProps {
  currentLanguage: Language;
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

const CATEGORIES: ContractCategory[] = [
  'FINANCIAL', 'OBLIGATION', 'COOPERATION', 'SERVICES', 'PROPERTY_LEASE', 'INTERMEDIARY',
  'EMPLOYMENT', 'CIVIL_LAW', 'CORPORATE', 'SALE_SUPPLY', 'NDA', 'OTHER',
];

const STATUS_STYLE: Record<ContractStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-600',
  SENT: 'bg-blue-50 text-blue-700 border border-blue-100',
  PARTIALLY_SIGNED: 'bg-amber-50 text-amber-700 border border-amber-100',
  SIGNED: 'bg-emerald-50 text-emerald-700 border border-emerald-100',
  CANCELLED: 'bg-red-50 text-red-600 border border-red-100',
  EXPIRED: 'bg-slate-100 text-slate-400',
};

export const ContractsView: React.FC<ContractsViewProps> = ({ currentLanguage, addNotification }) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [contracts, setContracts] = useState<ContractResponse[]>([]);
  const [statusFilter, setStatusFilter] = useState<ContractStatus | ''>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [signingContract, setSigningContract] = useState<ContractResponse | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [parties, setParties] = useState<Record<string, PartyResponse[]>>({});
  const [links, setLinks] = useState<Record<string, SigningLinkResponse[]>>({});

  // Creation page
  const [creating, setCreating] = useState(false);
  const [templates, setTemplates] = useState<DocumentTemplateResponse[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [title, setTitle] = useState('');
  const [number, setNumber] = useState('');
  const [category, setCategory] = useState<ContractCategory>('SERVICES');
  const [cpName, setCpName] = useState('');
  const [cpEmail, setCpEmail] = useState('');
  const [cpType, setCpType] = useState<'LEGAL' | 'NATURAL'>('LEGAL');
  const [submitting, setSubmitting] = useState(false);

  const reload = async () => {
    if (!live) {
      setError(uk ? 'Контракти доступні після входу в систему.' : 'Contracts are available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setContracts(await contractsApi.listContracts(statusFilter || undefined));
    } catch {
      setError(uk ? 'Не вдалося завантажити контракти.' : 'Could not load contracts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, statusFilter]);

  const toggleExpand = async (c: ContractResponse) => {
    if (expandedId === c.id) { setExpandedId(null); return; }
    setExpandedId(c.id);
    if (!parties[c.id]) {
      try {
        const p = await contractsApi.getParties(c.id);
        setParties((prev) => ({ ...prev, [c.id]: p }));
      } catch { /* ignore */ }
    }
    if (!links[c.id] && c.status !== 'DRAFT') {
      try {
        const l = await contractsApi.getLinks(c.id);
        setLinks((prev) => ({ ...prev, [c.id]: l }));
      } catch { /* ignore */ }
    }
  };

  const send = async (c: ContractResponse) => {
    try {
      const updated = await contractsApi.sendContract(c.id);
      setContracts((prev) => prev.map((x) => (x.id === c.id ? updated : x)));
      addNotification(`Contract "${c.title}" sent for signing.`, `Контракт "${c.title}" надіслано на підписання.`, 'success');
    } catch {
      addNotification('Could not send contract.', 'Не вдалося надіслати контракт.', 'alert');
    }
  };

  const cancel = async (c: ContractResponse) => {
    try {
      const updated = await contractsApi.cancelContract(c.id);
      setContracts((prev) => prev.map((x) => (x.id === c.id ? updated : x)));
      addNotification(`Contract "${c.title}" cancelled.`, `Контракт "${c.title}" скасовано.`, 'info');
    } catch {
      addNotification('Could not cancel contract.', 'Не вдалося скасувати контракт.', 'alert');
    }
  };

  const handleSigned = async (result: SignResult) => {
    const c = signingContract;
    if (!c) return;
    const cert: CertInfo = result.certInfo;
    const updated = await contractsApi.signContract(c.id, result.signature, {
      name: cert.subjectFullName || cert.subjectCN || undefined,
      edrpou: cert.subjectEDRPOU || undefined,
      inn: cert.subjectDRFO || undefined,
      serial: cert.serial || undefined,
      issuer: cert.issuer || undefined,
    });
    setContracts((prev) => prev.map((x) => (x.id === c.id ? updated.contract : x)));
    if (updated.issuedLinks?.length) {
      setLinks((prev) => ({ ...prev, [c.id]: updated.issuedLinks }));
    }
    // refresh parties to reflect the new signature
    try {
      const refreshed = await contractsApi.getParties(c.id);
      setParties((prev) => ({ ...prev, [c.id]: refreshed }));
    } catch { /* ignore */ }
    addNotification(
      `Contract "${c.title}" signed (${result.engine}).`,
      `Контракт "${c.title}" підписано (${result.engine}).`,
      'success',
    );
  };

  const openCreate = async () => {
    setCreating(true);
    if (templates.length === 0) {
      try {
        const t = await contractsApi.listDocumentTemplates();
        setTemplates(t);
        if (t[0]) setTemplateId(t[0].id);
      } catch { /* ignore */ }
    }
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateId || !title || !cpName) return;
    setSubmitting(true);
    try {
      const created = await contractsApi.createFromTemplate({
        templateId,
        title,
        number: number || undefined,
        category,
        parties: [
          { role: 'INITIATOR', partyType: 'LEGAL', signerType: 'INTERNAL', name: uk ? 'Наша компанія' : 'Our company' },
          { role: 'COUNTERPARTY', partyType: cpType, signerType: 'EXTERNAL', name: cpName, email: cpEmail || undefined },
        ],
      });
      setContracts((prev) => [created, ...prev]);
      addNotification(`Contract "${created.title}" created.`, `Контракт "${created.title}" створено.`, 'success');
      setCreating(false);
      setTitle(''); setNumber(''); setCpName(''); setCpEmail('');
    } catch {
      addNotification('Could not create contract.', 'Не вдалося створити контракт.', 'alert');
    } finally {
      setSubmitting(false);
    }
  };

  usePageBack(Boolean(creating), () => setCreating(false));

  if (creating) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Новий контракт з шаблону' : 'New contract from template'} onBack={() => setCreating(false)} busy={submitting}>
        <form onSubmit={submitCreate} className="max-w-4xl space-y-5">
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Шаблон' : 'Template'}</label>
            {templates.length === 0 ? (
              <p className="text-[11px] text-amber-700">{uk ? 'Немає доступних шаблонів документів.' : 'No document templates available.'}</p>
            ) : (
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Назва' : 'Title'}</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} required className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Номер' : 'Number'}</label>
              <input value={number} onChange={(e) => setNumber(e.target.value)} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Категорія' : 'Category'}</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as ContractCategory)} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-3">
            <h4 className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider">{uk ? 'Контрагент' : 'Counterparty'}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input value={cpName} onChange={(e) => setCpName(e.target.value)} required placeholder={uk ? 'Назва / ПІБ' : 'Name'} className="text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
              <select value={cpType} onChange={(e) => setCpType(e.target.value as 'LEGAL' | 'NATURAL')} className="text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
                <option value="LEGAL">{uk ? 'Юр. особа' : 'Legal entity'}</option>
                <option value="NATURAL">{uk ? 'Фіз. особа' : 'Natural person'}</option>
              </select>
            </div>
            <input value={cpEmail} onChange={(e) => setCpEmail(e.target.value)} type="email" placeholder="email" className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>

          <button type="submit" disabled={submitting || templates.length === 0}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {uk ? 'Створити' : 'Create'}
          </button>
        </form>
      </PagePanel>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4 gap-3 flex-wrap">
        <div className="flex items-center space-x-3">
          <FileCheck className="w-8 h-8 text-blue-600" />
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
              {uk ? 'Контракти' : 'Contracts'}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              {uk ? 'Створення з шаблону, надсилання та статус підписання' : 'Create from template, send and track signing'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ContractStatus | '')}
            className="text-xs p-2.5 border border-slate-200 rounded-xl bg-white font-medium"
          >
            <option value="">{uk ? 'Усі статуси' : 'All statuses'}</option>
            {(Object.keys(STATUS_STYLE) as ContractStatus[]).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button
            onClick={openCreate}
            disabled={!live}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" /> {uk ? 'Новий контракт' : 'New contract'}
          </button>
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

      {!loading && !error && contracts.length === 0 ? (
        <p className="text-xs text-slate-400 font-medium py-8 text-center">
          {uk ? 'Контрактів ще немає.' : 'No contracts yet.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {contracts.map((c) => {
            const open = expandedId === c.id;
            return (
              <div key={c.id} className="border border-slate-100 rounded-2xl bg-white overflow-hidden">
                <div
                  className="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/50"
                  onClick={() => toggleExpand(c)}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {open ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-800 truncate">{c.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono">{c.number || '—'} • {c.category}</p>
                    </div>
                  </div>
                  <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${STATUS_STYLE[c.status]}`}>
                    {c.status}
                  </span>
                </div>

                <AnimatePresence>
                  {open && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="border-t border-slate-100 overflow-hidden"
                    >
                      <div className="p-4 space-y-4">
                        {/* Parties */}
                        <div>
                          <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">{uk ? 'Сторони' : 'Parties'}</h4>
                          <div className="space-y-1.5">
                            {(parties[c.id] || []).map((p) => (
                              <div key={p.id} className="flex justify-between items-center text-[11px]">
                                <span className="text-slate-700 font-semibold">
                                  {p.name} <span className="text-slate-400 font-normal">• {p.role} / {p.signerType}</span>
                                </span>
                                <span className={p.signed ? 'text-emerald-600 font-bold' : 'text-slate-400'}>
                                  {p.signed ? (uk ? 'Підписано' : 'Signed') : (uk ? 'Очікує' : 'Pending')}
                                </span>
                              </div>
                            ))}
                            {(!parties[c.id] || parties[c.id].length === 0) && (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </div>
                        </div>

                        {/* External signing links */}
                        {(links[c.id] || []).length > 0 && (
                          <div>
                            <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1">
                              <Link2 className="w-3 h-3" /> {uk ? 'Зовнішні посилання на підпис' : 'External signing links'}
                            </h4>
                            <div className="space-y-1.5">
                              {links[c.id].map((l) => (
                                <div key={l.partyId} className="flex items-center justify-between gap-2 text-[10.5px]">
                                  <span className="text-slate-600 font-semibold truncate">{l.partyName}</span>
                                  <button
                                    onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/contracts/public/${l.token}`)}
                                    className="px-2 py-1 border border-slate-200 rounded-lg text-slate-500 hover:bg-slate-50 cursor-pointer font-mono"
                                  >
                                    {uk ? 'Копіювати лінк' : 'Copy link'}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Actions */}
                        <div className="flex items-center gap-2 pt-1 flex-wrap">
                          {c.status === 'DRAFT' && (
                            <button onClick={() => send(c)} className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[11px] font-bold cursor-pointer">
                              <Send className="w-3.5 h-3.5" /> {uk ? 'Надіслати' : 'Send'}
                            </button>
                          )}
                          {(c.status === 'SENT' || c.status === 'PARTIALLY_SIGNED' || c.status === 'DRAFT') && (
                            <button
                              onClick={() => setSigningContract(c)}
                              className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-bold cursor-pointer"
                            >
                              <PenLine className="w-3.5 h-3.5" /> {uk ? 'Підписати (КЕП/УЕП)' : 'Sign (KEP/UEP)'}
                            </button>
                          )}
                          {(c.status === 'DRAFT' || c.status === 'SENT' || c.status === 'PARTIALLY_SIGNED') && (
                            <button onClick={() => cancel(c)} className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-[11px] font-bold cursor-pointer">
                              <Ban className="w-3.5 h-3.5" /> {uk ? 'Скасувати' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      <SignDialog
        currentLanguage={currentLanguage}
        open={!!signingContract}
        title={uk ? 'Підписання контракту' : 'Sign contract'}
        payload={signingContract ? (signingContract.body || `contract:${signingContract.id}`) : ''}
        onClose={() => setSigningContract(null)}
        onSigned={handleSigned}
      />
    </motion.div>
  );
};
