import { describe, expect, it } from 'vitest';
import { expiresIn, hasExpired } from './systemNotifications';

describe('notification expiry', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');

    it('treats a notification without an expiry as one that stays', () => {
        expect(hasExpired(undefined, now)).toBe(false);
        expect(hasExpired(null, now)).toBe(false);
    });

    it('has expired once its expiry has passed', () => {
        expect(hasExpired('2026-12-06T11:59:00Z', now)).toBe(true);
        expect(hasExpired('2026-12-06T12:01:00Z', now)).toBe(false);
    });

    it('expires app-raised notifications the given minutes from now', () => {
        expect(expiresIn(30, now)).toBe('2026-12-06T12:30:00.000Z');
    });
});
