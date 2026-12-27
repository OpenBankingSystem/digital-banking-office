import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/api/client';
import { bankToday, getStatement, getStatementCsv, listStatementOperations } from '../src/api/statements';
import { clearTokens, saveTokens } from '../src/api/tokens';

const originalFetch = globalThis.fetch;
const token = `header.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api',
  exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.signature`;
const period = { from: '2026-12-01', to: '2026-12-25' };
const statement = { accountId: 'a', accountNumber: 'UA1', accountName: 'Main', companyName: 'Test', currency: 'UAH', ...period,
  openingBalanceMinor: 10000, closingBalanceMinor: null, computedClosingBalanceMinor: 12345,
  credit: { count: 1, amountMinor: 2345 }, debit: { count: 0, amountMinor: 0 }, status: 'PRELIMINARY', reconciliation: 'PENDING_DAY_CLOSE' };
const operation = { bankOperationId: 'bank-1', direction: 'INCOMING', amountMinor: 2345, currency: 'UAH', bookingDate: '2026-12-02',
  occurredAt: '2026-12-02T09:00:00Z' };
const invalid = (code: string) => (error: unknown) => error instanceof ApiError && error.status === 502 && error.message === code;

test('statements use the OBS Statement service contract', { concurrency: false }, async t => {
  saveTokens({ accessToken: token, tokenType: 'Bearer', expiresIn: 300, profileReference: 'profile-a' });
  try {
    await t.test('header and operations are requested by account ID and dates with the corporate bearer', async () => {
      const paths: string[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        paths.push(url.pathname);
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        assert.equal(url.searchParams.get('from'), period.from);
        assert.equal(url.searchParams.get('to'), period.to);
        if (!url.pathname.endsWith('/operations')) return Response.json({ ...statement, accountId: 'a /b' });
        assert.equal(url.searchParams.get('pageToken'), 'next');
        return Response.json({ accountId: 'a /b', ...period, operations: [operation], nextPageToken: null });
      };
      assert.equal((await getStatement('a /b', period)).closingBalanceMinor, null);
      assert.equal((await listStatementOperations('a /b', period, 'UAH', 'next')).operations.length, 1);
      assert.deepEqual(paths, ['/api/v1/statements/accounts/a%20%2Fb/statement', '/api/v1/statements/accounts/a%20%2Fb/statement/operations']);
    });
    await t.test('CSV keeps the exact bytes, including the BOM', async () => {
      const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x41]);
      globalThis.fetch = async input => {
        assert.equal(new URL(String(input), 'https://localhost:3000').pathname, '/api/v1/statements/accounts/a/statement.csv');
        return new Response(bytes, { headers: { 'Content-Type': 'text/csv;charset=UTF-8' } });
      };
      assert.deepEqual(new Uint8Array(await (await getStatementCsv('a', period)).arrayBuffer()), bytes);
    });
    await t.test('foreign, unsafe or looping responses are refused', async () => {
      globalThis.fetch = async () => Response.json({ ...statement, accountId: 'other' });
      await assert.rejects(getStatement('a', period), invalid('INVALID_STATEMENT'));
      globalThis.fetch = async () => new Response(JSON.stringify(statement).replace('2345}', '900719925474099301}'));
      await assert.rejects(getStatement('a', period), invalid('INVALID_STATEMENT'));
      const page = { accountId: 'a', ...period, operations: [operation], nextPageToken: 'loop' };
      globalThis.fetch = async () => Response.json(page);
      await assert.rejects(listStatementOperations('a', period, 'UAH', 'loop'), invalid('INVALID_STATEMENT_OPERATIONS'));
      await assert.rejects(listStatementOperations('a', period, 'USD'), invalid('INVALID_STATEMENT_OPERATIONS'));
    });
    await t.test('access errors reach the screen', async () => {
      globalThis.fetch = async () => Response.json({ code: 'ACCOUNT_ACCESS_DENIED' }, { status: 403 });
      await assert.rejects(getStatement('a', period), error => error instanceof ApiError && error.status === 403);
    });
  } finally { globalThis.fetch = originalFetch; clearTokens(); }
});

test('the bank day follows Kyiv rather than UTC', () => {
  assert.equal(bankToday(new Date('2026-12-24T21:59:59Z')), '2026-12-24');
  assert.equal(bankToday(new Date('2026-12-24T22:00:00Z')), '2026-12-25');
});
