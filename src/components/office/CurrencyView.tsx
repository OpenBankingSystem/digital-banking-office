import { useCallback, useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BankAccount } from '../../types';
import * as api from '../../api/currencyExchange';
import type { Check, DealType, Indication, Issue, Order, Settlement, Terms } from '../../api/currencyExchange';
import { usePageBack } from '../../navigation';
import { PagePanel } from '../PagePanel';
import { Badge, BUTTON, CELL, Content, currencyDigits, day, errorText, Field, Heading, INPUT, kyivDay, moment, money, Note, NUMBER, PRIMARY, Problem, Rows, Table, Tabs, toMinor, useAction, useLoad } from './kit';
import { INSTRUCTION } from './DepositsView';
import { isSigned, SigningCard } from './SigningCard';

type Pair = [en: string, uk: string];
const DEALS: Record<DealType, Pair> = { BUY: ['Purchase', 'Купівля'], SELL: ['Sale', 'Продаж'], CONVERT: ['Conversion', 'Конвертація'] };
const SETTLEMENTS: Record<Settlement, Pair> = { TOD: ['Today', 'Сьогодні'], TOM: ['On the next bank day', 'Наступного банківського дня'], SPOT: ['In two bank days', 'Через два банківські дні'], FORWARD: ['On an agreed date', 'В узгоджену дату'] };
const ISSUES: Record<string, Pair> = {
  OWN_CURRENCY_IS_SUFFICIENT: ['Your accounts already hold enough of this currency. Explain why you still buy it.', 'На ваших рахунках уже досить цієї валюти. Поясніть, чому її все одно треба купити.'],
  OWN_CURRENCY_NOT_VERIFIED: ['The balance of your currency accounts could not be checked.', 'Не вдалося перевірити залишок на ваших валютних рахунках.'],
  INSUFFICIENT_FUNDS: ['The account may not hold enough money.', 'На рахунку може не вистачити коштів.'],
  BALANCE_NOT_VERIFIED: ['The balance could not be checked.', 'Не вдалося перевірити залишок.'],
  DEBIT_NOT_ALLOWED: ['The amount exceeds your limit for this account.', 'Сума перевищує ваш ліміт за цим рахунком.'],
  FAR_FROM_OFFICIAL_RATE: ['The agreed rate is far from the official one.', 'Погоджений курс помітно відрізняється від офіційного.'],
  ACCOUNT_NOT_ACTIVE: ['The account is not active.', 'Рахунок не активний.'],
  ACCOUNT_CURRENCY_MISMATCH: ['The account has another currency.', 'Рахунок відкрито в іншій валюті.'],
  UNKNOWN_CODE: ['This code is not in the directory of the National Bank.', 'Цього коду немає в довіднику НБУ.'],
  NOT_VERIFIED: ['The code could not be checked in the directory of the National Bank.', 'Не вдалося перевірити код за довідником НБУ.'],
  BANK_CALENDAR_NOT_VERIFIED: ['Holidays could not be checked, so the value date may move.', 'Не вдалося перевірити святкові дні, тож дата валютування може змінитися.'],
  FORWARD_DATE_TOO_EARLY: ['The agreed date must be later than two bank days from now.', 'Узгоджена дата має бути пізніше ніж через два банківські дні.'],
  FORWARD_DATE_TOO_LATE: ['The agreed date is too far.', 'Узгоджена дата надто далека.'],
  NOT_A_BANK_DAY: ['The agreed date is not a bank day.', 'Узгоджена дата — не банківський день.'],
  DOCUMENT_EXPIRED: ['The date of the order is too old. Change it.', 'Дата заявки застаріла. Змініть її.'],
};
const DIFFERENCES: Record<string, Pair> = {
  RATE_DIFFERS_FROM_ORDER: ['the rate differs from the agreed one', 'курс відрізняється від погодженого'],
  AMOUNT_DIFFERS_FROM_ORDER: ['the amount differs from the ordered one', 'сума відрізняється від замовленої'],
  AMOUNTS_DO_NOT_MATCH_RATE: ['the amounts do not match the rate', 'суми не відповідають курсу'],
};
const DEFAULT_CURRENCIES = ['USD', 'EUR'];
const MAX_DOCUMENTS = 5;
const say = (pair: Pair, uk: boolean) => pair[uk ? 1 : 0];
const rateText = (value: number, uk: boolean) => Number(value).toLocaleString(uk ? 'uk-UA' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 8 });
const rateUnit = (terms: Pick<Terms, 'dealType' | 'debitCurrency' | 'creditCurrency'>) => terms.dealType === 'BUY' ? `UAH / ${terms.creditCurrency}` : terms.dealType === 'SELL' ? `UAH / ${terms.debitCurrency}` : `${terms.creditCurrency} / ${terms.debitCurrency}`;
/** Null when the text is not a rate. The service takes at most eight digits after the point. */
export function toRate(text: string): number | null {
  const plain = text.replace(/\s/g, '').replace(',', '.');
  return /^\d{1,6}(\.\d{1,8})?$/.test(plain) && Number(plain) > 0 ? Number(plain) : null;
}
interface Common { uk: boolean; accounts: BankAccount[] }

export function CurrencyView({ uk, accounts }: Common) {
  const [deal, setDeal] = useState<DealType | 'ALL'>('ALL');
  const [open, setOpen] = useState<{ order?: string; edit?: Order } | null>(null);
  const list = useLoad(useCallback((signal: AbortSignal) => api.orders(deal === 'ALL' ? undefined : deal, undefined, signal), [deal]), uk);
  const [more, setMore] = useState<{ orders: Order[]; next?: string } | null>(null);
  const { busy, error, run } = useAction(uk);
  useEffect(() => setMore(null), [list.data]);
  const close = () => { setOpen(null); list.reload(); };
  usePageBack(!!open, close);
  if (open?.order) return <OrderPage key={open.order} id={open.order} uk={uk} accounts={accounts} onClose={close} onEdit={edit => setOpen({ edit })} />;
  if (open) return <OrderForm uk={uk} accounts={accounts} edit={open.edit} onClose={() => open.edit ? setOpen({ order: open.edit.id }) : close()} onSaved={order => setOpen({ order: order.id })} />;
  const next = more ? more.next : list.data?.nextPageToken;
  return <div className="space-y-6">
    <Heading text={uk ? 'Купівля, продаж і конвертація валюти між рахунками компанії.' : 'Buy, sell and convert currency between the accounts of the company.'}>
      <button className={PRIMARY} onClick={() => setOpen({})}><Plus className="h-4 w-4" />{uk ? 'Нова заявка' : 'New order'}</button></Heading>
    <OfficialRates uk={uk} accounts={accounts} />
    <Tabs<typeof deal> label={uk ? 'Вид операції' : 'Kind of the operation'} value={deal} onChange={setDeal} items={[['ALL', uk ? 'Усі' : 'All'], ...(Object.keys(DEALS) as DealType[]).map(item => [item, say(DEALS[item], uk)] as [DealType, string])]} />
    <Content of={list} uk={uk} empty={!list.data?.orders.length && (uk ? 'Заявок ще немає.' : 'No orders yet.')}>{data => <div className="space-y-4">
      <Table head={[uk ? 'Операція' : 'Operation', uk ? 'Створено' : 'Created', [uk ? 'Списати' : 'Debit', 'right'], [uk ? 'Зарахувати' : 'Credit', 'right'], uk ? 'Стан' : 'State']}>{[...data.orders, ...(more?.orders ?? [])].map(item => <tr key={item.id}>
        <td className={CELL}><button className="text-left font-semibold text-blue-600 hover:underline" onClick={() => setOpen({ order: item.id })}>{say(DEALS[item.terms.dealType], uk)} {item.terms.debitCurrency} → {item.terms.creditCurrency}</button><span className="block text-xs text-slate-500">№ {item.terms.documentNumber}</span></td>
        <td className={CELL}>{moment(item.createdAt, uk)}</td><td className={NUMBER}>{sideAmount(item, 'DEBIT', uk)}</td><td className={NUMBER}>{sideAmount(item, 'CREDIT', uk)}</td>
        <td className={CELL}><Badge state={item.state} states={INSTRUCTION} uk={uk} /></td></tr>)}</Table>
      <Problem text={error} />
      {next && <button className={BUTTON} disabled={!!busy} onClick={() => void run(`more:${next}`, () => api.orders(deal === 'ALL' ? undefined : deal, next), page => setMore(previous => ({ orders: [...(previous?.orders ?? []), ...page.orders], next: page.nextPageToken })))}>{uk ? 'Показати ще' : 'Show more'}</button>}
    </div>}</Content>
  </div>;
}
/** The bank's figure when it exists, then the ordered one; an estimate is marked. */
function sideAmount({ terms, execution, indication }: Order, side: api.AmountSide, uk: boolean): string {
  const debit = side === 'DEBIT'; const currency = debit ? terms.debitCurrency : terms.creditCurrency;
  if (execution) return money(debit ? execution.debitedMinor : execution.creditedMinor, currency, uk);
  if (terms.amountSide === side) return money(terms.amountMinor, currency, uk);
  return indication ? `≈ ${money(debit ? indication.debitMinor : indication.creditMinor, currency, uk)}` : '—';
}
function OfficialRates({ uk, accounts }: Common) {
  const codes = [...new Set([...DEFAULT_CURRENCIES, ...accounts.map(account => account.currency)])].filter(code => code !== 'UAH').join(',');
  const loaded = useLoad(useCallback((signal: AbortSignal) => api.rates(codes.split(','), signal), [codes]), uk);
  if (loaded.error) return <p className="text-sm text-slate-500">{uk ? 'Курси НБУ зараз недоступні.' : 'The National Bank rates are not available now.'}</p>;
  if (!loaded.data) return null;
  const { date, uahPerUnit } = loaded.data;
  return <section aria-label={uk ? 'Офіційні курси' : 'Official rates'} className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
    {codes.split(',').filter(code => uahPerUnit[code] != null).map(code => <p key={code} className="text-sm"><span className="text-slate-500">{code}</span> <b className="font-mono">{rateText(uahPerUnit[code], uk)}</b></p>)}
    <p className="text-xs text-slate-500">{uk ? `Курс НБУ на ${day(date, uk)}. Курс банку може відрізнятися.` : `National Bank rate for ${day(date, uk)}. The rate of the bank may differ.`}</p></section>;
}
const Estimate = ({ value, terms, uk }: { value: Indication; terms: Pick<Terms, 'dealType' | 'debitCurrency' | 'creditCurrency'>; uk: boolean }) => <Note>
  {uk ? 'Орієнтовно' : 'Estimate'}: {uk ? 'списати' : 'debit'} <b>{money(value.debitMinor, terms.debitCurrency, uk)}</b>, {uk ? 'зарахувати' : 'credit'} <b>{money(value.creditMinor, terms.creditCurrency, uk)}</b>. {uk ? 'Курс' : 'Rate'} {rateText(value.rate, uk)} {rateUnit(terms)}. {uk ? 'Остаточні курс і комісію визначить банк.' : 'The bank sets the final rate and commission.'}</Note>;

interface DocumentForm { type: string; number: string; date: string; amount: string; currency: string; counterparty: string }
const amountText = (minor: number, currency: string) => (minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency));
const textOrNothing = (value: string) => value.trim() || undefined;

function OrderForm({ uk, accounts, edit, onClose, onSaved }: Common & { edit?: Order; onClose: () => void; onSaved: (order: Order) => void }) {
  const before = edit?.terms; const active = accounts.filter(account => account.status === 'ACTIVE');
  const { busy, error, run, setError } = useAction(uk);
  const [form, setForm] = useState(() => {
    const debit = before?.debitAccountId ?? active.find(account => account.currency === 'UAH')?.id ?? active[0]?.id ?? '';
    const debitCurrency = active.find(account => account.id === debit)?.currency;
    return {
      debit, credit: before?.creditAccountId ?? active.find(account => account.currency !== debitCurrency)?.id ?? '', side: before?.amountSide ?? 'CREDIT' as api.AmountSide,
      amount: before ? amountText(before.amountMinor, before.amountSide === 'DEBIT' ? before.debitCurrency : before.creditCurrency) : '',
      rateType: before?.rateType ?? 'MARKET' as Terms['rateType'], rate: before?.fixedRate != null ? String(before.fixedRate) : '', settlement: before?.settlement ?? 'TOD' as Settlement, settlementDate: before?.settlementDate ?? '',
      ground: before?.groundCode ?? '', operation: before?.operationCode ?? '', contractNumber: before?.contract?.number ?? '', contractDate: before?.contract?.date ?? '',
      number: before?.documentNumber ?? '', date: before?.documentDate ?? kyivDay(), purpose: before?.purpose ?? '', exemption: before?.ownFundsExemption ?? '',
    };
  });
  const [documents, setDocuments] = useState<DocumentForm[]>(() => (before?.documents ?? []).map(item => ({ type: item.type, number: item.number, date: item.date, amount: item.amountMinor != null && item.currency ? amountText(item.amountMinor, item.currency) : '', currency: item.currency ?? '', counterparty: item.counterparty ?? '' })));
  const set = (change: Partial<typeof form>) => setForm(previous => ({ ...previous, ...change }));
  const debit = active.find(account => account.id === form.debit); const credit = active.find(account => account.id === form.credit);
  const pair = debit && credit && debit.currency !== credit.currency ? { dealType: api.dealOf(debit.currency, credit.currency), debitCurrency: debit.currency as string, creditCurrency: credit.currency as string } : null;
  const deal = pair?.dealType; const acquires = !!deal && deal !== 'SELL';
  const amountCurrency = form.side === 'DEBIT' ? debit?.currency : credit?.currency;
  const amountMinor = amountCurrency ? toMinor(form.amount, currencyDigits(amountCurrency)) : null;

  const loadGrounds = useCallback((signal: AbortSignal) => deal ? api.grounds(deal, signal) : Promise.resolve([]), [deal]);
  const grounds = useLoad(loadGrounds, uk);
  const groundList = grounds.data?.filter(item => item.dealType === deal) ?? [];
  const contractRequired = acquires && !!groundList.find(item => item.code === form.ground)?.contractRequired;
  // Purchase and sale have different codes: one chosen for another deal must not be sent.
  const chooseAccount = (change: { debit?: string; credit?: string }) => {
    const nextDebit = active.find(account => account.id === (change.debit ?? form.debit)); let nextCredit = active.find(account => account.id === (change.credit ?? form.credit));
    if (nextDebit && nextCredit?.currency === nextDebit.currency) nextCredit = active.find(account => account.currency !== nextDebit.currency);
    const nextDeal = nextDebit && nextCredit ? api.dealOf(nextDebit.currency, nextCredit.currency) : undefined;
    set({ ...change, credit: nextCredit?.id ?? '', ...(nextDeal === deal ? {} : { ground: '' }) });
  };

  const [estimate, setEstimate] = useState<Indication | null>(null);
  const debitCurrency = pair?.debitCurrency; const creditCurrency = pair?.creditCurrency;
  useEffect(() => {
    setEstimate(null); if (!debitCurrency || !creditCurrency || !amountMinor || form.rateType !== 'MARKET') return;
    const controller = new AbortController(); const timer = setTimeout(() => { api.quote(debitCurrency, creditCurrency, form.side, amountMinor, controller.signal).then(setEstimate).catch(() => undefined); }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [debitCurrency, creditCurrency, amountMinor, form.side, form.rateType]);

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!pair) { setError(uk ? 'Оберіть два рахунки в різних валютах.' : 'Choose two accounts with different currencies.'); return; }
    if (!amountMinor) { setError(uk ? 'Перевірте суму.' : 'Check the amount.'); return; }
    const fixedRate = form.rateType === 'FIXED' ? toRate(form.rate) : undefined;
    if (fixedRate === null) { setError(uk ? 'Перевірте курс: не більше восьми знаків після коми.' : 'Check the rate: at most eight digits after the point.'); return; }
    if (contractRequired && !documents.length) { setError(uk ? 'Для цієї підстави додайте хоча б один документ.' : 'Add at least one document for this ground.'); return; }
    const supporting = acquires ? documents.map(item => ({ item, minor: item.amount.trim() ? toMinor(item.amount, currencyDigits(item.currency || pair.creditCurrency)) : undefined })) : [];
    if (supporting.some(({ minor }) => minor === null || minor === 0)) { setError(uk ? 'Перевірте суми в документах.' : 'Check the amounts in the documents.'); return; }
    const terms: Terms = {
      ...pair, documentNumber: form.number.trim(), documentDate: form.date, debitAccountId: form.debit, creditAccountId: form.credit, amountSide: form.side, amountMinor, rateType: form.rateType, fixedRate,
      settlement: form.settlement, settlementDate: form.settlement === 'FORWARD' ? form.settlementDate : undefined, groundCode: form.ground || undefined, operationCode: textOrNothing(form.operation)?.toUpperCase(),
      contract: form.contractNumber.trim() ? { number: form.contractNumber.trim(), date: form.contractDate } : undefined,
      documents: supporting.map(({ item, minor }) => ({ type: item.type.trim(), number: item.number.trim(), date: item.date, ...(minor ? { amountMinor: minor, currency: item.currency || pair.creditCurrency } : {}), counterparty: textOrNothing(item.counterparty) })),
      purpose: form.purpose.trim(), ownFundsExemption: deal === 'BUY' ? textOrNothing(form.exemption) : undefined, contactName: before?.contactName ?? undefined, contactPhone: before?.contactPhone ?? undefined,
    };
    void run('save', key => edit ? api.replace(edit, terms, key) : api.create(terms, key), onSaved);
  };
  const input = (key: 'amount' | 'rate' | 'settlementDate' | 'operation' | 'contractNumber' | 'contractDate' | 'number' | 'date' | 'purpose' | 'exemption', label: string, more: InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) =>
    <Field label={label} hint={hint}><input className={INPUT} required value={form[key]} onChange={event => set({ [key]: event.target.value })} {...more} /></Field>;
  const account = (key: 'debit' | 'credit', label: string, list: BankAccount[]) => <Field label={label}><select className={INPUT} required value={form[key]} onChange={event => chooseAccount({ [key]: event.target.value })}><option value="">—</option>{list.map(item => <option key={item.id} value={item.id}>{item.currency} · {item.name} · {item.iban}</option>)}</select></Field>;
  const changeDocument = (index: number, change: Partial<DocumentForm>) => setDocuments(previous => previous.map((item, position) => position === index ? { ...item, ...change } : item));
  const documentInput = (index: number, key: keyof DocumentForm, label: string, more: InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={label}><input className={INPUT} required value={documents[index][key]} onChange={event => changeDocument(index, { [key]: event.target.value })} {...more} /></Field>;

  return <PagePanel title={edit ? (uk ? 'Зміна заявки' : 'Change the order') : (uk ? 'Нова заявка на обмін' : 'New exchange order')} onBack={onClose} busy={!!busy}><form className="max-w-2xl space-y-5" onSubmit={save}>
    {account('debit', uk ? 'Списати з рахунку' : 'Debit account', active)}
    {account('credit', uk ? 'Зарахувати на рахунок' : 'Credit account', active.filter(item => item.currency !== debit?.currency))}
    {pair ? <p className="text-sm font-semibold">{say(DEALS[pair.dealType], uk)}: {pair.debitCurrency} → {pair.creditCurrency}</p> : <Note>{uk ? 'Для обміну потрібні два активні рахунки в різних валютах.' : 'An exchange needs two active accounts with different currencies.'}</Note>}
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={uk ? 'Яку суму ви знаєте' : 'Which amount you know'}><select className={INPUT} value={form.side} onChange={event => set({ side: event.target.value as api.AmountSide })}><option value="CREDIT">{uk ? 'Скільки отримати' : 'How much to get'}</option><option value="DEBIT">{uk ? 'Скільки списати' : 'How much to debit'}</option></select></Field>
      {input('amount', `${uk ? 'Сума' : 'Amount'}${amountCurrency ? `, ${amountCurrency}` : ''}`, { inputMode: 'decimal' })}
      <Field label={uk ? 'Курс' : 'Rate'}><select className={INPUT} value={form.rateType} onChange={event => set({ rateType: event.target.value as Terms['rateType'] })}><option value="MARKET">{uk ? 'Курс банку під час виконання' : 'Rate of the bank at execution'}</option><option value="FIXED">{uk ? 'Погоджений з банком' : 'Agreed with the bank'}</option></select></Field>
      {form.rateType === 'FIXED' && input('rate', `${uk ? 'Погоджений курс' : 'Agreed rate'}${pair ? `, ${rateUnit(pair)}` : ''}`, { inputMode: 'decimal' })}
      <Field label={uk ? 'Коли обміняти' : 'When to exchange'}><select className={INPUT} value={form.settlement} onChange={event => set({ settlement: event.target.value as Settlement })}>{(Object.keys(SETTLEMENTS) as Settlement[]).map(item => <option key={item} value={item}>{say(SETTLEMENTS[item], uk)}</option>)}</select></Field>
      {form.settlement === 'FORWARD' && input('settlementDate', uk ? 'Узгоджена дата' : 'Agreed date', { type: 'date', min: kyivDay(1) })}
    </div>
    {estimate && pair && <Estimate value={estimate} terms={pair} uk={uk} />}
    {pair && <><Field label={uk ? 'Підстава за довідником НБУ' : 'Ground from the National Bank directory'} hint={acquires ? undefined : (uk ? 'Для продажу необов’язково.' : 'Optional for a sale.')}>
      <select className={INPUT} required={acquires} value={form.ground} onChange={event => set({ ground: event.target.value })}><option value="">—</option>{groundList.map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}</select></Field>
      {grounds.error && <div className="space-y-2"><Problem text={uk ? 'Не вдалося завантажити довідник підстав.' : 'The directory of grounds could not be loaded.'} /><button type="button" className={BUTTON} onClick={grounds.reload}>{uk ? 'Спробувати ще раз' : 'Try again'}</button></div>}</>}
    <div className="grid gap-4 sm:grid-cols-2">{input('contractNumber', uk ? 'Номер договору' : 'Contract number', { required: contractRequired, maxLength: 64 })}{input('contractDate', uk ? 'Дата договору' : 'Contract date', { type: 'date', required: contractRequired || !!form.contractNumber.trim() })}</div>
    {acquires && <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">{uk ? 'Документи, що підтверджують потребу' : 'Documents that prove the need'}</h3>
      {documents.length < MAX_DOCUMENTS && <button type="button" className={BUTTON} onClick={() => setDocuments(previous => [...previous, { type: uk ? 'Інвойс' : 'Invoice', number: '', date: '', amount: '', currency: pair!.creditCurrency, counterparty: '' }])}><Plus className="h-4 w-4" />{uk ? 'Додати документ' : 'Add a document'}</button>}</div>
      {!documents.length && <p className="text-sm text-slate-500">{contractRequired ? (uk ? 'Для цієї підстави потрібен хоча б один документ.' : 'This ground needs at least one document.') : (uk ? 'Вкажіть лише реквізити, файли не потрібні.' : 'Only the details are needed, not the files.')}</p>}
      {documents.map((item, index) => <fieldset key={index} className="space-y-4 border-t border-slate-100 pt-4"><legend className="sr-only">{uk ? 'Документ' : 'Document'} {index + 1}</legend><div className="grid gap-4 sm:grid-cols-3">
        {documentInput(index, 'type', uk ? 'Вид' : 'Kind', { maxLength: 50 })}{documentInput(index, 'number', uk ? 'Номер' : 'Number', { maxLength: 50 })}{documentInput(index, 'date', uk ? 'Дата' : 'Date', { type: 'date' })}
        {documentInput(index, 'amount', `${uk ? 'Сума' : 'Amount'}, ${item.currency || pair!.creditCurrency}`, { required: false, inputMode: 'decimal' })}{documentInput(index, 'counterparty', uk ? 'Контрагент' : 'Counterparty', { required: false, maxLength: 100 })}
        <div className="flex items-end"><button type="button" className={BUTTON} onClick={() => setDocuments(previous => previous.filter((_, position) => position !== index))}><Trash2 className="h-4 w-4" />{uk ? 'Прибрати' : 'Remove'}</button></div></div></fieldset>)}</section>}
    {deal === 'BUY' && input('exemption', uk ? 'Чому потрібна купівля, якщо валюта вже є' : 'Why you buy when you already hold it', { required: false, maxLength: 500 }, uk ? 'Потрібно, лише якщо на ваших рахунках уже досить цієї валюти.' : 'Only needed when your accounts already hold enough of this currency.')}
    {input('purpose', uk ? 'Мета операції' : 'Purpose', { maxLength: 420 })}
    <div className="grid gap-4 sm:grid-cols-3">{input('number', uk ? 'Номер заявки' : 'Order number', { maxLength: 32 })}{input('date', uk ? 'Дата заявки' : 'Order date', { type: 'date', min: kyivDay(-10), max: kyivDay() })}{input('operation', uk ? 'Код операції' : 'Operation code', { required: false, maxLength: 4, pattern: '[0-9A-Za-z]{4}' }, uk ? 'Необов’язково, довідник kl_r040.' : 'Optional, directory kl_r040.')}</div>
    <Problem text={error} /><button className={PRIMARY} disabled={!!busy || !pair}>{uk ? 'Зберегти чернетку' : 'Save the draft'}</button></form></PagePanel>;
}

const Issues = ({ issues, uk }: { issues: Issue[]; uk: boolean }) => <>{issues.map(item => <div key={`${item.field}:${item.code}`} role={item.severity === 'ERROR' ? 'alert' : undefined}
  className={`rounded-xl p-3 text-sm ${item.severity === 'ERROR' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>{ISSUES[item.code] ? say(ISSUES[item.code], uk) : `${item.field}: ${item.code}`}</div>)}</>;

function OrderPage({ id, uk, accounts, onClose, onEdit }: Common & { id: string; onClose: () => void; onEdit: (order: Order) => void }) {
  const loaded = useLoad(useCallback(async (signal: AbortSignal) => {
    const [order, history] = await Promise.all([api.order(id, signal), api.history(id, signal)]);
    // The order stays usable when the check itself is not available.
    let check: Check | null = null; let checkError: unknown = null;
    if (order.state === 'DRAFT') try { check = await api.check(id, signal); } catch (failure) { checkError = failure; }
    return { order, history, check, checkError };
  }, [id]), uk);
  const { busy, error, run } = useAction(uk); const [signed, setSigned] = useState(false);
  const step = (order: Order, name: api.Step) => void run(`${name}:${order.revision}`, key => api.step(order, name, key), loaded.reload);
  const iban = (accountId: string) => accounts.find(item => item.id === accountId)?.iban;
  const title = loaded.data ? `${say(DEALS[loaded.data.order.terms.dealType], uk)} № ${loaded.data.order.terms.documentNumber}` : (uk ? 'Заявка' : 'Order');
  return <PagePanel title={title} onBack={onClose} busy={!!busy}><Content of={loaded} uk={uk}>{({ order, history, check, checkError }) => {
    const { terms, execution } = order; const estimate = order.indication ?? check?.indication; const moves = history.filter(item => item.from !== item.to);
    const rows: [string, ReactNode][] = [
      [uk ? 'Стан' : 'State', <Badge state={order.state} states={INSTRUCTION} uk={uk} />],
      [uk ? 'Відповідь банку' : 'Answer of the bank', order.failureCode],
      [uk ? 'Списано' : 'Debited', execution && money(execution.debitedMinor, terms.debitCurrency, uk)], [uk ? 'Зараховано' : 'Credited', execution && money(execution.creditedMinor, terms.creditCurrency, uk)],
      [uk ? 'Курс банку' : 'Rate of the bank', execution && `${rateText(execution.rate, uk)} ${rateUnit(terms)}`],
      [uk ? 'Комісія' : 'Commission', execution?.commissionMinor != null && execution.commissionCurrency ? money(execution.commissionMinor, execution.commissionCurrency, uk) : null],
      [uk ? 'Дата валютування' : 'Value date', execution ? day(execution.valueDate, uk) : null],
      [terms.amountSide === 'DEBIT' ? (uk ? 'Замовлено списати' : 'Ordered to debit') : (uk ? 'Замовлено отримати' : 'Ordered to get'), money(terms.amountMinor, terms.amountSide === 'DEBIT' ? terms.debitCurrency : terms.creditCurrency, uk)],
      [uk ? 'З рахунку' : 'From', order.debitIban ?? iban(terms.debitAccountId)], [uk ? 'На рахунок' : 'To', order.creditIban ?? iban(terms.creditAccountId)],
      [uk ? 'Курс у заявці' : 'Rate in the order', terms.rateType === 'FIXED' ? `${rateText(terms.fixedRate!, uk)} ${rateUnit(terms)}` : (uk ? 'Курс банку під час виконання' : 'Rate of the bank at execution')],
      [uk ? 'Коли обміняти' : 'When to exchange', terms.settlement === 'FORWARD' ? day(terms.settlementDate, uk) : say(SETTLEMENTS[terms.settlement], uk)],
      [uk ? 'Очікувана дата' : 'Expected date', !execution && (order.expectedValueDate ?? check?.expectedValueDate) ? day(order.expectedValueDate ?? check?.expectedValueDate, uk) : null],
      [uk ? 'Підстава' : 'Ground', terms.groundCode], [uk ? 'Код операції' : 'Operation code', terms.operationCode], [uk ? 'Договір' : 'Contract', terms.contract && `№ ${terms.contract.number}, ${day(terms.contract.date, uk)}`],
      [uk ? 'Документи' : 'Documents', terms.documents.length ? <ul>{terms.documents.map((item, index) => <li key={index}>{item.type} № {item.number}, {day(item.date, uk)}{item.amountMinor != null && item.currency ? `, ${money(item.amountMinor, item.currency, uk)}` : ''}{item.counterparty ? `, ${item.counterparty}` : ''}</li>)}</ul> : null],
      [uk ? 'Мета' : 'Purpose', terms.purpose], [uk ? 'Чому потрібна купівля, якщо валюта вже є' : 'Why buy when it is already held', terms.ownFundsExemption],
    ];
    return <div className="space-y-6"><Rows items={rows.filter(([, value]) => value != null && value !== false && value !== '')} />
      {!execution && estimate && !['REJECTED', 'FAILED', 'CANCELLED'].includes(order.state) && <Estimate value={estimate} terms={terms} uk={uk} />}
      {!!execution?.discrepancies.length && <Note>{uk ? 'Результат банку не збігається із заявкою' : 'The result of the bank differs from the order'}: {execution.discrepancies.map(code => DIFFERENCES[code] ? say(DIFFERENCES[code], uk) : code).join(', ')}.</Note>}
      {check && <Issues issues={check.issues} uk={uk} />}{!!checkError && <Problem text={errorText(checkError, uk)} />}
      <Problem text={error} />
      {order.state === 'READY' && order.signing && <SigningCard key={order.signing.requestId} requestId={order.signing.requestId} uk={uk} onSigned={request => setSigned(isSigned(request))} />}
      {order.state === 'OUTCOME_UNKNOWN' && <Note>{uk ? 'Відповідь банку втрачено, тож ще невідомо, чи прийнято заявку. Ми питаємо банк автоматично. Не створюйте таку саму заявку, доки банк не відповість.' : 'The answer of the bank was lost, so it is not known yet whether the order was taken. We keep asking the bank. Do not create the same order until it answers.'}</Note>}
      <div className="flex flex-wrap gap-2">
        {order.state === 'DRAFT' && <><button className={PRIMARY} disabled={!!busy || check?.valid === false} onClick={() => step(order, 'ready')}>{uk ? 'Перейти до підпису' : 'Go to signing'}</button><button className={BUTTON} disabled={!!busy} onClick={() => onEdit(order)}>{uk ? 'Змінити' : 'Change'}</button></>}
        {order.state === 'READY' && (order.signing && <button className={PRIMARY} disabled={!!busy || !signed} onClick={() => step(order, 'authorize')}>{uk ? 'Прийняти підписи' : 'Accept the signatures'}</button>)}
        {order.state === 'READY' && (!order.signing || new Date(order.signing.expiresAt).getTime() <= Date.now()) && <button className={PRIMARY} disabled={!!busy} onClick={() => step(order, 'signing')}>{uk ? 'Відкрити підпис' : 'Open the signing'}</button>}
        {order.state === 'AUTHORIZED' && <button className={PRIMARY} disabled={!!busy} onClick={() => step(order, 'submit')}>{uk ? 'Надіслати в банк' : 'Send to the bank'}</button>}
        {order.retryable && <button className={PRIMARY} disabled={!!busy} onClick={() => step(order, 'retry')}>{order.state === 'OUTCOME_UNKNOWN' ? (uk ? 'Запитати банк зараз' : 'Ask the bank now') : (uk ? 'Надіслати ще раз' : 'Send again')}</button>}
        {(['DRAFT', 'READY', 'AUTHORIZED'].includes(order.state) || order.state === 'FAILED' && order.retryable) && <button className={BUTTON} disabled={!!busy} onClick={() => step(order, 'cancel')}>{uk ? 'Скасувати заявку' : 'Cancel the order'}</button>}
        {['QUEUED', 'SENDING', 'OUTCOME_UNKNOWN', 'IN_BANK'].includes(order.state) && <button className={BUTTON} onClick={loaded.reload}>{uk ? 'Оновити стан' : 'Refresh the state'}</button>}</div>
      {moves.length > 0 && <section className="space-y-3"><h3 className="text-sm font-bold">{uk ? 'Історія' : 'History'}</h3><ul className="space-y-2">{moves.map((item, index) => <li key={index} className="flex flex-wrap items-center gap-3 text-sm"><span className="text-slate-500">{moment(item.at, uk)}</span><Badge state={item.to} states={INSTRUCTION} uk={uk} />{item.code && <span className="text-xs text-slate-500">{item.code}</span>}</li>)}</ul></section>}
    </div>; }}</Content></PagePanel>;
}
