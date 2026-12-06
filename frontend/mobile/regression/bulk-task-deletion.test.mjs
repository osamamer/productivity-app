import assert from 'node:assert/strict';
import test from 'node:test';
import { hasRecurringTask, planBulkTaskDeletion } from '../src/lib/bulkTaskDeletion.ts';

const oneOff = { taskId: 'plain', taskSeriesId: null, seriesOccurrenceAt: null };
const footcareMon = { taskId: 'foot-mon', taskSeriesId: 'footcare', seriesOccurrenceAt: '2026-12-07T12:00:00' };
const footcareSun = { taskId: 'foot-sun', taskSeriesId: 'footcare', seriesOccurrenceAt: '2026-12-06T12:00:00' };
const skinoren = { taskId: 'skin', taskSeriesId: 'skinoren', seriesOccurrenceAt: '2026-12-06T19:00:00' };

test('a selection needs the recurring question only when it holds a recurring task', () => {
  assert.equal(hasRecurringTask([oneOff]), false);
  assert.equal(hasRecurringTask([oneOff, skinoren]), true);
});

test('deleting occurrences removes only the selected dates and leaves every series in place', () => {
  assert.deepEqual(planBulkTaskDeletion([oneOff, footcareMon, footcareSun], 'occurrence'), [
    { kind: 'task', taskId: 'plain' },
    { kind: 'occurrence', taskId: 'foot-mon' },
    { kind: 'occurrence', taskId: 'foot-sun' },
  ]);
});

test('deleting whole series sends one request per series, never one per selected occurrence', () => {
  assert.deepEqual(planBulkTaskDeletion([footcareMon, footcareSun, skinoren], 'series'), [
    { kind: 'series', taskId: 'foot-sun' },
    { kind: 'series', taskId: 'skin' },
  ]);
});

test('deleting future occurrences starts after the earliest selected occurrence of each series', () => {
  assert.deepEqual(planBulkTaskDeletion([oneOff, footcareMon, footcareSun], 'future'), [
    { kind: 'task', taskId: 'plain' },
    { kind: 'future', taskId: 'foot-sun' },
  ]);
});
