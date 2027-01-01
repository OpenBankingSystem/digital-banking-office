import assert from 'node:assert/strict';
import test from 'node:test';
import { money, toMinor } from '../src/components/office/kit';
import { command } from '../src/api/payouts';
import { clearTokens, saveTokens } from '../src/api/tokens';

test('typed amounts become exact minor units', () => {
  assert.equal(toMinor('0,29'), 29); assert.equal(toMinor('1 500.5'), 150050); assert.equal(toMinor('10'), 1000);
  for (const wrong of ['', '-1', '1,234', 'abc', '1.2.3', '9999999999999']) assert.equal(toMinor(wrong), null, wrong);
  assert.equal(money(null, 'UAH'), '—'); assert.match(money('150050', 'UAH'), /1.500,50/);
});
test('a register is processed portion by portion and refusals are reported', async () => {
  const original = globalThis.fetch; const asked: string[] = [];
  const token = `h.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.s`;
  try {
    saveTokens({ accessToken: token, baseAccessToken: token, tokenType: 'Bearer', expiresIn: 300 });
    globalThis.fetch = async input => { const url = new URL(String(input), 'https://localhost'); asked.push(url.pathname + url.search);
      return Response.json(asked.length === 1 ? { items: [{ outcome: 'DONE' }, { outcome: 'FAILED', code: 'LIMIT' }], nextAfterPosition: 50 } : { items: [{ outcome: 'SKIPPED' }], nextAfterPosition: null }); };
    assert.deepEqual(await command('batch', 'submit'), ['LIMIT']);
    assert.deepEqual(asked, ['/api/v1/payments/batches/batch/submit?afterPosition=0', '/api/v1/payments/batches/batch/submit?afterPosition=50']);
    globalThis.fetch = async () => Response.json({ items: [], nextAfterPosition: 50, interruptedBy: 'FRAUD' });
    await assert.rejects(command('batch', 'submit'), /INTERRUPTED/);
  } finally { globalThis.fetch = original; clearTokens(); }
});
test('a signer sees every amount under its own name', async () => {
  const { facts } = await import('../src/components/office/SigningCard');
  const shown = facts(JSON.stringify({ type: 'DOMESTIC', sourceAccountId: 'x', amountMinor: 65500, currency: 'UAH', purpose: 'Оплата', documentDate: '2026-10-12', beneficiary: { name: 'ТОВ Друг', account: 'UA1' }, domestic: { vatAmountMinor: 10917 }, feeMinor: 100, taxes: [{ amountMinor: 1 }, { amountMinor: 2 }] }), true);
  const names = shown.map(([name]) => name);
  assert.deepEqual(names, ['Сума', 'Валюта', 'Призначення', 'Дата документа', 'Отримувач', 'Рахунок отримувача', 'У тому числі ПДВ', 'feeMinor', 'Податок', 'Податок (2)']);
  assert.deepEqual(facts(JSON.stringify({ changes: ['«Керівництво»: з кодом → без коду', '«Бухгалтерія»: вилучено підписанта 1'] }), true), [['Зміна правил', '«Керівництво»: з кодом → без коду'], ['Зміна правил (2)', '«Бухгалтерія»: вилучено підписанта 1']]);
  assert.deepEqual(facts('{"schedule":{"cadence":"CADENCE_MONTHLY","nonWorkingDay":"NON_WORKING_DAY_RULE_NEXT"}}', true), [['Повторюється', 'Щомісяця'], ['У неробочий день', 'Наступного робочого дня']]);
  assert.match(shown[0][1], /655,00/); assert.equal(shown[3][1], '12.10.2026');
});
test('an amount follows the minor units of its currency', () => {
  assert.equal(toMinor('1500', 0), 1500); assert.equal(toMinor('1,5', 0), null); assert.equal(toMinor('1,234', 3), 1234);
});
test('a signer of an exchange sees the amount in the ordered currency, not in hryvnia', async () => {
  const { facts } = await import('../src/components/office/SigningCard');
  const order = { orderId: 'x', documentNumber: '12', documentDate: '2026-12-23', dealType: 'BUY', debitIban: 'UA1', debitCurrency: 'UAH', creditIban: 'UA2', creditCurrency: 'USD', amountSide: 'CREDIT', amountMinor: 1000000, rateType: 'MARKET', settlement: 'SPOT', purpose: 'Обладнання' };
  const bought = Object.fromEntries(facts(JSON.stringify(order), true));
  assert.equal(bought['Сума зарахування'], money(1000000, 'USD')); assert.equal(bought['Сума'], undefined); assert.equal(bought['Операція'], 'Купівля валюти');
  assert.equal(Object.fromEntries(facts(JSON.stringify({ ...order, amountSide: 'DEBIT' }), true))['Сума списання'], money(1000000, 'UAH'));
});
test('an exchange is sent with its revision and one idempotency key', async () => {
  const { dealOf, replace, step } = await import('../src/api/currencyExchange'); const { toRate } = await import('../src/components/office/CurrencyView');
  assert.deepEqual([dealOf('UAH', 'USD'), dealOf('EUR', 'UAH'), dealOf('EUR', 'USD')], ['BUY', 'SELL', 'CONVERT']);
  assert.equal(toRate('41,25'), 41.25); for (const wrong of ['', '0', '-1', '1.123456789', 'abc']) assert.equal(toRate(wrong), null, wrong);
  const original = globalThis.fetch; const sent: [string, string, string | null, unknown][] = [];
  const token = `h.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.s`;
  try {
    saveTokens({ accessToken: token, baseAccessToken: token, tokenType: 'Bearer', expiresIn: 300 });
    globalThis.fetch = async (input, init) => { const url = new URL(String(input), 'https://localhost'); if (url.pathname === '/api/auth/csrf') return Response.json({ headerName: 'X-XSRF-TOKEN', token: 't' });
      sent.push([init?.method ?? 'GET', url.pathname, new Headers(init?.headers).get('Idempotency-Key'), JSON.parse(String(init?.body))]); return Response.json({}); };
    const order = { id: 'a b', revision: 3 } as Parameters<typeof step>[0]; const terms = { purpose: 'x' } as Parameters<typeof replace>[1];
    await step(order, 'submit', 'k1'); await replace(order, terms, 'k2');
    assert.deepEqual(sent, [['POST', '/api/v1/currency-exchange/orders/a%20b/submit', 'k1', { expectedRevision: 3 }], ['PUT', '/api/v1/currency-exchange/orders/a%20b', 'k2', { expectedRevision: 3, terms }]]);
  } finally { globalThis.fetch = original; clearTokens(); }
});
test('a payee is searched, replaced and removed by its revision', async () => {
  const { accountCode, remove, replace, search, swiftAddress } = await import('../src/api/beneficiaries');
  assert.equal(accountCode('ua71 3223 1300'), 'UA7132231300');
  assert.deepEqual(swiftAddress({ structuredAddress: { building: '4' } }, 'DE', ' Berlin ', '', '10115'), { country: 'DE', address: '10115, Berlin', structuredAddress: { building: '4', country: 'DE', city: 'Berlin', street: undefined, postalCode: '10115' } });
  const original = globalThis.fetch; const sent: string[] = [];
  const token = `h.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.s`;
  try {
    saveTokens({ accessToken: token, baseAccessToken: token, tokenType: 'Bearer', expiresIn: 300 });
    globalThis.fetch = async (input, init) => { const url = new URL(String(input), 'https://localhost'); if (url.pathname === '/api/auth/csrf') return Response.json({ headerName: 'X-XSRF-TOKEN', token: 't' });
      sent.push(`${init?.method ?? 'GET'} ${url.pathname}${url.search} ${init?.body ?? ''}`.trim()); return Response.json({ items: [] }); };
    const item = { id: 'a', revision: 4 } as Parameters<typeof remove>[0];
    await search('  ', undefined, 0, 25); await search('друг', 'SWIFT', 1, 10); await replace(item, ' ', { type: 'DOMESTIC', beneficiary: { name: 'x' } }); await remove(item);
    assert.deepEqual(sent, ['GET /api/v1/payments/beneficiaries?page=0&size=25', `GET /api/v1/payments/beneficiaries?${new URLSearchParams({ query: 'друг', type: 'SWIFT', page: '1', size: '10' })}`,
      'PUT /api/v1/payments/beneficiaries/a {"expectedRevision":4,"details":{"type":"DOMESTIC","beneficiary":{"name":"x"}}}', 'DELETE /api/v1/payments/beneficiaries/a?expectedRevision=4']);
  } finally { globalThis.fetch = original; clearTokens(); }
});
test('a payment file goes as its own bytes, and its mistakes name the columns', async () => {
  const { COLUMNS, importFile, paymentsIn, template } = await import('../src/api/paymentImports'); const { fileError, issueText, rowIssues } = await import('../src/components/office/PaymentImport'); const { ApiError } = await import('../src/api/client');
  assert.equal(template('INTERNAL'), `\uFEFF${COLUMNS.INTERNAL.flat().join(';')}\r\n`);
  assert.equal(issueText({ field: 'payeriban', code: 'ACCOUNT_NOT_FOUND' }, true), 'payerIban: немає серед ваших рахунків у цій валюті'); assert.equal(issueText({ field: 'beneficiary.account', code: 'INVALID_IBAN_CHECKSUM' }, true), 'payeeAccount: помилка в номері'); assert.equal(issueText({ field: 'x', code: 'NEW' }, true), 'x: NEW');
  const typo = { field: 'beneficiary.account', code: 'INVALID_IBAN_CHECKSUM' }, derived = { field: 'beneficiary.bankCode', code: 'REQUIRED' };
  assert.deepEqual(rowIssues({ issues: [typo, derived], warnings: [] }), [typo]); assert.deepEqual(rowIssues({ issues: [derived], warnings: [] }), [derived]);
  assert.equal(fileError(new ApiError(422, '', { code: 'PAYMENT_VALIDATION_FAILED', issues: [{ field: 'iban', code: 'UNKNOWN_COLUMN' }] }), true), 'iban: невідома колонка'); assert.equal(fileError(new ApiError(503, '', null), true), null);
  const original = globalThis.fetch; const sent: [string, string | null, string | null, number[]][] = [];
  const token = `h.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.s`;
  try {
    saveTokens({ accessToken: token, baseAccessToken: token, tokenType: 'Bearer', expiresIn: 300 });
    globalThis.fetch = async (input, init) => { const url = new URL(String(input), 'https://localhost'); if (init?.method !== 'POST') return Response.json({ payments: [{ id: 'a', state: 'READY' }, { id: 'b', state: 'DRAFT' }], hasNext: true });
      const headers = new Headers(init.headers); sent.push([url.pathname + url.search, headers.get('Content-Type'), headers.get('Idempotency-Key'), [...new Uint8Array(await (init.body as Blob).arrayBuffer())]]); return Response.json({}); };
    const windows1251 = new Blob([new Uint8Array([0xcf, 0xeb, 0x3b])]);
    await importFile('DOMESTIC', 'a b', windows1251, true); await importFile('DOMESTIC', 'a b', windows1251, false, 'k');
    const path = '/api/v1/payments/batches/import?type=DOMESTIC&name=a+b&dryRun=';
    assert.deepEqual(sent, [[`${path}true`, 'text/csv', null, [0xcf, 0xeb, 0x3b]], [`${path}false`, 'text/csv', 'k', [0xcf, 0xeb, 0x3b]]]);
    assert.deepEqual(await paymentsIn('x', 0, 'READY'), { payments: ['a'], hasNext: true });
  } finally { globalThis.fetch = original; clearTokens(); }
});
test('a signer of an exchange sees its date, ground, contract and documents', async () => {
  const { facts } = await import('../src/components/office/SigningCard');
  const shown = facts(JSON.stringify({ amountSide: 'CREDIT', amountMinor: 100, debitCurrency: 'UAH', creditCurrency: 'USD', settlement: 'FORWARD', settlementDate: '2027-02-10', groundCode: '010', contract: { number: 'EXP-7', date: '2026-10-01' }, ownFundsExemption: 'Кошти зарезервовано',
    documents: [{ type: 'Інвойс', number: 'INV-1', date: '2026-12-20', amountMinor: 100, currency: 'USD', counterparty: null }, { type: 'Акт', number: '2', date: '2026-12-21', amountMinor: null, currency: null, counterparty: 'Demo' }] }), true);
  const text = Object.fromEntries(shown);
  assert.equal(text['Узгоджена дата'], '10.02.2027'); assert.equal(text['Підстава, код'], '010'); assert.equal(text['Договір'], '№ EXP-7, 01.10.2026'); assert.equal(text['Чому потрібна купівля, якщо валюта вже є'], 'Кошти зарезервовано');
  assert.equal(text['Документ'], `Інвойс № INV-1, 20.12.2026, ${money(100, 'USD')}`); assert.equal(text['Документ (2)'], 'Акт № 2, 21.12.2026, Demo');
  assert.deepEqual(facts(JSON.stringify({ contract: { number: '1', hidden: 'x', feeMinor: 5 } }), true), [['contract.feeMinor', money(5, 'UAH')]]);
});
test('work in any tab keeps the session, and a clock set back does not prolong it', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) } });
  try {
    const { idleFor, noteActivity, someoneIsHere } = await import('../src/idle'); const now = Date.now();
    noteActivity(now - 20 * 60_000); store.clear(); assert.ok(idleFor() >= 20 * 60_000); assert.equal(someoneIsHere(), false);
    store.set('obs.activity', String(now - 1000)); assert.ok(idleFor() < 10_000); assert.equal(someoneIsHere(), true);
    store.set('obs.activity', String(now + 3_600_000)); assert.ok(idleFor() >= 20 * 60_000);
  } finally { if (original) Object.defineProperty(globalThis, 'localStorage', original); else Reflect.deleteProperty(globalThis, 'localStorage'); }
});
