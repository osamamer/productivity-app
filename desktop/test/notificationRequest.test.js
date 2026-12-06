const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeNotificationRequest } = require('../src/notificationRequest');

test('a notification from the page keeps its text, tag and in-app target', () => {
    assert.deepEqual(
        sanitizeNotificationRequest({ title: 'Break time', body: 'Stretch', tag: 'productivity-1', targetUrl: '/tasks/1' }),
        { title: 'Break time', body: 'Stretch', tag: 'productivity-1', targetUrl: '/tasks/1', expiresAt: null },
    );
});

test('an expiry is kept as a time, and anything unreadable means the notification stays', () => {
    assert.equal(sanitizeNotificationRequest({ title: 'x', expiresAt: '2026-12-06T12:00:00Z' }).expiresAt,
        Date.parse('2026-12-06T12:00:00Z'));
    assert.equal(sanitizeNotificationRequest({ title: 'x', expiresAt: 'soon' }).expiresAt, null);
    assert.equal(sanitizeNotificationRequest({ title: 'x', expiresAt: 5 }).expiresAt, null);
});

test('a notification needs a title', () => {
    assert.equal(sanitizeNotificationRequest({ title: '   ' }), null);
    assert.equal(sanitizeNotificationRequest(null), null);
});

test('clicking can only open a page inside the app', () => {
    assert.equal(sanitizeNotificationRequest({ title: 'x', targetUrl: 'https://example.com' }).targetUrl, null);
    assert.equal(sanitizeNotificationRequest({ title: 'x', targetUrl: '//example.com/tasks' }).targetUrl, null);
    assert.equal(sanitizeNotificationRequest({ title: 'x', targetUrl: '/calendar?event=2' }).targetUrl, '/calendar?event=2');
});

test('oversized text is trimmed and missing fields become empty', () => {
    const notification = sanitizeNotificationRequest({ title: 'a'.repeat(500), body: 42 });
    assert.equal(notification.title.length, 200);
    assert.equal(notification.body, '');
    assert.equal(notification.tag, null);
});
