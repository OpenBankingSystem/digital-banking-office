import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createOperationQueue,
  libraryInstalled,
  loadEuSign,
  payloadBytes,
  signatureAlgorithm,
  verifyDetachedSignature,
} from '../src/signing/iit/eusignService';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test('canonical payment base64 is decoded to original UTF-8 bytes without normalizing text', () => {
  const document = 'Платіж №42\r\nСума: 1.00 грн; ПДВ: 20%\u0000';
  const expected = new TextEncoder().encode(document);
  assert.deepEqual(payloadBytes(Buffer.from(expected).toString('base64'), 'BASE64'), expected);
  assert.deepEqual(payloadBytes(document), expected);
  const binary = new Uint8Array([0, 128, 255, 13, 10]);
  assert.deepEqual(payloadBytes(Buffer.from(binary).toString('base64'), 'BASE64'), binary);
});

test('malformed or non-canonical base64 fails before signing', () => {
  for (const invalid of ['AA', 'AA==\n', '@@==', 'AB==', 'A===', 'АА==']) {
    assert.throws(() => payloadBytes(invalid, 'BASE64'));
  }
});

test('key queue holds subsequent operations until cleanup and releases after rejection', async () => {
  const run = createOperationQueue();
  const started = deferred<void>();
  const cleanup = deferred<void>();
  const events: string[] = [];
  const failed = run(async () => {
    events.push('read-first');
    started.resolve();
    try { throw new Error('Signing was rejected'); }
    finally {
      events.push('reset-started');
      await cleanup.promise;
      events.push('reset-finished');
    }
  });
  const rejection = assert.rejects(failed, /Signing was rejected/);
  const next = run(async () => { events.push('read-second'); return 'second'; });
  await started.promise;
  await Promise.resolve();
  assert.deepEqual(events, ['read-first', 'reset-started']);
  cleanup.resolve();
  await rejection;
  assert.equal(await next, 'second');
  assert.deepEqual(events, ['read-first', 'reset-started', 'reset-finished', 'read-second']);
});

test('separate key queues do not block each other', async () => {
  const runJs = createOperationQueue();
  const runSw = createOperationQueue();
  const release = deferred<void>();
  const pending = runJs(() => release.promise);
  assert.equal(await runSw(async () => 'token'), 'token');
  release.resolve();
  await pending;
});

test('detached verification passes exact binary data and verifies every signer; rejection propagates', async () => {
  const bytes = new Uint8Array([0, 255, 128, 13, 10]);
  const rejected = new Error('Certificate revoked or signature does not match');
  let calls = 0;
  const verifier = {
    async VerifyData(data: Uint8Array | string, signature: Uint8Array | string, signIndex?: number): Promise<never> {
      calls++;
      assert.deepEqual(data, bytes);
      assert.notEqual(data, bytes, 'The caller’s mutable buffer must be copied');
      assert.equal(signature, 'detached-cms');
      assert.equal(signIndex, -1);
      throw rejected;
    },
  };
  await assert.rejects(verifyDetachedSignature(verifier, bytes, 'detached-cms'), error => error === rejected);
  assert.equal(calls, 1, 'Verification must not fall back to attached or unrelated payloads');
});

test('missing data, missing signature and empty SDK verification result are rejected', async () => {
  let calls = 0;
  const verifier = { async VerifyData() { calls++; return []; } };
  await assert.rejects(verifyDetachedSignature(verifier, new Uint8Array(), 'cms'), /порожні/);
  await assert.rejects(verifyDetachedSignature(verifier, new Uint8Array([1]), ''), /порожній/);
  assert.equal(calls, 0);
  await assert.rejects(verifyDetachedSignature(verifier, new Uint8Array([1]), 'cms'), /Не отримано/);
});

test('certificate algorithms use the vendor runtime constants and unknown keys fail closed', { skip: !libraryInstalled && 'the IIT library is not installed' }, () => {
  assert.equal(signatureAlgorithm(1), 1, 'DSTU-4145 → DSTU/GOST');
  assert.equal(signatureAlgorithm(2), 2, 'RSA → RSA/SHA');
  assert.equal(signatureAlgorithm(4), 3, 'ECDSA certificate type differs from signing algorithm');
  assert.throws(() => signatureAlgorithm(0), /Непідтримуваний/);
  assert.throws(() => signatureAlgorithm(3), /Непідтримуваний/);
});

test('a build without the vendor library refuses to sign and says why', { skip: libraryInstalled && 'the IIT library is installed' }, async () => {
  await assert.rejects(loadEuSign(), { name: 'SigningLibraryMissing' });
});
