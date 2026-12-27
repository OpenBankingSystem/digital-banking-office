import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/api/client';
import { ibanChecksumValid } from '../src/api/payments';
import { getSwiftTracking, swiftFeeTotals } from '../src/api/swiftTracking';
import type { SwiftTrackingEvent } from '../src/api/swiftTracking';
import { clearTokens, saveTokens } from '../src/api/tokens';

const originalFetch = globalThis.fetch;
const token = `header.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.signature`;
const step: SwiftTrackingEvent = { id: 'e1', status: 'ACSP', reasonCode: 'G000', agentBic: 'COBADEFFXXX', nextAgentBic: 'CHASUS33',
  amountMinor: 100000, currency: 'EUR', feeMinor: 1500, feeCurrency: 'EUR', reportedAt: '2026-10-12T10:00:00Z' };

test('SWIFT tracking contract', { concurrency: false }, async () => {
  saveTokens({ accessToken: token, tokenType: 'Bearer', expiresIn: 300, profileReference: 'profile-a' });
  try {
    globalThis.fetch = async (input, init: RequestInit = {}) => {
      assert.equal(new URL(String(input), 'https://localhost').pathname, '/api/v1/payments/payment%20a/swift-tracking');
      assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
      return Response.json({ paymentId: 'payment a', uetr: '0b1c2d3e-4f50-4a61-8b72-9c83ad94be05', status: 'ACSP', events: [step] });
    };
    assert.equal((await getSwiftTracking('payment a')).events[0].nextAgentBic, 'CHASUS33');
    for (const invalid of [{ paymentId: 'other', events: [] }, { paymentId: 'a', events: [{ ...step, status: 'NEW' }] },
      { paymentId: 'a', events: [{ ...step, feeMinor: 1.5 }] }, { paymentId: 'a', events: [{ ...step, currency: null }] }]) {
      globalThis.fetch = async () => Response.json(invalid);
      await assert.rejects(getSwiftTracking('a'), error => error instanceof ApiError && error.status === 502);
    }
  } finally { globalThis.fetch = originalFetch; clearTokens(); }
});

test('fees are summed per currency without rounding', () => {
  assert.deepEqual(swiftFeeTotals([step, { ...step, feeMinor: Number.MAX_SAFE_INTEGER }, { ...step, feeMinor: 5, feeCurrency: 'USD' },
    { ...step, feeMinor: null, feeCurrency: null }]), [{ currency: 'EUR', minor: '9007199254742491' }, { currency: 'USD', minor: '5' }]);
});

test('IBAN check digits detect a mistyped character', () => {
  for (const valid of ['DE89370400440532013000', 'UA713223130000026000999010090', 'GB82WEST12345698765432']) assert.equal(ibanChecksumValid(valid), true, valid);
  for (const invalid of ['DE89370400440532013001', 'UA713223130000026000999010091', '123456789', '']) assert.equal(ibanChecksumValid(invalid), false, invalid);
});
