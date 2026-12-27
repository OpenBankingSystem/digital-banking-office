import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, PenLine } from 'lucide-react';
import * as esign from '../../api/esign';
import { getActiveProvider } from '../../signing/registry';
import { BUTTON, Content, Field, INPUT, moment, Note, PRIMARY, Problem, Rows, useAction, useLoad } from './kit';

const NAMES: Record<string, [string, string]> = {
  name: ['Name', 'Назва'], channel: ['Channel', 'Спосіб'], mcc: ['Activity code (MCC)', 'Код діяльності (MCC)'], siteUrl: ['Site', 'Сайт'], address: ['Address', 'Адреса'], settlementIban: ['Account for payouts', 'Рахунок для виплат'],
  iban: ['IBAN', 'IBAN'], orderId: ['Order', 'Замовлення'], reason: ['Reason', 'Причина'], currency: ['Currency', 'Валюта'], documentNumber: ['Document number', 'Номер документа'], documentDate: ['Document date', 'Дата документа'],
  purpose: ['Purpose', 'Призначення'], kind: ['Instruction', 'Доручення'], termDays: ['Term, days', 'Строк, днів'], ratePercent: ['Rate, %', 'Ставка, %'], productName: ['Deposit', 'Депозит'], account: ['Payee IBAN', 'IBAN отримувача'],
  taxId: ['Tax ID', 'ЄДРПОУ / РНОКПП'], startDate: ['First payment', 'Перший платіж'], endDate: ['Last day', 'Останній день'], bankName: ['Bank', 'Банк'], valueDate: ['Value date', 'Дата валютування'], maskedNumber: ['Card', 'Картка'],
};
/** What a person signs, without technical fields. Amounts are signed in minor units and shown in the usual ones. */
function facts(json: string, uk: boolean): [string, string][] {
  const found: [string, string][] = [];
  const walk = (value: unknown, currency: string) => {
    if (!value || typeof value !== 'object') return;
    const own = (value as { currency?: unknown }).currency; const unit = typeof own === 'string' && own.length === 3 ? own : currency;
    for (const [key, item] of Object.entries(value)) {
      if (item && typeof item === 'object') walk(item, unit);
      else if (item === null || item === '') continue;
      else if (key.endsWith('Minor') && Number.isFinite(Number(item))) found.push([key === 'refundMinor' ? (uk ? 'Повернути' : 'Refund') : key === 'paymentMinor' ? (uk ? 'Оплата' : 'Payment') : (uk ? 'Сума' : 'Amount'), `${(Number(item) / 100).toLocaleString(uk ? 'uk-UA' : 'en-US', { minimumFractionDigits: 2 })} ${unit}`]);
      else if (NAMES[key]) found.push([NAMES[key][uk ? 1 : 0], String(item)]);
    }
  };
  try { walk(JSON.parse(json), 'UAH'); } catch { return []; }
  return found.filter(([name, value], index) => found.findIndex(other => other[0] === name && other[1] === value) === index).map(([name, value], index, all) => [all.findIndex(other => other[0] === name) === index ? name : `${name} (${index + 1})`, value]);
}

/** One signature of this person. The server decides who may sign, in what order and whether a code is needed. */
export function SigningCard({ requestId, uk, codeRequired, onSigned }: { requestId: string; uk: boolean; codeRequired?: boolean; onSigned: (request: esign.SigningRequest) => void }) {
  const loaded = useLoad(useCallback(async () => {
    const [request, abilities] = await Promise.all([esign.getRequest(requestId), esign.capabilities()]);
    const keys = request.testSigning || !abilities.uiSigningImplemented ? [] : (await esign.listKeys()).filter(key => key.state === 'APPROVED');
    return { request, abilities, keys };
  }, [requestId]), uk);
  const { busy, error, run } = useAction(uk);
  const [code, setCode] = useState(''); const [keyId, setKeyId] = useState(''); const [file, setFile] = useState<File>(); const [password, setPassword] = useState('');
  const keys = loaded.data?.keys ?? [];
  useEffect(() => { if (keys.length === 1) setKeyId(keys[0].id); }, [keys]);
  return <Content of={loaded} uk={uk}>{({ request, abilities }) => {
    const signed = request.state.includes('VERIFIED') || request.state.includes('AUTHORIZED');
    const sign = () => run(`sign:${request.id}`, async idempotency => {
      if (request.testSigning) return esign.testSignRequest(request.id, idempotency, code || undefined);
      const { result } = await esign.signRequest(request.id, keyId, getActiveProvider(), { method: 'FILE', keyFile: file, password });
      return esign.uploadSignature(request.id, keyId, result.signature, idempotency, code || undefined);
    }, next => { setCode(''); setPassword(''); loaded.reload(); onSigned(next); });
    return <div className="space-y-5">
      <Rows items={facts(request.displayJson, uk)} />
      <p className="text-sm text-slate-500">{uk ? 'Підписів' : 'Signatures'}: {request.signatureCount}. {uk ? 'Підписати до' : 'Sign before'} {moment(request.expiresAt, uk)}.</p>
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
