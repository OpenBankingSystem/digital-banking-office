// Realtime STOMP feed over the backend's shared broker.
//
// The HTTP handshake to /ws/** is open; the bearer JWT is presented on the STOMP CONNECT
// frame and verified server-side (StompAuthChannelInterceptor). The notification topic is
// per-user: /topic/notifications/sys-users/{sysUserId}.

import { Client, IMessage, StompSubscription } from '@stomp/stompjs';
import { WS_BASE_URL } from './config';
import { currentSysUserId, loadTokens } from './tokens';
import type { NotificationView } from './notifications';

function wsUrl(path: string): string {
  if (WS_BASE_URL) {
    return WS_BASE_URL.replace(/^http/, 'ws') + path;
  }
  // same-origin (dev proxy / reverse proxy forwards /ws)
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}${path}`;
}

export interface RealtimeHandle {
  deactivate: () => void;
}

/**
 * Subscribe to the authenticated user's live notification feed. Returns a handle whose
 * deactivate() tears the connection down. No-op (returns null) when unauthenticated.
 */
export function connectNotifications(onNotification: (n: NotificationView) => void): RealtimeHandle | null {
  const token = loadTokens()?.accessToken;
  const sysUserId = currentSysUserId();
  if (!token || !sysUserId) return null;

  let subscription: StompSubscription | null = null;

  const client = new Client({
    brokerURL: wsUrl('/ws/notifications'),
    connectHeaders: { Authorization: `Bearer ${token}` },
    reconnectDelay: 5000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect: () => {
      subscription = client.subscribe(
        `/topic/notifications/sys-users/${sysUserId}`,
        (message: IMessage) => {
          try {
            onNotification(JSON.parse(message.body) as NotificationView);
          } catch {
            /* ignore malformed frame */
          }
        },
      );
    },
  });

  client.activate();

  return {
    deactivate: () => {
      try {
        subscription?.unsubscribe();
      } catch {
        /* ignore */
      }
      void client.deactivate();
    },
  };
}

export interface ConversationRealtimeEvent {
  eventId: string;
  type: string;
  conversationId: string;
  sysUserId: string | null;
  occurredAt: string;
}

/**
 * Subscribe to the authenticated user's live messaging feed. Fires for any of the
 * user's conversations (new bank message, status change, …). Returns a handle whose
 * deactivate() tears the connection down. No-op (null) when unauthenticated.
 */
export function connectMessaging(onEvent: (e: ConversationRealtimeEvent) => void): RealtimeHandle | null {
  const token = loadTokens()?.accessToken;
  const sysUserId = currentSysUserId();
  if (!token || !sysUserId) return null;

  let subscription: StompSubscription | null = null;

  const client = new Client({
    brokerURL: wsUrl('/ws/messaging'),
    connectHeaders: { Authorization: `Bearer ${token}` },
    reconnectDelay: 5000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect: () => {
      subscription = client.subscribe(
        `/topic/messaging/sys-users/${sysUserId}`,
        (message: IMessage) => {
          try {
            onEvent(JSON.parse(message.body) as ConversationRealtimeEvent);
          } catch {
            /* ignore malformed frame */
          }
        },
      );
    },
  });

  client.activate();

  return {
    deactivate: () => {
      try {
        subscription?.unsubscribe();
      } catch {
        /* ignore */
      }
      void client.deactivate();
    },
  };
}
