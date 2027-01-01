import { useCallback, useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { BookUser, Plus, Send } from 'lucide-react';
import * as api from '../../api/beneficiaries';
import type { Recipient, RecipientDetails, RecipientType } from '../../api/beneficiaries';
import { ibanChecksumValid, type Correspondent } from '../../api/payments';
import { PagePanel } from '../PagePanel';
import { BUTTON, CELL, Content, day, Field, Heading, INPUT, moment, Note, PRIMARY, Problem, Rows, Table, useAction, useLoad } from './kit';

const TYPES: Record<RecipientType, [string, string]> = { DOMESTIC: ['In Ukraine', 'В Україні'], SWIFT: ['Abroad, SWIFT', 'За кордоном, SWIFT'] };
const LATIN = '[ -~]+'; const BIC = '[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?';
export const recipientName = (item: Recipient) => item.label || item.details.beneficiary.name || '—';

/** A swapped account under a familiar name is a common fraud, so this is said before paying. */
export const RequisitesChanged = ({ item, uk }: { item: Recipient; uk: boolean }) => item.requisitesChangedAt
  ? <Problem text={uk ? `Рахунок або банк цього отримувача змінили ${moment(item.requisitesChangedAt, uk)}. Перед оплатою звірте реквізити з отримувачем за відомим вам номером телефону.` : `The account or the bank of this payee was changed on ${moment(item.requisitesChangedAt, uk)}. Confirm the details with the payee by a phone number you already know before paying.`} /> : null;

/** Waits until typing stops. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setSettled(value), 300); return () => clearTimeout(timer); }, [value]);
  return settled;
}

export function RecipientList({ uk, notice, onOpen, onPay }: { uk: boolean; notice?: string; onOpen: (id: string) => void; onPay: (item: Recipient) => void }) {
  const [query, setQuery] = useState(''); const [type, setType] = useState<RecipientType | ''>(''); const [page, setPage] = useState(0); const text = useSettled(query);
  useEffect(() => setPage(0), [text, type]);
  const list = useLoad(useCallback((signal: AbortSignal) => api.search(text, type || undefined, page, 25, signal), [text, type, page]), uk);
  return <div className="space-y-5"><Heading text={uk ? 'Отримувач потрапляє сюди й сам, щойно банк виконає перший платіж йому.' : 'A payee also appears here by itself once the bank executes the first payment to it.'}><button className={PRIMARY} onClick={() => onOpen('new')}><Plus className="h-4 w-4" />{uk ? 'Додати отримувача' : 'Add a payee'}</button></Heading>
    {notice && <Note>{notice}</Note>}
    <div className="grid max-w-2xl gap-4 sm:grid-cols-[1fr_14rem]"><Field label={uk ? 'Пошук' : 'Search'}><input className={INPUT} type="search" maxLength={140} placeholder={uk ? 'Назва, IBAN, ЄДРПОУ або BIC' : 'Name, IBAN, tax ID or BIC'} value={query} onChange={event => setQuery(event.target.value)} /></Field>
      <Field label={uk ? 'Де отримувач' : 'Where'}><select className={INPUT} value={type} onChange={event => setType(event.target.value as RecipientType | '')}><option value="">{uk ? 'Усі' : 'All'}</option>{(Object.keys(TYPES) as RecipientType[]).map(item => <option key={item} value={item}>{TYPES[item][uk ? 1 : 0]}</option>)}</select></Field></div>
    <Content of={list} uk={uk} empty={!list.data?.items.length && (text || type ? (uk ? 'Нікого не знайдено.' : 'Nobody was found.') : (uk ? 'Довідник порожній.' : 'The directory is empty.'))}>{data => <Table head={[uk ? 'Отримувач' : 'Payee', uk ? 'Рахунок і банк' : 'Account and bank', uk ? 'Останній платіж' : 'Last payment', ['', 'right']]}>{data.items.map(item => <tr key={item.id}>
      <td className={CELL}><button className="text-left font-semibold text-blue-600 hover:underline" onClick={() => onOpen(item.id)}>{recipientName(item)}</button><span className="block text-xs text-slate-500">{[item.label && item.details.beneficiary.name, item.details.beneficiary.taxId].filter(Boolean).join(' · ')}</span></td>
      <td className={CELL}><span className="font-mono text-xs">{item.details.beneficiary.account}</span><span className="block text-xs text-slate-500">{item.details.beneficiary.bankName}{item.details.swift ? ` · ${item.details.swift.beneficiaryBic}` : ''}</span>{item.requisitesChangedAt && <span className="block text-xs font-semibold text-amber-700">{uk ? 'Реквізити змінено' : 'Details changed'} {day(item.requisitesChangedAt, uk)}</span>}</td>
      <td className={CELL}>{item.lastUsedAt ? day(item.lastUsedAt, uk) : '—'}</td><td className={`${CELL} text-right`}><button className={BUTTON} onClick={() => onPay(item)}><Send className="h-3.5 w-3.5" />{uk ? 'Заплатити' : 'Pay'}</button></td></tr>)}</Table>}</Content>
    {list.data && (page > 0 || list.data.hasNext) && <div className="flex gap-2"><button className={BUTTON} disabled={!page || list.loading} onClick={() => setPage(page - 1)}>{uk ? 'Попередні' : 'Previous'}</button><button className={BUTTON} disabled={!list.data.hasNext || list.loading} onClick={() => setPage(page + 1)}>{uk ? 'Наступні' : 'Next'}</button></div>}
  </div>;
}

export function RecipientPage({ id, uk, onClose, onPay }: { id: string; uk: boolean; onClose: () => void; onPay: (item: Recipient) => void }) {
  const loaded = useLoad(useCallback(async (signal: AbortSignal) => { const [item, history] = await Promise.all([api.recipient(id, signal), api.history(id, signal)]); return { item, history }; }, [id]), uk);
  const [editing, setEditing] = useState(false); const { busy, error, run } = useAction(uk);
  if (editing && loaded.data) return <RecipientForm uk={uk} item={loaded.data.item} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); loaded.reload(); }} />;
  const remove = (item: Recipient) => { if (window.confirm(uk ? `Прибрати «${recipientName(item)}» з довідника? Уже створені платежі не зміняться.` : `Remove "${recipientName(item)}" from the directory? Existing payments will not change.`)) void run('delete', () => api.remove(item), onClose); };
  return <PagePanel title={loaded.data ? recipientName(loaded.data.item) : (uk ? 'Отримувач' : 'Payee')} onBack={onClose} busy={!!busy}><Content of={loaded} uk={uk}>{({ item, history }) => { const { beneficiary: party, swift } = item.details;
    return <div className="space-y-6"><RequisitesChanged item={item} uk={uk} />
      <Rows items={([[uk ? 'Назва' : 'Name', party.name], [uk ? 'ЄДРПОУ / РНОКПП' : 'Tax ID', party.taxId], [uk ? 'Рахунок' : 'Account', party.account], [uk ? 'Банк' : 'Bank', party.bankName], ['BIC / SWIFT', swift?.beneficiaryBic], [uk ? 'Адреса банку' : 'Bank address', swift?.beneficiaryBankAddress],
        [uk ? 'Країна' : 'Country', swift && party.country], [uk ? 'Адреса' : 'Address', party.address], [uk ? 'Банки-кореспонденти' : 'Correspondent banks', swift?.correspondents?.map(bank => `${bank.bankName}, ${bank.bic}`).join('; ')],
        [uk ? 'Виконано платежів' : 'Executed payments', item.useCount], [uk ? 'Останній платіж' : 'Last payment', item.lastUsedAt && day(item.lastUsedAt, uk)], [uk ? 'Як додано' : 'How added', item.source === 'PAYMENT' ? (uk ? 'Автоматично, після платежу' : 'By itself, after a payment') : (uk ? 'Вручну' : 'By hand')]] as [string, ReactNode][]).filter(([, value]) => value != null && value !== '')} />
      <Problem text={error} />
      <div className="flex flex-wrap gap-2"><button className={PRIMARY} disabled={!!busy} onClick={() => onPay(item)}><Send className="h-3.5 w-3.5" />{uk ? 'Заплатити' : 'Pay'}</button><button className={BUTTON} disabled={!!busy} onClick={() => setEditing(true)}>{uk ? 'Змінити' : 'Change'}</button><button className={BUTTON} disabled={!!busy} onClick={() => remove(item)}>{uk ? 'Прибрати з довідника' : 'Remove from the directory'}</button></div>
      {history.length > 0 && <section className="space-y-3"><h3 className="text-sm font-bold">{uk ? 'Зміни' : 'Changes'}</h3><Table head={[uk ? 'Коли' : 'When', uk ? 'Назва' : 'Name', uk ? 'Рахунок і банк' : 'Account and bank']}>{history.map(change => <tr key={change.id}><td className={CELL}>{moment(change.occurredAt, uk)}<span className="block text-xs text-slate-500">{change.operation === 'CREATE' ? (uk ? 'Додано' : 'Added') : (uk ? 'Змінено' : 'Changed')}</span></td><td className={CELL}>{change.label || change.details.beneficiary.name}</td><td className={CELL}><span className="font-mono text-xs">{change.details.beneficiary.account}</span><span className="block text-xs text-slate-500">{change.details.beneficiary.bankName}</span></td></tr>)}</Table></section>}
    </div>; }}</Content></PagePanel>;
}

export function RecipientForm({ uk, item, onClose, onSaved }: { uk: boolean; item?: Recipient; onClose: () => void; onSaved: (item: Recipient) => void }) {
  const party = item?.details.beneficiary; const swift = item?.details.swift; const { busy, error, run, setError } = useAction(uk);
  const [type, setType] = useState<RecipientType>(item?.details.type ?? 'DOMESTIC'); const abroad = type === 'SWIFT';
  const [form, setForm] = useState({ label: item?.label ?? '', name: party?.name ?? '', account: party?.account ?? '', bank: party?.bankName ?? '', taxId: party?.taxId ?? '', person: party?.type ?? 'U', country: abroad ? party?.country ?? '' : '',
    city: party?.structuredAddress?.city ?? '', street: party?.structuredAddress ? party.structuredAddress.street ?? '' : party?.address ?? '', postalCode: party?.structuredAddress?.postalCode ?? '', bic: swift?.beneficiaryBic ?? '', bankAddress: swift?.beneficiaryBankAddress ?? '' });
  const [banks, setBanks] = useState<Correspondent[]>(swift?.correspondents ?? []);
  const latin = abroad ? { pattern: LATIN, title: uk ? 'Лише латинські літери, цифри та розділові знаки' : 'Latin letters, digits, and punctuation only' } : {}; const hint = abroad ? (uk ? ' (латиницею)' : ' (Latin)') : '';
  const input = (key: Exclude<keyof typeof form, 'person'>, label: string, more: InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={label}><input className={INPUT} required value={form[key]} onChange={event => setForm(previous => ({ ...previous, [key]: key === 'bic' || key === 'country' ? event.target.value.toUpperCase() : event.target.value }))} {...more} /></Field>;
  const changeBank = (index: number, change: Partial<Correspondent>) => setBanks(previous => previous.map((bank, position) => position === index ? { ...bank, ...change } : bank));
  const save = (event: FormEvent) => {
    event.preventDefault(); const account = api.accountCode(form.account);
    if ((!abroad || new RegExp(`^${form.bic.slice(4, 6)}[0-9]{2}[A-Z0-9]{11,30}$`).test(account)) && !ibanChecksumValid(account)) { setError(uk ? 'Перевірте IBAN: у номері є помилка.' : 'Check the IBAN: the number is mistyped.'); return; }
    const common = { ...party, account, name: form.name.trim(), bankName: form.bank.trim() };
    const details: RecipientDetails = abroad
      ? { type, beneficiary: { ...common, ...api.swiftAddress(party, form.country, form.city, form.street, form.postalCode) }, swift: { beneficiaryBic: form.bic, beneficiaryBankAddress: form.bankAddress.trim(), correspondents: banks.map(bank => ({ ...bank, bankName: bank.bankName.trim(), country: bank.bic.slice(4, 6), account: bank.account?.trim() || undefined })) } }
      : { type, beneficiary: { ...common, taxId: form.taxId.trim(), type: form.person, country: 'UA', bankCode: account.slice(4, 10) } };
    void run('save', () => item ? api.replace(item, form.label, details) : api.create(form.label, details), onSaved);
  };
  return <PagePanel title={item ? (uk ? 'Зміна отримувача' : 'Change the payee') : (uk ? 'Новий отримувач' : 'New payee')} onBack={onClose} busy={!!busy}><form className="max-w-2xl space-y-4" onSubmit={save}>
    <div className="grid gap-4 sm:grid-cols-2">{!item && <Field label={uk ? 'Де отримувач' : 'Where'}><select className={INPUT} value={type} onChange={event => setType(event.target.value as RecipientType)}>{(Object.keys(TYPES) as RecipientType[]).map(value => <option key={value} value={value}>{TYPES[value][uk ? 1 : 0]}</option>)}</select></Field>}
      {input('label', uk ? 'Назва для себе (за бажанням)' : 'Name for yourself (optional)', { required: false, maxLength: 140 })}</div>
    <div className="grid gap-4 sm:grid-cols-2">{input('name', (uk ? 'Назва отримувача' : 'Payee name') + hint, { maxLength: 140, ...latin })}{input('account', abroad ? (uk ? 'IBAN / рахунок' : 'IBAN / account') : 'IBAN', { maxLength: 42 })}{input('bank', (uk ? 'Банк отримувача' : 'Payee bank') + hint, { maxLength: 140, ...latin })}
      {abroad ? <>{input('bic', 'BIC / SWIFT', { pattern: BIC, maxLength: 11 })}{input('bankAddress', uk ? 'Адреса банку (латиницею)' : 'Bank address (Latin)', { maxLength: 140, ...latin })}{input('country', uk ? 'Країна отримувача (2 літери)' : 'Payee country (2 letters)', { pattern: '[A-Z]{2}', maxLength: 2 })}{input('city', uk ? 'Місто (латиницею)' : 'City (Latin)', { maxLength: 35, ...latin })}{input('street', uk ? 'Вулиця, будинок' : 'Street and building', { required: false, maxLength: 80, ...latin })}{input('postalCode', uk ? 'Поштовий індекс' : 'Postal code', { required: false, maxLength: 16, ...latin })}</>
        : <>{input('taxId', uk ? 'ЄДРПОУ / РНОКПП' : 'Tax ID', { pattern: '([0-9]{8}|[0-9]{10})', inputMode: 'numeric' })}<Field label={uk ? 'Хто це' : 'Who it is'}><select className={INPUT} value={form.person} onChange={event => setForm(previous => ({ ...previous, person: event.target.value as typeof form.person }))}><option value="U">{uk ? 'Юридична особа' : 'Company'}</option><option value="F">{uk ? 'Фізична особа' : 'Person'}</option>{form.person !== 'U' && form.person !== 'F' && <option value={form.person}>{form.person}</option>}</select></Field></>}</div>
    {abroad && <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">{uk ? 'Банки-кореспонденти (за потреби)' : 'Correspondent banks (if needed)'}</h3>{banks.length < 2 && <button type="button" className={BUTTON} onClick={() => setBanks(previous => [...previous, { bic: '', bankName: '', country: '' }])}><Plus className="h-4 w-4" />{uk ? 'Додати' : 'Add'}</button>}</div>
      {banks.map((bank, index) => <div key={index} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_1fr_auto]"><Field label="BIC / SWIFT"><input className={INPUT} required pattern={BIC} maxLength={11} value={bank.bic} onChange={event => changeBank(index, { bic: event.target.value.toUpperCase() })} /></Field><Field label={uk ? 'Назва банку' : 'Bank name'}><input className={INPUT} required maxLength={140} {...latin} value={bank.bankName} onChange={event => changeBank(index, { bankName: event.target.value })} /></Field><Field label={uk ? 'Рахунок (за наявності)' : 'Account (optional)'}><input className={INPUT} maxLength={34} value={bank.account ?? ''} onChange={event => changeBank(index, { account: event.target.value.toUpperCase() })} /></Field><button type="button" className={BUTTON} onClick={() => setBanks(previous => previous.filter((_, position) => position !== index))}>{uk ? 'Прибрати' : 'Remove'}</button></div>)}</section>}
    <Problem text={error} /><button className={PRIMARY} disabled={!!busy}>{uk ? 'Зберегти' : 'Save'}</button></form></PagePanel>;
}

/** Lives inside another form, so Enter in the search must not send that form. */
export function RecipientPicker({ uk, type, onPick }: { uk: boolean; type: RecipientType; onPick: (item: Recipient) => void }) {
  const [open, setOpen] = useState(false);
  return open ? <PickerSearch uk={uk} type={type} onPick={item => { setOpen(false); onPick(item); }} onClose={() => setOpen(false)} />
    : <button type="button" className={BUTTON} onClick={() => setOpen(true)}><BookUser className="h-4 w-4" />{uk ? 'Обрати з довідника' : 'Choose from the directory'}</button>;
}
function PickerSearch({ uk, type, onPick, onClose }: { uk: boolean; type: RecipientType; onPick: (item: Recipient) => void; onClose: () => void }) {
  const [query, setQuery] = useState(''); const text = useSettled(query);
  const list = useLoad(useCallback((signal: AbortSignal) => api.search(text, type, 0, 10, signal), [text, type]), uk);
  return <div className="space-y-3 rounded-xl bg-slate-50 p-4"><div className="flex items-end gap-3"><div className="min-w-0 flex-1"><Field label={uk ? 'Пошук отримувача' : 'Find a payee'}><input className={INPUT} type="search" autoFocus maxLength={140} placeholder={uk ? 'Назва, IBAN або ЄДРПОУ' : 'Name, IBAN or tax ID'} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} /></Field></div><button type="button" className={`${BUTTON} h-11`} onClick={onClose}>{uk ? 'Закрити' : 'Close'}</button></div>
    <Content of={list} uk={uk} empty={!list.data?.items.length && (uk ? 'Нікого не знайдено.' : 'Nobody was found.')}>{data => <><ul className="divide-y divide-slate-200">{data.items.map(item => <li key={item.id}><button type="button" className="w-full py-2.5 text-left hover:text-blue-600" onClick={() => onPick(item)}><span className="block text-sm font-semibold">{recipientName(item)}</span><span className="block break-all text-xs text-slate-500">{item.details.beneficiary.account} · {item.details.beneficiary.bankName}</span></button></li>)}</ul>{data.hasNext && <p className="text-xs text-slate-500">{uk ? 'Показано перших 10. Уточніть пошук.' : 'The first 10 are shown. Narrow the search.'}</p>}</>}</Content></div>;
}
