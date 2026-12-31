// Customer support tickets served by obs-ticket-service through the OBS gateway.
import { api, ApiError } from './client';

export type TicketStatus = 'NEW' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'REJECTED';
export type TicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type TicketType = 'SIGN_BANK_CEP_STATEMENT' | 'SIGN_DOCUMENT' | 'PROVIDE_DOCUMENTS' | 'CONFIRM' |
  'QUESTION' | 'CREDIT' | 'DEPOSITS' | 'USERS' | 'PAYMENTS' | 'EMERGENCY' | 'GENERAL';

export interface TicketView {
  id: string;
  userId: string;
  type: TicketType;
  topic: string;
  title: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignedGroupId: string;
  assignedManagerId: string | null;
  createdAt: string;
  updatedAt: string;
  assignedAt: string | null;
  readAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  resolutionComment: string | null;
  satisfactionRating: number | null;
  userFeedback: string | null;
  reassignCount: number;
  responseTimeMinutes: number | null;
  version: number;
}

export interface TicketMessageView {
  id: string;
  ticketId: string;
  parentMessageId: string | null;
  authorId: string;
  authorType: 'USER' | 'MANAGER';
  content: string;
  internalNote: boolean;
  createdAt: string;
}

export interface TicketAttachmentView {
  id: string;
  ticketId: string;
  messageId: string;
  uploaderId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  /** Absent in services from before antivirus checks. */
  status?: 'AVAILABLE' | 'CHECKING' | 'BLOCKED';
}

export interface TicketTopicView {
  id: string;
  code: string;
  nameUk: string;
  nameEn: string;
  defaultGroupId: string;
  active: boolean;
}

export interface TicketTypeView { code: TicketType; nameUk: string; nameEn: string }
export interface TicketPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}
export interface CreateTicketBody {
  type: TicketType;
  topic: string;
  title: string;
  content: string;
  priority?: TicketPriority;
}
export interface TicketDetailsView {
  ticket: TicketView;
  messages: TicketMessageView[];
  attachments: Record<string, TicketAttachmentView[]>;
}

const ticketsPath = '/api/client/v1/tickets';
const statuses: TicketStatus[] = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'REJECTED'];
const priorities: TicketPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const types: TicketType[] = ['SIGN_BANK_CEP_STATEMENT', 'SIGN_DOCUMENT', 'PROVIDE_DOCUMENTS', 'CONFIRM',
  'QUESTION', 'CREDIT', 'DEPOSITS', 'USERS', 'PAYMENTS', 'EMERGENCY', 'GENERAL'];

function invalid(code: string): never { throw new ApiError(502, code); }
function ticket(value: TicketView): TicketView {
  if (!value || typeof value.id !== 'string' || typeof value.title !== 'string' ||
      typeof value.topic !== 'string' || !statuses.includes(value.status) ||
      !priorities.includes(value.priority) || !types.includes(value.type) ||
      typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string') {
    invalid('INVALID_TICKET_RESPONSE');
  }
  return value;
}
function message(value: TicketMessageView): TicketMessageView {
  if (!value || typeof value.id !== 'string' || typeof value.ticketId !== 'string' ||
      typeof value.content !== 'string' || typeof value.createdAt !== 'string' ||
      !['USER', 'MANAGER'].includes(value.authorType) || value.internalNote !== false) {
    invalid('INVALID_TICKET_MESSAGE_RESPONSE');
  }
  return value;
}
function attachment(value: TicketAttachmentView): TicketAttachmentView {
  if (!value || typeof value.id !== 'string' || typeof value.ticketId !== 'string' ||
      typeof value.messageId !== 'string' || typeof value.fileName !== 'string' ||
      !Number.isSafeInteger(value.sizeBytes) || value.sizeBytes <= 0) {
    invalid('INVALID_TICKET_ATTACHMENTS');
  }
  return value;
}

async function allPages<T>(path: string, validate: (value: T) => T, signal?: AbortSignal,
    filters: Record<string, string | undefined> = {}): Promise<T[]> {
  const results: T[] = [];
  for (let page = 0; page < 1000; page++) {
    signal?.throwIfAborted();
    const response = await api.get<TicketPage<T>>(path, { query: { ...filters, page, size: 100 }, signal });
    signal?.throwIfAborted();
    if (!response || !Array.isArray(response.content) || response.page !== page ||
        typeof response.last !== 'boolean' || !Number.isInteger(response.totalPages) ||
        response.totalPages < 0 || !Number.isInteger(response.totalElements) || response.totalElements < 0) {
      invalid('INVALID_TICKET_PAGINATION');
    }
    results.push(...response.content.map(validate));
    if (response.last) return results;
    if (response.content.length === 0 || page + 1 >= response.totalPages) invalid('INVALID_TICKET_PAGINATION');
  }
  return invalid('INVALID_TICKET_PAGINATION');
}

export function isActiveTicket(status: TicketStatus): boolean {
  return status === 'NEW' || status === 'ASSIGNED' || status === 'IN_PROGRESS';
}
export function listTickets(signal?: AbortSignal, filters: { status?: TicketStatus; query?: string } = {}): Promise<TicketView[]> {
  return allPages(ticketsPath, ticket, signal, filters);
}
export async function getTicket(id: string, signal?: AbortSignal): Promise<TicketView> {
  return ticket(await api.get<TicketView>(`${ticketsPath}/${encodeURIComponent(id)}`, { signal }));
}
export function getThread(id: string, signal?: AbortSignal): Promise<TicketMessageView[]> {
  return allPages(`${ticketsPath}/${encodeURIComponent(id)}/thread`, message, signal);
}
export async function createTicket(body: CreateTicketBody, signal?: AbortSignal): Promise<TicketView> {
  return ticket(await api.post<TicketView>(ticketsPath, body, { signal }));
}
export async function replyToTicket(id: string, content: string, signal?: AbortSignal): Promise<TicketMessageView> {
  return message(await api.post<TicketMessageView>(`${ticketsPath}/${encodeURIComponent(id)}/reply`, { content }, { signal }));
}
export async function closeTicket(id: string, rating?: number, feedback?: string, signal?: AbortSignal): Promise<TicketView> {
  return ticket(await api.put<TicketView>(`${ticketsPath}/${encodeURIComponent(id)}/close`, { rating, feedback }, { signal }));
}
export async function listTicketTypes(signal?: AbortSignal): Promise<TicketTypeView[]> {
  const result = await api.get<TicketTypeView[]>('/api/v1/ticket-types', { signal });
  if (!Array.isArray(result) || result.some(v => !v || !types.includes(v.code) ||
      typeof v.nameUk !== 'string' || typeof v.nameEn !== 'string')) invalid('INVALID_TICKET_TYPES');
  return result;
}
export async function listTicketTopics(type?: TicketType, signal?: AbortSignal): Promise<TicketTopicView[]> {
  const result = await api.get<TicketTopicView[]>('/api/v1/ticket-topics', { query: { type }, signal });
  if (!Array.isArray(result) || result.some(v => !v || typeof v.code !== 'string' ||
      typeof v.nameUk !== 'string' || typeof v.nameEn !== 'string' || typeof v.active !== 'boolean')) {
    invalid('INVALID_TICKET_TOPICS');
  }
  return result.filter(v => v.active);
}
export async function listAttachments(ticketId: string, messageId: string, signal?: AbortSignal): Promise<TicketAttachmentView[]> {
  const result = await api.get<TicketAttachmentView[]>(`${ticketsPath}/${encodeURIComponent(ticketId)}/messages/${encodeURIComponent(messageId)}/attachments`, { signal });
  if (!Array.isArray(result)) invalid('INVALID_TICKET_ATTACHMENTS');
  return result.map(attachment);
}
export async function getTicketDetails(id: string, signal?: AbortSignal): Promise<TicketDetailsView> {
  const [item, messages] = await Promise.all([getTicket(id, signal), getThread(id, signal)]);
  const entries = await Promise.all(messages.map(async m => [m.id, await listAttachments(id, m.id, signal)] as const));
  return { ticket: item, messages, attachments: Object.fromEntries(entries) };
}
export function uploadAttachment(ticketId: string, messageId: string, file: File, signal?: AbortSignal): Promise<TicketAttachmentView> {
  if (file.size === 0 || file.size > 10 * 1024 * 1024) throw new ApiError(400, 'INVALID_ATTACHMENT_SIZE');
  const form = new FormData();
  form.append('file', file);
  return api.post<TicketAttachmentView>(`${ticketsPath}/${encodeURIComponent(ticketId)}/messages/${encodeURIComponent(messageId)}/attachments`, form, { signal }).then(attachment);
}
export async function downloadAttachment(ticketId: string, attachmentId: string, signal?: AbortSignal): Promise<Blob> {
  const response = await api.get<Response>(`${ticketsPath}/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(attachmentId)}`, { raw: true, signal });
  return response.blob();
}
