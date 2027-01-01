import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Building2, ChevronLeft, ChevronRight, CreditCard, CalendarClock, ChartColumn, PenLine, PiggyBank, Store, Users, FileText, Globe, LayoutDashboard, Lock, LogOut, MessageSquare, Moon, RefreshCw, Search, Send, Star, Sun, User, Wallet, } from 'lucide-react';
import { Language, BankAccount } from '../types';
import { locales } from '../i18n';
import { accountsApi, authApi, corpClientsApi, profileApi, mappers, ApiError } from '../api';
import type { CorporateProfile } from '../api/auth';
import type { CurrentCorporateResponse } from '../api/corpClients';
import type { UserProfileResponse } from '../api/profile';
import { AccountDetails } from './AccountDetails';
import { CompanyAvatar } from './CompanyAvatar';
import { useOfficeNavigation } from '../navigation';
import { PaymentsView } from './PaymentsView';
import { SecureMessaging } from './SecureMessaging';
import { StatementsView } from './StatementsView';
import { AcquiringView } from './office/AcquiringView';
import { BudgetView } from './office/BudgetView';
import { CurrencyView } from './office/CurrencyView';
import { DepositsView } from './office/DepositsView';
import { PayoutsView } from './office/PayoutsView';
import { SectionBoundary } from './office/SectionBoundary';
import { StandingOrdersView } from './office/StandingOrdersView';
import { PendingSignaturesView } from './office/PendingSignatures';
interface DashboardViewProps {
  currentLanguage: Language;
  onSetLanguage: (lang: Language) => void;
  userRole: 'legal';
  activeEntityId?: string;
  onLogout: () => void;
}
function errorText(error: unknown, language: Language): string {
  const uk = language === 'uk';
  if (error instanceof ApiError) {
    if (error.status === 403)
      return uk ? 'Немає доступу до цих даних.' : 'You do not have access to these data.';
    if (error.status === 404)
      return uk ? 'Дані або сервіс поки недоступні.' : 'The data or service are not available yet.';
    if (error.status === 503 || error.status === 502)
      return uk ? 'Сервіс тимчасово недоступний. Спробуйте оновити дані.' : 'The service is temporarily unavailable. Try refreshing the data.';
    if (error.status === 401)
      return uk ? 'Сесію завершено. Увійдіть повторно.' : 'Your session has ended. Please sign in again.';
  }
  return uk ? 'Не вдалося завантажити дані. Спробуйте ще раз.' : 'Could not load the data. Please try again.';
}
/** Live corporate office: only services with an OBS client contract render data. */
export const DashboardView: React.FC<DashboardViewProps> = ({ currentLanguage, onSetLanguage, activeEntityId, onLogout, }) => {
  const uk = currentLanguage === 'uk';
  const t = locales[currentLanguage];
  const [isDarkMode, setIsDarkMode] = useState(false);
  const { path, navigate } = useOfficeNavigation();
  const activeMenuTab = path[0];
  const selectedAccountId = activeMenuTab === 'accounts' ? path[1] : undefined;
  const setActiveMenuTab = (section: string) => navigate(section);
  const openAccount = (id: string) => navigate('accounts', id);
  const [profiles, setProfiles] = useState<CorporateProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [profilesError, setProfilesError] = useState<unknown>(null);
  const [selectedProfileReference, setSelectedProfileReference] = useState(authApi.currentProfile() || activeEntityId || '');
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);
  const [userLoading, setUserLoading] = useState(true);
  const [userError, setUserError] = useState<unknown>(null);
  const [company, setCompany] = useState<CurrentCorporateResponse | null>(null);
  const [companyError, setCompanyError] = useState<unknown>(null);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [accountsError, setAccountsError] = useState<unknown>(null);
  const [contextError, setContextError] = useState<unknown>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  // Profile uses the base bearer; company and accounts use the selected corporate bearer.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setProfilesLoading(true);
    setProfilesError(null);
    setUserLoading(true);
    setUserError(null);
    void authApi.profiles()
      .then((items) => {
        if (cancelled)
          return;
        setProfiles(items);
        setSelectedProfileReference((previous) => items.some((item) => item.profileReference === previous)
          ? previous : (items[0]?.profileReference || ''));
        if (!items.length) {
          setCompany(null);
          setAccounts([]);
          setContextLoading(false);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setProfiles([]);
          setProfilesError(error);
          setSelectedProfileReference('');
          setCompany(null);
          setAccounts([]);
          setContextLoading(false);
        }
      })
      .finally(() => {
        if (!cancelled)
          setProfilesLoading(false);
      });
    void profileApi.getUserProfile(controller.signal)
      .then((profile) => {
        if (!cancelled)
          setUserProfile(profile);
      })
      .catch((error) => {
        if (!cancelled) {
          setUserProfile(null);
          setUserError(error);
        }
      })
      .finally(() => {
        if (!cancelled)
          setUserLoading(false);
      });
    return () => { cancelled = true; controller.abort(); };
  }, [refreshKey]);
  const availableProfileReferences = profiles.map((profile) => profile.profileReference).join(',');
  useEffect(() => {
    if (!selectedProfileReference || !profiles.some((profile) => profile.profileReference === selectedProfileReference)) {
      setContextLoading(false);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setContextLoading(true);
    setContextError(null);
    setCompanyError(null);
    setAccountsError(null);
    setCompany(null);
    setAccounts([]);
    setCarouselIndex(0);
    setSearchQuery('');
    setCurrencyFilter('ALL');
    void (async () => {
      try {
        if (authApi.currentProfile() !== selectedProfileReference) {
          await authApi.profileSwitch(selectedProfileReference, controller.signal);
        }
        if (cancelled)
          return;
        const [corporateResult, accountResult] = await Promise.allSettled([
          corpClientsApi.getCurrent(controller.signal),
          accountsApi.listAccountViews(controller.signal),
        ]);
        if (cancelled)
          return;
        if (corporateResult.status === 'fulfilled')
          setCompany(corporateResult.value);
        else
          setCompanyError(corporateResult.reason);
        if (accountResult.status === 'fulfilled') {
          try {
            setAccounts(accountResult.value.map(mappers.toBankAccount));
          }
          catch (error) {
            setAccountsError(error);
          }
        }
        else
          setAccountsError(accountResult.reason);
      }
      catch (error) {
        if (!cancelled)
          setContextError(error);
      }
      finally {
        if (!cancelled)
          setContextLoading(false);
      }
    })();
    return () => { cancelled = true; controller.abort(); };
    // Available references are a stable dependency across identity refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProfileReference, availableProfileReferences, refreshKey]);
  const activeProfile = profiles.find((profile) => profile.profileReference === selectedProfileReference);
  const activeCompanyName = company?.summary.shortName || company?.summary.legalName || activeProfile?.legalEntityName || '';
  const displayName = userProfile
    ? [(uk ? userProfile.firstName : userProfile.firstNameLatin || userProfile.firstName),
    (uk ? userProfile.lastName : userProfile.lastNameLatin || userProfile.lastName)].filter(Boolean).join(' ')
    : '';
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((name) => name[0]).join('');
  const formatMoney = (value: number, currency: string) => new Intl.NumberFormat(uk ? 'uk-UA' : 'en-US', {
    style: 'currency', currency,
  }).format(value);
  const currencyTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const account of accounts)
      totals.set(account.currency, (totals.get(account.currency) || 0) + account.balance);
    return [...totals.entries()];
  }, [accounts]);
  const filteredAccounts = accounts.filter((account) => (currencyFilter === 'ALL' || account.currency === currencyFilter)
    && `${account.name} ${account.iban}`.toLowerCase().includes(searchQuery.toLowerCase()));
  const selectedAccount = accounts.find((account) => account.id === selectedAccountId);
  const panelClass = `border rounded-3xl p-6 shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'}`;
  const mutedClass = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const navItems = [
    { id: 'dashboard', label: uk ? 'Головна' : 'Dashboard', icon: LayoutDashboard, available: true },
    { id: 'accounts', label: uk ? 'Рахунки' : 'Accounts', icon: CreditCard, available: true },
    { id: 'payments', label: uk ? 'Платежі' : 'Payments', icon: Send, available: true },
    { id: 'signatures', label: uk ? 'На підпис' : 'To sign', icon: PenLine, available: true },
    { id: 'recurring', label: uk ? 'Регулярні платежі' : 'Standing orders', icon: CalendarClock, available: true },
    { id: 'payouts', label: uk ? 'Виплати ФОП' : 'Contractor payouts', icon: Users, available: true },
    { id: 'deposits', label: uk ? 'Депозити' : 'Deposits', icon: PiggyBank, available: true },
    { id: 'budget', label: uk ? 'Бюджет' : 'Budget', icon: ChartColumn, available: true },
    { id: 'acquiring', label: uk ? 'Еквайринг' : 'Card payments', icon: Store, available: true },
    { id: 'tickets', label: uk ? 'Тікети та підтримка' : 'Tickets & support', icon: MessageSquare, available: true },
    { id: 'statements', label: uk ? 'Виписки' : 'Statements', icon: FileText, available: true },
    { id: 'currency', label: uk ? 'Валютні операції' : 'Currency exchange', icon: Globe, available: true },
    { id: 'company', label: uk ? 'Компанія' : 'Company', icon: Building2, available: true },
    { id: 'access', label: uk ? 'Керування доступом' : 'Access management', icon: Lock, available: false },
    { id: 'profile', label: uk ? 'Мій профіль' : 'My profile', icon: User, available: true },
  ];
  const unavailable = (title: string) => (<section className={panelClass}>
    <div className="flex items-center gap-3 mb-3">
      <Lock className="w-5 h-5 text-slate-400" />
      <h3 className="font-bold">{title}</h3>
    </div>
    <p className={`text-sm ${mutedClass}`}>{uk ? 'Цей розділ ще не підключено до банківського сервісу.' : 'This section has not been connected to its banking service yet.'}</p>
  </section>);
  const dataState = (loading: boolean, error: unknown, emptyText: string) => (<div role={error ? 'alert' : 'status'} className={`rounded-2xl p-5 text-sm ${error ? 'bg-red-50 text-red-700' : `${isDarkMode ? 'bg-slate-800' : 'bg-slate-50'} ${mutedClass}`}`}>
    {loading ? (uk ? 'Завантаження…' : 'Loading…') : error ? errorText(error, currentLanguage) : emptyText}
  </div>);
  const detailsRow = (label: string, value: string | undefined | null) => (<div className="py-3 border-b border-slate-100 last:border-0 grid sm:grid-cols-2 gap-2">
    <dt className={`text-xs ${mutedClass}`}>{label}</dt>
    <dd className="text-sm font-medium break-words">{value || '—'}</dd>
  </div>);
  const accountTable = (<section className={panelClass}>
    <div className="flex flex-wrap justify-between gap-3 mb-5">
      <div>
        <h3 className="text-sm font-bold">{uk ? 'Рахунки компанії' : 'Company accounts'}</h3>
        <p className={`text-xs mt-1 ${mutedClass}`}>{activeCompanyName || '—'}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className={`flex items-center gap-2 rounded-xl border px-3 ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
          <Search className="w-4 h-4 text-slate-400" />
          <input aria-label={uk ? 'Пошук рахунків' : 'Search accounts'} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={uk ? 'Назва або IBAN' : 'Name or IBAN'} className="bg-transparent text-xs py-2.5 outline-none w-40" />
        </label>
        <select aria-label={uk ? 'Валюта рахунку' : 'Account currency'} value={currencyFilter} onChange={(event) => setCurrencyFilter(event.target.value)} className={`text-xs rounded-xl border px-3 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'}`}>
          <option value="ALL">{uk ? 'Усі валюти' : 'All currencies'}</option>{[...new Set(accounts.map((account) => account.currency))].map((currency) => <option key={currency}>{currency}</option>)}</select>
      </div>
    </div>
    {contextLoading || accountsError || contextError || !accounts.length ? dataState(contextLoading, contextError || accountsError, uk ? 'Для цієї компанії немає доступних рахунків.' : 'No accounts are available for this company.') : (<div className="overflow-x-auto rounded-2xl border border-slate-100">
      <table className="w-full text-sm text-left">
        <thead className={isDarkMode ? 'bg-slate-800' : 'bg-slate-50'}>
          <tr className={`text-[10px] uppercase tracking-wider ${mutedClass}`}>
            <th className="p-3">{uk ? 'Назва / IBAN' : 'Name / IBAN'}</th>
            <th className="p-3">{uk ? 'Баланс' : 'Balance'}</th>
            <th className="p-3">{uk ? 'Заблоковано' : 'Blocked'}</th>
            <th className="p-3">{uk ? 'Овердрафт' : 'Overdraft'}</th>
            <th className="p-3">{uk ? 'Статус' : 'Status'}</th>
          </tr>
        </thead>
        <tbody>{filteredAccounts.map((account) => <tr key={account.id} onClick={() => openAccount(account.id)} className={`border-t border-slate-100 cursor-pointer ${isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-blue-50/50'}`}>
          <td className="p-3">
            <button onClick={() => openAccount(account.id)} className="font-semibold text-left">{account.name}{account.mainAccount && <Star aria-label={uk ? 'Основний рахунок' : 'Main account'} className="w-3 h-3 inline ml-2 fill-amber-400 text-amber-500" />}</button>
            <span className={`block font-mono text-[11px] mt-1 ${mutedClass}`}>{account.iban}</span>
          </td>
          <td className="p-3 whitespace-nowrap font-mono font-bold">{formatMoney(account.balance, account.currency)}</td>
          <td className="p-3 whitespace-nowrap font-mono">{formatMoney(account.blockedAmount ?? 0, account.currency)}</td>
          <td className="p-3 whitespace-nowrap font-mono">{formatMoney(account.activeLimit, account.currency)}</td>
          <td className="p-3">
            <span className={`text-[10px] font-semibold px-2 py-1 rounded-full ${account.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{account.status === 'ACTIVE' ? (uk ? 'Активний' : 'Active') : account.status === 'BLOCKED' ? (uk ? 'Заблокований' : 'Blocked') : (uk ? 'Закритий' : 'Closed')}</span>
          </td>
        </tr>)}</tbody>
      </table>
      {!filteredAccounts.length && <p className={`p-5 text-sm ${mutedClass}`}>{uk ? 'Рахунків за цим запитом не знайдено.' : 'No accounts match your search.'}</p>}
    </div>)}
  </section>);
  return (<div id="dashboard-root" className={`min-h-screen flex flex-col font-sans ${isDarkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-50/40 text-slate-800'}`}>
    <header id="dashboard-header" className={`min-h-16 border-b px-4 md:px-6 py-3 flex flex-wrap items-center gap-4 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'}`}>
      <button onClick={() => setActiveMenuTab('dashboard')} className="flex items-center gap-2.5 shrink-0">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center text-sm font-extrabold">mB</span>
        <span className="text-left hidden sm:block">
          <span className="block font-bold text-sm">{t.brandName}</span>
          <span className="block text-[9px] uppercase tracking-wider text-slate-400 mt-0.5">{t.roleLabel}</span>
        </span>
      </button>
      <div className="flex flex-1 min-w-40 max-w-md items-center gap-3 md:ml-6">
        <CompanyAvatar name={activeCompanyName} profileReference={selectedProfileReference} logo={company?.summary.logo} size="sm" />
        <div className="min-w-0 flex-1">
        <label htmlFor="entity-switcher" className="text-[9px] uppercase tracking-wider text-slate-400 font-bold mb-1">{t.companySelector}</label>
        <select id="entity-switcher" value={selectedProfileReference} disabled={profilesLoading || contextLoading || !profiles.length} onChange={(event) => { setCompany(null); setAccounts([]); setContextLoading(true); navigate(activeMenuTab); setSelectedProfileReference(event.target.value); }} className={`text-xs font-bold bg-transparent outline-none w-full disabled:opacity-60 ${isDarkMode ? 'text-slate-100' : 'text-slate-700'}`}>{!profiles.length && <option value="">{profilesLoading ? (uk ? 'Завантаження компаній…' : 'Loading companies…') : (uk ? 'Немає доступних компаній' : 'No companies available')}</option>}{profiles.map((profile) => <option className={isDarkMode ? 'bg-slate-900' : 'bg-white'} key={profile.profileReference} value={profile.profileReference}>{profile.legalEntityName}{profile.position ? ` · ${profile.position}` : ''}</option>)}</select>
        </div>
      </div>
      <div className="flex items-center gap-3 ml-auto">
        <div className={`rounded-full border p-1 flex text-[10px] font-bold ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>{(['uk', 'en'] as const).map((language) => <button key={language} onClick={() => onSetLanguage(language)} className={`px-2.5 py-1 rounded-full ${currentLanguage === language ? 'bg-blue-600 text-white' : 'text-slate-400'}`}>{language === 'uk' ? 'УКР' : 'ENG'}</button>)}</div>
        <button aria-label={uk ? 'Сповіщення' : 'Notifications'} onClick={() => setActiveMenuTab('notifications')} className={mutedClass}>
          <Bell className="w-4 h-4" />
        </button>
        <button aria-label={uk ? 'Змінити тему' : 'Change theme'} onClick={() => setIsDarkMode((previous) => !previous)} className={mutedClass}>{isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}</button>
        <button onClick={() => setActiveMenuTab('profile')} aria-label={uk ? 'Мій профіль' : 'My profile'} className="w-8 h-8 flex items-center justify-center bg-blue-50 text-blue-700 rounded-full text-[10px] font-bold">{initials || <User className="w-4 h-4" />}</button>
      </div>
    </header>
    <div className="flex flex-1">
      <aside className={`w-16 md:w-56 border-r shrink-0 flex flex-col ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'}`}>
        <nav className="py-5 px-2 md:px-3 space-y-1" aria-label={uk ? 'Навігація кабінету' : 'Office navigation'}>{navItems.map(({ id, label, icon: Icon, available }) => <button key={id} title={label} onClick={() => setActiveMenuTab(id)} aria-current={activeMenuTab === id ? 'page' : undefined} className={`w-full flex items-center justify-center md:justify-start gap-3 px-3 py-3 rounded-xl text-xs font-semibold transition-colors ${activeMenuTab === id ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/20' : available ? `${mutedClass} hover:bg-blue-50 hover:text-blue-600` : 'text-slate-400 hover:bg-slate-100'}`}>
          <Icon className="w-4 h-4 shrink-0" />
          <span className="hidden md:block text-left">{label}</span>{!available && <Lock className="w-3 h-3 ml-auto hidden md:block" />}</button>)}</nav>
        <div className="mt-auto p-3 border-t border-slate-100">
          <button onClick={onLogout} title={uk ? 'Вийти' : 'Sign out'} className={`flex items-center justify-center md:justify-start gap-3 w-full rounded-xl p-3 text-xs font-semibold ${mutedClass} hover:text-red-600`}>
            <LogOut className="w-4 h-4" />
            <span className="hidden md:inline">{uk ? 'Вийти' : 'Sign out'}</span>
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-7 lg:p-8 max-w-[1600px] mx-auto w-full space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight">{activeMenuTab === 'dashboard' ? `${t.welcomeBack}${displayName ? ` ${displayName}` : ''}` : navItems.find((item) => item.id === activeMenuTab)?.label || (uk ? 'Сповіщення' : 'Notifications')}</h1>
            <p className={`text-xs mt-2 ${mutedClass}`}>{activeCompanyName || (profilesLoading ? (uk ? 'Завантаження компанії…' : 'Loading company…') : (uk ? 'Корпоративний кабінет' : 'Corporate office'))}</p>
          </div>
          <button disabled={contextLoading || profilesLoading || userLoading} onClick={() => setRefreshKey((previous) => previous + 1)} className="shrink-0 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold px-3 md:px-4 py-2.5 rounded-xl flex items-center gap-2">
            <RefreshCw className={`w-4 h-4 ${contextLoading || profilesLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{uk ? 'Оновити' : 'Refresh'}</span>
          </button>
        </div>
        {profilesError && dataState(false, profilesError, '')}
        {contextError && dataState(false, contextError, '')}
        {!profilesLoading && !profilesError && !profiles.length && dataState(false, null, uk ? 'До вашого облікового запису ще не прив’язано корпоративних профілів.' : 'There are no corporate profiles linked to your account yet.')}
        {activeMenuTab === 'accounts' && selectedAccountId ? (
          selectedAccount ? <AccountDetails key={`${selectedProfileReference}:${selectedAccount.id}`} account={selectedAccount} currentLanguage={currentLanguage} isDarkMode={isDarkMode}
            onClose={() => navigate('accounts')} onUpdated={summary => setAccounts(previous => previous.map(account => account.id === summary.id
              ? { ...account, name: summary.name, mainAccount: summary.mainAccount, revision: summary.revision } : account))} />
            : dataState(contextLoading, contextError || accountsError, uk ? 'Рахунок недоступний у вибраній компанії.' : 'This account is unavailable in the selected company.')
        ) : activeMenuTab === 'dashboard' ? <>
          <div className="grid xl:grid-cols-2 gap-6">
            <section className={panelClass}>
              <div className="flex items-center justify-between mb-5">
                <h3 className={`text-[11px] uppercase tracking-wider font-bold ${mutedClass}`}>{uk ? 'Мої рахунки' : 'My accounts'}</h3>
                <div className="flex gap-2">
                  <button aria-label={uk ? 'Попередній рахунок' : 'Previous account'} disabled={!accounts.length || carouselIndex === 0} onClick={() => setCarouselIndex((previous) => previous - 1)} className="border border-slate-200 rounded-lg p-1.5 disabled:opacity-30">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button aria-label={uk ? 'Наступний рахунок' : 'Next account'} disabled={!accounts.length || carouselIndex >= accounts.length - 1} onClick={() => setCarouselIndex((previous) => previous + 1)} className="border border-slate-200 rounded-lg p-1.5 disabled:opacity-30">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>{contextLoading || contextError || accountsError || !accounts.length ? dataState(contextLoading, contextError || accountsError, uk ? 'Доступних рахунків немає.' : 'No accounts are available.') : (() => {
                const account = accounts[carouselIndex];
                return account ? <button className="text-left w-full rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-white p-5" onClick={() => openAccount(account.id)}>
                  <span className="flex justify-between text-xs">
                    <span>{account.name}</span>
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </span>
                  <span className="block text-[10px] uppercase text-slate-400 mt-5">{uk ? 'Баланс' : 'Balance'}</span>
                  <span className="block text-2xl font-bold mt-1">{formatMoney(account.balance, account.currency)}</span>
                  <span className="flex justify-between text-[10px] font-mono text-slate-400 mt-5 gap-3">
                    <span className="break-all">{account.iban}</span>
                    <span className="shrink-0">{carouselIndex + 1} / {accounts.length}</span>
                  </span>
                </button> : null;
              })()}</section>
            <section className={panelClass}>
              <div className="flex items-center gap-2 mb-5">
                <CompanyAvatar name={activeCompanyName} profileReference={selectedProfileReference} logo={company?.summary.logo} size="sm" />
                <h3 className={`text-[11px] uppercase tracking-wider font-bold ${mutedClass}`}>{uk ? 'Поточна компанія' : 'Current company'}</h3>
              </div>{contextLoading || companyError || contextError || !company ? dataState(contextLoading, contextError || companyError, uk ? 'Оберіть компанію.' : 'Select a company.') : <dl>{detailsRow(uk ? 'Назва' : 'Name', company.summary.legalName)}{detailsRow(company.registration.identifier.scheme, company.registration.identifier.value)}{detailsRow(uk ? 'Посада' : 'Position', activeProfile?.position)}</dl>}</section>
          </div>
          {!contextLoading && !accountsError && !contextError && currencyTotals.length > 0 && <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{currencyTotals.map(([currency, total]) => <div key={currency} className={panelClass}>
            <p className={`text-[10px] uppercase font-bold ${mutedClass}`}>{uk ? 'Сукупний баланс' : 'Total balance'} · {currency}</p>
            <p className="mt-2 text-lg font-bold">{formatMoney(total, currency)}</p>
          </div>)}</div>}
          {accountTable}
          <div className="grid sm:grid-cols-2 gap-4">
            <button onClick={() => setActiveMenuTab('payments')} className={`${panelClass} text-left flex gap-4 items-center hover:border-blue-300`}><Send className="w-6 h-6 text-blue-600" /><span><span className="block font-bold text-sm">{uk ? 'Платежі компанії' : 'Company payments'}</span><span className={`block text-xs mt-1 ${mutedClass}`}>{uk ? 'Створення, перевірка та статуси платежів' : 'Create, validate and track payments'}</span></span></button>
            <button onClick={() => setActiveMenuTab('tickets')} className={`${panelClass} text-left flex gap-4 items-center hover:border-blue-300`}><MessageSquare className="w-6 h-6 text-blue-600" /><span><span className="block font-bold text-sm">{uk ? 'Звернення до банку' : 'Contact the bank'}</span><span className={`block text-xs mt-1 ${mutedClass}`}>{uk ? 'Ваші тікети, відповіді та вкладення' : 'Your tickets, replies and attachments'}</span></span></button>
          </div>
        </> : activeMenuTab === 'accounts' ? accountTable : ['payments', 'signatures', 'recurring', 'payouts', 'deposits', 'budget', 'acquiring', 'currency', 'tickets', 'statements'].includes(activeMenuTab) ? (
          contextLoading || profilesLoading || contextError || !activeProfile
            ? dataState(contextLoading || profilesLoading, contextError, uk ? 'Оберіть компанію.' : 'Select a company.')
            : <section className="rounded-3xl bg-white p-4 md:p-6 text-slate-800 border border-slate-100"><SectionBoundary key={`${activeMenuTab}:${refreshKey}`} uk={uk}>{activeMenuTab === 'payments'
              ? <PaymentsView key={`${selectedProfileReference}:${refreshKey}`} currentLanguage={currentLanguage} currentAccountsList={accounts} />
              : activeMenuTab === 'signatures' ? <PendingSignaturesView key={`${selectedProfileReference}:${refreshKey}`} uk={uk} profiles={profiles} onOpenProfile={setSelectedProfileReference} />
              : activeMenuTab === 'recurring' ? <StandingOrdersView key={`${selectedProfileReference}:${refreshKey}`} uk={uk} accounts={accounts} />
              : activeMenuTab === 'payouts' ? <PayoutsView key={`${selectedProfileReference}:${refreshKey}`} uk={uk} accounts={accounts} />
              : activeMenuTab === 'deposits' ? <DepositsView key={`${selectedProfileReference}:${refreshKey}`} uk={uk} accounts={accounts} />
              : activeMenuTab === 'budget' ? <BudgetView key={`${selectedProfileReference}:${refreshKey}`} uk={uk} accounts={accounts} />
              : activeMenuTab === 'acquiring' ? <AcquiringView key={`${selectedProfileReference}:${refreshKey}`} uk={uk} accounts={accounts} />
              : activeMenuTab === 'currency' ? <CurrencyView key={`${selectedProfileReference}:${refreshKey}`} uk={uk} accounts={accounts} />
              : activeMenuTab === 'statements' ? accountsError || !accounts.length ? dataState(false, accountsError, uk ? 'Для цієї компанії немає доступних рахунків.' : 'No accounts are available for this company.')
                : <StatementsView key={`${selectedProfileReference}:${refreshKey}`} currentLanguage={currentLanguage} currentAccountsList={accounts} />
              : <SecureMessaging key={`${selectedProfileReference}:${refreshKey}`} currentLanguage={currentLanguage} />}</SectionBoundary></section>
        ) : activeMenuTab === 'company' ? <section className={panelClass}>{contextLoading || companyError || contextError || !company ? dataState(contextLoading, contextError || companyError, uk ? 'Оберіть компанію.' : 'Select a company.') : <>
          <div className="mb-5 flex items-center gap-4">
            <CompanyAvatar name={activeCompanyName} profileReference={selectedProfileReference} logo={company.summary.logo} size="lg" />
            <h3 className="font-bold text-base">{company.summary.legalName}</h3>
          </div>
          <dl>{detailsRow(uk ? 'Коротка назва' : 'Short name', company.summary.shortName)}{detailsRow(company.registration.identifier.scheme, company.registration.identifier.value)}{detailsRow(uk ? 'Країна реєстрації' : 'Registration country', company.registration.identifier.countryCode)}{detailsRow(uk ? 'Стан' : 'State', company.summary.state)}{detailsRow(uk ? 'Email' : 'Email', company.contacts.email)}{detailsRow(uk ? 'Телефон' : 'Phone', company.contacts.phone)}{detailsRow(uk ? 'Юридична адреса' : 'Legal address', company.contacts.legalAddress?.fullAddress)}{detailsRow(uk ? 'Податковий номер' : 'Tax ID', company.registration.taxation?.taxId)}{detailsRow(uk ? 'Основний КВЕД' : 'Primary economic activity', company.economicActivities.primaryActivity ? `${company.economicActivities.primaryActivity.code} · ${company.economicActivities.primaryActivity.name}` : null)}</dl>
        </>}</section> : activeMenuTab === 'profile' ? <section className={panelClass}>{userLoading || userError || !userProfile ? dataState(userLoading, userError, uk ? 'Профіль відсутній.' : 'Your profile is not available.') : <>
          <h3 className="font-bold text-base mb-3">{displayName}</h3>
          <dl>{detailsRow(uk ? 'Ім’я' : 'First name', userProfile.firstName)}{detailsRow(uk ? 'Прізвище' : 'Last name', userProfile.lastName)}{detailsRow(uk ? 'По батькові' : 'Middle name', userProfile.middleName)}{detailsRow('Email', userProfile.email)}{detailsRow(uk ? 'Телефон' : 'Phone', userProfile.phoneNum)}</dl>
        </>}</section> : unavailable(navItems.find((item) => item.id === activeMenuTab)?.label || (uk ? 'Сповіщення' : 'Notifications'))}
      </main>
    </div>

  </div>);
};
