// In-app notification feed (/v1/notifications).

import { api } from './client';

export interface NotificationView {
  id: string;
  channel: string;
  category: string;
  title: string;
  text: string;
  priority: string;
  status: string; // includes READ once acknowledged
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
  readAt: string | null;
}

interface Page<T> {
  content: T[];
  totalElements: number;
}

export async function listNotifications(unreadOnly = false): Promise<NotificationView[]> {
  const page = await api.get<Page<NotificationView>>('/v1/notifications', {
    query: { unreadOnly, size: 50 },
  });
  return page.content ?? [];
}

export async function unreadCount(): Promise<number> {
  const res = await api.get<{ unread: number }>('/v1/notifications/unread-count');
  return res.unread ?? 0;
}

export function markRead(id: string): Promise<unknown> {
  return api.post(`/v1/notifications/${id}/read`);
}

export function markAllRead(): Promise<unknown> {
  return api.post('/v1/notifications/read-all');
}
