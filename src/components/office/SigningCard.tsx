import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, PenLine } from 'lucide-react';
import * as esign from '../../api/esign';
import { getActiveProvider } from '../../signing/registry';
import { BUTTON, Content, day, Field, INPUT, moment, money, Note, PRIMARY, Problem, Rows, useAction, useLoad } from './kit';

const NAMES: Record<string, [string, string]> = {
  name: ['Name', 'Назва'], 'beneficiary.name': ['Payee', 'Отримувач'], 'beneficiary.account': ['Payee account', 'Рахунок отримувача'], 'beneficiary.taxId': ['Payee tax ID', 'ЄДРПОУ / РНОКПП отримувача'], 'beneficiary.bankName': ['Payee bank', 'Банк отримувача'], 'beneficiary.country': ['Payee country', 'Країна отримувача'], 'swift.beneficiaryBic': ['SWIFT/BIC', 'SWIFT/BIC'],
  channel: ['Channel', 'Спосіб'], mcc: ['Activity code (MCC)', 'Код діяльності (MCC)'], siteUrl: ['Site', 'Сайт'], address: ['Address', 'Адреса'], settlementIban: ['Account for payouts', 'Рахунок для виплат'], sourceIban: ['Debit account', 'Рахунок списання'], fundingIban: ['Debit account', 'Рахунок списання'], returnIban: ['Return to', 'Повернути на'], interestIban: ['Interest to', 'Відсотки на'],
  changes: ['Change of the rules', 'Зміна правил'], iban: ['IBAN', 'IBAN'], orderId: ['Order', 'Замовлення'], reason: ['Reason', 'Причина'], currency: ['Currency', 'Валюта'], documentNumber: ['Document number', 'Номер документа'], documentDate: ['Document date', 'Дата документа'], valueDate: ['Value date', 'Дата валютування'], agreementNumber: ['Agreement', 'Договір'],
  purpose: ['Purpose', 'Призначення'], kind: ['Instruction', 'Доручення'], termDays: ['Term, days', 'Строк, днів'], annualRate: ['Rate, %', 'Ставка, %'], productName: ['Deposit', 'Депозит'], maskedNumber: ['Card', 'Картка'], vatRatePercent: ['VAT rate, %', 'Ставка ПДВ, %'],
  dealType: ['Operation', 'Операція'], debitIban: ['Debit account', 'Рахунок списання'], creditIban: ['Credit account', 'Рахунок зарахування'], debitCurrency: ['Debit currency', 'Валюта списання'], creditCurrency: ['Credit currency', 'Валюта зарахування'], 'DEBIT.amountMinor': ['Amount to debit', 'Сума списання'], 'CREDIT.amountMinor': ['Amount to get', 'Сума зарахування'], rateType: ['Rate', 'Курс'], fixedRate: ['Agreed rate', 'Погоджений курс'], settlement: ['When to exchange', 'Коли обміняти'], settlementDate: ['Agreed date', 'Узгоджена дата'], groundCode: ['Ground, code', 'Підстава, код'], operationCode: ['Operation code', 'Код операції'], contract: ['Contract', 'Договір'], documents: ['Document', 'Документ'], ownFundsExemption: ['Why buy when it is already held', 'Чому потрібна купівля, якщо валюта вже є'], contactName: ['Contact person', 'Контактна особа'], contactPhone: ['Contact phone', 'Контактний телефон'],
  cadence: ['Repeats', 'Повторюється'], interval: ['Once in how many periods', 'Раз на скільки періодів'], startDate: ['First payment', 'Перший платіж'], endDate: ['Last day', 'Останній день'], nonWorkingDay: ['On a day off', 'У неробочий день'],
  amountMinor: ['Amount', 'Сума'], refundMinor: ['Refund', 'Повернути'], paidMinor: ['Paid', 'Оплачено'], minReplenishmentMinor: ['Least top-up', 'Найменше поповнення'], minBalanceMinor: ['Least balance', 'Найменший залишок'], maxBalanceMinor: ['Largest balance', 'Найбільший залишок'], vatAmountMinor: ['Including VAT', 'У тому числі ПДВ'], 'taxes.amountMinor': ['Tax', 'Податок'],
};
const VALUES: Record<string, [string, string]> = { BUY: ['Purchase of currency', 'Купівля валюти'], SELL: ['Sale of currency', 'Продаж валюти'], CONVERT: ['Conversion', 'Конвертація'], MARKET: ['Rate of the bank at execution', 'Курс банку під час виконання'], FIXED: ['Agreed with the bank', 'Погоджений з банком'], TOD: ['Today', 'Сьогодні'], TOM: ['On the next bank day', 'Наступного банківського дня'], SPOT: ['In two bank days', 'Через два банківські дні'], FORWARD: ['On an agreed date', 'В узгоджену дату'], ONLINE: ['On a site', 'На сайті'], POS: ['In a store', 'У торговій точці'], OPEN: ['Open a deposit', 'Відкриття депозиту'], REPLENISH: ['Top up', 'Поповнення'], WITHDRAW: ['Withdraw a part', 'Часткове зняття'], CLOSE: ['Close', 'Закриття'], RENEWAL: ['Automatic renewal', 'Автоматичне продовження'], MONTHLY: ['Every month', 'Щомісяця'], WEEKLY: ['Every week', 'Щотижня'], NEXT: ['On the next working day', 'Наступного робочого дня'], PREVIOUS: ['On the previous working day', 'Попереднього робочого дня'], SAME: ['On the same day', 'Того самого дня'] };
/** A contract or an invoice reads as one line; anything else there is shown field by field. */
function reference(value: unknown, uk: boolean): string | null {
  const item = value as Record<string, unknown> | null;
  if (!item || typeof item !== 'object' || typeof item.number !== 'string' || Object.keys(item).some(key => !['type', 'number', 'date', 'amountMinor', 'currency', 'counterparty'].includes(key))) return null;
  return [`${item.type ? `${item.type} ` : ''}№ ${item.number}`, item.date && day(String(item.date), uk), item.amountMinor != null && typeof item.currency === 'string' && money(Number(item.amountMinor), item.currency, uk), item.counterparty].filter(Boolean).join(', ');
}
export const isSigned = (request: esign.SigningRequest | null) => !!request && /VERIFIED|AUTHORIZED/.test(request.state);
/** What a person signs, without technical fields. An amount without a known name keeps its field name: it must not pass for another one. */
export function facts(json: string, uk: boolean): [string, string][] {
  const found: [string, string][] = [];
  const add = (path: string[], text: string, always = false) => {
    const key = path.at(-1)!; const known = NAMES[`${path.at(-2)}.${key}`] ?? NAMES[key];
    if (known || always) found.push([known ? known[uk ? 1 : 0] : path.join('.'), text]);
  };
  const walk = (value: object, path: string[], currency: string) => {
    const { currency: plain, amountSide, debitCurrency, creditCurrency } = value as Record<string, unknown>;
    // An exchange has two currencies: its amount belongs to the ordered side.
    const side = amountSide === 'DEBIT' || amountSide === 'CREDIT' ? amountSide : null;
    const own = side ? (side === 'DEBIT' ? debitCurrency : creditCurrency) : plain; const unit = typeof own === 'string' && /^[A-Z]{3}$/.test(own) ? own : currency;
    for (const [key, item] of Object.entries(value)) {
      const next = Array.isArray(value) ? path : [...path, key];
      if (item === null || item === '') continue;
      const line = Array.isArray(value) && path.at(-1) === 'documents' || key === 'contract' ? reference(item, uk) : null;
      if (line) add(next, line);
      else if (typeof item === 'object') walk(item, next, unit);
      else if (key.endsWith('Minor')) { if (Number(item) > 0) add(side && key === 'amountMinor' ? [...path, side, key] : next, money(item, unit, uk), true); }
      else add(next, /^\d{4}-\d\d-\d\d$/.test(String(item)) ? day(String(item), uk) : VALUES[String(item).replace(/^(CADENCE|NON_WORKING_DAY_RULE)_/, '')]?.[uk ? 1 : 0] ?? String(item));
    }
  };
  try { walk(JSON.parse(json), [], 'UAH'); } catch { return []; }
  const unique = found.filter(([name, text], index) => found.findIndex(other => other[0] === name && other[1] === text) === index);
  return unique.map(([name, text], index) => { const before = unique.slice(0, index).filter(other => other[0] === name).length; return [before ? `${name} (${before + 1})` : name, text]; });
}

/** One signature of this person. The server decides who may sign, in what order and whether a code is needed. */
export function SigningCard({ requestId, uk, codeRequired, onSigned }: { requestId: string; uk: boolean; codeRequired?: boolean; onSigned: (request: esign.SigningRequest) => void }) {
  const loaded = useLoad(useCallback(async () => {
    const [request, abilities] = await Promise.all([esign.getRequest(requestId), esign.capabilities()]);
    const keys = request.testSigning || !abilities.uiSigningImplemented ? [] : (await esign.listKeys()).filter(key => key.state === 'APPROVED');
    return { request, abilities, keys };
  }, [requestId]), uk);
  // Also reports the signatures that others have added meanwhile.
  const report = useRef(onSigned); report.current = onSigned; const current = loaded.data?.request;
  useEffect(() => { if (current) report.current(current); }, [current]);
  const { busy, error, run } = useAction(uk);
  const [code, setCode] = useState(''); const [keyId, setKeyId] = useState(''); const [file, setFile] = useState<File>(); const [password, setPassword] = useState('');
  const keys = loaded.data?.keys ?? [];
  useEffect(() => { if (keys.length === 1) setKeyId(keys[0].id); }, [keys]);
  return <Content of={loaded} uk={uk}>{({ request, abilities }) => {
    const signed = isSigned(request);
    const sign = () => run(`sign:${request.id}`, async idempotency => {
      if (request.testSigning) return esign.testSignRequest(request.id, idempotency, code || undefined);
      // The password leaves the page after every attempt, also a failed one.
      const { result } = await esign.signRequest(request.id, keyId, getActiveProvider(), { method: 'FILE', keyFile: file, password }).finally(() => setPassword(''));
      return esign.uploadSignature(request.id, keyId, result.signature, idempotency, code || undefined);
    }, next => { setCode(''); report.current(next); loaded.reload(); });
    return <div className="space-y-5">
      <Rows items={facts(request.displayJson, uk)} />
      <p className="text-sm text-slate-500">{uk ? 'Підписів' : 'Signatures'}: {request.signatureCount}.{!signed && ` ${uk ? 'Підписати до' : 'Sign before'} ${moment(request.expiresAt, uk)}.`}</p>
      {signed ? <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" />{uk ? 'Усі потрібні підписи є.' : 'Every required signature is there.'}</p>
        : request.state !== 'OPEN' ? <Note>{uk ? 'Строк підписання минув. Відкрийте підпис знову.' : 'The time to sign is over. Open the signing again.'}</Note>
        : <form className="max-w-md space-y-4" onSubmit={event => { event.preventDefault(); void sign(); }}>
          {request.testSigning ? <Note>{uk ? 'Тестове середовище: підтвердження без електронного підпису, юридичної сили не має.' : 'Test environment: a confirmation without an electronic signature, not legally binding.'}</Note>
            : !abilities.uiSigningImplemented ? <Note>{uk ? 'Підписання в браузері для вашого провайдера ще не підключено.' : 'Signing in the browser is not connected for your provider yet.'}</Note>
            : !keys.length ? <Note>{uk ? 'У вас немає підтвердженого ключа підпису.' : 'You have no approved signing key.'}</Note> : <>
              <Field label={uk ? 'Ключ підпису' : 'Signing key'}><select className={INPUT} required value={keyId} onChange={event => setKeyId(event.target.value)}><option value="">—</option>{keys.map(key => <option key={key.id} value={key.id}>{key.subject}</option>)}</select></Field>
              <Field label={uk ? 'Файл ключа' : 'Key file'}><input className={INPUT} type="file" required onChange={event => setFile(event.target.files?.[0])} /></Field>
              <Field label={uk ? 'Пароль ключа' : 'Key password'}><input className={INPUT} type="password" autoComplete="off" required value={password} onChange={event => setPassword(event.target.value)} /></Field></>}
          <Field label={uk ? 'Код з автентифікатора' : 'Authenticator code'} hint={codeRequired ? undefined : (uk ? 'Лише якщо його вимагає матриця підписів.' : 'Only if the signature matrix asks for it.')}>
            <input className={INPUT} inputMode="numeric" autoComplete="one-time-code" maxLength={8} required={codeRequired} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} /></Field>
          <Problem text={error} />
          <button className={PRIMARY} disabled={!!busy || !request.testSigning && (!keys.length || !abilities.uiSigningImplemented)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenLine className="h-4 w-4" />}{uk ? 'Підписати' : 'Sign'}</button>
        </form>}
      {signed ? null : <button className={BUTTON} onClick={loaded.reload}>{uk ? 'Оновити підписи' : 'Refresh signatures'}</button>}
    </div>;
  }}</Content>;
}
