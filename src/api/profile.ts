// Security profile: active sessions (/v1/auth/sessions) and trusted devices (/v1/devices).

import { api } from './client';

/** Client projection from obs-user-profile-service; uses the base access token. */
export interface UserProfileResponse {
  firstName: string;
  lastName: string;
  middleName: string;
  firstNameLatin: string;
  lastNameLatin: string;
  middleNameLatin: string;
  email: string;
  phoneNum: string;
  photoAvailable: boolean;
  version: number;
}

export function getUserProfile(signal?: AbortSignal): Promise<UserProfileResponse> {
  return api.get<UserProfileResponse>('/api/web/v1/users/me', { signal });
}

export interface SessionView {
  sessionId: string;
  deviceType: string | null;
  deviceId: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string | null;
  current: boolean;
}

export interface DeviceResponse {
  id: string;
  installId: string;
  platform: string;
  model: string | null;
  displayName: string | null;
  status: string;
  biometricEnabled: boolean;
  trustedAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
}

export function listSessions(): Promise<SessionView[]> {
  return api.get<SessionView[]>('/v1/auth/sessions');
}

export function revokeSession(sessionId: string): Promise<unknown> {
  return api.delete(`/v1/auth/sessions/${sessionId}`);
}

export function revokeAllSessions(): Promise<unknown> {
  return api.delete('/v1/auth/sessions');
}

export function listDevices(): Promise<DeviceResponse[]> {
  return api.get<DeviceResponse[]>('/v1/devices');
}
