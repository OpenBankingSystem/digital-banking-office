import { useCallback, useState } from 'react';
import type { CorporateProfile } from '../../api/auth';
import * as esign from '../../api/esign';
import { usePageBack } from '../../navigation';
import { PagePanel } from '../PagePanel';
import { BUTTON, CELL, Content, Heading, moment, Note, PRIMARY, Problem, Table, useAction, useLoad } from './kit';
import { SigningCard } from './SigningCard';

export const DOCUMENTS: Record<string, [string, string]> = {
  PAYMENT: ['Payment', 'Платіж'], STANDING_ORDER: ['Standing order', 'Регулярний платіж'], DEPOSIT: ['Deposit instruction', 'Доручення щодо депозиту'], CURRENCY_EXCHANGE: ['Currency exchange', 'Обмін валюти'],
  ACQUIRING_MERCHANT: ['Card acceptance application', 'Заявка на еквайринг'], ACQUIRING_REFUND: ['Card refund', 'Повернення на картку'], SIGNATURE_MATRIX: ['Change of the signature rules', 'Зміна правил підписання'], DOCUMENT: ['Document', 'Документ'],
};
export function PendingSignaturesView({ uk, profiles, onOpenProfile }: { uk: boolean; profiles: CorporateProfile[]; onOpenProfile: (profileReference: string) => void }) {
  const list = useLoad(useCallback((signal: AbortSignal) => esign.pending(signal), []), uk);
  const [open, setOpen] = useState<esign.PendingRequest | null>(null); const [signed, setSigned] = useState<esign.SigningRequest | null>(null);
  const { busy, error, run } = useAction(uk);
  // The two services name a company differently, so only an unambiguous name leads to its profile.
  const profileOf = (name: string) => { const same = profiles.filter(item => item.legalEntityName === name); return same.length === 1 ? same[0] : null; };
  const close = () => { setOpen(null); setSigned(null); list.reload(); };
  usePageBack(!!open, close);
  if (open) return <PagePanel title={DOCUMENTS[open.resourceType]?.[uk ? 1 : 0] ?? open.resourceType} onBack={close} backLabel={uk ? 'До списку' : 'To the list'}>
    <SigningCard requestId={open.id} uk={uk} codeRequired={open.codeRequired} onSigned={setSigned} />
    {signed && ['VERIFIED', 'TEST_VERIFIED'].includes(signed.state) && signed.resourceType === 'PAYMENT' && <div className="space-y-3">
      <Problem text={error} /><button className={PRIMARY} disabled={!!busy} onClick={() => void run('authorize', () => esign.authorizePayment(signed.id), close)}>{uk ? 'Підтвердити платіж' : 'Authorize the payment'}</button></div>}
    {signed && signed.resourceType === 'SIGNATURE_MATRIX' && <Note>{uk ? 'Підпис прийнято. Нові правила почнуть діяти, щойно підпишуть усі групи за чинними правилами.' : 'The signature is accepted. The new rules start once every group has signed under the current ones.'}</Note>}
    {signed && signed.resourceType !== 'PAYMENT' && signed.resourceType !== 'SIGNATURE_MATRIX' && <Note>{uk ? 'Підпис прийнято. Далі документ надсилає той, хто має на це право, у його розділі.' : 'The signature is accepted. The document is sent from its own section by a person allowed to do it.'}</Note>}
  </PagePanel>;
  return <div className="space-y-5">
    <Heading text={uk ? 'Документи всіх ваших компаній, які чекають саме на ваш підпис.' : 'Documents of all your companies that wait for your signature.'} />
    <Content of={list} uk={uk} empty={list.data?.total === 0 && (uk ? 'Зараз нічого підписувати.' : 'There is nothing to sign now.')}>{data => <>{data.companies.map(company => { const profile = profileOf(company.name); return <section key={company.companyId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">{company.name}</h3>
        {!company.current && (profile ? <button className={BUTTON} onClick={() => onOpenProfile(profile.profileReference)}>{uk ? 'Перейти до компанії' : 'Switch to the company'}</button> : <span className="text-xs text-slate-500">{uk ? 'Оберіть цю компанію вгорі, щоб підписати' : 'Choose this company above to sign'}</span>)}</div>
      <Table head={[uk ? 'Документ' : 'Document', uk ? 'Підписати до' : 'Sign before', ['', 'right']]}>{company.requests.map(request => <tr key={request.id}>
        <td className={CELL}>{DOCUMENTS[request.resourceType]?.[uk ? 1 : 0] ?? request.resourceType}{!request.available && <span className="block text-xs text-slate-500">{uk ? 'Спершу підписує інша група' : 'Another group signs first'}</span>}</td>
        <td className={CELL}>{moment(request.expiresAt, uk)}</td>
        <td className={`${CELL} text-right`}><button className={PRIMARY} disabled={!request.available || !company.current} onClick={() => setOpen(request)}>{uk ? 'Відкрити' : 'Open'}</button></td></tr>)}</Table>
    </section>; })}{data.truncated && <Note>{uk ? 'Показано лише перші документи. Решта з’явиться після підписання.' : 'Only the first documents are shown. The rest appear after signing.'}</Note>}</>}</Content>
  </div>;
}
