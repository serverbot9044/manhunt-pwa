import type { GameRules, GroupPreset, PlayerProfile, RoomStateSnapshot, Zone } from '@shared/types';

export interface SavedSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  nickname: string;
  avatarEmoji: string;
  color: string;
}

const SESSION_KEY = 'manhunt_session_v1';
const PROFILE_PREF_KEY = 'manhunt_profile_pref_v1';

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.roomCode && parsed?.playerId && parsed?.sessionToken) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function saveProfilePref(pref: { nickname: string; avatarEmoji: string; color: string }): void {
  try {
    localStorage.setItem(PROFILE_PREF_KEY, JSON.stringify(pref));
  } catch {
    // ignore
  }
}

export function loadProfilePref(): { nickname: string; avatarEmoji: string; color: string } | null {
  try {
    const raw = localStorage.getItem(PROFILE_PREF_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface JoinResult {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  snapshot: RoomStateSnapshot;
}

export function createRoom(input: {
  name?: string;
  nickname: string;
  avatarEmoji: string;
  color: string;
  rules: GameRules;
  groupId?: string;
  zones?: Zone[];
}): Promise<JoinResult> {
  return apiJson<JoinResult>('/api/rooms', { method: 'POST', body: JSON.stringify(input) });
}

export function joinRoom(input: {
  code: string;
  nickname: string;
  avatarEmoji?: string;
  color?: string;
  playerId?: string;
  sessionToken?: string;
}): Promise<JoinResult> {
  return apiJson<JoinResult>(`/api/rooms/${encodeURIComponent(input.code.toUpperCase())}/join`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function sendRoomAction(input: {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  type: string;
  payload?: any;
}): Promise<{ ok: boolean; snapshot: RoomStateSnapshot }> {
  return apiJson(`/api/rooms/${encodeURIComponent(input.roomCode)}/action`, {
    method: 'POST',
    body: JSON.stringify({
      playerId: input.playerId,
      sessionToken: input.sessionToken,
      type: input.type,
      payload: input.payload,
    }),
  });
}

export function fetchRecap(roomCode: string, playerId: string, sessionToken: string): Promise<any> {
  return apiJson(
    `/api/rooms/${encodeURIComponent(roomCode)}/recap?playerId=${encodeURIComponent(playerId)}`,
    { headers: { 'x-session-token': sessionToken } }
  );
}

export function fetchGroups(): Promise<{ groups: GroupPreset[] }> {
  return apiJson('/api/groups');
}

export function createGroup(input: { name: string; rules: GameRules; zones: Zone[] }): Promise<{ group: GroupPreset }> {
  return apiJson('/api/groups', { method: 'POST', body: JSON.stringify(input) });
}

export function fetchProfile(id: string): Promise<{ profile: PlayerProfile }> {
  return apiJson(`/api/profiles/${encodeURIComponent(id)}`);
}

export function fetchVapidPublicKey(): Promise<{ publicKey: string }> {
  return apiJson('/api/push/vapid-public-key');
}

export function registerPushSubscription(input: {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  subscription: PushSubscriptionJSON;
}): Promise<{ ok: boolean }> {
  return apiJson('/api/push/subscribe', { method: 'POST', body: JSON.stringify(input) });
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
