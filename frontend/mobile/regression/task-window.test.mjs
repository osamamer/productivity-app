import assert from 'node:assert/strict';
import test from 'node:test';
import { taskBucket } from '../src/lib/date.ts';

const passport = { scheduledPerformDateTime: '2026-12-07T10:00:00', scheduledEndDate: '2026-12-10', completed: false };

test('a ranged task is today on every day of its window, upcoming before it and late only after it', () => {
  assert.equal(taskBucket(passport, '2026-12-06'), 'future');
  assert.equal(taskBucket(passport, '2026-12-07'), 'today');
  assert.equal(taskBucket(passport, '2026-12-10'), 'today');
  assert.equal(taskBucket(passport, '2026-12-11'), 'past');
});

test('a ranged task once done stays on the day it was done', () => {
  const done = { ...passport, completed: true, completionDateTime: '2026-12-08T18:00:00' };
  assert.equal(taskBucket(done, '2026-12-08'), 'today');
  assert.equal(taskBucket(done, '2026-12-09'), 'past');
});

test('a task without a range keeps its own day', () => {
  assert.equal(taskBucket({ scheduledPerformDateTime: '2026-12-07T10:00:00', completed: false }, '2026-12-08'), 'past');
});
