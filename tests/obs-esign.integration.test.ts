import assert from 'node:assert/strict';
import test from 'node:test';
import * as esign from '../src/api/esign';
import { clearTokens, saveTokens } from '../src/api/tokens';
import type { CertInfo, SignatureProvider } from '../src/signing/types';

const originalFetch = globalThis.fetch;
const token = `header.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api',
  exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.signature`;
const request: esign.SigningRequest = {
  id: 'request-id', clientId: 'client-id', resourceType: 'PAYMENT', resourceId: 'payment-id',
  resourceRevision: 4, contentHash: 'a'.repeat(64), signingHash: 'b'.repeat(64),
  contentBase64: Buffer.from('{"purpose":"Оплата\r\n з ПДВ 20%","amount":12345}\n').toString('base64'),
  displayJson: '{"purpose":"Display only"}', requiredSigners: ['user-id'], state: 'OPEN',
  signatureCount: 0, expiresAt: new Date(Date.now() + 60000).toISOString(),
  testSigning: false,
};
const registered: esign.SigningKey = {
  id: 'key-id', clientId: 'client-id', userId: 'user-id', thumbprint: 'c'.repeat(64),
  subject: 'CN=User', issuer: 'CN=CA', serialNumber: '2a', validFrom: '2020-01-01T00:00:00Z',
  validUntil: '2030-01-01T00:00:00Z', state: 'APPROVED', revision: 2,
  approvedBy: 'manager-id', createdAt: '2026-10-11T00:00:00Z',
};

test('OBS signing transport and authoritative payload', { concurrency: false }, async t => {
  try {
    saveTokens({ accessToken: token, baseAccessToken: token, tokenType: 'Bearer', expiresIn: 300 });
    await t.test('registration sends only DER and mutations carry revision', async () => {
      const calls: { path: string; body: any }[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        calls.push({ path: new URL(String(input), 'https://localhost').pathname,
          body: JSON.parse(String(init.body)) });
        return Response.json(registered);
      };
      await esign.registerCertificate('ZGVy');
      await esign.changeKey('key-id', 2, 'revoke', 'Compromised');
      assert.deepEqual(calls, [
        { path: '/api/v1/esign/keys', body: { certificateBase64: 'ZGVy' } },
        { path: '/api/v1/esign/keys/key-id/revoke', body: { expectedRevision: 2, reason: 'Compromised' } },
      ]);
    });

    await t.test('requests and uploads preserve separate idempotency keys; submit is explicit', async () => {
      const paths: string[] = [];
      const keys: (string | null)[] = [];
      const bodies: any[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        paths.push(new URL(String(input), 'https://localhost').pathname);
        keys.push(new Headers(init.headers).get('Idempotency-Key'));
        bodies.push(init.body ? JSON.parse(String(init.body)) : undefined);
        return Response.json(request);
      };
      await esign.createPaymentRequest('payment-id', 'request-1');
      await esign.uploadSignature(request.id, registered.id, 'AQID', 'signature-1');
      await esign.authorizePayment(request.id);
      assert.deepEqual(paths, ['/api/v1/esign/payments/payment-id/requests',
        '/api/v1/esign/requests/request-id/signatures', '/api/v1/esign/requests/request-id/authorize-payment']);
      assert.deepEqual(keys, ['request-1', 'signature-1', null]);
      assert.deepEqual(bodies, [undefined, { keyId: 'key-id', signatureBase64: 'AQID' }, undefined]);
      await esign.submitPayment('payment-id', 7, 'submit-1');
      assert.equal(paths[3], '/api/v1/payments/payment-id/submit');
      assert.equal(keys[3], 'submit-1');
      assert.deepEqual(bodies[3], { expectedRevision: 7 });
    });

    await t.test('test signing is denied unless the server explicitly enables it', async () => {
      for (const testSigning of [false, undefined, 'true', 1]) {
        const paths: string[] = [];
        globalThis.fetch = async (input, init: RequestInit = {}) => {
          const path = new URL(String(input), 'https://localhost').pathname;
          paths.push(path);
          assert.equal(path, '/api/v1/esign/capabilities');
          assert.equal(init.method, 'GET');
          return Response.json({ provider: 'IIT', uiSigningImplemented: true,
            signatureVerification: true, serverSigning: false, testSigning, verificationProvider: 'CIPHER' });
        };
        await assert.rejects(esign.testSignRequest(request.id, 'test-sign-1'), /TEST_SIGNING_DISABLED/);
        assert.deepEqual(paths, ['/api/v1/esign/capabilities']);
      }
    });

    await t.test('explicit test signing sends no key or signature and preserves test states and retry intent', async () => {
      const { IITProvider } = await import('../src/signing/providers/iitProvider');
      const originalMethods = {
        init: IITProvider.prototype.init,
        sign: IITProvider.prototype.sign,
        readCertificate: IITProvider.prototype.readCertificate,
      };
      let providerCalls = 0;
      const forbiddenCrypto = async (): Promise<never> => {
        providerCalls++;
        throw new Error('Test signing must not initialize the real library or read a private key');
      };
      IITProvider.prototype.init = forbiddenCrypto;
      IITProvider.prototype.sign = forbiddenCrypto;
      IITProvider.prototype.readCertificate = forbiddenCrypto;
      const calls: { path: string; method: string | undefined; key: string | null; body: BodyInit | null | undefined }[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const path = new URL(String(input), 'https://localhost').pathname;
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        calls.push({ path, method: init.method, key: new Headers(init.headers).get('Idempotency-Key'), body: init.body });
        if (path === '/api/v1/esign/capabilities') return Response.json({
          provider: 'IIT', testSigning: true, serverSigning: false, signatureVerification: true,
          uiSigningImplemented: true, verificationProvider: 'CIPHER',
        });
        // Any key/certificate lookup, real CMS upload, provider call or automatic submit is unexpected.
        assert.equal(path, '/api/v1/esign/requests/request-id/test-signature');
        assert.equal(init.method, 'POST');
        assert.equal(init.body, undefined);
        return Response.json({ ...request, state: 'TEST_VERIFIED', signatureCount: 1, testSigning: true });
      };
      try {
        const first = await esign.testSignRequest(request.id, 'test-sign-1');
        const replay = await esign.testSignRequest(request.id, 'test-sign-1');
        assert.equal(first.state, 'TEST_VERIFIED');
        assert.equal(first.testSigning, true);
        assert.deepEqual(replay, first);
        assert.equal(providerCalls, 0);
        assert.deepEqual(calls, [
          { path: '/api/v1/esign/capabilities', method: 'GET', key: null, body: undefined },
          { path: '/api/v1/esign/requests/request-id/test-signature', method: 'POST', key: 'test-sign-1', body: undefined },
          { path: '/api/v1/esign/capabilities', method: 'GET', key: null, body: undefined },
          { path: '/api/v1/esign/requests/request-id/test-signature', method: 'POST', key: 'test-sign-1', body: undefined },
        ]);
      } finally {
        Object.assign(IITProvider.prototype, originalMethods);
      }
    });

    await t.test('server denial after a test capability check propagates without real-signing fallback', async () => {
      const paths: string[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const path = new URL(String(input), 'https://localhost').pathname;
        paths.push(path);
        if (path === '/api/v1/esign/capabilities') return Response.json({ testSigning: true });
        assert.equal(path, '/api/v1/esign/requests/request-id/test-signature');
        assert.equal(init.body, undefined);
        return Response.json({ code: 'TEST_SIGNING_DISABLED' }, { status: 409 });
      };
      await assert.rejects(esign.testSignRequest(request.id, 'test-sign-1'), /TEST_SIGNING_DISABLED/);
      assert.deepEqual(paths, ['/api/v1/esign/capabilities', '/api/v1/esign/requests/request-id/test-signature']);
    });

    let calls: string[] = [];
    let keyState: esign.SigningKey['state'] = 'APPROVED';
    let mode = 'IIT';
    let fingerprint = registered.thumbprint;
    const provider: SignatureProvider = {
      id: 'IIT', displayName: 'ІІТ', isAvailable: async () => true,
      init: async () => { calls.push('init'); },
      readCertificate: async () => { throw new Error('Not used in signing'); },
      sign: async (payload, options) => {
        calls.push('sign');
        assert.equal(payload, request.contentBase64);
        assert.equal(options?.payloadEncoding, 'BASE64');
        assert.equal(options?.method, 'FILE');
        return { engine: 'IIT', signature: 'AQID', certInfo: { fingerprintSha256: fingerprint } as CertInfo };
      },
    };
    await t.test('a marked test request stops real signing before certificate or private-key access', async () => {
      calls = [];
      globalThis.fetch = async input => {
        const path = new URL(String(input), 'https://localhost').pathname;
        calls.push(path);
        if (path.endsWith('/capabilities')) return Response.json({ provider: 'IIT',
          uiSigningImplemented: true, testSigning: true });
        assert.equal(path, '/api/v1/esign/requests/request-id');
        return Response.json({ ...request, testSigning: true });
      };
      await assert.rejects(esign.signRequest(request.id, registered.id, provider, { method: 'FILE' }),
        /TEST_REQUEST_REQUIRES_TEST_APPROVAL/);
      assert.deepEqual(calls, ['/api/v1/esign/capabilities', '/api/v1/esign/requests/request-id']);
    });
    const installFetch = () => {
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        assert.equal(init.method, 'GET', 'Local signing must not upload keys or submit payments');
        const path = new URL(String(input), 'https://localhost').pathname;
        calls.push(path);
        if (path.endsWith('/capabilities')) return Response.json({ provider: mode,
          serverSigning: false, signatureVerification: true, uiSigningImplemented: true, testSigning: false, verificationProvider: 'CIPHER' });
        if (path.endsWith('/keys/key-id')) return Response.json({ ...registered, state: keyState });
        assert.equal(path, '/api/v1/esign/requests/request-id');
        return Response.json(request);
      };
    };

    await t.test('provider gets exact Base64 payload instead of display JSON or reconstructed fields', async () => {
      calls = []; installFetch();
      const signed = await esign.signRequest(request.id, registered.id, provider, { method: 'FILE', password: 'local-only' });
      assert.equal(signed.result.signature, 'AQID');
      assert.equal(signed.request.contentBase64, request.contentBase64);
      assert.deepEqual(calls, ['/api/v1/esign/capabilities', '/api/v1/esign/requests/request-id',
        '/api/v1/esign/keys/key-id', 'init', 'sign']);
    });

    await t.test('wrong configured provider and pending key stop before reading the private key', async () => {
      calls = []; mode = 'CIPHER'; installFetch();
      await assert.rejects(esign.signRequest(request.id, registered.id, provider, {}), /BROWSER_SIGNING_PROVIDER_UNAVAILABLE/);
      assert.deepEqual(calls, ['/api/v1/esign/capabilities']);
      mode = 'IIT'; keyState = 'PENDING'; calls = [];
      await assert.rejects(esign.signRequest(request.id, registered.id, provider, {}), /KEY_NOT_APPROVED/);
      assert.ok(!calls.includes('sign'));
      keyState = 'APPROVED';
    });

    await t.test('different signer certificate cannot be uploaded as the selected registered key', async () => {
      calls = []; fingerprint = 'd'.repeat(64); installFetch();
      await assert.rejects(esign.signRequest(request.id, registered.id, provider, { method: 'FILE' }), /SIGNER_CERTIFICATE_MISMATCH/);
      assert.ok(!calls.some(p => p.endsWith('/signatures')));
    });
  } finally {
    globalThis.fetch = originalFetch;
    clearTokens();
  }
});
