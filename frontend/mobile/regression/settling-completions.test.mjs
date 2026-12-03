import assert from 'node:assert/strict';
import test from 'node:test';
import { settlingTaskIds, showSettlingAsDone, standInsForSettling } from '../../shared/settlingCompletions.ts';

const open = { taskId: 'open', completed: false };
const done = { taskId: 'done', completed: true };

test('a task just completed is laid out as open but shown as done', () => {
  const settling = settlingTaskIds([open, done], new Set(['done']));
  const laidOut = standInsForSettling([open, done], settling);
  assert.deepEqual(laidOut.map(task => task.completed), [false, false]);

  const shown = showSettlingAsDone([
    { kind: 'task', task: laidOut[1] },
    { kind: 'group', tasks: laidOut },
  ], settling);
  assert.equal(shown[0].task.completed, true);
  assert.deepEqual(shown[1].tasks.map(task => task.completed), [false, true]);
});

test('a held task that was reopened stays open', () => {
  assert.equal(settlingTaskIds([open], new Set(['open'])).size, 0);
});

test('lists keep their identity when nothing is settling', () => {
  const tasks = [open, done];
  assert.equal(standInsForSettling(tasks, new Set()), tasks);
});
