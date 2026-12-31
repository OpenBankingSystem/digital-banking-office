import { useCallback, useState, type FormEvent } from 'react';
import { Download, Loader2, Plus } from 'lucide-react';
import type { BankAccount } from '../../types';
import * as acquiring from '../../api/acquiring';
import type { CardPayment, Merchant, MerchantTerms, Period, Refund, Settlement } from '../../api/acquiring';
import { usePageBack } from '../../navigation';
import { PagePanel } from '../PagePanel';
import { Badge, BUTTON, CELL, Content, day, Field, Heading, INPUT, kyivDay, moment, money, Note, NUMBER, PRIMARY, Problem, Rows, Table, Tabs, toMinor, useAction, useLoad, type States } from './kit';
import { isSigned, SigningCard } from './SigningCard';

const MERCHANT: States = { DRAFT: ['Draft', 'Чернетка', 'muted'], READY: ['To sign', 'Підписується', 'wait'], SUBMITTED: ['The bank is deciding', 'Розглядає банк', 'move'], ACTIVE: ['Works', 'Працює', 'good'], SUSPENDED: ['Suspended by the bank', 'Призупинив банк', 'bad'], REJECTED: ['Rejected', 'Відхилено', 'bad'], CANCELLED: ['Cancelled', 'Скасовано', 'muted'], CLOSED: ['Closed', 'Закрито', 'muted'] };
const PAYMENT: States = { CREATED: ['Not paid', 'Не оплачено', 'wait'], PAID: ['Paid', 'Оплачено', 'good'], DECLINED: ['Declined', 'Відхилено', 'bad'], EXPIRED: ['Expired', 'Строк минув', 'muted'], REVERSED: ['Cancelled', 'Скасовано', 'muted'] };
const REFUND: States = { READY: ['To sign', 'Підписується', 'wait'], QUEUED: ['Queued', 'У черзі', 'move'], SENDING: ['Sending', 'Надсилається', 'move'], OUTCOME_UNKNOWN: ['Being confirmed with the bank. Do not repeat', 'Уточнюється в банку. Не повторюйте', 'wait'], IN_BANK: ['In the bank', 'У банку', 'move'], EXECUTED: ['Returned', 'Повернено', 'good'], REJECTED: ['Rejected', 'Відхилено', 'bad'], FAILED: ['Not sent', 'Не надіслано', 'bad'], CANCELLED: ['Cancelled', 'Скасовано', 'muted'] };
const CREDIT: States = { CREDITED: ['Credited', 'Зараховано', 'good'], EXPECTED: ['Expected', 'Очікується', 'wait'], OVERDUE: ['Overdue', 'Затримується', 'bad'], MISMATCH: ['Another amount credited', 'Зараховано іншу суму', 'bad'], NOTHING_DUE: ['Nothing to pay', 'Немає до виплати', 'muted'] };
const MCC: [string, string, string][] = [['5732', 'Electronics', 'Електроніка'], ['5411', 'Groceries', 'Продукти'], ['5651', 'Clothing', 'Одяг'], ['5812', 'Restaurants', 'Ресторани й кафе'], ['5912', 'Pharmacies', 'Аптеки'], ['7230', 'Beauty', 'Краса'], ['8299', 'Education', 'Навчання'], ['7372', 'Software and IT services', 'Програми та ІТ-послуги'], ['5999', 'Other shops', 'Інші магазини']];
interface Common { uk: boolean; accounts: BankAccount[] }

export function AcquiringView({ uk, accounts }: Common) {
  const [tab, setTab] = useState<'shops' | 'payments' | 'refunds' | 'settlements'>('shops');
  const shops = useLoad(useCallback((signal: AbortSignal) => acquiring.merchants(signal), []), uk);
  return <div className="space-y-6">
    <Tabs<typeof tab> label={uk ? 'Еквайринг' : 'Card payments'} value={tab} onChange={setTab} items={[['shops', uk ? 'Магазини' : 'Shops'], ['payments', uk ? 'Оплати' : 'Payments'], ['refunds', uk ? 'Повернення' : 'Refunds'], ['settlements', uk ? 'Виплати' : 'Payouts']]} />
    {tab === 'shops' ? <Shops uk={uk} accounts={accounts} shops={shops} /> : tab === 'payments' ? <Payments uk={uk} shops={shops.data ?? []} /> : tab === 'refunds' ? <Refunds uk={uk} /> : <Settlements uk={uk} shops={shops.data ?? []} />}
  </div>;
}

function Shops({ uk, accounts, shops }: Common & { shops: ReturnType<typeof useLoad<Merchant[]>> }) {
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const terminals = useLoad(useCallback((signal: AbortSignal) => acquiring.terminals(signal), []), uk);
  const close = () => { setOpen(null); shops.reload(); };
  usePageBack(!!open, close);
  if (open === 'new') return <PagePanel title={uk ? 'Новий магазин' : 'New shop'} onBack={close}><ShopForm uk={uk} accounts={accounts} onSaved={shop => setOpen(shop.id)} /></PagePanel>;
  if (open) return <Shop key={open} id={open} uk={uk} accounts={accounts} onClose={close} />;
  return <div className="space-y-5">
    <Heading title={uk ? 'Магазини' : 'Shops'} text={uk ? 'Приймайте картки на сайті або в торговій точці. Банк розглядає підписану заявку й призначає комісію.' : 'Accept cards on a site or in a store. The bank reviews the signed application and sets the fee.'}>
      <button className={PRIMARY} onClick={() => setOpen('new')}><Plus className="h-4 w-4" />{uk ? 'Підключити магазин' : 'Connect a shop'}</button></Heading>
    <Content of={shops} uk={uk} empty={!shops.data?.length && (uk ? 'Магазинів ще немає. Подайте першу заявку.' : 'No shops yet. Submit the first application.')}>{list => <Table head={[uk ? 'Назва' : 'Name', uk ? 'Де приймає' : 'Where', uk ? 'Комісія' : 'Fee', uk ? 'Стан' : 'State']}>{list.map(shop => <tr key={shop.id}>
      <td className={CELL}><button className="text-left font-semibold text-blue-600 hover:underline" onClick={() => setOpen(shop.id)}>{shop.terms.name}</button></td>
      <td className={`${CELL} break-all`}>{shop.terms.siteUrl ?? shop.terms.address}</td><td className={CELL}>{fee(shop, uk)}</td><td className={CELL}><Badge state={shop.state} states={MERCHANT} uk={uk} /></td></tr>)}</Table>}</Content>
    {!!terminals.data?.length && <section className="space-y-3"><h3 className="text-sm font-bold">{uk ? 'Термінали' : 'Terminals'}</h3><Table head={[uk ? 'Номер' : 'Number', uk ? 'Модель' : 'Model', uk ? 'Адреса' : 'Address', uk ? 'Стан' : 'State']}>{terminals.data.map(item => <tr key={item.terminalId}>
      <td className={`${CELL} font-mono`}>{item.terminalId}</td><td className={CELL}>{item.model}</td><td className={CELL}>{item.address}</td>
      <td className={CELL}><Badge uk={uk} state={item.state} states={{ ACTIVE: ['Works', 'Працює', 'good'], BLOCKED: ['Blocked', 'Заблоковано', 'bad'], REMOVED: ['Removed', 'Знято', 'muted'] }} /></td></tr>)}</Table></section>}
  </div>;
}
const fee = (shop: Merchant, uk: boolean) => shop.tariff ? `${(shop.tariff.rateBasisPoints / 100).toLocaleString(uk ? 'uk-UA' : 'en-US')} %${shop.tariff.fixedFeeMinor ? ` + ${money(shop.tariff.fixedFeeMinor, 'UAH', uk)}` : ''}` : '—';

function ShopForm({ uk, accounts, shop, onSaved }: Common & { shop?: Merchant; onSaved: (shop: Merchant) => void }) {
  const usable = accounts.filter(account => account.currency === 'UAH' && account.status === 'ACTIVE');
  const [terms, setTerms] = useState<MerchantTerms>(shop?.terms ?? { channel: 'ONLINE', name: '', mcc: '', siteUrl: 'https://', settlementAccountId: usable[0]?.id ?? '' });
  const { busy, error, run } = useAction(uk);
  const change = (part: Partial<MerchantTerms>) => setTerms(previous => ({ ...previous, ...part }));
  const online = terms.channel === 'ONLINE';
  const save = (event: FormEvent) => {
    event.preventDefault();
    const clean: MerchantTerms = { channel: terms.channel, name: terms.name.trim(), mcc: terms.mcc, settlementAccountId: terms.settlementAccountId, ...(online ? { siteUrl: terms.siteUrl?.trim() } : { address: terms.address?.trim() }) };
    void run('save', key => shop ? acquiring.replaceMerchant(shop.id, shop.revision, clean, key) : acquiring.createMerchant(clean, key), onSaved);
  };
  if (!usable.length) return <Note>{uk ? 'Для виплат потрібен активний гривневий рахунок.' : 'An active hryvnia account is needed for payouts.'}</Note>;
  return <form className="max-w-xl space-y-4" onSubmit={save}>
    <Field label={uk ? 'Де приймати картки' : 'Where to accept cards'}><select className={INPUT} value={terms.channel} onChange={event => change({ channel: event.target.value as MerchantTerms['channel'] })}>
      <option value="ONLINE">{uk ? 'На сайті' : 'On a site'}</option><option value="POS">{uk ? 'У торговій точці, через термінал' : 'In a store, with a terminal'}</option></select></Field>
    <Field label={uk ? 'Назва, яку побачить покупець' : 'Name that buyers see'}><input className={INPUT} required maxLength={100} value={terms.name} onChange={event => change({ name: event.target.value })} /></Field>
    {online ? <Field label={uk ? 'Адреса сайту' : 'Site address'}><input className={INPUT} type="url" required maxLength={255} value={terms.siteUrl ?? ''} onChange={event => change({ siteUrl: event.target.value })} /></Field>
      : <Field label={uk ? 'Адреса торгової точки' : 'Store address'}><input className={INPUT} required maxLength={255} value={terms.address ?? ''} onChange={event => change({ address: event.target.value })} /></Field>}
    <Field label={uk ? 'Код діяльності (MCC)' : 'Activity code (MCC)'} hint={uk ? 'Оберіть зі списку або введіть чотири цифри.' : 'Choose from the list or enter four digits.'}>
      <input className={INPUT} required list="mcc" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={terms.mcc} onChange={event => change({ mcc: event.target.value })} /></Field>
    <datalist id="mcc">{MCC.map(([code, en, name]) => <option key={code} value={code}>{uk ? name : en}</option>)}</datalist>
    <Field label={uk ? 'Рахунок для виплат' : 'Account for payouts'}><select className={INPUT} required value={terms.settlementAccountId} onChange={event => change({ settlementAccountId: event.target.value })}>{usable.map(account => <option key={account.id} value={account.id}>{account.name} · {account.iban}</option>)}</select></Field>
    <Problem text={error} /><button className={PRIMARY} disabled={!!busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{uk ? 'Зберегти чернетку' : 'Save the draft'}</button>
  </form>;
}

function Shop({ id, uk, accounts, onClose }: Common & { id: string; onClose: () => void }) {
  const loaded = useLoad(useCallback((signal: AbortSignal) => acquiring.merchant(id, signal), [id]), uk);
  const { busy, error, run } = useAction(uk);
  const [editing, setEditing] = useState(false); const [signed, setSigned] = useState(false);
  const step = (shop: Merchant, name: 'ready' | 'signing' | 'submit' | 'cancel') => void run(`${name}:${shop.revision}`, key => acquiring.merchantStep(shop, name, key), loaded.reload);
  return <PagePanel title={loaded.data?.terms.name ?? (uk ? 'Магазин' : 'Shop')} onBack={onClose} busy={!!busy}><Content of={loaded} uk={uk}>{shop => editing
    ? <ShopForm uk={uk} accounts={accounts} shop={shop} onSaved={() => { setEditing(false); loaded.reload(); }} />
    : <div className="space-y-8">
      <Rows items={[[uk ? 'Стан' : 'State', <Badge state={shop.state} states={MERCHANT} uk={uk} />], [uk ? 'Де приймає' : 'Where', shop.terms.siteUrl ?? shop.terms.address], [uk ? 'Код діяльності' : 'Activity code', shop.terms.mcc],
        [uk ? 'Рахунок для виплат' : 'Account for payouts', shop.settlementIban ?? accounts.find(account => account.id === shop.terms.settlementAccountId)?.iban], [uk ? 'Комісія банку' : 'Bank fee', fee(shop, uk)],
        ...(shop.decisionCode ? [[uk ? 'Причина банку' : 'Reason of the bank', shop.decisionCode] as [string, string]] : [])]} />
      <Problem text={error} />
      {shop.state === 'DRAFT' && <div className="flex flex-wrap gap-2"><button className={PRIMARY} disabled={!!busy} onClick={() => step(shop, 'ready')}>{uk ? 'Перейти до підпису' : 'Go to signing'}</button>
        <button className={BUTTON} onClick={() => setEditing(true)}>{uk ? 'Змінити' : 'Edit'}</button><button className={BUTTON} disabled={!!busy} onClick={() => step(shop, 'cancel')}>{uk ? 'Скасувати заявку' : 'Cancel the application'}</button></div>}
      {shop.state === 'READY' && <section className="space-y-4"><h3 className="text-sm font-bold">{uk ? 'Підписання заявки' : 'Signing the application'}</h3>
        {shop.signing ? <SigningCard key={shop.signing.requestId} requestId={shop.signing.requestId} uk={uk} onSigned={request => setSigned(isSigned(request))} /> : <Note>{uk ? 'Відкрийте підпис: документ побачать усі, хто має підписати за матрицею.' : 'Open the signing: everybody who signs by the matrix will see the document.'}</Note>}
        <div className="flex flex-wrap gap-2">{shop.signing ? <button className={PRIMARY} disabled={!!busy || !signed} onClick={() => step(shop, 'submit')}>{uk ? 'Надіслати в банк' : 'Send to the bank'}</button> : <button className={PRIMARY} disabled={!!busy} onClick={() => step(shop, 'signing')}>{uk ? 'Відкрити підпис' : 'Open the signing'}</button>}
          {shop.signing && !signed && <button className={BUTTON} disabled={!!busy} onClick={() => step(shop, 'signing')}>{uk ? 'Поновити підпис' : 'Renew the signing'}</button>}
          <button className={BUTTON} disabled={!!busy} onClick={() => step(shop, 'cancel')}>{uk ? 'Скасувати заявку' : 'Cancel the application'}</button></div></section>}
      {shop.state === 'SUBMITTED' && <Note>{uk ? 'Банк розглядає заявку. Після схвалення тут з’явиться комісія.' : 'The bank is reviewing the application. The fee appears here after approval.'}</Note>}
      {['ACTIVE', 'SUSPENDED'].includes(shop.state) && shop.terms.channel === 'ONLINE' && <Connection shop={shop} uk={uk} onChanged={loaded.reload} />}
    </div>}</Content></PagePanel>;
}

const Secret = ({ value, text, uk }: { value: string; text: string; uk: boolean }) => <div role="status" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><p>{text}</p>
  <code className="block break-all rounded-lg bg-white p-3 text-xs text-slate-900">{value}</code><button className={BUTTON} onClick={() => void navigator.clipboard.writeText(value)}>{uk ? 'Скопіювати' : 'Copy'}</button></div>;

function Connection({ shop, uk, onChanged }: { shop: Merchant; uk: boolean; onChanged: () => void }) {
  const keys = useLoad(useCallback((signal: AbortSignal) => acquiring.keys(shop.id, signal), [shop.id]), uk);
  const { busy, error, run } = useAction(uk);
  const [name, setName] = useState(''); const [url, setUrl] = useState(shop.callbackUrl ?? ''); const [shown, setShown] = useState<{ key?: string; secret?: string }>({});
  return <div className="space-y-8"><Problem text={error} />
    <section className="space-y-4"><h3 className="text-sm font-bold">{uk ? 'Ключі сайту' : 'Site keys'}</h3>
      <p className="max-w-2xl text-sm text-slate-500">{uk ? 'Сервер вашого сайту створює оплати з цим ключем. Не вставляйте ключ у код сторінки чи застосунку.' : 'The server of your site creates payments with this key. Never put it into a page or an app.'}</p>
      {shown.key && <Secret uk={uk} value={shown.key} text={uk ? 'Збережіть ключ зараз: більше його не побачити.' : 'Save the key now: it is shown only once.'} />}
      <Content of={keys} uk={uk} empty={!keys.data?.length && (uk ? 'Ключів ще немає.' : 'No keys yet.')}>{list => <Table head={[uk ? 'Назва' : 'Name', uk ? 'Закінчення' : 'Ending', uk ? 'Створено' : 'Created', ['', 'right']]}>{list.map(key => <tr key={key.id}><td className={CELL}>{key.name}</td><td className={`${CELL} font-mono`}>…{key.ending}</td><td className={CELL}>{moment(key.createdAt, uk)}</td>
        <td className={`${CELL} text-right`}>{key.revokedAt ? (uk ? 'Відкликано' : 'Revoked') : <button className={BUTTON} disabled={!!busy} onClick={() => { if (window.confirm(uk ? `Відкликати ключ «${key.name}»? Сайт із цим ключем одразу перестане приймати оплати.` : `Revoke "${key.name}"? The site with this key stops taking payments at once.`)) void run(`revoke:${key.id}`, idempotency => acquiring.revokeKey(shop.id, key.id, idempotency), keys.reload); }}>{uk ? 'Відкликати' : 'Revoke'}</button>}</td></tr>)}</Table>}</Content>
      {shop.state === 'ACTIVE' && <form className="flex max-w-xl flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); void run('issue', key => acquiring.issueKey(shop.id, name.trim(), key), result => { setName(''); if (result.key) setShown(previous => ({ ...previous, key: result.key })); keys.reload(); }); }}>
        <div className="min-w-48 flex-1"><Field label={uk ? 'Назва нового ключа' : 'Name of a new key'}><input className={INPUT} required maxLength={50} value={name} onChange={event => setName(event.target.value)} /></Field></div><button className={PRIMARY} disabled={!!busy}>{uk ? 'Створити ключ' : 'Create a key'}</button></form>}</section>
    <section className="space-y-4"><h3 className="text-sm font-bold">{uk ? 'Сповіщення сайту' : 'Notifications to the site'}</h3>
      <form className="flex max-w-xl flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); void run('callback', key => acquiring.setCallback(shop.id, url.trim() || null, key), onChanged); }}>
        <div className="min-w-48 flex-1"><Field label={uk ? 'Куди надсилати результат оплати' : 'Where to send payment results'}><input className={INPUT} type="url" placeholder="https://" value={url} onChange={event => setUrl(event.target.value)} /></Field></div><button className={BUTTON} disabled={!!busy}>{uk ? 'Зберегти' : 'Save'}</button></form>
      {shown.secret && <Secret uk={uk} value={shown.secret} text={uk ? 'Цим секретом сайт перевіряє підпис сповіщень. Збережіть його зараз.' : 'The site checks the signature of notifications with this secret. Save it now.'} />}
      <button className={BUTTON} disabled={!!busy} onClick={() => { if (!shop.callbackSecretSet || window.confirm(uk ? 'Старий секрет одразу перестане діяти. Продовжити?' : 'The old secret stops working at once. Continue?')) void run('secret', key => acquiring.newCallbackSecret(shop.id, key), result => { setShown(previous => ({ ...previous, secret: result.secret })); onChanged(); }); }}>{shop.callbackSecretSet ? (uk ? 'Замінити секрет' : 'Replace the secret') : (uk ? 'Створити секрет' : 'Create a secret')}</button></section>
  </div>;
}

function PeriodForm({ uk, shops, value, onChange, states }: { uk: boolean; shops: Merchant[]; value: Period; onChange: (value: Period) => void; states?: States }) {
  const change = (part: Partial<Period>) => onChange({ ...value, ...part });
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <Field label={uk ? 'Від' : 'From'}><input className={INPUT} type="date" max={value.to} value={value.from} onChange={event => event.target.value && change({ from: event.target.value })} /></Field>
    <Field label={uk ? 'До' : 'To'}><input className={INPUT} type="date" min={value.from} value={value.to} onChange={event => event.target.value && change({ to: event.target.value })} /></Field>
    <Field label={uk ? 'Магазин' : 'Shop'}><select className={INPUT} value={value.merchantId ?? ''} onChange={event => change({ merchantId: event.target.value || undefined })}><option value="">{uk ? 'Усі' : 'All'}</option>{shops.map(shop => <option key={shop.id} value={shop.id}>{shop.terms.name}</option>)}</select></Field>
    {states && <Field label={uk ? 'Стан' : 'State'}><select className={INPUT} value={value.state ?? ''} onChange={event => change({ state: event.target.value || undefined })}><option value="">{uk ? 'Усі' : 'All'}</option>{Object.entries(states).map(([id, names]) => <option key={id} value={id}>{names[uk ? 1 : 0]}</option>)}</select></Field>}
  </div>;
}
const Pager = ({ uk, tokens, next, onChange }: { uk: boolean; tokens: string[]; next?: string; onChange: (tokens: string[]) => void }) => (tokens.length > 0 || next) ? <div className="flex gap-2">
  <button className={BUTTON} disabled={!tokens.length} onClick={() => onChange(tokens.slice(0, -1))}>{uk ? 'Новіші' : 'Newer'}</button><button className={BUTTON} disabled={!next} onClick={() => next && onChange([...tokens, next])}>{uk ? 'Старіші' : 'Older'}</button></div> : null;

function Payments({ uk, shops }: { uk: boolean; shops: Merchant[] }) {
  const [period, setPeriod] = useState<Period>({ from: kyivDay(-6), to: kyivDay() }); const [tokens, setTokens] = useState<string[]>([]); const [open, setOpen] = useState<string | null>(null);
  const { from, to, merchantId, state } = period; const token = tokens.at(-1);
  const list = useLoad(useCallback((signal: AbortSignal) => acquiring.payments({ from, to, merchantId, state }, token, signal), [from, to, merchantId, state, token]), uk);
  const totals = useLoad(useCallback((signal: AbortSignal) => acquiring.totals({ from, to, merchantId }, signal), [from, to, merchantId]), uk);
  const { busy, error, run } = useAction(uk);
  const close = () => { setOpen(null); list.reload(); totals.reload(); };
  usePageBack(!!open, close);
  if (open) return <Payment id={open} uk={uk} shops={shops} onClose={close} />;
  const paid = (totals.data ?? []).reduce((sum, item) => sum + Number(item.paidMinor), 0); const returned = (totals.data ?? []).reduce((sum, item) => sum + Number(item.refundedMinor), 0);
  const download = () => run('csv', async () => { const response = await acquiring.paymentsCsv(period); return response.blob(); }, blob => {
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `card-payments-${from}-${to}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  });
  return <div className="space-y-5"><Heading title={uk ? 'Оплати' : 'Payments'}><button className={BUTTON} disabled={!!busy} onClick={() => void download()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}CSV</button></Heading>
    <PeriodForm uk={uk} shops={shops} value={period} states={PAYMENT} onChange={value => { setTokens([]); setPeriod(value); }} /><Problem text={error} />
    {totals.data && <p className="text-sm text-slate-600">{uk ? 'Оплачено' : 'Paid'}: <b className="font-mono">{money(paid, 'UAH', uk)}</b>. {uk ? 'Повернено' : 'Refunded'}: <b className="font-mono">{money(returned, 'UAH', uk)}</b>.</p>}
    <Content of={list} uk={uk} empty={!list.data?.payments.length && (uk ? 'За цей період оплат немає.' : 'No payments in this period.')}>{data => <Table head={[uk ? 'Час' : 'Time', uk ? 'Замовлення' : 'Order', uk ? 'Картка' : 'Card', [uk ? 'Сума' : 'Amount', 'right'], uk ? 'Стан' : 'State']}>{data.payments.map(item => <tr key={item.id}>
      <td className={`${CELL} whitespace-nowrap`}>{moment(item.paidAt ?? item.createdAt, uk)}</td><td className={CELL}><button className="text-left font-semibold text-blue-600 hover:underline" onClick={() => setOpen(item.id)}>{item.orderId ?? (uk ? `Термінал ${item.terminalId}` : `Terminal ${item.terminalId}`)}</button></td>
      <td className={`${CELL} font-mono whitespace-nowrap`}>{item.card?.maskedNumber ?? '—'}</td><td className={NUMBER}>{money(item.amountMinor, item.currency, uk)}{item.refundedMinor > 0 && <span className="block text-xs text-slate-500">−{money(item.refundedMinor, item.currency, uk)}</span>}</td><td className={CELL}><Badge state={item.state} states={PAYMENT} uk={uk} /></td></tr>)}</Table>}</Content>
    <Pager uk={uk} tokens={tokens} next={list.data?.nextPageToken} onChange={setTokens} />
  </div>;
}

function Payment({ id, uk, shops, onClose }: { id: string; uk: boolean; shops: Merchant[]; onClose: () => void }) {
  const loaded = useLoad(useCallback(async (signal: AbortSignal) => { const [item, refunds] = await Promise.all([acquiring.payment(id, signal), acquiring.refundsOf(id, signal)]); return { item, refunds }; }, [id]), uk);
  const [open, setOpen] = useState<string | null>(null);
  if (open) return <RefundPage id={open} uk={uk} onClose={() => { setOpen(null); loaded.reload(); }} />;
  return <PagePanel title={uk ? 'Оплата' : 'Payment'} onBack={onClose}><Content of={loaded} uk={uk}>{({ item, refunds }) => <div className="space-y-8">
    <Rows items={[[uk ? 'Стан' : 'State', <Badge state={item.state} states={PAYMENT} uk={uk} />], [uk ? 'Сума' : 'Amount', money(item.amountMinor, item.currency, uk)], [uk ? 'Магазин' : 'Shop', shops.find(shop => shop.id === item.merchantId)?.terms.name], [uk ? 'Замовлення' : 'Order', item.orderId ?? item.terminalId], [uk ? 'Опис' : 'Description', item.description],
      [uk ? 'Картка' : 'Card', item.card && `${item.card.maskedNumber} ${item.card.scheme}`], ['RRN', item.card?.rrn], ['3-D Secure', item.card?.threeDSecure && (item.card.threeDSecure.status === 'Y' ? (uk ? 'Покупця підтверджено' : 'Buyer confirmed') : item.card.threeDSecure.status)],
      [uk ? 'Створено' : 'Created', moment(item.createdAt, uk)], [uk ? 'Оплачено' : 'Paid', moment(item.paidAt, uk)], ...(item.declineCode ? [[uk ? 'Причина відмови' : 'Reason of refusal', item.declineCode] as [string, string]] : [])]} />
    {refunds.length > 0 && <section className="space-y-3"><h3 className="text-sm font-bold">{uk ? 'Повернення' : 'Refunds'}</h3><RefundTable uk={uk} refunds={refunds} onOpen={setOpen} /></section>}
    {item.state === 'PAID' && <RefundForm uk={uk} payment={item} refunds={refunds} onCreated={created => setOpen(created.id)} />}
  </div>}</Content></PagePanel>;
}
/** The server counts it again under a lock; here it only helps to enter a possible amount. */
const refundable = (payment: CardPayment, refunds: Refund[]) => payment.amountMinor - payment.refundedMinor - refunds.filter(item => ['READY', 'QUEUED', 'SENDING', 'IN_BANK'].includes(item.state) || item.retryable).reduce((sum, item) => sum + item.amountMinor, 0);
function RefundForm({ uk, payment, refunds, onCreated }: { uk: boolean; payment: CardPayment; refunds: Refund[]; onCreated: (refund: Refund) => void }) {
  const left = refundable(payment, refunds); const [amount, setAmount] = useState((left / 100).toFixed(2)); const [reason, setReason] = useState(''); const { busy, error, run, setError } = useAction(uk);
  if (left <= 0) return null;
  return <form className="max-w-xl space-y-4 rounded-2xl border border-slate-100 p-5" onSubmit={event => { event.preventDefault(); const minor = toMinor(amount); if (!minor || minor > left) { setError(uk ? `Введіть суму до ${money(left, payment.currency, uk)}.` : `Enter an amount up to ${money(left, payment.currency, uk)}.`); return; } void run(`refund:${minor}`, key => acquiring.createRefund(payment.id, minor, reason.trim(), key), onCreated); }}>
    <h3 className="text-sm font-bold">{uk ? 'Повернути гроші покупцеві' : 'Return money to the buyer'}</h3>
    <Field label={uk ? `Сума, до ${money(left, payment.currency, uk)}` : `Amount, up to ${money(left, payment.currency, uk)}`}><input className={INPUT} inputMode="decimal" required value={amount} onChange={event => setAmount(event.target.value)} /></Field>
    <Field label={uk ? 'Причина' : 'Reason'}><input className={INPUT} required maxLength={140} value={reason} onChange={event => setReason(event.target.value)} /></Field>
    <Problem text={error} /><button className={PRIMARY} disabled={!!busy}>{uk ? 'Підготувати повернення' : 'Prepare the refund'}</button></form>;
}
const RefundTable = ({ uk, refunds, onOpen }: { uk: boolean; refunds: Refund[]; onOpen: (id: string) => void }) => <Table head={[uk ? 'Створено' : 'Created', uk ? 'Причина' : 'Reason', [uk ? 'Сума' : 'Amount', 'right'], uk ? 'Стан' : 'State']}>{refunds.map(item => <tr key={item.id}>
  <td className={`${CELL} whitespace-nowrap`}>{moment(item.createdAt, uk)}</td><td className={CELL}><button className="text-left font-semibold text-blue-600 hover:underline" onClick={() => onOpen(item.id)}>{item.reason ?? (uk ? 'Зробив банк або термінал' : 'Made by the bank or a terminal')}</button></td><td className={NUMBER}>{money(item.amountMinor, item.currency, uk)}</td><td className={CELL}><Badge state={item.state} states={REFUND} uk={uk} /></td></tr>)}</Table>;

function Refunds({ uk }: { uk: boolean }) {
  const [tokens, setTokens] = useState<string[]>([]); const [open, setOpen] = useState<string | null>(null); const token = tokens.at(-1);
  const list = useLoad(useCallback((signal: AbortSignal) => acquiring.refunds(token, signal), [token]), uk);
  const close = () => { setOpen(null); list.reload(); };
  usePageBack(!!open, close);
  if (open) return <RefundPage id={open} uk={uk} onClose={close} />;
  return <div className="space-y-5"><Heading title={uk ? 'Повернення' : 'Refunds'} text={uk ? 'Нове повернення створюють зі сторінки оплати.' : 'A new refund is made from the page of a payment.'} />
    <Content of={list} uk={uk} empty={!list.data?.refunds.length && (uk ? 'Повернень ще немає.' : 'No refunds yet.')}>{data => <RefundTable uk={uk} refunds={data.refunds} onOpen={setOpen} />}</Content><Pager uk={uk} tokens={tokens} next={list.data?.nextPageToken} onChange={setTokens} /></div>;
}
function RefundPage({ id, uk, onClose }: { id: string; uk: boolean; onClose: () => void }) {
  const loaded = useLoad(useCallback((signal: AbortSignal) => acquiring.refund(id, signal), [id]), uk); const { busy, error, run } = useAction(uk); const [signed, setSigned] = useState(false);
  const step = (item: Refund, name: 'signing' | 'submit' | 'retry' | 'cancel') => void run(`${name}:${item.revision}`, key => acquiring.refundStep(item, name, key), loaded.reload);
  return <PagePanel title={uk ? 'Повернення на картку' : 'Card refund'} onBack={onClose} busy={!!busy}><Content of={loaded} uk={uk}>{item => <div className="space-y-6">
    <Rows items={[[uk ? 'Стан' : 'State', <Badge state={item.state} states={REFUND} uk={uk} />], [uk ? 'Сума' : 'Amount', money(item.amountMinor, item.currency, uk)], [uk ? 'Причина' : 'Reason', item.reason], [uk ? 'Створено' : 'Created', moment(item.createdAt, uk)], ...(item.failureCode ? [[uk ? 'Відповідь банку' : 'Answer of the bank', item.failureCode] as [string, string]] : [])]} /><Problem text={error} />
    {item.state === 'READY' && <>{item.signing && <SigningCard key={item.signing.requestId} requestId={item.signing.requestId} uk={uk} onSigned={request => setSigned(isSigned(request))} />}<div className="flex flex-wrap gap-2">
      {item.signing && <button className={PRIMARY} disabled={!!busy || !signed} onClick={() => step(item, 'submit')}>{uk ? 'Надіслати в банк' : 'Send to the bank'}</button>}{!signed && <button className={item.signing ? BUTTON : PRIMARY} disabled={!!busy} onClick={() => step(item, 'signing')}>{item.signing ? (uk ? 'Поновити підпис' : 'Renew the signing') : (uk ? 'Відкрити підпис' : 'Open the signing')}</button>}
      <button className={BUTTON} disabled={!!busy} onClick={() => step(item, 'cancel')}>{uk ? 'Скасувати' : 'Cancel'}</button></div></>}
    {['QUEUED', 'SENDING', 'OUTCOME_UNKNOWN', 'IN_BANK'].includes(item.state) && <button className={BUTTON} onClick={loaded.reload}>{uk ? 'Оновити стан' : 'Refresh the state'}</button>}
    {item.retryable && <div className="space-y-3"><Note>{item.state === 'OUTCOME_UNKNOWN' ? (uk ? 'Відповідь банку втрачено, тож ще невідомо, чи повернено гроші. Ми питаємо банк автоматично. Не повертайте кошти іншим способом, доки банк не відповість.' : 'The answer of the bank was lost, so it is not known yet whether the money was returned. We keep asking the bank. Do not return the money in another way until it answers.') : (uk ? 'Банк підтвердив, що не отримав це повернення. Його можна надіслати ще раз.' : 'The bank has confirmed that it did not receive this refund. It can be sent again.')}</Note><button className={PRIMARY} disabled={!!busy} onClick={() => step(item, 'retry')}>{item.state === 'OUTCOME_UNKNOWN' ? (uk ? 'Запитати банк зараз' : 'Ask the bank now') : (uk ? 'Надіслати ще раз' : 'Send again')}</button>{item.state === 'FAILED' && <button className={`${BUTTON} ml-2`} disabled={!!busy} onClick={() => step(item, 'cancel')}>{uk ? 'Скасувати повернення' : 'Cancel the refund'}</button>}</div>}
  </div>}</Content></PagePanel>;
}

const DIFFERENCES: Record<string, [string, string]> = { GROSS_AMOUNT: ['the sales', 'сума продажів'], RETURNED_AMOUNT: ['the refunds', 'сума повернень'], FEE_AMOUNT: ['the fee', 'комісія'], NET_AMOUNT: ['the payout', 'сума виплати'] };
function Settlements({ uk, shops }: { uk: boolean; shops: Merchant[] }) {
  const [period, setPeriod] = useState<Period>({ from: kyivDay(-30), to: kyivDay() }); const [open, setOpen] = useState<string | null>(null); const { from, to, merchantId } = period;
  const list = useLoad(useCallback((signal: AbortSignal) => acquiring.settlements(from, to, merchantId, 0, signal), [from, to, merchantId]), uk);
  usePageBack(!!open, () => setOpen(null));
  if (open) return <SettlementPage id={open} uk={uk} onClose={() => setOpen(null)} />;
  return <div className="space-y-5"><Heading title={uk ? 'Виплати' : 'Payouts'} text={uk ? 'Що банк виплатив за оплатами карткою й чи зайшли ці гроші на рахунок.' : 'What the bank has paid for card payments and whether the money has reached the account.'} /><PeriodForm uk={uk} shops={shops} value={period} onChange={setPeriod} />
    <Content of={list} uk={uk} empty={!list.data?.length && (uk ? 'За цей період виплат немає.' : 'No payouts in this period.')}>{items => <Table head={[uk ? 'Дата' : 'Date', uk ? 'Магазин' : 'Shop', [uk ? 'Продажі' : 'Sales', 'right'], [uk ? 'Комісія' : 'Fee', 'right'], [uk ? 'До виплати' : 'To pay', 'right'], uk ? 'На рахунку' : 'On the account']}>{items.map(item => <tr key={item.id}>
      <td className={`${CELL} whitespace-nowrap`}><button className="font-semibold text-blue-600 hover:underline" onClick={() => setOpen(item.id)}>{day(item.date, uk)}</button></td><td className={CELL}>{shops.find(shop => shop.id === item.merchantId)?.terms.name ?? '—'}</td><td className={NUMBER}>{money(item.grossMinor, item.currency, uk)}</td><td className={NUMBER}>{money(item.feeMinor, item.currency, uk)}</td><td className={NUMBER}>{money(item.netMinor, item.currency, uk)}</td>
      <td className={CELL}><Badge state={item.credit} states={CREDIT} uk={uk} />{item.discrepancies.length > 0 && <span className="mt-1 block text-xs text-red-600">{uk ? 'Є розбіжності' : 'There are differences'}</span>}</td></tr>)}</Table>}</Content></div>;
}
function SettlementPage({ id, uk, onClose }: { id: string; uk: boolean; onClose: () => void }) {
  const [after, setAfter] = useState(0); const loaded = useLoad(useCallback((signal: AbortSignal) => acquiring.settlement(id, after, signal), [id, after]), uk);
  const type = (value: string) => ({ SALE: uk ? 'Оплата' : 'Payment', REFUND: uk ? 'Повернення' : 'Refund' } as Record<string, string>)[value] ?? (uk ? 'Списання за скаргою' : 'Chargeback');
  return <PagePanel title={uk ? 'Виплата' : 'Payout'} onBack={onClose}><Content of={loaded} uk={uk}>{({ settlement: item, items, unknownItems, nextItem }: { settlement: Settlement } & Omit<acquiring.SettlementDetails, 'settlement'>) => <div className="space-y-6">
    <Rows items={[[uk ? 'Дата' : 'Date', day(item.date, uk)], [uk ? 'Продажі' : 'Sales', money(item.grossMinor, item.currency, uk)], [uk ? 'Повернення' : 'Refunds', money(item.returnedMinor, item.currency, uk)], [uk ? 'Комісія банку' : 'Bank fee', money(item.feeMinor, item.currency, uk)], [uk ? 'Утримано' : 'Withheld', money(item.withheldMinor, item.currency, uk)], [uk ? 'До виплати' : 'To pay', money(item.netMinor, item.currency, uk)],
      [uk ? 'На рахунку' : 'On the account', <span className="flex flex-wrap items-center gap-2"><Badge state={item.credit} states={CREDIT} uk={uk} />{item.creditedMinor != null && money(item.creditedMinor, item.currency, uk)}</span>]]} />
    {item.discrepancies.length > 0 && <Problem text={`${uk ? 'Не збігається зі складом виплати' : 'Does not agree with the items'}: ${item.discrepancies.map(code => DIFFERENCES[code]?.[uk ? 1 : 0] ?? code).join(', ')}.`} />}
    {unknownItems > 0 && <Problem text={uk ? `Операцій, яких немає в кабінеті: ${unknownItems}. Зверніться до банку.` : `Operations unknown to the office: ${unknownItems}. Contact the bank.`} />}
    <Table head={[uk ? 'Операція' : 'Operation', uk ? 'Номер у банку' : 'Bank reference', [uk ? 'Сума' : 'Amount', 'right'], [uk ? 'Комісія' : 'Fee', 'right']]}>{items.map(row => <tr key={`${row.type}:${row.reference}`}><td className={CELL}>{type(row.type)}</td><td className={`${CELL} break-all font-mono text-xs`}>{row.reference}</td><td className={NUMBER}>{money(row.amountMinor, item.currency, uk)}</td><td className={NUMBER}>{money(row.feeMinor, item.currency, uk)}</td></tr>)}</Table>
    {(after > 0 || nextItem != null) && <div className="flex gap-2"><button className={BUTTON} disabled={!after} onClick={() => setAfter(0)}>{uk ? 'Спочатку' : 'From the start'}</button><button className={BUTTON} disabled={nextItem == null} onClick={() => nextItem != null && setAfter(nextItem)}>{uk ? 'Далі' : 'Next'}</button></div>}
  </div>}</Content></PagePanel>;
}
