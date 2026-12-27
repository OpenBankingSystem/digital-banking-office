import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import {
  AccountOpeningError, clearOpeningSessionAttempts, createAccountOpeningClient,
  emptyOpeningQuestionnaire, getOpeningCatalog, openingExternalLink, startOpeningSession,
  type OpeningApplication,
} from '../src/api/accountOpening';

if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
const base = '/api/public/v1/account-opening';
const application: OpeningApplication = {
  id: 'opaque-application', revision: 3, state: 'DRAFT', phone: '+380671234567', edrpou: '12345678',
  documents: [], accounts: [], updatedAt: '2026-10-13T08:00:00Z',
};
type Call = { path: string; method: string; headers: Headers; body: any; signal: AbortSignal };
const originalFetch = globalThis.fetch;
function transport(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, options: RequestInit = {}) => {
    const url = new URL(String(input), 'https://example.test');
    assert.equal(url.search, '', 'Applicant data and bearer must never travel in query parameters');
    assert.equal(options.credentials, 'omit', 'A corporate refresh cookie must not accompany an applicant request');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.referrerPolicy, 'no-referrer');
    const call = {
      path: url.pathname, method: options.method ?? 'GET', headers: new Headers(options.headers),
      body: typeof options.body === 'string' ? JSON.parse(options.body) : undefined,
      signal: options.signal as AbortSignal,
    };
    assert.ok(call.signal, 'All requests have a bounded and cancellable lifetime');
    calls.push(call); return handler(call);
  };
  return calls;
}

test('public account opening transport', { concurrency: false }, async t => {
  try {
    await t.test('catalog and OTP initiation are public; verification rotates the applicant bearer', async () => {
      clearOpeningSessionAttempts();
      const calls = transport(call => {
        if (call.path === `${base}/catalog`) {
          assert.equal(call.method, 'GET'); assert.equal(call.headers.get('Authorization'), null);
          return Response.json({ tariffs: [{ id: 'STANDARD', name: 'Стандартний' }], currencies: ['UAH'], integrationConfigured: true,
            consentVersion: '2026-10', requiredDocumentTypes: ['KYB'], maximumDocumentBytes: 5242880, otpMaximumAttempts: 5, otpLifetimeSeconds: 300 });
        }
        assert.match(call.headers.get('Idempotency-Key')!, /^[0-9a-f-]{36}$/i);
        if (call.path === `${base}/sessions`) {
          assert.equal(call.headers.get('Authorization'), null);
          assert.deepEqual(call.body, { phone: '+380671234567', edrpou: '12345678' });
          return Response.json({ token: 'candidate', expiresAt: '2099-01-01T00:00:00Z', application: { ...application, state: 'OTP_PENDING' } });
        }
        assert.equal(call.path, `${base}/sessions/verify`);
        assert.equal(call.headers.get('Authorization'), 'Bearer candidate');
        assert.deepEqual(call.body, { revision: 3, code: '654321' });
        return Response.json({ token: 'verified-applicant', expiresAt: '2099-01-01T00:00:00Z', application });
      });
      assert.equal((await getOpeningCatalog()).consentVersion, '2026-10');
      const session = await startOpeningSession('+380671234567', '12345678');
      const verified = await createAccountOpeningClient(session.token!).verify(3, '654321');
      assert.equal(verified.token, 'verified-applicant');
      assert.equal(calls.length, 3);
    });
    await t.test('invalid OTP never manufactures a verified bearer', async () => {
      transport(() => Response.json({ token: null, expiresAt: null, application: { ...application, state: 'OTP_PENDING', failureCode: 'INVALID_OTP' } }));
      const result = await createAccountOpeningClient('candidate').verify(3, '000000');
      assert.equal(result.token, null); assert.equal(result.application.state, 'OTP_PENDING');
    });
    await t.test('selection, questionnaires and uploads use revisions and only their own applicant bearer', async () => {
      const clientA = createAccountOpeningClient('applicant-a');
      const clientB = createAccountOpeningClient('applicant-b');
      const calls = transport(call => {
        assert.ok(['Bearer applicant-a', 'Bearer applicant-b'].includes(call.headers.get('Authorization')!));
        assert.equal(call.headers.get('Content-Type'), 'application/json');
        assert.match(call.headers.get('Idempotency-Key')!, /^[0-9a-f-]{36}$/i);
        return Response.json({ ...application, revision: 4 });
      });
      const selection = { tariff: 'STANDARD', currencies: ['UAH', 'USD'], consents: { personalData: true, bankSecrecy: true, terms: true, version: '2026-10' } };
      await clientA.selection(3, selection);
      const questionnaire = emptyOpeningQuestionnaire('+380671234567');
      await clientB.questionnaire(4, questionnaire);
      await clientA.upload(5, 'статут.pdf', 'application/pdf', 'JVBERg==');
      assert.deepEqual(calls.map(call => [call.method, call.path, call.headers.get('Authorization')]), [
        ['PUT', `${base}/application/selection`, 'Bearer applicant-a'],
        ['PUT', `${base}/application/questionnaire`, 'Bearer applicant-b'],
        ['POST', `${base}/application/documents`, 'Bearer applicant-a'],
      ]);
      assert.deepEqual(calls[0].body, { revision: 3, ...selection });
      assert.deepEqual(calls[1].body, { revision: 4, questionnaire });
      assert.deepEqual(calls[2].body, { revision: 5, name: 'статут.pdf', contentType: 'application/pdf', contentBase64: 'JVBERg==' });
    });
    await t.test('lost replies and temporary provider failures reuse the logical mutation key', async () => {
      const client = createAccountOpeningClient('applicant'); let attempts = 0;
      const calls = transport(call => {
        attempts++;
        if (attempts === 1) throw new TypeError('network lost after upstream commit');
        if (attempts === 2) return Response.json({ code: 'PROVIDER_UNAVAILABLE' }, { status: 503 });
        return Response.json({ ...application, revision: 4, state: 'SIGNING_PENDING' });
      });
      await assert.rejects(client.signing(3), TypeError);
      await assert.rejects(client.signing(3), cause => cause instanceof AccountOpeningError && cause.status === 503);
      await client.signing(3);
      assert.equal(new Set(calls.slice(0, 3).map(call => call.headers.get('Idempotency-Key'))).size, 1);
      await client.signing(4);
      assert.notEqual(calls[3].headers.get('Idempotency-Key'), calls[2].headers.get('Idempotency-Key'), 'A confirmed next revision is a new logical mutation');
    });
    await t.test('OTP initiation also recovers a lost reply without sending another SMS', async () => {
      clearOpeningSessionAttempts(); let attempts = 0;
      const calls = transport(() => {
        if (++attempts === 1) throw new TypeError('network lost');
        return Response.json({ token: 'candidate', expiresAt: '2099-01-01T00:00:00Z', application });
      });
      await assert.rejects(startOpeningSession('+380671234567', '12345678'));
      await startOpeningSession('+380671234567', '12345678');
      assert.equal(calls[0].headers.get('Idempotency-Key'), calls[1].headers.get('Idempotency-Key'));
      await startOpeningSession('+380671234567', '12345678');
      assert.notEqual(calls[1].headers.get('Idempotency-Key'), calls[2].headers.get('Idempotency-Key'), 'An explicit resend after confirmed delivery is a new request');
    });
    await t.test('applicant document removal uses DELETE, current revision and stable retry identity', async () => {
      const client = createAccountOpeningClient('applicant'); let attempts = 0;
      const calls = transport(call => {
        assert.equal(call.method, 'DELETE');
        assert.equal(call.path, `${base}/application/documents/document%20%2F%20id`);
        assert.equal(call.headers.get('Authorization'), 'Bearer applicant');
        assert.deepEqual(call.body, { revision: 3 });
        assert.match(call.headers.get('Idempotency-Key')!, /^[0-9a-f-]{36}$/i);
        if (++attempts === 1) throw new TypeError('network lost after removal');
        return Response.json({ ...application, revision: 4 });
      });
      await assert.rejects(client.removeDocument(3, 'document / id'), TypeError);
      assert.equal((await client.removeDocument(3, 'document / id')).revision, 4);
      assert.equal(calls[0].headers.get('Idempotency-Key'), calls[1].headers.get('Idempotency-Key'));
    });
    await t.test('stale revisions are reported without replay or corporate auth refresh', async () => {
      const calls = transport(() => Response.json({ code: 'REVISION_CONFLICT', message: 'stale' }, { status: 409 }));
      await assert.rejects(createAccountOpeningClient('applicant').submit(2), cause => cause instanceof AccountOpeningError && cause.status === 409 && cause.code === 'REVISION_CONFLICT');
      assert.equal(calls.length, 1); assert.equal(calls[0].path, `${base}/application/submit`);
    });
    await t.test('document download returns authenticated bytes and propagates cancellation', async () => {
      const controller = new AbortController();
      const calls = transport(call => {
        assert.equal(call.method, 'GET'); assert.equal(call.headers.get('Authorization'), 'Bearer applicant');
        assert.equal(call.headers.get('Idempotency-Key'), null);
        return new Response('bank-document', { headers: { 'Content-Type': 'application/pdf' } });
      });
      const bytes = await createAccountOpeningClient('applicant').document('document / id', controller.signal);
      assert.equal(await bytes.text(), 'bank-document');
      assert.equal(calls[0].path, `${base}/application/documents/document%20%2F%20id`);
      assert.equal(calls[0].signal.aborted, false); controller.abort(); assert.equal(calls[0].signal.aborted, true);
    });
    await t.test('external links only allow safe provider HTTPS and Diia schemes', () => {
      assert.equal(openingExternalLink('https://diia.example/opaque'), 'https://diia.example/opaque');
      assert.equal(openingExternalLink('diia://opaque'), 'diia://opaque');
      for (const link of ['javascript:alert(1)', 'data:text/html,hello', 'http://bank.test', '//example.test', 'https://user:password@bank.test', 'not a url']) assert.equal(openingExternalLink(link), null);
    });
  } finally { globalThis.fetch = originalFetch; clearOpeningSessionAttempts(); }
});
