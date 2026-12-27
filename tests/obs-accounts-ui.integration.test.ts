import assert from 'node:assert/strict';
import test from 'node:test';
import * as accounts from '../src/api/accounts';
import { api, ApiError } from '../src/api/client';
import { formatOperationMinor, getAccountOperationSummary, listAccountOperations } from '../src/api/accountOperations';
import { clearTokens, saveTokens } from '../src/api/tokens';

const originalFetch = globalThis.fetch;
const token = `header.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api',
  exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.signature`;

test('account UI API uses shared settings, revision checks and protected requisites', { concurrency: false }, async t => {
  saveTokens({ accessToken: token, tokenType: 'Bearer', expiresIn: 300, profileReference: 'profile-a' });
  try {
    await t.test('merges aliases and main preference with untouched bank balances', async () => {
      globalThis.fetch = async input => {
        const url = new URL(String(input), 'https://localhost:3000');
        if (url.pathname.endsWith('/search')) return Response.json({ accounts: [{ id: 'a', name: 'Операційний', mainAccount: true, revision: 4 }], nextPageToken: null });
        return Response.json({ accounts: [{ id: 'a', revision: 3, data: { accountName: 'Bank name', mainAccount: false, balance: 12345 } },
          { id: 'hidden', revision: 1, data: { balance: 98765 } }], nextPageToken: null });
      };
      const result = await accounts.listAccountViews();
      assert.equal(result.length, 1, 'Only settings visible to this caller may be merged');
      assert.equal(result[0].data.accountName, 'Операційний');
      assert.equal(result[0].data.mainAccount, true);
      assert.equal(result[0].data.balance, 12345);
      assert.equal(result[0].revision, 4);
    });
    await t.test('summary pagination follows hidden pages and rejects repeated cursors', async () => {
      let calls = 0;
      globalThis.fetch = async () => {
        calls++;
        return Response.json({ accounts: [], nextPageToken: 'loop' });
      };
      await assert.rejects(accounts.listAccountSummaries(), error => error instanceof ApiError && error.message === 'INVALID_ACCOUNT_PAGINATION');
      assert.equal(calls, 2);
    });
    await t.test('rename and main flag carry expectedRevision using corporate bearer', async () => {
      const calls: string[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        calls.push(url.pathname);
        assert.equal(init.method, 'PATCH');
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        const data = JSON.parse(init.body as string);
        assert.equal(data.expectedRevision, calls.length === 1 ? 4 : 5);
        assert.deepEqual(data, calls.length === 1 ? { name: 'Новий рахунок', expectedRevision: 4 } : { mainAccount: true, expectedRevision: 5 });
        return Response.json({ id: 'account /a', revision: data.expectedRevision + 1 });
      };
      await accounts.renameAccount('account /a', 'Новий рахунок', 4);
      await accounts.setMainAccount('account /a', true, 5);
      assert.deepEqual(calls, ['/api/v1/accounts/account%20%2Fa/name', '/api/v1/accounts/account%20%2Fa/main']);
    });
    await t.test('revision conflict reaches the UI instead of changing local data', async () => {
      globalThis.fetch = async () => Response.json({ code: 'REVISION_CONFLICT' }, { status: 409 });
      await assert.rejects(accounts.renameAccount('a', 'Name', 4), error => error instanceof ApiError && error.status === 409);
    });
    await t.test('QR and downloadable text send protected GETs and preserve binary bodies', async () => {
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        assert.equal(init.method, 'GET');
        return url.pathname.endsWith('/qr')
          ? new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'Content-Type': 'image/png' } })
          : new Response('Отримувач: Тестова компанія', { headers: { 'Content-Type': 'text/plain;charset=UTF-8' } });
      };
      assert.deepEqual(new Uint8Array(await (await accounts.getAccountRequisitesQr('a')).arrayBuffer()), new Uint8Array([137, 80, 78, 71]));
      assert.equal(await (await accounts.getAccountRequisitesText('a')).text(), 'Отримувач: Тестова компанія');
    });
    await t.test('multipart attachments are not JSON encoded and browser supplies boundary', async () => {
      const form = new FormData();
      form.append('file', new Blob(['document'], { type: 'text/plain' }), 'test.txt');
      globalThis.fetch = async (_input, init: RequestInit = {}) => {
        assert.equal(init.body, form);
        assert.equal(new Headers(init.headers).has('Content-Type'), false);
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        return Response.json({ id: 'attachment-a' });
      };
      await api.post('/api/client/v1/tickets/a/messages/b/attachments', form);
    });
    await t.test('posted operations and summary use account-scoped paths and exact minor-unit totals', async () => {
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        assert.equal(url.searchParams.get('direction'), 'INCOMING');
        if (url.pathname.endsWith('/summary')) {
          assert.equal(url.searchParams.has('page'), false);
          return Response.json({ accountId: 'a', currency: 'UAH', incomingMinor: '900719925474099301', outgoingMinor: '0', totalMinor: '900719925474099301', netMinor: '900719925474099301' });
        }
        assert.equal(url.pathname, '/api/v1/payments/accounts/a/operations');
        assert.equal(url.searchParams.get('page'), '2');
        assert.equal(url.searchParams.get('size'), '20');
        return Response.json({ accountId: 'a', currency: 'UAH', page: 2, size: 20, hasNext: true,
          operations: [{ id: 'movement-a', accountId: 'a', currency: 'UAH', direction: 'INCOMING', amountMinor: 12345, occurredAt: '2026-10-12T09:00:00Z' }] });
      };
      assert.equal((await listAccountOperations('a', { direction: 'INCOMING', page: 2 })).hasNext, true);
      const summary = await getAccountOperationSummary('a', { direction: 'INCOMING', page: 2 });
      assert.equal(formatOperationMinor(summary.totalMinor, 'UAH', 'en'), '9,007,199,254,740,993.01 UAH');
      assert.equal(formatOperationMinor('-12345', 'KWD', 'en'), '−12.345 KWD');
      assert.equal(formatOperationMinor('12345', 'JPY', 'en'), '12,345 JPY');
    });
    await t.test('foreign or unsafe account operation projections are refused', async () => {
      globalThis.fetch = async () => Response.json({ accountId: 'other', currency: 'UAH', operations: [], page: 0, hasNext: false });
      await assert.rejects(listAccountOperations('a'), error => error instanceof ApiError && error.status === 502);
      globalThis.fetch = async () => Response.json({ accountId: 'a', currency: 'UAH', incomingMinor: 12345 });
      await assert.rejects(getAccountOperationSummary('a'), error => error instanceof ApiError && error.status === 502);
      assert.throws(() => formatOperationMinor(Number.MAX_SAFE_INTEGER + 1, 'UAH', 'en'), /UNSAFE_OPERATION_AMOUNT/);
    });
  } finally { globalThis.fetch = originalFetch; clearTokens(); }
});
