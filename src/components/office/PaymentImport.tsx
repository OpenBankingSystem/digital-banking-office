import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Download, Upload } from 'lucide-react';
import { ApiError } from '../../api/client';
import * as api from '../../api/paymentImports';
import type { ImportReport, ImportRow, ImportType } from '../../api/paymentImports';
import type { PaymentState } from '../../api/payments';
import { runBatch, type Batch, type BatchItem, type Issue } from '../../api/payouts';
import { PagePanel } from '../PagePanel';
import { Badge, BUTTON, CELL, codeText, Content, errorCode, errorText, Field, Heading, INPUT, moment, money, Note, NUMBER, PRIMARY, Problem, Table, useAction, useLoad } from './kit';
import { BatchSigning, PAYMENT_STATES } from './PayoutsView';

type Pair = [en: string, uk: string];
const TYPES: Record<ImportType, Pair> = { DOMESTIC: ['In hryvnias to payees in Ukraine', 'Гривневі отримувачам в Україні'], INTERNAL: ['Between own accounts', 'Між власними рахунками'], SWIFT: ['Abroad, SWIFT', 'За кордон, SWIFT'] };
const COLUMNS: Record<string, Pair> = {
  documentNo: ['document number', 'номер документа'], documentDate: ['document date, 2027-01-31 or 31.01.2027', 'дата документа, 31.01.2027 або 2027-01-31'], valueDate: ['value date', 'дата валютування'], payerIban: ['debit IBAN', 'IBAN рахунку списання'], payeeIban: ['IBAN of the own account to credit', 'IBAN власного рахунку зарахування'],
  amount: ['amount, for example 1500,00', 'сума, наприклад 1500,00'], currency: ['currency, UAH when empty', 'валюта; якщо порожньо — UAH'], purpose: ['purpose', 'призначення'], payeeAccount: ['payee IBAN or account', 'IBAN або рахунок отримувача'], payeeName: ['payee name', 'назва отримувача'], payeeIdCode: ['payee tax ID', 'ЄДРПОУ або РНОКПП отримувача'],
  payeeBankName: ['payee bank', 'банк отримувача'], payeeType: ['U for a company, F for a person', 'U — юридична особа, F — фізична'], vatRate: ['VAT rate in the amount: 20, or 0 without VAT', 'ставка ПДВ у сумі: 20, або 0 — без ПДВ'], comment: ['your note, it is ignored', 'ваша нотатка, банк її не отримає'],
  payeeCountry: ['payee country, 2 letters', 'країна отримувача, 2 літери'], payeeAddress: ['payee address', 'адреса отримувача'], payeeBankBic: ['BIC of the payee bank', 'BIC банку отримувача'], payeeBankAddress: ['address of the payee bank', 'адреса банку отримувача'], payerFeeAccount: ['IBAN for the commission, UAH', 'IBAN для комісії, UAH'], operationCode: ['operation code', 'код операції'], chargeBearer: ['who pays the commission: OUR, SHA or BEN', 'хто платить комісію: OUR, SHA або BEN'],
};
/** The service names either a column of the file or a field of the payment made from it. */
const FIELDS: Record<string, string> = {
  sourceAccountId: 'payerIban', destinationAccountId: 'payeeIban', documentNumber: 'documentNo', amountMinor: 'amount', 'beneficiary.account': 'payeeAccount', 'beneficiary.name': 'payeeName', 'beneficiary.taxId': 'payeeIdCode', 'beneficiary.bankName': 'payeeBankName', 'beneficiary.bankCode': 'payeeAccount', 'beneficiary.type': 'payeeType',
  'beneficiary.country': 'payeeCountry', 'beneficiary.address': 'payeeAddress', 'swift.beneficiaryBic': 'payeeBankBic', 'swift.beneficiaryBankAddress': 'payeeBankAddress', 'swift.feeAccountId': 'payerFeeAccount', 'swift.operationCode': 'operationCode', 'swift.chargeBearer': 'chargeBearer', 'domestic.vatRatePercent': 'vatRate',
};
const PROBLEMS: Record<string, Pair> = {
  REQUIRED: ['is missing', 'не заповнено'], INVALID_DATE: ['is not a date', 'неправильна дата'], INVALID_AMOUNT: ['is not an amount', 'неправильна сума'], INVALID_CURRENCY: ['is not a currency', 'неправильна валюта'], NATIONAL_CURRENCY_REQUIRED: ['must be UAH', 'має бути UAH'], ACCOUNT_NOT_FOUND: ['is not among your accounts in this currency', 'немає серед ваших рахунків у цій валюті'],
  INVALID_IBAN_CHECKSUM: ['is mistyped', 'помилка в номері'], INVALID_UA_IBAN: ['is mistyped', 'помилка в номері'], INVALID_IBAN_LENGTH: ['has a wrong length', 'неправильна довжина'], BANK_NOT_OPERATING: ['the bank does not operate', 'такий банк не працює'], INVALID_BIC: ['is mistyped', 'помилка в коді'], UNKNOWN_BIC: ['is unknown', 'такого BIC немає'],
  INVALID_VAT_RATE: ['must be from 0 to 100', 'має бути від 0 до 100'], INVALID_CHARGE_BEARER: ['must be OUR, SHA or BEN', 'має бути OUR, SHA або BEN'], LATIN_CHARACTERS_REQUIRED: ['must be in Latin characters', 'лише латиниця'], DOCUMENT_NUMBER_ALREADY_USED: ['this number is already used on this date', 'такий номер на цю дату вже є'], BEFORE_DOCUMENT_DATE: ['is before the document date', 'раніше дати документа'],
  TOO_LONG: ['is too long', 'задовгий текст'], INVALID_FORMAT: ['has a wrong format', 'неправильний формат'], SAME_AS_SOURCE: ['is the same as the debit account', 'збігається з рахунком списання'], UNKNOWN_OPERATION_CODE: ['is unknown', 'такого коду немає'], NOT_VERIFIED: ['could not be checked in the directory', 'не вдалося звірити з довідником'], COLUMN_REQUIRED: ['the column is missing', 'немає такої колонки'], UNKNOWN_COLUMN: ['the column is unknown', 'невідома колонка'],
};
const FILE_ERRORS: Record<string, Pair> = {
  IMPORT_FILE_EMPTY: ['There are no payments in the file.', 'У файлі немає платежів.'], IMPORT_FILE_TOO_LARGE: ['The file is larger than 2 MB.', 'Файл більший за 2 МБ.'], IMPORT_TOO_MANY_ROWS: ['There are more than 500 payments in the file. Split it.', 'У файлі понад 500 платежів. Розділіть його.'], IMPORT_DUPLICATE_COLUMN: ['A column is repeated in the heading.', 'У заголовку повторюється колонка.'],
  IMPORT_LINE_TOO_LONG: ['A line has more values than there are columns. Put a text with the separator in quotes.', 'У рядку більше значень, ніж колонок. Текст із роздільником візьміть у лапки.'], IMPORT_UNCLOSED_QUOTE: ['A quotation mark is not closed.', 'У файлі не закрито лапки.'], INVALID_BATCH_NAME: ['Check the name.', 'Перевірте назву.'],
};
const say = (pair: Pair, uk: boolean) => pair[uk ? 1 : 0];
export function issueText({ field, code }: Issue, uk: boolean): string {
  const column = FIELDS[field] ?? Object.keys(COLUMNS).find(name => name.toLowerCase() === field) ?? field;
  return `${column}: ${PROBLEMS[code] ? say(PROBLEMS[code], uk) : code}`;
}
/** The bank code comes from the IBAN and the VAT from the amount: without them only the cause is worth showing. */
export function rowIssues(row: Pick<ImportRow, 'issues' | 'warnings'>): Issue[] {
  const causes = row.issues.filter(item => !(item.code === 'REQUIRED' && ['beneficiary.bankCode', 'domestic.vatAmountMinor'].includes(item.field)));
  return [...(causes.length ? causes : row.issues), ...row.warnings];
}
/** Null when the error is not about the file itself. */
export function fileError(error: unknown, uk: boolean): string | null {
  const known = FILE_ERRORS[errorCode(error)]; if (known) return say(known, uk);
  const issues = error instanceof ApiError ? (error.body as { issues?: Issue[] } | null)?.issues : undefined;
  return issues?.length ? issues.map(item => issueText(item, uk)).join('; ') : error instanceof ApiError && error.status === 413 ? say(FILE_ERRORS.IMPORT_FILE_TOO_LARGE, uk) : null;
}
const count = (batch: Batch, ...states: PaymentState[]) => batch.totals.filter(total => states.includes(total.state)).reduce((sum, total) => sum + total.count, 0);

export function ImportList({ uk, onOpen }: { uk: boolean; onOpen: (id: string) => void }) {
  const [page, setPage] = useState(0); const list = useLoad(useCallback((signal: AbortSignal) => api.batches(page, signal), [page]), uk);
  // Contractor payouts have their own section.
  const rows = list.data?.items.filter(item => item.source !== 'PAYOUT') ?? []; const more = page > 0 || !!list.data?.hasNext;
  return <div className="space-y-5"><Heading text={uk ? 'Завантажте файл CSV з Excel або бухгалтерської програми: до 500 платежів разом.' : 'Upload a CSV file from Excel or an accounting program: up to 500 payments at once.'}><button className={PRIMARY} onClick={() => onOpen('new')}><Upload className="h-4 w-4" />{uk ? 'Завантажити файл' : 'Upload a file'}</button></Heading>
    <Content of={list} uk={uk} empty={!rows.length && (more ? (uk ? 'На цій сторінці лише виплати ФОП.' : 'This page has contractor payouts only.') : (uk ? 'Завантажених файлів ще немає.' : 'No files yet.'))}>{() => <Table head={[uk ? 'Назва' : 'Name', uk ? 'Створено' : 'Created', [uk ? 'Платежів' : 'Payments', 'right'], uk ? 'Стан' : 'State']}>{rows.map(item => <tr key={item.id}><td className={CELL}><button className="text-left font-semibold text-blue-600 hover:underline" onClick={() => onOpen(item.id)}>{item.name}</button></td><td className={CELL}>{moment(item.createdAt, uk)}</td><td className={NUMBER}>{item.totals.reduce((sum, total) => sum + total.count, 0)}</td>
      <td className={CELL}><span className="flex flex-wrap gap-1.5">{[...new Set(item.totals.map(total => total.state))].map(state => <span key={state} className="inline-flex items-center gap-1"><Badge state={state} states={PAYMENT_STATES} uk={uk} /><span className="text-xs text-slate-500">{count(item, state)}</span></span>)}</span></td></tr>)}</Table>}</Content>
    {more && <Pages uk={uk} page={page} hasNext={!!list.data?.hasNext} busy={list.loading} onPage={setPage} />}</div>;
}
const Pages = ({ uk, page, hasNext, busy, onPage }: { uk: boolean; page: number; hasNext: boolean; busy?: boolean; onPage: (page: number) => void }) => <div className="flex gap-2"><button className={BUTTON} disabled={!page || busy} onClick={() => onPage(page - 1)}>{uk ? 'Попередні' : 'Previous'}</button><button className={BUTTON} disabled={!hasNext || busy} onClick={() => onPage(page + 1)}>{uk ? 'Наступні' : 'Next'}</button></div>;

export function ImportForm({ uk, onClose, onCreated }: { uk: boolean; onClose: () => void; onCreated: (batchId: string) => void }) {
  const [type, setType] = useState<ImportType>('DOMESTIC'); const [name, setName] = useState(''); const [file, setFile] = useState<{ id: string; content: Blob } | null>(null); const [report, setReport] = useState<ImportReport | null>(null);
  const suggested = useRef(''); const { busy, error, run, setError } = useAction(uk); const [required, optional] = api.COLUMNS[type];
  const choose = async (chosen?: File) => {
    setReport(null); setFile(null); setError(''); if (!chosen) return;
    if (chosen.size > api.MAXIMUM_BYTES) { setError(say(FILE_ERRORS.IMPORT_FILE_TOO_LARGE, uk)); return; }
    // A copy: what was checked is what is imported, even if the file is saved again meanwhile.
    try { setFile({ id: crypto.randomUUID(), content: new Blob([await chosen.arrayBuffer()], { type: 'text/csv' }) }); } catch { setError(uk ? 'Не вдалося прочитати файл.' : 'The file could not be read.'); return; }
    // Another file brings its own name unless the person typed one.
    const own = chosen.name.replace(/\.[^.]*$/, '').slice(0, 140); const before = suggested.current; suggested.current = own; setName(previous => !previous || previous === before ? own : previous);
  };
  const send = (dryRun: boolean) => { if (!file) return;
    void run(dryRun ? 'check' : `import:${file.id}:${type}:${name.trim()}`, async key => { try { return await api.importFile(type, name.trim(), file.content, dryRun, dryRun ? undefined : key); } catch (failure) { const text = fileError(failure, uk); if (!text) throw failure; return text; } },
      result => { if (typeof result === 'string') { setReport(null); setError(result); } else if (result.batchId) onCreated(result.batchId); else setReport(result); }); };
  const download = () => { const url = URL.createObjectURL(new Blob([api.template(type)], { type: 'text/csv' })); const link = document.createElement('a'); link.href = url; link.download = `payments-${type.toLowerCase()}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  return <PagePanel title={uk ? 'Платежі з файлу' : 'Payments from a file'} onBack={onClose} busy={!!busy}><form className="space-y-6" onSubmit={(event: FormEvent) => { event.preventDefault(); send(!report?.imported); }}>
    <div className="grid max-w-3xl gap-4 sm:grid-cols-2"><Field label={uk ? 'Які платежі у файлі' : 'Payments in the file'}><select className={INPUT} disabled={!!busy} value={type} onChange={event => { setReport(null); setType(event.target.value as ImportType); }}>{(Object.keys(TYPES) as ImportType[]).map(item => <option key={item} value={item}>{say(TYPES[item], uk)}</option>)}</select></Field>
      <Field label={uk ? 'Файл CSV' : 'CSV file'}><input className={INPUT} type="file" required disabled={!!busy} accept=".csv,.txt,text/csv" onChange={event => void choose(event.target.files?.[0])} /></Field>
      <Field label={uk ? 'Назва для себе' : 'Name for yourself'}><input className={INPUT} required disabled={!!busy} maxLength={140} value={name} onChange={event => setName(event.target.value)} /></Field></div>
    {!report && <details className="max-w-3xl rounded-xl border border-slate-100 p-4 text-sm"><summary className="cursor-pointer font-semibold">{uk ? 'Які колонки потрібні' : 'Which columns are needed'}</summary><div className="mt-4 space-y-4">
      <p className="text-slate-500">{uk ? 'Перший рядок файлу — назви колонок латиницею, як тут. Якщо отримувач уже є в довіднику, вистачить його рахунку.' : 'The first line of the file has these column names. For a payee from the directory its account is enough.'}</p>
      {([[uk ? 'Обов’язкові' : 'Required', required], [uk ? 'За потреби' : 'If needed', optional]] as [string, string[]][]).map(([title, names]) => <div key={title}><h3 className="mb-1 text-xs font-semibold text-slate-500">{title}</h3><dl className="divide-y divide-slate-100">{names.map(column => <div key={column} className="grid gap-1 py-1.5 sm:grid-cols-[10rem_1fr]"><dt className="font-mono text-xs leading-5">{column}</dt><dd>{say(COLUMNS[column], uk)}</dd></div>)}</dl></div>)}
      <button type="button" className={BUTTON} onClick={download}><Download className="h-4 w-4" />{uk ? 'Завантажити порожній файл із колонками' : 'Download an empty file with the columns'}</button></div></details>}
    {report && <Report report={report} uk={uk} />}<Problem text={error} />
    <div className="flex flex-wrap gap-2"><button className={PRIMARY} disabled={!!busy || !file || !!report && !report.imported}>{busy ? (uk ? 'Зачекайте…' : 'Please wait…') : report?.imported ? (uk ? `Створити чернетки: ${report.imported}` : `Create the drafts: ${report.imported}`) : (uk ? 'Перевірити файл' : 'Check the file')}</button></div></form></PagePanel>;
}
function Report({ report, uk }: { report: ImportReport; uk: boolean }) {
  const shown = report.rows.filter(row => row.issues.length || row.warnings.length); const skipped = report.invalid + report.duplicates;
  const status = (row: ImportRow): [string, string] => row.status === 'INVALID' ? [uk ? 'Пропустимо' : 'Skipped', 'text-red-600'] : row.status === 'DUPLICATE' ? [uk ? 'Повтор, пропустимо' : 'Repeated, skipped', 'text-amber-700'] : [uk ? 'Буде створено' : 'Will be created', 'text-slate-500'];
  return <section className="space-y-4" aria-live="polite"><Note>{uk ? `Платежів у файлі: ${report.total}. Готові: ${report.imported}.` : `Payments in the file: ${report.total}. Ready: ${report.imported}.`}{report.invalid > 0 && (uk ? ` З помилками: ${report.invalid}.` : ` With mistakes: ${report.invalid}.`)}{report.duplicates > 0 && (uk ? ` Повтори: ${report.duplicates}.` : ` Repeated: ${report.duplicates}.`)}
    {' '}{!report.imported ? (report.duplicates === report.total ? (uk ? 'Схоже, цей файл уже завантажували.' : 'This file seems to be uploaded already.') : (uk ? 'Виправте файл і оберіть його знову.' : 'Correct the file and choose it again.')) : skipped ? (uk ? 'Решту рядків можна виправити й завантажити окремим файлом.' : 'The other lines can be corrected and uploaded as another file.') : (uk ? 'Гроші підуть лише після підпису й надсилання.' : 'The money moves only after signing and sending.')}</Note>
    {shown.length > 0 && <Table head={[uk ? 'Рядок' : 'Line', uk ? 'Документ' : 'Document', uk ? 'Що не так' : 'What is wrong', uk ? 'Результат' : 'Result']}>{shown.map(row => { const [text, tone] = status(row); return <tr key={row.line}><td className={CELL}>{row.line}</td><td className={CELL}>{row.documentNumber ?? '—'}</td><td className={CELL}>{rowIssues(row).map((item, index) => <span key={index} className="block">{issueText(item, uk)}</span>)}</td><td className={`${CELL} ${tone}`}>{text}</td></tr>; })}</Table>}</section>;
}

export function BatchPage({ id, uk, onClose }: { id: string; uk: boolean; onClose: () => void }) {
  const [page, setPage] = useState(0); const { busy, error, run } = useAction(uk); const [refused, setRefused] = useState<BatchItem[]>([]);
  const loaded = useLoad(useCallback(async (signal: AbortSignal) => { const [batch, part] = await Promise.all([api.batch(id, signal), api.batchPayments(id, page, signal)]); return { batch, ...part }; }, [id, page]), uk);
  // Also after an interruption: a part of the payments may have moved on.
  const command = (name: 'ready' | 'submit' | 'cancel') => void run(name, async () => { try { return await runBatch(id, name); } finally { loaded.reload(); } }, setRefused);
  const ready = useCallback((part: number) => api.paymentsIn(id, part, 'READY'), [id]);
  return <PagePanel title={loaded.data?.batch.name ?? (uk ? 'Платежі з файлу' : 'Payments from a file')} onBack={onClose} busy={!!busy}><Content of={loaded} uk={uk}>{({ batch, payments, hasNext }) => <div className="space-y-6">
    <Table head={[uk ? 'Стан' : 'State', [uk ? 'Платежів' : 'Payments', 'right'], [uk ? 'Сума' : 'Amount', 'right']]}>{batch.totals.map(total => <tr key={`${total.state}:${total.currency}`}><td className={CELL}><Badge state={total.state} states={PAYMENT_STATES} uk={uk} /></td><td className={NUMBER}>{total.count}</td><td className={NUMBER}>{money(total.amountMinor, total.currency, uk)}</td></tr>)}</Table>
    <Problem text={error} />
    {refused.length > 0 && <div role="alert" className="space-y-2 rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800"><p className="font-semibold">{uk ? `Не оброблено платежів: ${refused.length}` : `Payments not processed: ${refused.length}`}</p><ul className="space-y-1">{refused.slice(0, 20).map(item => <li key={item.paymentId}>{uk ? 'Платіж' : 'Payment'} {item.position}: {item.issues?.length ? item.issues.map(value => issueText(value, uk)).join('; ') : codeText(item.code ?? 'FAILED', uk)}</li>)}</ul>{refused.length > 20 && <p>{uk ? `І ще ${refused.length - 20}.` : `And ${refused.length - 20} more.`}</p>}</div>}
    <div className="flex flex-wrap gap-2">{count(batch, 'DRAFT') > 0 && <button className={PRIMARY} disabled={!!busy} onClick={() => command('ready')}>{uk ? `Перейти до підпису: ${count(batch, 'DRAFT')}` : `Go to signing: ${count(batch, 'DRAFT')}`}</button>}{count(batch, 'AUTHORIZED') > 0 && <button className={PRIMARY} disabled={!!busy} onClick={() => command('submit')}>{uk ? `Надіслати підписані: ${count(batch, 'AUTHORIZED')}` : `Send the signed ones: ${count(batch, 'AUTHORIZED')}`}</button>}
      {count(batch, 'DRAFT', 'READY', 'AUTHORIZED', 'UNDER_REVIEW') > 0 && <button className={BUTTON} disabled={!!busy} onClick={() => { if (window.confirm(uk ? 'Скасувати всі ще не надіслані платежі цього файлу?' : 'Cancel every payment of this file that is not sent yet?')) command('cancel'); }}>{uk ? 'Скасувати ненадіслані' : 'Cancel the unsent'}</button>}<button className={BUTTON} disabled={!!busy || loaded.loading} onClick={loaded.reload}>{uk ? 'Оновити' : 'Refresh'}</button></div>
    {count(batch, 'READY') > 0 && <BatchSigning ready={ready} uk={uk} count={count(batch, 'READY')} title={uk ? 'Підписати платежі' : 'Sign the payments'} onDone={loaded.reload} />}
    <Table head={['№', uk ? 'Отримувач' : 'Payee', uk ? 'Призначення' : 'Purpose', [uk ? 'Сума' : 'Amount', 'right'], uk ? 'Стан' : 'State']}>{payments.map((item, index) => <tr key={item.id}><td className={CELL}>{page * 50 + index + 1}</td><td className={CELL}>{item.data.beneficiary?.name ?? '—'}<span className="block font-mono text-xs text-slate-500">{item.data.beneficiary?.account}</span></td><td className={CELL}>{item.data.purpose}<span className="block text-xs text-slate-500">№ {item.data.documentNumber}</span></td><td className={NUMBER}>{money(item.data.amountMinor, item.data.currency ?? 'UAH', uk)}</td><td className={CELL}><Badge state={item.state} states={PAYMENT_STATES} uk={uk} />{item.failureCode && <span className="mt-1 block text-xs text-slate-500">{item.failureCode}</span>}</td></tr>)}</Table>
    {(page > 0 || hasNext) && <Pages uk={uk} page={page} hasNext={hasNext} busy={loaded.loading} onPage={setPage} />}</div>}</Content></PagePanel>;
}
