import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import * as auth from '../src/api/auth';
import { api, ApiError, setUnauthorizedHandler } from '../src/api/client';
import { REQUIRE_API } from '../src/api/config';
import { clearTokens, isAuthenticated, loadTokens } from '../src/api/tokens';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

interface Call {
  path: string;
  query: URLSearchParams;
  method: string;
  headers: Headers;
  body: unknown;
}
type Handler = (call: Call) => Response | Promise<Response>;

const browserStorage = new MemoryStorage();
const storedEntries = () => Array.from({ length: browserStorage.length }, (_, index) => {
  const key = browserStorage.key(index)!;
  return [key, browserStorage.getItem(key)];
});
Object.defineProperty(globalThis, 'sessionStorage', { value: browserStorage, configurable: true });
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true });
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });

const originalFetch = globalThis.fetch;
let csrfValue = 'csrf-initial';
const profileReference = 'opaque-profile-a';
const challenge = {
  attemptReference: 'opaque-attempt', factor: 'TOTP',
  expiresAt: '2099-01-01T00:00:00Z', maskedDestination: '',
};
const profile = {
  profileReference, legalEntityReference: 'opaque-company-a',
  legalEntityName: 'Компанія А', position: 'Бухгалтер',
};

function jwt(label: string, audience: string) {
  const payload = Buffer.from(JSON.stringify({
    sub: 'opaque-user', aud: audience, exp: Math.floor(Date.now() / 1000) + 300, label,
  })).toString('base64url');
  return `header.${payload}.signature`;
}
function tokenResponse(accessToken: string) {
  return { accessToken, tokenType: 'Bearer', expiresIn: 300 };
}
function json(body: unknown, status = 200) { return Response.json(body, { status }); }

function transport(handler: Handler) {
  const calls: Call[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://localhost:3000');
    assert.equal(init.credentials, 'include', `Cookies must accompany ${url.pathname}`);
    const call: Call = {
      path: url.pathname, query: url.searchParams, method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    if (call.path === '/api/auth/csrf') {
      assert.equal(call.method, 'GET');
      return json({ headerName: 'X-OBS-CSRF', token: csrfValue });
    }
    if (call.path.startsWith('/api/auth/') && call.method !== 'GET') {
      assert.ok(call.headers.get('X-OBS-CSRF'), `Missing CSRF header on ${call.path}`);
    }
    return handler(call);
  };
  return calls;
}

async function establishSession(base: string, corporate: string, call: Call) {
  if (call.path === '/api/auth/login') return json(challenge);
  if (call.path === '/api/auth/mfa/verify') return json(tokenResponse(base));
  if (call.path === '/api/auth/profiles/select') {
    assert.equal(call.headers.get('Authorization'), `Bearer ${base}`);
    assert.deepEqual(call.body, { profileReference });
    return json({ accessToken: corporate, tokenType: 'Bearer' });
  }
  throw new Error(`Unexpected request ${call.method} ${call.path}`);
}

test('OBS browser authentication and session transport', { concurrency: false }, async t => {
  try {
    await t.test('password/MFA, profiles, company switching and logout use the OBS contract', async () => {
      clearTokens();
      const base = jwt('base-a', 'obs-client-profiles');
      const corporate = jwt('company-a', 'obs-corporate-api');
      const calls = transport(call => {
        assert.equal(call.headers.get('X-OBS-CSRF') ?? csrfValue, csrfValue);
        if (call.path === '/api/auth/login') {
          assert.equal(call.method, 'POST');
          assert.equal(call.headers.get('Authorization'), null);
          assert.deepEqual(call.body, { identifier: 'test-user', password: 'test-password' });
          return json(challenge);
        }
        if (call.path === '/api/auth/mfa/verify') {
          assert.equal(call.method, 'POST');
          assert.equal(call.headers.get('Authorization'), null);
          const body = call.body as Record<string, unknown>;
          assert.deepEqual(Object.keys(body).sort(), ['attemptReference', 'proof', 'requestId']);
          assert.equal(body.attemptReference, challenge.attemptReference);
          assert.equal(body.proof, '654321');
          assert.match(String(body.requestId), /^[0-9a-f-]{36}$/i);
          return json(tokenResponse(base));
        }
        if (call.path === '/api/auth/profiles') {
          assert.equal(call.headers.get('Authorization'), `Bearer ${base}`);
          assert.equal(call.query.get('pageSize'), '100');
          if (!call.query.has('pageToken')) return json({ profiles: [], nextPageToken: 'second-page' });
          assert.equal(call.query.get('pageToken'), 'second-page');
          return json({ profiles: [profile], nextPageToken: '' });
        }
        if (call.path === '/api/auth/profiles/select') {
          assert.equal(call.headers.get('Authorization'), `Bearer ${base}`);
          assert.deepEqual(call.body, { profileReference });
          return json({ accessToken: corporate, tokenType: 'Bearer' });
        }
        if (call.path === '/api/web/v1/corporate/current') {
          assert.equal(call.headers.get('Authorization'), `Bearer ${corporate}`);
          return json({ summary: { legalName: 'Компанія А' } });
        }
        if (call.path === '/api/web/v1/users/me') {
          assert.equal(call.headers.get('Authorization'), `Bearer ${base}`);
          return json({ firstName: 'Тест', lastName: 'Користувач' });
        }
        if (call.path === '/api/auth/logout') {
          assert.equal(call.method, 'POST');
          assert.equal(call.headers.get('Authorization'), `Bearer ${base}`);
          return new Response(null, { status: 204 });
        }
        throw new Error(`Unexpected request ${call.method} ${call.path}`);
      });

      assert.deepEqual(await auth.login('test-user', 'test-password'), challenge);
      assert.equal(isAuthenticated(), false, 'Password alone must not create an authenticated session');
      await auth.verifyMfa(challenge.attemptReference, '654321');
      assert.equal(loadTokens()?.baseAccessToken, base);
      assert.deepEqual(await auth.profiles(), [profile], 'An empty page must not end profile pagination');
      await auth.profileSwitch(profileReference);
      assert.equal(auth.currentProfile(), profileReference);
      assert.equal(loadTokens()?.accessToken, corporate);
      await api.get('/api/web/v1/corporate/current');
      await api.get('/api/web/v1/users/me');
      await auth.profiles();
      assert.equal(loadTokens()?.baseAccessToken, base);
      assert.equal(loadTokens()?.accessToken, corporate);
      assert.deepEqual(storedEntries(), [['obs.profile', profileReference]],
        'Only the company reference outlives tab memory; bearers stay in memory and refresh in the HttpOnly cookie');
      await auth.logout();
      assert.equal(loadTokens(), null);
      assert.deepEqual(storedEntries(), []);
      assert.equal(calls.filter(call => call.path === '/api/auth/csrf').length, 1);
    });

    await t.test('rejected credentials do not enter a demo session', async () => {
      clearTokens();
      let unauthorized = 0;
      setUnauthorizedHandler(() => { unauthorized++; });
      const calls = transport(call => {
        assert.equal(call.path, '/api/auth/login');
        return json({ code: 'AUTHENTICATION_REJECTED' }, 401);
      });
      await assert.rejects(auth.login('unknown', 'wrong'), error =>
        error instanceof ApiError && error.status === 401 && error.message === 'AUTHENTICATION_REJECTED');
      assert.equal(REQUIRE_API, true);
      assert.equal(isAuthenticated(), false);
      assert.equal(unauthorized, 0, 'Public login rejection must not start refresh or expire another session');
      assert.equal(calls.some(call => call.path === '/api/auth/refresh'), false);
    });

    await t.test('network failure does not manufacture authentication', async () => {
      clearTokens();
      transport(() => { throw new TypeError('fetch failed'); });
      await assert.rejects(auth.login('test-user', 'test-password'), /fetch failed/);
      assert.equal(isAuthenticated(), false);
      assert.deepEqual(storedEntries(), []);
    });

    await t.test('a rejected CSRF token is fetched again before one retry', async () => {
      clearTokens();
      const oldCsrf = csrfValue;
      csrfValue = 'csrf-rotated';
      let attempts = 0;
      const calls = transport(call => {
        assert.equal(call.path, '/api/auth/login');
        attempts++;
        if (attempts === 1) {
          assert.equal(call.headers.get('X-OBS-CSRF'), oldCsrf);
          return json({ code: 'FORBIDDEN' }, 403);
        }
        assert.equal(call.headers.get('X-OBS-CSRF'), csrfValue);
        return json(challenge);
      });
      assert.deepEqual(await auth.login('test-user', 'test-password'), challenge);
      assert.equal(attempts, 2);
      assert.equal(calls.filter(call => call.path === '/api/auth/csrf').length, 1);
      assert.equal(isAuthenticated(), false);
    });

    await t.test('a fresh tab restores its session through the HttpOnly cookie', async () => {
      clearTokens();
      const restoredBase = jwt('restored-base', 'obs-client-profiles');
      const calls = transport(call => {
        assert.equal(call.path, '/api/auth/refresh');
        assert.equal(call.method, 'POST');
        assert.equal(call.headers.get('Authorization'), null);
        assert.equal(call.headers.get('X-OBS-CSRF'), csrfValue);
        assert.deepEqual(call.body, {});
        return json(tokenResponse(restoredBase));
      });
      assert.equal(await auth.restoreSession(), true);
      assert.equal(loadTokens()?.accessToken, restoredBase);
      assert.equal(loadTokens()?.baseAccessToken, restoredBase);
      assert.equal(auth.currentProfile(), null);
      assert.equal(calls.filter(call => call.path === '/api/auth/refresh').length, 1);
    });

    await t.test('an absent or expired refresh cookie keeps the fresh tab signed out', async () => {
      clearTokens();
      transport(call => {
        assert.equal(call.path, '/api/auth/refresh');
        return json({ code: 'AUTHENTICATION_REJECTED' }, 401);
      });
      assert.equal(await auth.restoreSession(), false);
      assert.equal(loadTokens(), null);
      assert.deepEqual(storedEntries(), []);
    });

    await t.test('a reload restores bearers from the cookie and reopens the stored company', async () => {
      clearTokens();
      // A tab left over from a build that persisted bearers; that copy must never be trusted.
      browserStorage.setItem('obs.session', JSON.stringify(tokenResponse(jwt('legacy-copy', 'obs-corporate-api'))));
      browserStorage.setItem('obs.profile', profileReference);
      const base = jwt('restored-base', 'obs-client-profiles');
      const corporate = jwt('restored-company', 'obs-corporate-api');
      transport(call => {
        if (call.path === '/api/auth/refresh') return json(tokenResponse(base));
        assert.equal(call.path, '/api/auth/profiles/select');
        assert.equal(call.headers.get('Authorization'), `Bearer ${base}`);
        assert.deepEqual(call.body, { profileReference });
        return json({ accessToken: corporate, tokenType: 'Bearer' });
      });

      assert.equal(isAuthenticated(), false);
      assert.equal(await auth.restoreSession(), true);
      assert.equal(loadTokens()?.accessToken, corporate);
      assert.equal(auth.currentProfile(), profileReference);
      assert.deepEqual(storedEntries(), [['obs.profile', profileReference]]);
    });

    await t.test('restore keeps the cookie session when Auth is unavailable', async () => {
      clearTokens();
      browserStorage.setItem('obs.profile', profileReference);
      transport(call => {
        assert.equal(call.path, '/api/auth/refresh');
        return json({ code: 'AUTHENTICATION_UNAVAILABLE' }, 503);
      });
      await assert.rejects(auth.restoreSession(), error => error instanceof ApiError && error.status === 503);
      assert.equal(auth.currentProfile(), profileReference, 'The company reopens once Auth answers again');
    });

    await t.test('concurrent 401s share cookie refresh and restore the selected company', async () => {
      clearTokens();
      const oldBase = jwt('old-base', 'obs-client-profiles');
      const oldCorporate = jwt('old-company', 'obs-corporate-api');
      const newBase = jwt('new-base', 'obs-client-profiles');
      const newCorporate = jwt('new-company', 'obs-corporate-api');
      let refreshing = false;
      let initialRequests = 0;
      let bothStarted!: () => void;
      const ready = new Promise<void>(resolve => { bothStarted = resolve; });
      const calls = transport(async call => {
        if (call.path === '/api/auth/refresh') {
          refreshing = true;
          assert.equal(call.method, 'POST');
          assert.deepEqual(call.body, {}, 'The refresh secret must never appear in JSON');
          assert.equal(call.headers.get('Authorization'), null);
          assert.equal(call.headers.get('X-OBS-CSRF'), csrfValue);
          return json(tokenResponse(newBase));
        }
        if (call.path === '/api/auth/profiles/select' && refreshing) {
          assert.equal(call.headers.get('Authorization'), `Bearer ${newBase}`);
          assert.deepEqual(call.body, { profileReference });
          return json({ accessToken: newCorporate, tokenType: 'Bearer' });
        }
        if (call.path === '/api/web/v1/corporate/current') {
          if (call.headers.get('Authorization') === `Bearer ${oldCorporate}`) {
            if (++initialRequests === 2) bothStarted();
            await ready;
            return json({ code: 'AUTHENTICATION_REQUIRED' }, 401);
          }
          assert.equal(call.headers.get('Authorization'), `Bearer ${newCorporate}`);
          return json({ summary: { legalName: 'Компанія А' } });
        }
        if (call.path === '/api/web/v1/users/me') {
          assert.equal(call.headers.get('Authorization'), `Bearer ${newBase}`);
          return json({ firstName: 'Тест' });
        }
        return establishSession(oldBase, oldCorporate, call);
      });
      await auth.login('test-user', 'test-password');
      await auth.verifyMfa(challenge.attemptReference, '654321');
      await auth.profileSwitch(profileReference);
      const results = await Promise.all([
        api.get('/api/web/v1/corporate/current'), api.get('/api/web/v1/corporate/current'),
      ]);
      assert.deepEqual(results[0], results[1]);
      await api.get('/api/web/v1/users/me');
      assert.equal(calls.filter(call => call.path === '/api/auth/refresh').length, 1);
      assert.equal(calls.filter(call => call.path === '/api/auth/profiles/select').length, 2);
      assert.equal(loadTokens()?.baseAccessToken, newBase);
      assert.equal(loadTokens()?.accessToken, newCorporate);
      assert.equal(auth.currentProfile(), profileReference);
    });

    for (const [status, ends] of [[503, false], [403, true]] as const) {
      await t.test(ends ? 'revoked company access during refresh ends the session'
        : 'an unavailable Auth during refresh keeps the session and reports the outage', async () => {
        clearTokens();
        const base = jwt(`base-before-${status}`, 'obs-client-profiles');
        const corporate = jwt(`company-before-${status}`, 'obs-corporate-api');
        let refreshing = false;
        let unauthorized = 0;
        setUnauthorizedHandler(() => { unauthorized++; });
        transport(call => {
          if (call.path === '/api/auth/refresh') {
            refreshing = true;
            return json(tokenResponse(jwt(`new-base-${status}`, 'obs-client-profiles')));
          }
          if (call.path === '/api/auth/profiles/select' && refreshing) {
            return json({ code: ends ? 'AUTHENTICATION_REJECTED' : 'AUTHENTICATION_UNAVAILABLE' }, status);
          }
          if (call.path === '/api/web/v1/corporate/current') return json({ code: 'AUTHENTICATION_REQUIRED' }, 401);
          return establishSession(base, corporate, call);
        });
        await auth.login('test-user', 'test-password');
        await auth.verifyMfa(challenge.attemptReference, '654321');
        await auth.profileSwitch(profileReference);
        await assert.rejects(api.get('/api/web/v1/corporate/current'),
          error => error instanceof ApiError && error.status === (ends ? 401 : 503));
        if (ends) {
          assert.equal(loadTokens(), null);
          assert.deepEqual(storedEntries(), []);
        } else {
          assert.equal(loadTokens()?.accessToken, corporate, 'A throttled or unreachable Auth must not sign the user out');
          assert.equal(auth.currentProfile(), profileReference);
        }
        assert.equal(unauthorized, ends ? 1 : 0);
      });
    }
  } finally {
    globalThis.fetch = originalFetch;
    setUnauthorizedHandler(null);
    clearTokens();
  }
});
