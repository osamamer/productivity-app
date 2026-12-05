import assert from 'node:assert/strict';
import test from 'node:test';
import { allDayTasksComplete } from '../../shared/dayCompletion.ts';

test('a day without tasks is not finished', () => {
  assert.equal(allDayTasksComplete([]), false);
});

test('a day with one task left is not finished', () => {
  assert.equal(allDayTasksComplete([{ completed: true }, { completed: false }]), false);
});

test('a day with every task completed is finished', () => {
  assert.equal(allDayTasksComplete([{ completed: true }, { completed: true }]), true);
});
