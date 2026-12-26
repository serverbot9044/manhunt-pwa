import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import type { Player, PushSubscriptionJSON, Room } from '../shared/types.js';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

const KEYS_FILE = path.resolve(process.cwd(), '.vapid-keys.json');
let vapidKeys: VapidKeys | null = null;

export function initWebPush(): VapidKeys {
  if (vapidKeys) return vapidKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY;
  const envPriv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:manhunt-pwa@example.com';

  if (envPub && envPriv) {
    vapidKeys = { publicKey: envPub, privateKey: envPriv };
  } else if (fs.existsSync(KEYS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
      if (parsed.publicKey && parsed.privateKey) {
        vapidKeys = parsed;
      }
    } catch {
      // regenerate below
    }
  }

  if (!vapidKeys) {
    vapidKeys = webpush.generateVAPIDKeys();
    try {
      fs.writeFileSync(KEYS_FILE, JSON.stringify(vapidKeys, null, 2), 'utf8');
      console.log('[push] Generated and cached new VAPID keys in .vapid-keys.json');
    } catch (err: any) {
      console.warn('[push] Could not persist VAPID keys to disk:', err?.message);
    }
  }

  webpush.setVapidDetails(subject, vapidKeys.publicKey, vapidKeys.privateKey);
  return vapidKeys;
}

export function getPublicVapidKey(): string {
  return initWebPush().publicKey;
}

export async function sendPushToPlayer(
  player: Player,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<boolean> {
  if (!player.pushSubscription?.endpoint) return false;
  initWebPush();
  try {
    await webpush.sendNotification(
      player.pushSubscription as webpush.PushSubscription,
      JSON.stringify(payload),
      { TTL: 120 }
    );
    return true;
  } catch (err: any) {
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      player.pushSubscription = null;
    }
    return false;
  }
}

export async function sendPushToRoom(
  room: Room,
  payload: { title: string; body: string; url?: string; tag?: string },
  predicate?: (p: Player) => boolean
): Promise<void> {
  const targets = Object.values(room.players).filter((p) => {
    if (!p.pushSubscription) return false;
    return predicate ? predicate(p) : true;
  });
  await Promise.allSettled(
    targets.map((p) =>
      sendPushToPlayer(p, {
        ...payload,
        url: payload.url || `/?room=${room.code}`,
      })
    )
  );
}

export function isValidPushSubscription(sub: any): sub is PushSubscriptionJSON {
  return (
    sub &&
    typeof sub.endpoint === 'string' &&
    sub.keys &&
    typeof sub.keys.p256dh === 'string' &&
    typeof sub.keys.auth === 'string'
  );
}
