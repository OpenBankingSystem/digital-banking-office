import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { PagePanel } from './PagePanel';
import { usePageBack } from '../navigation';
import { ShieldCheck, Loader2, AlertCircle, Lock, Plus, Trash2, Users } from 'lucide-react';
import { BankAccount, Language } from '../types';
import { corpClientsApi, isAuthenticated } from '../api';
import type {
  AccountAccessRuleResponse,
  AccountPermission,
  CorpClientResponse,
  EmployeeResponse,
  RepresentativeResponse,
} from '../api/corpClients';

interface CompanyAccessViewProps {
  currentLanguage: Language;
  currentAccountsList: BankAccount[];
  activeBankClientId: string; // == grouped entity id (bankClientId)
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

const ALL_PERMISSIONS: AccountPermission[] = [
  'VIEW', 'VIEW_HISTORY', 'EXPORT_STATEMENT',
  'INITIATE_PAYMENT', 'SIGN_PAYMENT', 'APPROVE_PAYMENT',
  'MANAGE_CARDS', 'MANAGE_DEPOSITS', 'MANAGE_LOANS', 'MANAGE_SALARY_PROJECTS',
  'MANAGE_ACCESS',
];

export const CompanyAccessView: React.FC<CompanyAccessViewProps> = ({
  currentLanguage,
  currentAccountsList,
  activeBankClientId,
  addNotification,
}) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [corpClient, setCorpClient] = useState<CorpClientResponse | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [reps, setReps] = useState<RepresentativeResponse[]>([]);
  const [employees, setEmployees] = useState<EmployeeResponse[]>([]);
  const [rules, setRules] = useState<AccountAccessRuleResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Grant page
  const [granting, setGranting] = useState(false);
  const [customerSysUserId, setCustomerSysUserId] = useState('');
  const [accountId, setAccountId] = useState(currentAccountsList[0]?.id || '');
  const [perms, setPerms] = useState<Set<AccountPermission>>(new Set(['VIEW']));
  const [singleAny, setSingleAny] = useState('');
  const [dailyAny, setDailyAny] = useState('');
  const [monthlyAny, setMonthlyAny] = useState('');
  const [approvalThreshold, setApprovalThreshold] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const accountName = (id: string) => currentAccountsList.find((a) => a.id === id)?.name || id;

  const candidateUsers = useMemo(() => {
    const map = new Map<string, string>();
    reps.forEach((r) => map.set(r.customerSysUserId, `${r.customerSysUserId} • ${r.role}`));
    employees.forEach((e) => {
      if (!map.has(e.customerSysUserId)) {
        map.set(e.customerSysUserId, `${e.customerSysUserId}${e.positionTitle ? ' • ' + e.positionTitle : ''}`);
      }
    });
    return Array.from(map.entries());
  }, [reps, employees]);

  useEffect(() => {
    if (!live) {
      setError(uk ? 'Керування правами доступне після входу.' : 'Access management is available after signing in.');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const mine = await corpClientsApi.listMine();
        if (cancelled) return;
        const cc = mine.find((c) => c.bankClientId === activeBankClientId) || mine[0] || null;
        setCorpClient(cc);
        if (!cc) {
          setError(uk ? 'Не знайдено компанії для керування правами.' : 'No company found for access management.');
          return;
        }
        const [manage, r, e, ru] = await Promise.all([
          corpClientsApi.canManage(cc.id).catch(() => false),
          corpClientsApi.listRepresentatives(cc.id).catch(() => [] as RepresentativeResponse[]),
          corpClientsApi.listEmployees(cc.id).catch(() => [] as EmployeeResponse[]),
          corpClientsApi.listAccessRules(cc.id).catch(() => [] as AccountAccessRuleResponse[]),
        ]);
        if (cancelled) return;
        setCanManage(manage);
        setReps(r.filter((x) => x.active));
        setEmployees(e);
        setRules(ru.filter((x) => !x.revokedAt));
      } catch {
        if (!cancelled) setError(uk ? 'Не вдалося завантажити дані.' : 'Could not load access data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, activeBankClientId]);

  const togglePerm = (p: AccountPermission) => {
    setPerms((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p); else next.add(p);
      return next;
    });
  };

  const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));

  const submitGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corpClient || !customerSysUserId || !accountId || perms.size === 0) return;
    setSubmitting(true);
    try {
      const created = await corpClientsApi.grantAccess(corpClient.id, {
        customerSysUserId,
        accountId,
        permissions: Array.from(perms),
        limits: {
          singleAny: num(singleAny),
          dailyAny: num(dailyAny),
          monthlyAny: num(monthlyAny),
          approvalThreshold: num(approvalThreshold),
        },
      });
      setRules((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      addNotification(
        `Rights granted to ${customerSysUserId}.`,
        `Права надано користувачу ${customerSysUserId}.`,
        'success',
      );
      setGranting(false);
    } catch (err) {
      const forbidden = (err as { status?: number })?.status === 403;
      addNotification(
        forbidden ? 'You are not allowed to grant rights.' : 'Could not grant rights.',
        forbidden ? 'У вас немає права видавати права.' : 'Не вдалося надати права.',
        'alert',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const revoke = async (rule: AccountAccessRuleResponse) => {
    if (!corpClient) return;
    try {
      await corpClientsApi.revokeAccess(corpClient.id, rule.id);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
      addNotification('Rights revoked.', 'Права відкликано.', 'info');
    } catch {
      addNotification('Could not revoke rights.', 'Не вдалося відкликати права.', 'alert');
    }
  };

  usePageBack(Boolean(granting && corpClient), () => setGranting(false));

  if (granting && corpClient) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Надати права та ліміти' : 'Grant rights & limits'} onBack={() => setGranting(false)} busy={submitting}>
        <form onSubmit={submitGrant} className="max-w-4xl space-y-5">
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Користувач (sys user id)' : 'User (sys user id)'}</label>
            <input list="company-users" value={customerSysUserId} onChange={(e) => setCustomerSysUserId(e.target.value)} required
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" placeholder="sys-user-id" />
            <datalist id="company-users">
              {candidateUsers.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </datalist>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Рахунок' : 'Account'}</label>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
              {currentAccountsList.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Права' : 'Permissions'}</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {ALL_PERMISSIONS.map((p) => (
                <label key={p} className="flex items-center gap-2 text-[11px] font-medium text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={perms.has(p)} onChange={() => togglePerm(p)} className="rounded" />
                  <span>{p}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Ліміти (необовʼязково)' : 'Limits (optional)'}</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="number" min={0} value={singleAny} onChange={(e) => setSingleAny(e.target.value)} placeholder={uk ? 'Разовий' : 'Single'} className="text-xs p-2.5 border border-slate-200 rounded-xl bg-white font-medium" />
              <input type="number" min={0} value={dailyAny} onChange={(e) => setDailyAny(e.target.value)} placeholder={uk ? 'Денний' : 'Daily'} className="text-xs p-2.5 border border-slate-200 rounded-xl bg-white font-medium" />
              <input type="number" min={0} value={monthlyAny} onChange={(e) => setMonthlyAny(e.target.value)} placeholder={uk ? 'Місячний' : 'Monthly'} className="text-xs p-2.5 border border-slate-200 rounded-xl bg-white font-medium" />
              <input type="number" min={0} value={approvalThreshold} onChange={(e) => setApprovalThreshold(e.target.value)} placeholder={uk ? 'Поріг візування' : 'Approval >'} className="text-xs p-2.5 border border-slate-200 rounded-xl bg-white font-medium" />
            </div>
          </div>

          <button type="submit" disabled={submitting}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            {uk ? 'Надати права' : 'Grant rights'}
          </button>
        </form>
      </PagePanel>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-7">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4 gap-3 flex-wrap">
        <div className="flex items-center space-x-3">
          <ShieldCheck className="w-8 h-8 text-blue-600" />
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
              {uk ? 'Права та ліміти компанії' : 'Company Rights & Limits'}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              {corpClient
                ? `${corpClient.displayName}${corpClient.legal?.edrpouCode ? ' • ЄДРПОУ ' + corpClient.legal.edrpouCode : ''}`
                : (uk ? 'Керування доступом співробітників' : 'Manage employee access')}
            </p>
          </div>
        </div>
        {canManage && corpClient && (
          <button
            onClick={() => setGranting(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" /> {uk ? 'Надати права' : 'Grant rights'}
          </button>
        )}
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

      {!canManage && corpClient && !loading && (
        <div className="p-4 border border-slate-150 bg-slate-50/60 text-slate-600 rounded-xl text-xs font-medium flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
          <span>
            {uk
              ? 'Перегляд доступний лише для читання. Видавати права та ліміти можуть тільки директор (власник) або співробітник із правом на видачу прав (MANAGE_ACCESS).'
              : 'Read-only view. Only the director (owner) or an employee with the right to grant rights (MANAGE_ACCESS) can grant rights and limits.'}
          </span>
        </div>
      )}

      {/* Representatives */}
      {reps.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
            <Users className="w-3.5 h-3.5" /> {uk ? 'Представники' : 'Representatives'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reps.map((r) => (
              <div key={r.id} className="p-3 border border-slate-100 rounded-xl bg-white flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-700">{r.customerSysUserId}</p>
                  <p className="text-[10px] text-slate-400 font-mono">{r.role}</p>
                </div>
                {r.singleSignatureLimit != null && (
                  <span className="text-[11px] font-semibold text-slate-600">
                    {uk ? 'Ліміт підпису' : 'Sign limit'}: {r.singleSignatureLimit.toLocaleString()}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Access rules */}
      <div className="space-y-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {uk ? 'Права доступу до рахунків' : 'Account access rules'}
        </h3>
        {rules.length === 0 && !loading ? (
          <p className="text-xs text-slate-400 font-medium">
            {uk ? 'Права ще не надавалися.' : 'No access rules granted yet.'}
          </p>
        ) : (
          <div className="border border-slate-100 rounded-2xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr className="text-left">
                  <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Користувач' : 'User'}</th>
                  <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Рахунок' : 'Account'}</th>
                  <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Права' : 'Permissions'}</th>
                  <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Ліміти' : 'Limits'}</th>
                  {canManage && <th className="p-3" />}
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100 align-top">
                    <td className="p-3 font-semibold text-slate-700">{r.customerSysUserId}</td>
                    <td className="p-3 text-slate-600">{accountName(r.accountId)}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {r.permissions.map((p) => (
                          <span key={p} className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${p === 'MANAGE_ACCESS' ? 'bg-blue-50 text-blue-700 border border-blue-100' : 'bg-slate-100 text-slate-600'}`}>{p}</span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3 text-[10px] text-slate-500 font-mono">
                      {r.limits?.singleAny != null && <div>single: {r.limits.singleAny.toLocaleString()}</div>}
                      {r.limits?.dailyAny != null && <div>daily: {r.limits.dailyAny.toLocaleString()}</div>}
                      {r.limits?.monthlyAny != null && <div>monthly: {r.limits.monthlyAny.toLocaleString()}</div>}
                      {r.limits?.approvalThreshold != null && <div>approve&gt;: {r.limits.approvalThreshold.toLocaleString()}</div>}
                      {(!r.limits || (r.limits.singleAny == null && r.limits.dailyAny == null && r.limits.monthlyAny == null && r.limits.approvalThreshold == null)) && (uk ? 'без лімітів' : 'no limits')}
                    </td>
                    {canManage && (
                      <td className="p-3 text-right">
                        <button onClick={() => revoke(r)} className="p-1.5 text-slate-300 hover:text-red-500 cursor-pointer" title={uk ? 'Відкликати' : 'Revoke'}>
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

    </motion.div>
  );
};
