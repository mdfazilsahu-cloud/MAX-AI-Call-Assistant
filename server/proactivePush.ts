import fs from 'fs';
import path from 'path';
import * as webpush from 'web-push';
import type { LanguageMode, PersonalityMode } from '../src/types/robot.ts';
import { containsSensitiveInfo, normalizeMemoryText } from '../src/services/memoryBrain.ts';

export interface StoredWebPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface ProactivePushSubscriptionRecord {
  subscription: StoredWebPushSubscription;
  preferredTime: string; // HH:MM (24h local user time)
  timezoneOffsetMinutes: number; // Date.getTimezoneOffset() value
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  userName?: string;
  topicHint?: string;
  lastSentDateKey?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProactivePushNotificationPayload {
  title: string;
  body: string;
  tag: string;
  topic: string;
  url: string;
}

interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

function getPushDataDir(): string {
  const override = process.env.PROACTIVE_PUSH_DIR?.trim();
  if (override) return path.resolve(override);
  return path.resolve(process.cwd(), '.data');
}

export function getLocalDateAndMinutesForOffset(
  nowMs: number,
  timezoneOffsetMinutes: number,
): { dateKey: string; totalMinutes: number } {
  // Date.prototype.getTimezoneOffset() is (UTC - local) in minutes, so local = UTC - offset
  const localMs = nowMs - timezoneOffsetMinutes * 60_000;
  const local = new Date(localMs);
  const year = local.getUTCFullYear();
  const month = String(local.getUTCMonth() + 1).padStart(2, '0');
  const day = String(local.getUTCDate()).padStart(2, '0');
  const totalMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return {
    dateKey: `${year}-${month}-${day}`,
    totalMinutes,
  };
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!match) return 9 * 60;
  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const mins = Math.min(59, Math.max(0, Number(match[2])));
  return hours * 60 + mins;
}

export function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export class ProactivePushManager {
  private vapidKeys: VapidKeyPair;
  private subscriptions = new Map<string, ProactivePushSubscriptionRecord>();
  private vapidConfigured = false;

  constructor() {
    this.vapidKeys = this.loadOrCreateVapidKeys();
    this.configureWebPush();
    this.loadSubscriptions();
  }

  private get vapidFilePath(): string {
    return path.join(getPushDataDir(), 'proactive-vapid.json');
  }

  private get subsFilePath(): string {
    return path.join(getPushDataDir(), 'proactive-push-subs.json');
  }

  private ensureDir(): void {
    const dir = getPushDataDir();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private loadOrCreateVapidKeys(): VapidKeyPair {
    const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
    const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
    if (envPub && envPriv) {
      return { publicKey: envPub, privateKey: envPriv };
    }

    try {
      if (fs.existsSync(this.vapidFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.vapidFilePath, 'utf8')) as Partial<VapidKeyPair>;
        if (typeof parsed.publicKey === 'string' && typeof parsed.privateKey === 'string') {
          return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
        }
      }
    } catch {
      // regenerate cleanly if corrupted
    }

    const generated = webpush.generateVAPIDKeys();
    try {
      this.ensureDir();
      fs.writeFileSync(
        this.vapidFilePath,
        JSON.stringify(
          {
            publicKey: generated.publicKey,
            privateKey: generated.privateKey,
          },
          null,
          2,
        ),
        { mode: 0o600 },
      );
    } catch {
      // continue in memory if disk write is unavailable
    }
    return generated;
  }

  private configureWebPush(): void {
    const contact =
      process.env.VAPID_SUBJECT?.trim() || 'mailto:proactive-push@robobuddy-max.local';
    try {
      webpush.setVapidDetails(contact, this.vapidKeys.publicKey, this.vapidKeys.privateKey);
      this.vapidConfigured = true;
    } catch {
      this.vapidConfigured = false;
    }
  }

  private loadSubscriptions(): void {
    try {
      if (!fs.existsSync(this.subsFilePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.subsFilePath, 'utf8')) as unknown;
      if (!Array.isArray(raw)) return;
      for (const item of raw) {
        const rec = item as ProactivePushSubscriptionRecord;
        if (
          rec?.subscription?.endpoint &&
          rec.subscription.keys?.p256dh &&
          rec.subscription.keys?.auth
        ) {
          this.subscriptions.set(rec.subscription.endpoint, rec);
        }
      }
    } catch {
      // ignore read errors
    }
  }

  private saveSubscriptions(): void {
    try {
      this.ensureDir();
      fs.writeFileSync(
        this.subsFilePath,
        JSON.stringify(Array.from(this.subscriptions.values()), null, 2),
        { mode: 0o600 },
      );
    } catch {
      // ignore persistence errors
    }
  }

  getCapabilities(): {
    supported: boolean;
    vapidPublicKey: string;
    activeSubscriptionsCount: number;
  } {
    return {
      supported: this.vapidConfigured,
      vapidPublicKey: this.vapidKeys.publicKey,
      activeSubscriptionsCount: this.subscriptions.size,
    };
  }

  subscribe(input: {
    subscription: StoredWebPushSubscription;
    preferredTime?: string;
    timezoneOffsetMinutes?: number;
    languageMode?: LanguageMode;
    personalityMode?: PersonalityMode;
    userName?: string;
    topicHint?: string;
  }): { ok: boolean; error?: string; record?: ProactivePushSubscriptionRecord } {
    const endpoint = typeof input.subscription?.endpoint === 'string'
      ? input.subscription.endpoint.trim()
      : '';
    const p256dh = typeof input.subscription?.keys?.p256dh === 'string'
      ? input.subscription.keys.p256dh.trim()
      : '';
    const auth = typeof input.subscription?.keys?.auth === 'string'
      ? input.subscription.keys.auth.trim()
      : '';

    if (!endpoint || !p256dh || !auth || !isValidPushEndpoint(endpoint)) {
      return {
        ok: false,
        error: 'A valid HTTPS Web Push subscription with p256dh and auth keys is required.',
      };
    }

    const existing = this.subscriptions.get(endpoint);
    const now = Date.now();
    const safeName =
      input.userName && !containsSensitiveInfo(input.userName).sensitive
        ? normalizeMemoryText(input.userName).slice(0, 40)
        : undefined;
    const safeTopic =
      input.topicHint && !containsSensitiveInfo(input.topicHint).sensitive
        ? normalizeMemoryText(input.topicHint).slice(0, 120)
        : undefined;

    const preferredTime =
      typeof input.preferredTime === 'string' && /^\d{2}:\d{2}$/.test(input.preferredTime)
        ? input.preferredTime
        : existing?.preferredTime || '09:00';

    const record: ProactivePushSubscriptionRecord = {
      subscription: { endpoint, keys: { p256dh, auth } },
      preferredTime,
      timezoneOffsetMinutes:
        typeof input.timezoneOffsetMinutes === 'number' &&
        Number.isFinite(input.timezoneOffsetMinutes)
          ? Math.max(-840, Math.min(840, Math.round(input.timezoneOffsetMinutes)))
          : existing?.timezoneOffsetMinutes ?? 0,
      languageMode: input.languageMode || existing?.languageMode || 'auto',
      personalityMode: input.personalityMode || existing?.personalityMode || 'friendly',
      ...(safeName ? { userName: safeName } : existing?.userName ? { userName: existing.userName } : {}),
      ...(safeTopic ? { topicHint: safeTopic } : existing?.topicHint ? { topicHint: existing.topicHint } : {}),
      ...(existing?.lastSentDateKey ? { lastSentDateKey: existing.lastSentDateKey } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    this.subscriptions.set(endpoint, record);
    this.saveSubscriptions();
    return { ok: true, record };
  }

  unsubscribe(endpoint: string): boolean {
    const clean = endpoint.trim();
    const removed = this.subscriptions.delete(clean);
    if (removed) {
      this.saveSubscriptions();
    }
    return removed;
  }

  getSubscription(endpoint: string): ProactivePushSubscriptionRecord | undefined {
    return this.subscriptions.get(endpoint.trim());
  }

  async sendNotificationToRecord(
    record: ProactivePushSubscriptionRecord,
    payload: ProactivePushNotificationPayload,
  ): Promise<{ sent: boolean; statusCode?: number; error?: string; expired?: boolean }> {
    if (!this.vapidConfigured) {
      return { sent: false, error: 'Server VAPID keys are not configured.' };
    }
    try {
      const result = await webpush.sendNotification(
        record.subscription,
        JSON.stringify(payload),
        { TTL: 60 * 60 * 6 },
      );
      return { sent: true, statusCode: result.statusCode };
    } catch (err) {
      const anyErr = err as { statusCode?: number; message?: string };
      const statusCode = anyErr?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        this.subscriptions.delete(record.subscription.endpoint);
        this.saveSubscriptions();
        return {
          sent: false,
          statusCode,
          expired: true,
          error: 'Push subscription expired and was removed.',
        };
      }
      return {
        sent: false,
        statusCode,
        error: anyErr?.message || 'Push delivery failed.',
      };
    }
  }

  async runDueScheduledPushes(
    buildPayload: (record: ProactivePushSubscriptionRecord, dateKey: string) => Promise<ProactivePushNotificationPayload>,
    nowMs: number = Date.now(),
  ): Promise<{ checked: number; sentCount: number }> {
    let checked = 0;
    let sentCount = 0;

    for (const record of Array.from(this.subscriptions.values())) {
      checked++;
      const { dateKey, totalMinutes } = getLocalDateAndMinutesForOffset(
        nowMs,
        record.timezoneOffsetMinutes,
      );
      if (record.lastSentDateKey === dateKey) {
        continue;
      }
      const scheduledMinutes = parseTimeToMinutes(record.preferredTime);
      if (totalMinutes < scheduledMinutes) {
        continue;
      }

      try {
        const payload = await buildPayload(record, dateKey);
        const delivery = await this.sendNotificationToRecord(record, payload);
        if (delivery.sent) {
          record.lastSentDateKey = dateKey;
          record.updatedAt = nowMs;
          this.subscriptions.set(record.subscription.endpoint, record);
          this.saveSubscriptions();
          sentCount++;
        }
      } catch {
        // Keep subscription and retry on next scheduler tick
      }
    }

    return { checked, sentCount };
  }
}
