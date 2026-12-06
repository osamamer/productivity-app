/** Whether a notification with this `expiresAt` (ISO, or none) should be off the screen by `now`. */
export function hasNotificationExpired(expiresAt: unknown, now = Date.now()): boolean {
  if (typeof expiresAt !== 'string') return false;
  const time = Date.parse(expiresAt);
  return Number.isFinite(time) && time <= now;
}
