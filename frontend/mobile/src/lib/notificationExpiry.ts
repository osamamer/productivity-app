/** Extracts `expiresAt` from Expo notification data, including Android fallback extras where `body` is a JSON string. */
export function notificationExpiresAt(data: unknown): unknown {
  if (!data || typeof data !== 'object') return undefined;
  const record = data as { expiresAt?: unknown; body?: unknown };
  if (typeof record.expiresAt === 'string') return record.expiresAt;
  if (typeof record.body === 'string') {
    try {
      const parsed = JSON.parse(record.body) as { expiresAt?: unknown } | null;
      return parsed?.expiresAt;
    } catch {
      return undefined;
    }
  }
  if (record.body && typeof record.body === 'object') {
    return (record.body as { expiresAt?: unknown }).expiresAt;
  }
  return undefined;
}

/** Whether a notification with this `expiresAt` (ISO, or none) should be off the screen by `now`. */
export function hasNotificationExpired(expiresAt: unknown, now = Date.now()): boolean {
  if (typeof expiresAt !== 'string') return false;
  const time = Date.parse(expiresAt);
  return Number.isFinite(time) && time <= now;
}
