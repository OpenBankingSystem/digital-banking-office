import assert from 'node:assert/strict';
import test from 'node:test';
import * as auth from '../src/api/auth';
import { api, ApiError, refreshBaseSession, refreshSession, setUnauthorizedHandler } from '../src/api/client';
import { clearTokens, loadTokens, saveTokens, TokenPair } from '../src/api/tokens';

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
  headers: Headers;
  body: unknown;
}

const browserStorage = new MemoryStorage();
const storedEntries = () => Array.from({ length: browserStorage.length }, (_, index) => {
  const key = browserStorage.key(index)!;
  return [key, browserStorage.getItem(key)];
});
const delay = (ms: number) => new Promise(done => setTimeout(done, ms));
async function until(condition: () => boolean) {
  for (let attempt = 0; attempt < 100 && !condition(); attempt++) await delay(5);
  assert.ok(condition(), 'Expected cross-tab message did not arrive');
}
Object.defineProperty(globalThis, 'sessionStorage', { value: browserStorage, configurable: true });
const originalFetch = globalThis.fetch;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function jwt(label: string, audience = 'obs-client-profiles', lifetime = 3600) {
  const payload = Buffer.from(JSON.stringify({
    sub: 'race-test-user', aud: audience, exp: Math.floor(Date.now() / 1000) + lifetime, label,
  })).toString('base64url');
  return `header.${payload}.signature`;
}

function tokens(accessToken: string): TokenPair {
  return { accessToken, tokenType: 'Bearer', expiresIn: 3600 };
}

function establishCorporateSession(label: string, profileReference = 'company-a', lifetime = 3600) {
  const base = jwt(`${label}-base`, 'obs-client-profiles', lifetime);
  const corporate = jwt(`${label}-corporate`, 'obs-corporate-api', lifetime);
  saveTokens({ ...tokens(corporate), baseAccessToken: base, profileReference });
  return { base, corporate };
}

function transport(handler: (call: Call) => Response | Promise<Response>, csrf?: () => Promise<Response>) {
  const calls: Call[] = [];
  globalThis.fetch = async (input, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://localhost:3000');
    const call: Call = {
      path: url.pathname, headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    assert.equal(init.credentials, 'include');
    if (call.path === '/api/auth/csrf') {
      return csrf ? csrf() : Response.json({ headerName: 'X-OBS-CSRF', token: 'race-test-csrf' });
    }
    if (call.path.startsWith('/api/auth/') && init.method === 'POST') {
      assert.equal(call.headers.get('X-OBS-CSRF'), 'race-test-csrf');
    }
    return handler(call);
  };
  return calls;
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

test('OBS session lifecycle races', { concurrency: false, timeout: 10000 }, async t => {
  try {
    await t.test('delayed logout keeps its old bearer and preserves a newer session', async () => {
      clearTokens();
      const old = establishCorporateSession('old-logout');
      const csrfStarted = deferred<void>();
      const csrfResponse = deferred<Response>();
      const logoutStarted = deferred<void>();
      const logoutResponse = deferred<Response>();
      transport(call => {
        assert.equal(call.path, '/api/auth/logout');
        assert.equal(call.headers.get('Authorization'), `Bearer ${old.base}`,
          'Logout must use the captured base bearer even after the CSRF wait');
        logoutStarted.resolve();
        return logoutResponse.promise;
      }, () => {
        csrfStarted.resolve();
        return csrfResponse.promise;
      });

      const logout = auth.logout();
      await csrfStarted.promise;
      clearTokens();
      const replacement = jwt('replacement-after-csrf');
      saveTokens(tokens(replacement));
      csrfResponse.resolve(Response.json({ headerName: 'X-OBS-CSRF', token: 'race-test-csrf' }));
      await logoutStarted.promise;
      assert.equal(loadTokens()?.accessToken, replacement);

      clearTokens();
      const latest = jwt('replacement-after-logout-request');
      saveTokens(tokens(latest));
      logoutResponse.resolve(new Response(null, { status: 204 }));
      await logout;
      assert.equal(loadTokens()?.accessToken, latest, 'A late logout must not erase a newer login');
      assert.deepEqual(storedEntries(), [], 'Bearers live only in tab memory');
    });

    await t.test('logout renews an expired bearer so Auth can revoke the cookie session', async () => {
      clearTokens();
      establishCorporateSession('idle', 'company-a', -60);
      const renewed = jwt('renewed-for-logout');
      const calls = transport(call => {
        if (call.path === '/api/auth/refresh') return Response.json(tokens(renewed));
        assert.equal(call.path, '/api/auth/logout');
        assert.equal(call.headers.get('Authorization'), `Bearer ${renewed}`);
        return new Response(null, { status: 204 });
      });

      await auth.logout();

      assert.deepEqual(calls.filter(call => call.path !== '/api/auth/csrf').map(call => call.path),
        ['/api/auth/refresh', '/api/auth/logout'], 'Logout needs only the base context, not a company');
      assert.equal(loadTokens(), null);
      assert.deepEqual(storedEntries(), []);
    });

    await t.test('logout retries once when Auth rejects a bearer that looked valid locally', async () => {
      clearTokens();
      const stale = establishCorporateSession('server-expired');
      const renewed = jwt('renewed-after-401');
      const calls = transport(call => {
        if (call.path === '/api/auth/refresh') return Response.json(tokens(renewed));
        assert.equal(call.path, '/api/auth/logout');
        return call.headers.get('Authorization') === `Bearer ${stale.base}`
          ? Response.json({ code: 'AUTHENTICATION_REJECTED' }, { status: 401 })
          : new Response(null, { status: 204 });
      });

      await auth.logout();

      const logouts = calls.filter(call => call.path === '/api/auth/logout');
      assert.deepEqual(logouts.map(call => call.headers.get('Authorization')), [`Bearer ${stale.base}`, `Bearer ${renewed}`]);
      assert.equal(calls.filter(call => call.path === '/api/auth/refresh').length, 1);
      assert.equal(loadTokens(), null);
    });

    await t.test('logout ends locally when the refresh cookie names no live session', async () => {
      clearTokens();
      establishCorporateSession('already-gone', 'company-a', -60);
      const calls = transport(call => {
        assert.equal(call.path, '/api/auth/refresh');
        return Response.json({ code: 'AUTHENTICATION_REJECTED' }, { status: 401 });
      });

      await auth.logout();

      assert.equal(calls.some(call => call.path === '/api/auth/logout'), false);
      assert.equal(loadTokens(), null);
    });

    await t.test('a rejected late logout never refreshes the cookie of a newer login', async () => {
      clearTokens();
      const old = establishCorporateSession('old-rejected-logout');
      const logoutStarted = deferred<void>();
      const logoutResponse = deferred<Response>();
      const calls = transport(call => {
        assert.equal(call.path, '/api/auth/logout');
        assert.equal(call.headers.get('Authorization'), `Bearer ${old.base}`);
        logoutStarted.resolve();
        return logoutResponse.promise;
      });

      const logout = auth.logout();
      await logoutStarted.promise;
      clearTokens();
      const replacement = jwt('login-during-logout');
      saveTokens(tokens(replacement));
      const rejected = assert.rejects(logout, error => error instanceof Error && (error as { status?: number }).status === 401);
      logoutResponse.resolve(Response.json({ code: 'AUTHENTICATION_REJECTED' }, { status: 401 }));
      await rejected;

      assert.equal(calls.some(call => call.path === '/api/auth/refresh'), false);
      assert.equal(loadTokens()?.accessToken, replacement);
    });

    await t.test('a late 401 from the old session cannot expire a verified new login', async () => {
      clearTokens();
      const old = establishCorporateSession('old-401');
      const requestStarted = deferred<void>();
      const oldResponse = deferred<Response>();
      const replacement = jwt('verified-new-session');
      let unauthorized = 0;
      setUnauthorizedHandler(() => { unauthorized++; });
      const calls = transport(call => {
        if (call.path === '/api/web/v1/corporate/current') {
          assert.equal(call.headers.get('Authorization'), `Bearer ${old.corporate}`);
          requestStarted.resolve();
          return oldResponse.promise;
        }
        assert.equal(call.path, '/api/auth/mfa/verify');
        return Response.json(tokens(replacement));
      });

      const request = api.get('/api/web/v1/corporate/current');
      await requestStarted.promise;
      clearTokens();
      await auth.verifyMfa('new-attempt', '654321');
      const rejected = assert.rejects(request, isAbort);
      oldResponse.resolve(Response.json({ code: 'AUTHENTICATION_REQUIRED' }, { status: 401 }));
      await rejected;

      assert.equal(loadTokens()?.accessToken, replacement);
      assert.equal(loadTokens()?.baseAccessToken, replacement);
      assert.equal(unauthorized, 0);
      assert.equal(calls.some(call => call.path === '/api/auth/refresh'), false,
        'An old session response must not refresh the new session');
    });

    await t.test('refresh restores the latest company with its new base bearer', async st => {
      for (const switchDuringReselection of [false, true]) {
        await st.test(switchDuringReselection ? 'switch during company restoration' : 'switch during cookie refresh', async () => {
          clearTokens();
          const old = establishCorporateSession('before-refresh');
          const newBase = jwt('refreshed-base');
          const switchedCorporate = jwt('switched-b', 'obs-corporate-api');
          const restoredCorporate = jwt('refreshed-b', 'obs-corporate-api');
          const refreshStarted = deferred<void>();
          const refreshResponse = deferred<Response>();
          const restoreAStarted = deferred<void>();
          const restoreAResponse = deferred<Response>();
          const calls = transport(call => {
            if (call.path === '/api/auth/refresh') {
              refreshStarted.resolve();
              return refreshResponse.promise;
            }
            assert.equal(call.path, '/api/auth/profiles/select');
            const reference = (call.body as { profileReference: string }).profileReference;
            const bearer = call.headers.get('Authorization');
            if (bearer === `Bearer ${old.base}`) {
              assert.equal(reference, 'company-b');
              return Response.json({ accessToken: switchedCorporate, tokenType: 'Bearer' });
            }
            assert.equal(bearer, `Bearer ${newBase}`);
            if (reference === 'company-a') {
              assert.equal(switchDuringReselection, true, 'Cookie refresh must read the latest selected company');
              restoreAStarted.resolve();
              return restoreAResponse.promise;
            }
            assert.equal(reference, 'company-b');
            return Response.json({ accessToken: restoredCorporate, tokenType: 'Bearer' });
          });

          const refresh = refreshSession();
          await refreshStarted.promise;
          if (switchDuringReselection) {
            refreshResponse.resolve(Response.json(tokens(newBase)));
            await restoreAStarted.promise;
          }
          await auth.profileSwitch('company-b');
          assert.equal(auth.currentProfile(), 'company-b');
          assert.equal(loadTokens()?.accessToken, switchedCorporate);
          if (switchDuringReselection) {
            restoreAResponse.resolve(Response.json({
              accessToken: jwt('obsolete-restored-a', 'obs-corporate-api'), tokenType: 'Bearer',
            }));
          } else {
            refreshResponse.resolve(Response.json(tokens(newBase)));
          }
          await refresh;

          assert.equal(loadTokens()?.profileReference, 'company-b');
          assert.equal(loadTokens()?.baseAccessToken, newBase);
          assert.equal(loadTokens()?.accessToken, restoredCorporate);
          assert.equal(calls.filter(call => call.path === '/api/auth/refresh').length, 1);
          const finalSelection = calls.filter(call => call.path === '/api/auth/profiles/select').at(-1)!;
          assert.deepEqual(finalSelection.body, { profileReference: 'company-b' });
          assert.equal(finalSelection.headers.get('Authorization'), `Bearer ${newBase}`);
        });
      }
    });

    await t.test('a refresh completing after local sign-out cannot recreate the session', async () => {
      clearTokens();
      establishCorporateSession('before-clear');
      const refreshStarted = deferred<void>();
      const refreshResponse = deferred<Response>();
      let unauthorized = 0;
      setUnauthorizedHandler(() => { unauthorized++; });
      const calls = transport(call => {
        assert.equal(call.path, '/api/auth/refresh');
        refreshStarted.resolve();
        return refreshResponse.promise;
      });

      const refresh = refreshSession();
      await refreshStarted.promise;
      clearTokens();
      const rejected = assert.rejects(refresh, isAbort);
      refreshResponse.resolve(Response.json(tokens(jwt('late-refreshed-base'))));
      await rejected;

      assert.equal(loadTokens(), null);
      assert.deepEqual(storedEntries(), []);
      assert.equal(unauthorized, 0);
      assert.equal(calls.some(call => call.path === '/api/auth/profiles/select'), false);
    });

    await t.test('a throttled refresh lets a still-valid bearer finish the request', async () => {
      clearTokens();
      const current = establishCorporateSession('throttled', 'company-a', 10);
      let unauthorized = 0;
      setUnauthorizedHandler(() => { unauthorized++; });
      transport(call => {
        if (call.path === '/api/auth/refresh') return Response.json({ code: 'RATE_LIMITED' }, { status: 429 });
        assert.equal(call.path, '/api/web/v1/corporate/current');
        assert.equal(call.headers.get('Authorization'), `Bearer ${current.corporate}`);
        return Response.json({ summary: {} });
      });

      await api.get('/api/web/v1/corporate/current');

      assert.equal(loadTokens()?.accessToken, current.corporate);
      assert.equal(unauthorized, 0);
    });

    await t.test('an expired bearer with Auth unreachable reports the outage without signing out', async () => {
      clearTokens();
      const current = establishCorporateSession('unreachable', 'company-a', -60);
      let unauthorized = 0;
      setUnauthorizedHandler(() => { unauthorized++; });
      const calls = transport(call => {
        assert.equal(call.path, '/api/auth/refresh');
        throw new TypeError('fetch failed');
      });

      await assert.rejects(api.get('/api/web/v1/corporate/current'), /fetch failed/);

      assert.equal(loadTokens()?.accessToken, current.corporate, 'The cookie session may still be valid');
      assert.equal(unauthorized, 0);
      assert.equal(calls.some(call => call.path === '/api/web/v1/corporate/current'), false);
    });

    await t.test('a refused refresh cookie ends the session', async () => {
      clearTokens();
      establishCorporateSession('refused', 'company-a', -60);
      let unauthorized = 0;
      setUnauthorizedHandler(() => { unauthorized++; });
      transport(call => {
        assert.equal(call.path, '/api/auth/refresh');
        return Response.json({ code: 'AUTHENTICATION_REJECTED' }, { status: 401 });
      });

      await assert.rejects(api.get('/api/web/v1/corporate/current'), error => error instanceof ApiError && error.status === 401);

      assert.equal(loadTokens(), null);
      assert.deepEqual(storedEntries(), []);
      assert.equal(unauthorized, 1);
    });

    await t.test('cookie rotation runs inside the cross-tab refresh lock', async () => {
      clearTokens();
      const requested: string[] = [];
      let holding = false;
      const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { locks: { request: async (name: string, options: LockOptions, task: () => Promise<unknown>) => {
          requested.push(name);
          assert.ok(options.signal, 'Waiting for another tab must be bounded');
          holding = true;
          try { return await task(); } finally { holding = false; }
        } } },
      });
      try {
        const renewed = jwt('rotated-under-lock');
        transport(call => {
          assert.equal(call.path, '/api/auth/refresh');
          assert.equal(holding, true, 'Another tab must not present the same secret concurrently');
          return Response.json(tokens(renewed));
        });
        assert.equal((await refreshBaseSession()).accessToken, renewed);
        assert.deepEqual(requested, ['obs.auth.refresh']);
      } finally {
        if (original) Object.defineProperty(globalThis, 'navigator', original);
        else delete (globalThis as { navigator?: unknown }).navigator;
      }
    });

    await t.test('sign-in and sign-out reach the other tabs', async () => {
      clearTokens();
      const otherTab = new BroadcastChannel('obs.auth');
      const received: unknown[] = [];
      otherTab.onmessage = event => { received.push(event.data); };
      try {
        transport(call => {
          if (call.path === '/api/auth/mfa/verify') return Response.json(tokens(jwt('announced-session')));
          assert.equal(call.path, '/api/auth/logout');
          return new Response(null, { status: 204 });
        });
        await auth.verifyMfa('broadcast-attempt', '123456');
        await auth.logout();
        await until(() => received.length === 2);
        assert.deepEqual(received, ['signed-in', 'signed-out']);
      } finally { otherTab.close(); }
    });

    await t.test('a sign-in elsewhere replaces this tab\'s bearer; its own announcements do not', async () => {
      clearTokens();
      let restores = 0;
      auth.setSessionChangedHandler(() => { restores++; });
      const otherTab = new BroadcastChannel('obs.auth');
      try {
        transport(call => {
          assert.equal(call.path, '/api/auth/mfa/verify');
          return Response.json(tokens(jwt('own-sign-in')));
        });
        await auth.verifyMfa('own-attempt', '123456');
        await delay(30);
        assert.equal(restores, 0, 'A tab must not react to its own sign-in');
        assert.ok(loadTokens());

        otherTab.postMessage('signed-in');
        await until(() => restores === 1);
        assert.equal(loadTokens(), null, 'The other tab now owns the cookie session');

        otherTab.postMessage('signed-out');
        await delay(30);
        assert.equal(restores, 1, 'A sign-out elsewhere leaves a tab without a session untouched');
      } finally {
        otherTab.close();
        auth.setSessionChangedHandler(null);
      }
    });
  } finally {
    globalThis.fetch = originalFetch;
    setUnauthorizedHandler(null);
    clearTokens();
  }
});
