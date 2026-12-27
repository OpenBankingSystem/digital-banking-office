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
