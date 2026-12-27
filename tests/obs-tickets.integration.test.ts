import assert from 'node:assert/strict';
import test from 'node:test';
import * as tickets from '../src/api/messaging';
import { ApiError } from '../src/api/client';
import { clearTokens, saveTokens } from '../src/api/tokens';

const originalFetch = globalThis.fetch;
const bearer = `header.${Buffer.from(JSON.stringify({ aud: 'obs-corporate-api', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.signature`;
const ticketId = '00000000-0000-0000-0000-000000000001';
const messageId = '00000000-0000-0000-0000-000000000002';
const attachmentId = '00000000-0000-0000-0000-000000000003';
const ticket: tickets.TicketView = {
  id: ticketId, userId: 'caller', type: 'QUESTION', topic: 'ACCOUNT', title: 'Account details', priority: 'NORMAL', status: 'IN_PROGRESS',
  assignedGroupId: 'group', assignedManagerId: 'manager', createdAt: '2026-10-12T08:00:00Z', updatedAt: '2026-10-12T09:00:00Z',
  assignedAt: null, readAt: null, resolvedAt: null, closedAt: null, resolutionComment: null, satisfactionRating: null,
  userFeedback: null, reassignCount: 0, responseTimeMinutes: null, version: 1,
};
const message: tickets.TicketMessageView = {
  id: messageId, ticketId, parentMessageId: null, authorId: 'caller', authorType: 'USER', content: 'Please send account details',
  internalNote: false, createdAt: ticket.createdAt,
};
const attachment: tickets.TicketAttachmentView = {
  id: attachmentId, ticketId, messageId, uploaderId: 'caller', fileName: 'invoice.txt', contentType: 'application/octet-stream',
  sizeBytes: 7, createdAt: ticket.createdAt,
};
const page = <T>(content: T[], index = 0, last = true) => ({ content, page: index, size: 100, totalElements: last && !content.length ? 0 : 2, totalPages: last ? index + 1 : index + 2, last });

function checkBearer(init: RequestInit = {}) {
  assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${bearer}`);
  assert.equal(init.credentials, 'include');
  assert.equal(init.cache, 'no-store');
}

test('OBS ticket contracts through the authenticated gateway', { concurrency: false }, async t => {
  try {
    saveTokens({ accessToken: bearer, tokenType: 'Bearer', expiresIn: 300 });

    await t.test('ticket lists and threads fetch every backend page with exact query names', async () => {
      const calls: string[] = [];
      globalThis.fetch = async (input, init) => {
        checkBearer(init);
        const url = new URL(String(input), 'https://localhost:3000');
        calls.push(url.pathname);
        assert.equal(url.searchParams.get('size'), '100');
        const index = Number(url.searchParams.get('page'));
        if (url.pathname.endsWith('/thread')) {
          assert.equal(url.pathname, `/api/client/v1/tickets/${ticketId}/thread`);
          return Response.json(page([{ ...message, id: index ? 'second-message' : messageId }], index, index === 1));
        }
        assert.equal(url.pathname, '/api/client/v1/tickets');
        assert.equal(url.searchParams.get('status'), 'IN_PROGRESS');
        assert.equal(url.searchParams.get('query'), 'Account');
        return Response.json(page([{ ...ticket, id: index ? 'second-ticket' : ticketId }], index, index === 1));
      };
      assert.equal((await tickets.listTickets(undefined, { status: 'IN_PROGRESS', query: 'Account' })).length, 2);
      assert.equal((await tickets.getThread(ticketId)).length, 2);
      assert.equal(calls.length, 4);
    });

    await t.test('detail loads combine public messages and real attachment metadata', async () => {
      globalThis.fetch = async (input, init) => {
        checkBearer(init);
        const url = new URL(String(input), 'https://localhost:3000');
        if (url.pathname === `/api/client/v1/tickets/${ticketId}`) return Response.json(ticket);
        if (url.pathname.endsWith('/thread')) return Response.json(page([message]));
        assert.equal(url.pathname, `/api/client/v1/tickets/${ticketId}/messages/${messageId}/attachments`);
        return Response.json([attachment]);
      };
      assert.deepEqual(await tickets.getTicketDetails(ticketId), { ticket, messages: [message], attachments: { [messageId]: [attachment] } });
    });

    await t.test('create, reply and closure send the service payloads and use POST / PUT correctly', async () => {
      const createBody: tickets.CreateTicketBody = { title: 'Question', type: 'QUESTION', topic: 'ACCOUNT', content: 'Help', priority: 'HIGH' };
      const calls: { path: string; method: string; body: unknown }[] = [];
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        checkBearer(init);
        assert.equal(new Headers(init.headers).get('Content-Type'), 'application/json');
        const url = new URL(String(input), 'https://localhost:3000');
        calls.push({ path: url.pathname, method: init.method!, body: JSON.parse(String(init.body)) });
        return Response.json(url.pathname.endsWith('/reply') ? message : { ...ticket, status: url.pathname.endsWith('/close') ? 'CLOSED' : 'NEW' });
      };
      assert.equal((await tickets.createTicket(createBody)).status, 'NEW');
      await tickets.replyToTicket(ticketId, 'Thanks');
      assert.equal((await tickets.closeTicket(ticketId, 5, 'Useful answer')).status, 'CLOSED');
      assert.deepEqual(calls, [
        { path: '/api/client/v1/tickets', method: 'POST', body: createBody },
        { path: `/api/client/v1/tickets/${ticketId}/reply`, method: 'POST', body: { content: 'Thanks' } },
        { path: `/api/client/v1/tickets/${ticketId}/close`, method: 'PUT', body: { rating: 5, feedback: 'Useful answer' } },
      ]);
    });

    await t.test('dictionaries use registered codes, Ukrainian/English labels and type route filtering', async () => {
      globalThis.fetch = async (input, init) => {
        checkBearer(init);
        const url = new URL(String(input), 'https://localhost:3000');
        if (url.pathname.endsWith('/ticket-types')) return Response.json([{ code: 'QUESTION', nameUk: 'Питання', nameEn: 'Question' }]);
        assert.equal(url.pathname, '/api/v1/ticket-topics');
        assert.equal(url.searchParams.get('type'), 'QUESTION');
        return Response.json([
          { id: 'topic', code: 'ACCOUNT', nameUk: 'Рахунки', nameEn: 'Accounts', defaultGroupId: 'group', active: true },
          { id: 'disabled', code: 'OTHER', nameUk: 'Інше', nameEn: 'Other', defaultGroupId: 'group', active: false },
        ]);
      };
      assert.equal((await tickets.listTicketTypes())[0].code, 'QUESTION');
      assert.equal((await tickets.listTicketTopics('QUESTION')).length, 1);
    });

    await t.test('uploads send real multipart bytes without a JSON content type; downloads preserve bytes', async () => {
      const file = new File(['invoice'], 'invoice.txt', { type: 'text/plain' });
      globalThis.fetch = async (input, init: RequestInit = {}) => {
        checkBearer(init);
        const url = new URL(String(input), 'https://localhost:3000');
        if (init.method === 'POST') {
          assert.equal(url.pathname, `/api/client/v1/tickets/${ticketId}/messages/${messageId}/attachments`);
          assert.equal(new Headers(init.headers).get('Content-Type'), null, 'Fetch must choose the multipart boundary');
          assert.ok(init.body instanceof FormData);
          const part = init.body.get('file');
          assert.ok(part instanceof File);
          assert.equal(part.name, 'invoice.txt');
          assert.equal(await part.text(), 'invoice');
          return Response.json(attachment);
        }
        assert.equal(url.pathname, `/api/client/v1/tickets/${ticketId}/attachments/${attachmentId}`);
        return new Response('invoice', { headers: { 'Content-Type': 'application/octet-stream' } });
      };
      assert.deepEqual(await tickets.uploadAttachment(ticketId, messageId, file), attachment);
      assert.equal(await (await tickets.downloadAttachment(ticketId, attachmentId)).text(), 'invoice');
    });

    await t.test('empty tickets remain empty and outages are surfaced without sample conversations', async () => {
      globalThis.fetch = async () => Response.json(page([]));
      assert.deepEqual(await tickets.listTickets(), []);
      globalThis.fetch = async () => Response.json({ code: 'SERVICE_UNAVAILABLE' }, { status: 503 });
      await assert.rejects(tickets.listTickets(), error => error instanceof ApiError && error.status === 503);
    });

    await t.test('malformed pagination, unknown statuses and internal bank notes are refused', async () => {
      globalThis.fetch = async () => Response.json({ ...page([ticket]), page: 3 });
      await assert.rejects(tickets.listTickets(), /INVALID_TICKET_PAGINATION/);
      globalThis.fetch = async () => Response.json({ ...page([ticket], 0, false), content: [] });
      await assert.rejects(tickets.listTickets(), /INVALID_TICKET_PAGINATION/);
      globalThis.fetch = async () => Response.json({ ...ticket, status: 'PENDING_CLIENT' });
      await assert.rejects(tickets.getTicket(ticketId), /INVALID_TICKET_RESPONSE/);
      globalThis.fetch = async () => Response.json(page([{ ...message, internalNote: true }]));
      await assert.rejects(tickets.getThread(ticketId), /INVALID_TICKET_MESSAGE_RESPONSE/);
    });

    await t.test('company switch cancellation stops pagination and respects the caller signal', async () => {
      const controller = new AbortController();
      let calls = 0;
      globalThis.fetch = async (_input, init: RequestInit = {}) => {
        assert.equal(init.signal, controller.signal);
        calls++; controller.abort();
        return Response.json(page([ticket], 0, false));
      };
      await assert.rejects(tickets.listTickets(controller.signal), error => error instanceof DOMException && error.name === 'AbortError');
      assert.equal(calls, 1);
    });

    await t.test('active statuses accept replies and attachments enforce the actual 10 MB limit', async () => {
      assert.deepEqual(['NEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'REJECTED'].map(status => tickets.isActiveTicket(status as tickets.TicketStatus)), [true, true, true, false, false, false]);
      let calls = 0;
      globalThis.fetch = async () => { calls++; throw new Error('Unexpected request'); };
      assert.throws(() => tickets.uploadAttachment(ticketId, messageId, new File([], 'empty.txt')), /INVALID_ATTACHMENT_SIZE/);
      assert.throws(() => tickets.uploadAttachment(ticketId, messageId, new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.bin')), /INVALID_ATTACHMENT_SIZE/);
      assert.equal(calls, 0);
    });
  } finally {
    globalThis.fetch = originalFetch;
    clearTokens();
  }
});
