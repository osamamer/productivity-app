const test = require('node:test');
const assert = require('node:assert/strict');
const { reconcile, resolveRing } = require('../src/alarmQueue');
const alarm = { key: 'wake:2026-12-16', at: new Date(1000).toISOString(), options: { snoozeMinutes: 1, maxSnoozes: 1 } };

test('sync removes obsolete alarms while retaining rings and snoozes until dismissed', () => {
    let state = reconcile(null, 'a', [alarm], 0);
    assert.equal(reconcile(state, 'a', [], 900).items.length, 0);
    state = reconcile(state, 'a', [], 1000);
    resolveRing(state, alarm.key, 'snooze', 1000);
    state = reconcile(state, 'a', [], 2000);
    resolveRing(state, alarm.key, 'snooze', 61000);
    assert.equal(state.items[0].due, 61000);
    resolveRing(state, alarm.key, 'dismiss', 61000);
    assert.deepEqual(state.pending, [alarm.key]);
    assert.equal(reconcile(state, 'a', [alarm], 62000).items.length, 0);
    assert.deepEqual(reconcile(state, 'b', [], 62000).pending, []);
});
