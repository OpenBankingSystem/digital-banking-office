import assert from 'node:assert/strict';
import test from 'node:test';
import * as payments from '../src/api/payments';
import * as lifecycle from '../src/api/paymentSigning';
import { createDomestic, CreateDomesticPaymentBody } from '../src/api/domesticPayments';
import { createSwift, CreateSwiftPaymentBody } from '../src/api/swiftPayments';
import { ApiError } from '../src/api/client';
import { clearTokens, saveTokens } from '../src/api/tokens';

const originalFetch = globalThis.fetch;
const token = `header.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.signature`;
const snapshot = (id = 'payment-a', state: payments.PaymentState = 'DRAFT', revision = 1): payments.PaymentSnapshot => ({
  id, clientId: 'canonical-client-a', createdBy: 'user-a', state, revision,
  data: { type: 'DOMESTIC', sourceAccountId: 'account-a', documentNumber: 'PAY-001', documentDate: '2026-10-12', valueDate: '2026-10-12', amountMinor: 12345, currency: 'UAH', purpose: 'Оплата послуг', beneficiary: { account: 'UA713223130000026000999010090', name: 'ТОВ Отримувач' }, taxes: [] },
  contentHash: 'a'.repeat(64), authorizationReference: null, bankPaymentId: null, failureCode: null,
  createdAt: '2026-10-12T08:00:00Z', updatedAt: '2026-10-12T08:00:00Z',
});

// Fetch is mocked only at the wire boundary: request paths, bodies, corporate
// bearer context, cancellation and error behavior use the actual API client.
test('OBS payment HTTP contract', { concurrency: false }, async t => {
  try {
    saveTokens({ accessToken: token, tokenType: 'Bearer', expiresIn: 300 });
    await t.test('list uses native state pagination, follows empty batches and deduplicates documents', async () => {
      const seen: number[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        const url = new URL(String(input), 'https://localhost:3000');
        assert.equal(url.pathname, '/api/v1/payments');
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        assert.equal(url.searchParams.get('state'), 'READY');
        assert.equal(url.searchParams.get('size'), '25');
        const page = Number(url.searchParams.get('page'));
        seen.push(page);
        const rows = page === 0 ? [] : page === 1 ? [snapshot('one', 'READY', 2)] : [snapshot('one', 'READY', 3), snapshot('two', 'READY', 2)];
        return Response.json({ payments: rows, page, size: 25, hasNext: page < 2 });
      };
      assert.deepEqual(await payments.listPayments({ state: 'READY', size: 25 }), [snapshot('one', 'READY', 3), snapshot('two', 'READY', 2)]);
      assert.deepEqual(seen, [0, 1, 2]);
    });
    await t.test('one page honors the requested offset and preserves hasNext', async () => {
      globalThis.fetch = async input => {
        const url = new URL(String(input), 'https://localhost:3000');
        assert.equal(url.searchParams.get('page'), '4');
        assert.equal(url.searchParams.get('size'), '50');
        assert.equal(url.searchParams.has('state'), false);
        return Response.json({ payments: [snapshot()], page: 4, size: 50, hasNext: true });
      };
      assert.equal((await payments.listPaymentPage({ page: 4 })).hasNext, true);
    });
    await t.test('malformed pages, states, and unsafe minor-unit amounts are rejected', async () => {
      for (const body of [{ content: [] }, { payments: [snapshot()], page: 1, size: 50, hasNext: false }]) {
        globalThis.fetch = async () => Response.json(body);
        await assert.rejects(payments.listPaymentPage(), error => error instanceof ApiError && error.status === 502);
      }
      for (const broken of [
        { ...snapshot(), state: 'ON_SIGN' },
        { ...snapshot(), data: { ...snapshot().data, type: 'FX' } },
        { ...snapshot(), revision: 0 },
        { ...snapshot(), data: { ...snapshot().data, amountMinor: Number.MAX_SAFE_INTEGER + 1 } },
      ]) {
        globalThis.fetch = async () => Response.json(broken);
        await assert.rejects(payments.getPayment('payment-a'), error => error instanceof ApiError && error.status === 502);
      }
    });
    await t.test('detail and history use escaped document IDs and paginated history', async () => {
      const paths: string[] = [];
      globalThis.fetch = async input => {
        const url = new URL(String(input), 'https://localhost:3000');
        paths.push(url.pathname);
        if (url.pathname.endsWith('/history')) {
          assert.equal(url.searchParams.get('page'), '2');
          assert.equal(url.searchParams.get('size'), '50');
          return Response.json([]);
        }
        return Response.json(snapshot());
      };
      assert.deepEqual(await payments.getPayment('payment/a'), snapshot());
      assert.deepEqual(await payments.getPaymentHistory('payment/a', 2), []);
      assert.deepEqual(paths, ['/api/v1/payments/payment%2Fa', '/api/v1/payments/payment%2Fa/history']);
    });
    await t.test('UAH form uses /uah without a data envelope and preserves decimal precision and VAT', async () => {
      const body: CreateDomesticPaymentBody = {
        category: 'COUNTERPARTY', sourceAccountId: 'account-a', amount: '0.29', currency: 'UAH', currencyCode: '980',
        documentNumber: 'PAY-001', documentDate: '2026-10-12', valueDate: '2026-10-12', purpose: 'Оплата послуг',
        beneficiary: { account: 'UA713223130000026000999010090', name: 'ТОВ Отримувач', taxId: '12345678', bankName: 'Банк', type: 'U', country: 'UA' },
        transferPriority: 'STANDARD', vatIncluded: true, vatRatePercent: 20, taxes: [],
      };
      let calls = 0;
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        calls++;
        assert.equal(new URL(String(input), 'https://localhost').pathname, '/api/v1/payments/uah');
        assert.equal(init.method, 'POST');
        assert.equal(new Headers(init.headers).get('Idempotency-Key'), 'stable-create-key');
        assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${token}`);
        assert.deepEqual(JSON.parse(String(init.body)), body);
        if (calls === 1) return Response.json({ code: 'DEPENDENCY_UNAVAILABLE' }, { status: 503 });
        return Response.json(snapshot());
      };
      await assert.rejects(createDomestic(body, { idempotencyKey: 'stable-create-key' }), error => error instanceof ApiError && error.status === 503);
      assert.deepEqual(await createDomestic(body, { idempotencyKey: 'stable-create-key' }), snapshot());
      assert.equal(calls, 2, 'The caller can reuse the key after an ambiguous failure without creating twice');
    });
    await t.test('SWIFT creation uses a native data envelope and minor-unit amount', async () => {
      const body: CreateSwiftPaymentBody = {
        type: 'SWIFT', sourceAccountId: 'eur-account', amountMinor: payments.paymentAmountToMinor('100.29', 'EUR'), currency: 'EUR',
        documentNumber: 'SW-001', documentDate: '2026-10-12', valueDate: '2026-10-12', purpose: 'Invoice 1',
        beneficiary: { account: 'DE89370400440532013000', name: 'Supplier GmbH', country: 'DE', address: 'Berlin', bankName: 'Bank' },
        swift: { beneficiaryBic: 'COBADEFFXXX', beneficiaryBankAddress: 'Frankfurt', chargeBearer: 'SHAR', feeAccountId: 'fee-account', operationCode: 'SERVICES' },
      };
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        assert.equal(new URL(String(input), 'https://localhost').pathname, '/api/v1/payments');
        assert.deepEqual(JSON.parse(String(init.body)), { data: body });
        assert.equal(new Headers(init.headers).get('Idempotency-Key'), 'swift-create');
        return Response.json({ ...snapshot(), data: body });
      };
      assert.equal((await createSwift(body, { idempotencyKey: 'swift-create' })).data.amountMinor, 10029);
    });
    await t.test('editing replaces only a current draft with native data and stable request identity', async () => {
      const data: payments.PaymentData = { ...snapshot().data, amountMinor: 100000, domestic: {
        category: 'COUNTERPARTY', transferPriority: 'STANDARD', currencyCode: '980', vatIncluded: true,
        vatRatePercent: 20, vatAmountMinor: payments.paymentIncludedVatMinor(100000, 20),
      } };
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        assert.equal(new URL(String(input), 'https://localhost').pathname, '/api/v1/payments/payment-a');
        assert.equal(init.method, 'PUT');
        assert.deepEqual(JSON.parse(String(init.body)), { expectedRevision: 4, data });
        assert.equal(new Headers(init.headers).get('Idempotency-Key'), 'stable-edit-request');
        return Response.json({ ...snapshot('payment-a', 'DRAFT', 5), data });
      };
      const result = await payments.replacePayment('payment-a', 4, data, { idempotencyKey: 'stable-edit-request' });
      assert.equal(result.revision, 5);
      assert.equal(result.data.domestic?.vatAmountMinor, 16667);
    });
    await t.test('ready, submit, cancel, retry require the current revision and an idempotency key', async () => {
      const operations = [[lifecycle.markReady, 'ready', 'READY'], [lifecycle.submit, 'submit', 'QUEUED'], [lifecycle.cancel, 'cancel', 'CANCELLED'], [lifecycle.retry, 'retry', 'QUEUED']] as const;
      for (const [perform, operation, nextState] of operations) {
        globalThis.fetch = async (input, init: RequestInit = {}) => {
          assert.equal(new URL(String(input), 'https://localhost').pathname, `/api/v1/payments/payment-a/${operation}`);
          assert.equal(init.method, 'POST');
          assert.deepEqual(JSON.parse(String(init.body)), { expectedRevision: 3 });
          assert.equal(new Headers(init.headers).get('Idempotency-Key'), `request-${operation}`);
          return Response.json(snapshot('payment-a', nextState, 4));
        };
        assert.equal((await perform('payment-a', 3, { idempotencyKey: `request-${operation}` })).state, nextState);
      }
    });
    await t.test('validation sends revision without inventing a lifecycle transition', async () => {
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        assert.equal(new URL(String(input), 'https://localhost').pathname, '/api/v1/payments/payment-a/validate');
        assert.deepEqual(JSON.parse(String(init.body)), { expectedRevision: 2 });
        assert.equal(new Headers(init.headers).get('Idempotency-Key'), null);
        return Response.json({ valid: false, issues: [{ field: 'beneficiary.account', code: 'INVALID_UA_IBAN' }], accountRevision: 4, policyRevision: 3 });
      };
      assert.equal((await lifecycle.validate('payment-a', 2)).valid, false);
    });
    await t.test('revision conflicts and permission failures propagate to UI', async () => {
      globalThis.fetch = async () => Response.json({ code: 'REVISION_CONFLICT' }, { status: 409 });
      await assert.rejects(lifecycle.cancel('payment-a', 1), e => e instanceof ApiError && e.status === 409);
      globalThis.fetch = async () => Response.json({ code: 'ACCESS_DENIED' }, { status: 403 });
      await assert.rejects(payments.listPaymentPage(), e => e instanceof ApiError && e.status === 403);
    });
    await t.test('company switch cancellation stops pagination and forwards mutation AbortSignal', async () => {
      const c = new AbortController();
      let calls = 0;
      globalThis.fetch = async (_input, init: RequestInit = {}) => {
        calls++;
        assert.equal(init.signal, c.signal);
        c.abort();
        return Response.json({ payments: [snapshot()], page: 0, size: 50, hasNext: true });
      };
      await assert.rejects(payments.listPayments({}, c.signal), e => e instanceof DOMException && e.name === 'AbortError');
      assert.equal(calls, 1);
      const mutation = new AbortController();
      globalThis.fetch = async (_input, init: RequestInit = {}) => {
        assert.equal(init.signal, mutation.signal);
        mutation.abort();
        throw new DOMException('Company changed', 'AbortError');
      };
      await assert.rejects(lifecycle.markReady('payment-a', 1, { signal: mutation.signal }), e => e instanceof DOMException && e.name === 'AbortError');
    });
  } finally { globalThis.fetch = originalFetch; clearTokens(); }
});

test('payment amounts retain exact minor units across currency exponents', () => {
  assert.equal(payments.paymentAmountToMinor('0.29', 'UAH'), 29);
  assert.equal(payments.paymentAmountToMinor('123,45', 'EUR'), 12345);
  assert.equal(payments.paymentAmountToMinor('1000', 'JPY'), 1000);
  assert.equal(payments.paymentAmountToMinor('1.234', 'KWD'), 1234);
  assert.equal(payments.paymentAmountToMinor('0.01', '980'), 1);
  for (const input of ['0', '-1', '0.001', '1e3', 'NaN', '90071992547409.92']) assert.throws(() => payments.paymentAmountToMinor(input, 'UAH'), /INVALID_PAYMENT_AMOUNT/);
  assert.throws(() => payments.paymentAmountToMinor('1.01', 'JPY'), /INVALID_PAYMENT_AMOUNT/);
  assert.equal(payments.formatPaymentAmount(29, 'UAH', 'en'), '0.29');
  assert.equal(payments.formatPaymentAmount(1000, 'JPY', 'en'), '1,000');
  assert.equal(payments.formatPaymentAmount(1234, 'KWD', 'en'), '1.234');
  assert.equal(payments.formatPaymentAmount(Number.MAX_SAFE_INTEGER, 'UAH', 'en'), '90,071,992,547,409.91');
  assert.equal(payments.paymentMinorToDecimal(29, 'UAH'), '0.29');
  assert.equal(payments.paymentMinorToDecimal(Number.MAX_SAFE_INTEGER, 'UAH'), '90071992547409.91');
  assert.equal(payments.paymentMinorToDecimal(1234, 'KWD'), '1.234');
  assert.equal(payments.paymentIncludedVatMinor(100000, 20), 16667);
  assert.equal(payments.paymentIncludedVatMinor(3, 20), 1, 'Half a kopeck rounds half-up');
  assert.equal(payments.paymentIncludedVatMinor(100000, 0), 0);
  assert.throws(() => payments.paymentIncludedVatMinor(100000, 101), /INVALID_PAYMENT_VAT/);
  assert.equal(payments.formatPaymentAmount(null, 'UAH'), '—');
  assert.throws(() => payments.formatPaymentAmount(Number.MAX_SAFE_INTEGER + 1, 'UAH'), /UNSAFE_PAYMENT_AMOUNT/);
});
