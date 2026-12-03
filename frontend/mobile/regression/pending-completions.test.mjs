import assert from 'node:assert/strict';
import test from 'node:test';
import { PendingCompletions } from '../src/lib/pendingCompletions.ts';

const stale = [{ taskId: 'a', completed: false }];

test('a list loaded while a completion is being saved keeps the task done', () => {
  const pending = new PendingCompletions();
  pending.start('a', true);
  assert.equal(pending.applyTo(stale, 1)[0].completed, true);
});

test('a load that began before the save finished is corrected; a later one is trusted', () => {
  const pending = new PendingCompletions();
  pending.start('a', true);
  pending.saved('a', 4);
  assert.equal(pending.applyTo(stale, 4)[0].completed, true);
  assert.equal(pending.applyTo(stale, 5)[0].completed, false);
});

test('a failed save no longer changes loaded lists', () => {
  const pending = new PendingCompletions();
  pending.start('a', true);
  pending.discard('a');
  assert.equal(pending.applyTo(stale, 1)[0].completed, false);
});
