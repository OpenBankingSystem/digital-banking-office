import assert from 'node:assert/strict';
import test from 'node:test';
import * as accounts from '../src/api/accounts';
import * as corporate from '../src/api/corpClients';
import * as profile from '../src/api/profile';
import { minorUnitsToAmount, toBankAccount } from '../src/api/mappers';
import { ApiError } from '../src/api/client';
import { clearTokens, saveTokens } from '../src/api/tokens';

const originalFetch = globalThis.fetch;
const jwt = (audience: string) => `header.${Buffer.from(JSON.stringify({
  aud: audience, exp: Math.floor(Date.now() / 1000) + 300,
})).toString('base64url')}.signature`;
const baseToken = jwt('obs-client-profiles');
const corporateToken = jwt('obs-corporate-api');

function account(id = 'account-a', currencyCode = 'UAH'): accounts.AccountResponse {
  return {
    id, revision: 3, createdAt: '2026-10-10T10:00:00Z', updatedAt: '2026-10-10T11:00:00Z',
    data: {
      clientId: 'canonical-client-a', providerCode: 'BANK', bankAccountId: id,
      companyName: 'Компанія А', accountName: 'Поточний рахунок', bankClientId: 'provider-client-a',
      accountNumber: 'UA213223130000026007233566001', balanceAccountCode: null,
      currencyCode, currencyNumericCode: 980, status: 'ACTIVE', accountTypeName: 'Поточний',
      bankAccountType: 'CURRENT', branchName: null, balance: -12345, blockedAmount: 345,
      overdraftLimit: 100000, balanceBeginDay: 10000, turnoverDebit: 3000, turnoverCredit: 5000,
      openedDate: null, dateLastMove: null, dateFirstMove: null,
      lastSyncedAt: '2026-10-10T11:00:00Z', mainAccount: true, closedDate: null,
    },
  };
}
const company: corporate.CurrentCorporateResponse = {
  summary: { kind: 'LEGAL_ENTITY', legalName: 'ТОВ Компанія А', shortName: 'Компанія А', state: 'ACTIVE', resident: true,
    description: null, logo: { mediaType: 'image/png', size: 8, digest: 'company-a-logo-digest' } },
  contacts: { email: 'company@example.test', phone: '+380000000000', website: null, legalAddress: {
    countryCode: 'UA', region: null, city: 'Київ', fullAddress: 'Київ', postalCode: null, street: null, building: null,
  }, postalAddress: null },
  registration: { identifier: { countryCode: 'UA', scheme: 'EDRPOU', value: '12345678' },
    registration: { number: '1', date: '2020-01-01', place: 'Київ' }, taxation: null },
  economicActivities: { primaryActivity: { code: '62.01', name: 'Програмування' }, additionalActivities: [] },
};
const user: profile.UserProfileResponse = {
  firstName: 'Тест', lastName: 'Користувач', middleName: '', firstNameLatin: 'Test',
  lastNameLatin: 'Korystuvach', middleNameLatin: '', email: 'user@example.test',
  phoneNum: '+380000000001', photoAvailable: false, version: 1,
};

test('OBS corporate data adapters', { concurrency: false }, async t => {
  try {
    saveTokens({ accessToken: corporateToken, baseAccessToken: baseToken,
      profileReference: 'opaque-profile-a', tokenType: 'Bearer', expiresIn: 300 });

    await t.test('user and company projections use exact endpoints and separate bearer contexts', async () => {
      const paths: string[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        paths.push(url.pathname);
        assert.equal(init.method, 'GET');
        assert.equal(init.credentials, 'include');
        assert.equal(url.search, '', 'Identity is determined by Auth rather than URL parameters');
        const headers = new Headers(init.headers);
        if (url.pathname === '/api/web/v1/users/me') {
          assert.equal(headers.get('Authorization'), `Bearer ${baseToken}`);
          return Response.json(user);
        }
        assert.equal(url.pathname, '/api/web/v1/corporate/current');
        assert.equal(headers.get('Authorization'), `Bearer ${corporateToken}`);
        return Response.json(company);
      };
      assert.deepEqual(await profile.getUserProfile(), user);
      assert.deepEqual(await corporate.getCurrent(), company);
      assert.deepEqual(paths, ['/api/web/v1/users/me', '/api/web/v1/corporate/current']);
    });

    await t.test('company logo uses the corporate bearer and propagates cancellation', async () => {
      const controller = new AbortController();
      const content = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        assert.equal(url.pathname, '/api/web/v1/corporate/current/logo');
        assert.equal(url.search, '');
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${corporateToken}`);
        assert.equal(init.credentials, 'include');
        assert.equal(init.signal, controller.signal);
        return new Response(content, { headers: { 'Content-Type': 'image/png' } });
      };
      const logo = await corporate.getCurrentLogo(controller.signal);
      assert.equal(logo.type, 'image/png');
      assert.deepEqual(new Uint8Array(await logo.arrayBuffer()), content);
    });

    await t.test('missing or invalid company logos do not become image URLs', async () => {
      globalThis.fetch = async () => Response.json({ code: 'NOT_FOUND' }, { status: 404 });
      await assert.rejects(corporate.getCurrentLogo(), error => error instanceof ApiError && error.status === 404);
      for (const response of [
        Response.json({ error: 'unexpected response' }),
        new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }),
        new Response(new Uint8Array(), { headers: { 'Content-Type': 'image/png' } }),
        new Response(new Uint8Array(512 * 1024 + 1), { headers: { 'Content-Type': 'image/png' } }),
      ]) {
        globalThis.fetch = async () => response;
        await assert.rejects(corporate.getCurrentLogo(), error =>
          error instanceof ApiError && error.message === 'INVALID_CORPORATE_LOGO_RESPONSE');
      }
    });

    await t.test('account pagination follows hidden empty batches and deduplicates account snapshots', async () => {
      const pageTokens: (string | null)[] = [];
      const first = account();
      const latest = { ...first, revision: 4 };
      const other = account('account-b', 'EUR');
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        assert.equal(url.pathname, '/api/v1/accounts');
        assert.equal(url.searchParams.get('pageSize'), '100');
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${corporateToken}`);
        const cursor = url.searchParams.get('pageToken');
        pageTokens.push(cursor);
        if (!cursor) return Response.json({ accounts: [], nextPageToken: 'page-b' });
        if (cursor === 'page-b') return Response.json({ accounts: [first], nextPageToken: 'page-c' });
        assert.equal(cursor, 'page-c');
        return Response.json({ accounts: [latest, other], nextPageToken: '' });
      };
      assert.deepEqual(await accounts.listAccounts(), [latest, other]);
      assert.deepEqual(pageTokens, [null, 'page-b', 'page-c']);
    });

    await t.test('repeating cursors fail rather than silently returning partial accounts', async () => {
      let requests = 0;
      globalThis.fetch = async () => {
        requests++;
        return Response.json({ accounts: [account()], nextPageToken: 'same-page' });
      };
      await assert.rejects(accounts.listAccounts(), error =>
        error instanceof ApiError && error.message === 'INVALID_ACCOUNT_PAGINATION');
      assert.equal(requests, 2);
    });

    await t.test('an empty final page is an empty result, while a missing service is an error', async () => {
      globalThis.fetch = async () => Response.json({ accounts: [], nextPageToken: null });
      assert.deepEqual(await accounts.listAccounts(), []);
      globalThis.fetch = async () => Response.json({ code: 'SERVICE_NOT_FOUND' }, { status: 404 });
      await assert.rejects(accounts.listAccounts(), error => error instanceof ApiError && error.status === 404);
      globalThis.fetch = async () => Response.json({ code: 'ACCESS_SERVICE_UNAVAILABLE' }, { status: 503 });
      await assert.rejects(accounts.listAccounts(), error => error instanceof ApiError && error.status === 503);
    });

    await t.test('malformed projections fail without a fabricated profile or account list', async () => {
      globalThis.fetch = async () => Response.json({ content: [] });
      await assert.rejects(accounts.listAccounts(), error =>
        error instanceof ApiError && error.message === 'INVALID_ACCOUNT_RESPONSE');
      globalThis.fetch = async () => Response.json({ summary: company.summary });
      await assert.rejects(corporate.getCurrent(), error =>
        error instanceof ApiError && error.message === 'INVALID_CORPORATE_RESPONSE');
    });

    await t.test('canceled corporate loads propagate their AbortSignal and discard paginated results', async () => {
      const controller = new AbortController();
      let requests = 0;
      globalThis.fetch = async (_input, init: RequestInit = {}) => {
        assert.equal(init.signal, controller.signal);
        if (init.signal?.aborted) throw new DOMException('Canceled', 'AbortError');
        requests++;
        controller.abort();
        return Response.json({ accounts: [account()], nextPageToken: 'more' });
      };
      await assert.rejects(accounts.listAccounts(controller.signal), error =>
        error instanceof DOMException && error.name === 'AbortError');
      assert.equal(requests, 1, 'A canceled page must not fetch further account data');
    });

    await t.test('monetary signed minor units respect two, zero and three currency digits', () => {
      assert.equal(minorUnitsToAmount(12345, 'UAH'), 123.45);
      assert.equal(minorUnitsToAmount(-12345, 'UAH'), -123.45);
      assert.equal(minorUnitsToAmount(12345, 'JPY'), 12345);
      assert.equal(minorUnitsToAmount(12345, 'KWD'), 12.345);
      const mapped = toBankAccount(account());
      assert.equal(mapped.balance, -123.45, 'Balance must remain the supplied balance, not a derived available amount');
      assert.equal(mapped.blockedAmount, 3.45);
      assert.equal(mapped.activeLimit, 1000);
      assert.equal(mapped.turnoverDebit, 30);
      assert.equal(mapped.turnoverCredit, 50);
      assert.equal(mapped.balanceBeginDay, 100);
      assert.equal(mapped.lastSyncedAt, account().data.lastSyncedAt);
      assert.equal(toBankAccount(account('czk-account', 'CZK')).currency, 'CZK', 'Other ISO currencies must not be relabeled UAH');
    });

    await t.test('unsafe Java long amounts are refused rather than rounded into a displayed balance', () => {
      assert.throws(() => minorUnitsToAmount(Number.MAX_SAFE_INTEGER + 1, 'UAH'), /UNSAFE_ACCOUNT_AMOUNT/);
      assert.throws(() => minorUnitsToAmount(12.3, 'UAH'), /UNSAFE_ACCOUNT_AMOUNT/);
      const unsafe = account();
      unsafe.data.balance = Number.MAX_SAFE_INTEGER + 1;
      assert.throws(() => toBankAccount(unsafe), /UNSAFE_ACCOUNT_AMOUNT/);
    });

    await t.test('account renaming requires a revision before making a mutation', async () => {
      let calls = 0;
      globalThis.fetch = async () => { calls++; throw new Error('Unexpected mutation'); };
      await assert.rejects(accounts.renameAccount('account-a', 'New name'), error =>
        error instanceof ApiError && error.status === 400 && error.message === 'ACCOUNT_REVISION_REQUIRED');
      assert.equal(calls, 0);
    });
  } finally {
    globalThis.fetch = originalFetch;
    clearTokens();
  }
});
