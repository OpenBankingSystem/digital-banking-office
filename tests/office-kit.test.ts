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
