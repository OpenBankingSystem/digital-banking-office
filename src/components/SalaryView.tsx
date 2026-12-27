import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { PagePanel } from './PagePanel';
import { usePageBack } from '../navigation';
import {
  Briefcase, Loader2, AlertCircle, Lock, CreditCard, Building2, Plus, Trash2,
} from 'lucide-react';
import { Language } from '../types';
import {
  corpClientsApi, cardsApi, salaryProjectsApi, isAuthenticated, currentSysUserId,
} from '../api';
import type { CardResponse } from '../api/cards';
import type { SalaryProjectResponse } from '../api/salaryProjects';
import type { EmployeeResponse } from '../api/corpClients';

interface SalaryViewProps {
  currentLanguage: Language;
  activeBankClientId: string;
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

const ACTIVE_CARD = (c: CardResponse) => c.status === 'ACTIVE';

export const SalaryView: React.FC<SalaryViewProps> = ({ currentLanguage, activeBankClientId, addNotification }) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [canManage, setCanManage] = useState(false);
  const [employees, setEmployees] = useState<EmployeeResponse[]>([]);
  const [cards, setCards] = useState<CardResponse[]>([]);
  const [projects, setProjects] = useState<SalaryProjectResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Assignment page
  const [assignCard, setAssignCard] = useState<CardResponse | null>(null);
  const [projectId, setProjectId] = useState('');
  const [productCode, setProductCode] = useState('SALARY');
  const [saving, setSaving] = useState(false);

  const projectName = (programId: string | null | undefined) =>
    projects.find((p) => p.id === programId)?.name || (programId ? programId.slice(0, 8) : '');

  const cardsByUser = useMemo(() => {
    const m = new Map<string, CardResponse[]>();
    for (const c of cards) {
      if (!c.sysUserId) continue;
      const arr = m.get(c.sysUserId) ?? [];
      arr.push(c);
      m.set(c.sysUserId, arr);
    }
    return m;
  }, [cards]);

  const load = async () => {
    if (!live) {
      setError(uk ? 'Зарплатні проекти доступні після входу.' : 'Salary projects are available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const mine = await corpClientsApi.listMine();
      const cc = mine.find((c) => c.bankClientId === activeBankClientId) || mine[0];
      if (!cc) { setError(uk ? 'Компанію не знайдено.' : 'Company not found.'); return; }

      const me = currentSysUserId();
      const [reps, rules, emp, comCards, projs] = await Promise.all([
        corpClientsApi.listRepresentatives(cc.id).catch(() => []),
        corpClientsApi.listAccessRules(cc.id).catch(() => []),
        corpClientsApi.listEmployees(cc.id).catch(() => []),
        cardsApi.listCompanyCards().catch(() => []),
        salaryProjectsApi.listProjects().catch(() => []),
      ]);

      // Rule 1: only owner/director or holder of MANAGE_SALARY_PROJECTS may manage.
      const ownerOrDirector = reps.some(
        (r) => r.active && r.customerSysUserId === me && (r.role === 'SOLE_OWNER' || r.role === 'DIRECTOR'),
      );
      const hasSalaryPerm = rules.some(
        (r) => !r.revokedAt && r.customerSysUserId === me && r.permissions.includes('MANAGE_SALARY_PROJECTS'),
      );
      setCanManage(ownerOrDirector || hasSalaryPerm);
      setEmployees(emp);
      setCards(comCards);
      setProjects(projs);
    } catch {
      setError(uk ? 'Не вдалося завантажити дані зарплатних проектів.' : 'Could not load salary-project data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, activeBankClientId]);

  const openAssign = (card: CardResponse) => {
    setAssignCard(card);
    setProjectId(projects[0]?.id || '');
    setProductCode('SALARY');
  };

  const doAssign = async () => {
    if (!assignCard || !projectId) return;
    setSaving(true);
    try {
      const updated = await cardsApi.assignSalary(assignCard.id, projectId, productCode || 'SALARY');
      setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      addNotification(
        `Salary project assigned to card ${updated.panMask}.`,
        `Зарплатний проект призначено на картку ${updated.panMask}.`,
        'success',
      );
      setAssignCard(null);
    } catch {
      addNotification('Could not assign the salary project.', 'Не вдалося призначити зарплатний проект.', 'alert');
    } finally {
      setSaving(false);
    }
  };

  const doUnassign = async (card: CardResponse) => {
    try {
      const updated = await cardsApi.unassignSalary(card.id);
      setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      addNotification('Salary project removed from the card.', 'Зарплатний проект знято з картки.', 'info');
    } catch {
      addNotification('Could not remove the salary project.', 'Не вдалося зняти зарплатний проект.', 'alert');
    }
  };

  usePageBack(Boolean(assignCard), () => setAssignCard(null));

  if (assignCard) {
    return (
      <PagePanel backLabel={uk ? 'Назад' : 'Back'} title={uk ? 'Призначити зарплатний проект' : 'Assign salary project'} onBack={() => setAssignCard(null)} busy={saving}>
        <div className="space-y-5">
          <p className="text-[11px] text-slate-500">{uk ? 'Картка' : 'Card'}: {assignCard.panMask} • {assignCard.ownerName}</p>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Зарплатний проект' : 'Salary project'}</label>
            {projects.length === 0 ? (
              <p className="text-[11px] text-amber-700">{uk ? 'Немає доступних зарплатних проектів.' : 'No salary projects available.'}</p>
            ) : (
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </div>

          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Код продукту' : 'Product code'}</label>
            <input value={productCode} onChange={(e) => setProductCode(e.target.value)} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>

          <button type="button" onClick={doAssign} disabled={saving || !projectId}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {uk ? 'Призначити' : 'Assign'}
          </button>
        </div>
      </PagePanel>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center space-x-3 border-b border-slate-100 pb-4">
        <Briefcase className="w-8 h-8 text-blue-600" />
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
            {uk ? 'Зарплатні проекти' : 'Salary Projects'}
          </h2>
          <p className="text-xs text-slate-500 font-medium">
            {uk ? 'Працівники компанії, їхні зарплатні проекти та картки' : 'Company employees, their salary projects and cards'}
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
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>{error}</span>
        </div>
      )}

      {!loading && !error && !canManage && (
        <div className="p-4 border border-slate-150 bg-slate-50/60 text-slate-600 rounded-xl text-xs font-medium flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
          <span>
            {uk
              ? 'Режим лише для перегляду. Керувати зарплатними проектами можуть лише директор (власник) або співробітник із правом MANAGE_SALARY_PROJECTS.'
              : 'Read-only. Only the director (owner) or an employee with MANAGE_SALARY_PROJECTS may manage salary projects.'}
          </span>
        </div>
      )}

      {!loading && !error && employees.length === 0 ? (
        <p className="text-xs text-slate-400 font-medium py-8 text-center">{uk ? 'Працівників не знайдено.' : 'No employees found.'}</p>
      ) : (
        <div className="space-y-3">
          {employees.map((emp) => {
            const empCards = cardsByUser.get(emp.customerSysUserId) ?? [];
            const displayName = empCards[0]?.ownerName || emp.customerSysUserId;
            const hasBankCard = empCards.length > 0;
            return (
              <div key={emp.id} className="p-4 border border-slate-100 rounded-2xl bg-white">
                <div className="flex justify-between items-start gap-3 flex-wrap">
                  <div>
                    <p className="text-xs font-extrabold text-slate-800">{displayName}</p>
                    <p className="text-[10px] text-slate-400">{emp.positionTitle || '—'} • {emp.status}</p>
                  </div>
                  {/* Rule 4: mark employees without a card at this bank */}
                  {!hasBankCard && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-100">
                      <Building2 className="w-3 h-3" />
                      {uk ? 'Зарплата в іншому банку / немає картки тут' : 'Salary at another bank / no card here'}
                    </span>
                  )}
                </div>

                {hasBankCard && (
                  <div className="mt-3 space-y-2">
                    {empCards.map((card) => {
                      const sal = card.salary;
                      const isSalary = !!sal?.enabled;
                      return (
                        <div key={card.id} className="flex items-center justify-between gap-3 p-2.5 bg-slate-50/60 border border-slate-100 rounded-xl flex-wrap">
                          <div className="flex items-center gap-2 min-w-0">
                            <CreditCard className="w-4 h-4 text-slate-400 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold text-slate-700">{card.panMask || card.bankCardId} • {card.brand} {card.kind}</p>
                              <p className="text-[10px] text-slate-400">
                                {isSalary
                                  ? `${uk ? 'Зарплатний проект' : 'Salary project'}: ${projectName(sal!.programId)}`
                                  : (uk ? 'Не зарплатна картка' : 'Not a salary card')}
                                {' • '}{card.status}
                              </p>
                            </div>
                          </div>
                          {canManage && ACTIVE_CARD(card) && (
                            isSalary ? (
                              // Rule 5: no in-place project change — only remove; to change, assign on another card.
                              <button onClick={() => doUnassign(card)} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 text-slate-500 hover:bg-white rounded-lg text-[10px] font-bold cursor-pointer">
                                <Trash2 className="w-3 h-3" /> {uk ? 'Зняти проект' : 'Remove'}
                              </button>
                            ) : (
                              <button onClick={() => openAssign(card)} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold cursor-pointer">
                                <Plus className="w-3 h-3" /> {uk ? 'Призначити проект' : 'Assign project'}
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                    {canManage && empCards.every((c) => c.salary?.enabled) && (
                      <p className="text-[10px] text-slate-400">
                        {uk
                          ? 'Щоб змінити зарплатний проект — призначте його на іншу картку/рахунок (на наявній картці проект не змінюється).'
                          : 'To change the salary project, assign it on another card/account (the project on an existing card cannot be changed).'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

    </motion.div>
  );
};
