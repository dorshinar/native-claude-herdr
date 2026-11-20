// tools/test.sh node test/mention11-watch.test.mjs
// 6Q7: the last thing a watch saw can ride on the news of its end. A command that ends
// right after its last line is told to Claude so (2.1.328, a session's own file, live:
// `for i in 1 2 3 4; do sleep 3; echo tock $i; done`): three notifications of an event,
// then one with <status>, the end's <summary> and the fourth <event>. Read as an end
// alone, the fourth event was neither shown nor counted ("3 events" for four).
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState } from '../mod/store.js';

const feed = (state, d, k = 'c') =>
  apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const told = (uuid, body) => ({
  type: 'user',
  uuid,
  origin: { kind: 'task-notification', producer: 'session-task' },
  message: {
    role: 'user',
    content: `<task-notification>\n${body}\n</task-notification>`,
  },
});
const EVENT = n =>
  `<task-id>b7x9</task-id>\n<summary>Monitor event: "tock counter"</summary>\n<event>tock ${n}</event>`;
const END =
  '<task-id>b7x9</task-id>\n<tool-use-id>toolu_1</tool-use-id>\n<output-file>/tmp/x/tasks/b7x9.output</output-file>\n<status>completed</status>\n<summary>Monitor "tock counter" stream ended</summary>';
const notes = state =>
  state.items
    .filter(row => row.kind === 'notice')
    .map(row => [row.text, row.status]);

test('6Q7 an event on the news of a watch’s end is shown and counted, before the end', () => {
  const state = createState();
  for (const n of [1, 2, 3]) feed(state, told(`e${n}`, EVENT(n)));
  feed(state, told('end', `${END}\n<event>tock 4</event>`));
  assert.equal(state.tasks.get('b7x9').events, 4);
  assert.equal(state.tasks.get('b7x9').lastEvent, 'tock 4');
  assert.equal(state.tasks.get('b7x9').status, 'completed');
  assert.deepEqual(notes(state), [
    ['tock counter: tock 1', 'event'],
    ['tock counter: tock 2', 'event'],
    ['tock counter: tock 3', 'event'],
    ['tock counter: tock 4', 'event'],
    ['Monitor "tock counter" stream ended', 'completed'],
  ]);
});

test('6Q7 an end with nothing on it is an end alone, and an event alone leaves the watch going', () => {
  const state = createState();
  for (const n of [1, 2]) feed(state, told(`e${n}`, EVENT(n)));
  assert.equal(state.tasks.get('b7x9').status ?? null, null);
  feed(state, told('end', END));
  assert.equal(state.tasks.get('b7x9').events, 2);
  assert.equal(state.tasks.get('b7x9').status, 'completed');
  assert.deepEqual(notes(state).slice(2), [
    ['Monitor "tock counter" stream ended', 'completed'],
  ]);
});
