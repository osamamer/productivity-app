import assert from 'node:assert/strict';
import test from 'node:test';
import { replaceStandIns, settlingTaskIds, standInsForSettling } from '../../shared/settlingCompletions.ts';

const open = { taskId: 'open', completed: false };
const done = { taskId: 'done', completed: true };

test('a task just completed is laid out as open but shown as done', () => {
  const settling = settlingTaskIds([open, done], new Map([['done', false]]));
  const laidOut = standInsForSettling([open, done], settling);
  assert.deepEqual(laidOut.map(task => task.completed), [false, false]);

  const shown = replaceStandIns([
    { kind: 'task', task: laidOut[1] },
    { kind: 'group', tasks: laidOut },
  ], settling);
  assert.equal(shown[0].task.completed, true);
  assert.deepEqual(shown[1].tasks.map(task => task.completed), [false, true]);
});

test('a task just reopened is laid out as done but shown as open', () => {
  const settling = settlingTaskIds([open, done], new Map([['open', true]]));
  const laidOut = standInsForSettling([open, done], settling);
  assert.deepEqual(laidOut.map(task => task.completed), [true, true]);
  assert.equal(replaceStandIns([{ kind: 'task', task: laidOut[0] }], settling)[0].task.completed, false);
});

test('a held task that was toggled back is laid out as it is', () => {
  assert.equal(settlingTaskIds([open], new Map([['open', false]])).size, 0);
});

test('lists keep their identity when nothing is settling', () => {
  const tasks = [open, done];
  assert.equal(standInsForSettling(tasks, new Set()), tasks);
});
