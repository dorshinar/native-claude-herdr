// The reducer (mod/store.js) after the fourth pass of the reviews: a message typed ahead
// that a new conversation gave back, why Claude Code was put to sleep, the one size of
// the context, an agent's step whose call has no row, what a conversation read back from
// its file says as it said live.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, applyLines, createState } from '../mod/store.js';

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const line = (k, d) => JSON.stringify({ s: (seq += 1), t: 1000 + seq, k, d });
const stream = (event, parent = null) => ({
  type: 'stream_event',
  parent_tool_use_id: parent,
  event,
});
const INIT = {
  type: 'system',
  subtype: 'init',
  session_id: 'S',
  model: 'claude-x',
};
const started = () => {
  const state = createState();
  put(state, 'c', INIT);
  return state;
};
const notes = state =>
  state.items.filter(row => row.kind === 'notice').map(row => row.text);

// -- 4D1 ------------------------------------------------------------------------------------------

test('a message typed ahead that /clear gave back is still for the box when both came in one read', () => {
  // The daemon tells Claude Code to give back what waits (`cancelled`) before it ends it
  // for a new conversation: the box takes the words out at the next frame. With the
  // `cancelled` and the new conversation's first line in one read (a hidden tab, a slow
  // link) there was no frame in between, and the words were in no box and in no turn.
  const s = started();
  const log = [
    line('c', stream({ type: 'message_start', message: { id: 'busy' } })),
    line('u', {
      type: 'user',
      uuid: 'ahead',
      text: 'and then run the tests',
      images: [],
      files: [],
    }),
    line('c', {
      type: 'command_lifecycle',
      command_uuid: 'ahead',
      state: 'queued',
    }),
    line('c', {
      type: 'command_lifecycle',
      command_uuid: 'ahead',
      state: 'cancelled',
    }),
    line('b', { type: 'exit', code: 0 }),
    line('b', { type: 'reset', resume: null, reason: 'clear' }),
    line('b', { type: 'spawn', cwd: '/w' }),
  ];
  applyLines(s, log.join('\n'));
  assert.deepEqual(
    s.returned.map(r => [r.uuid, r.text, r.reason]),
    [['ahead', 'and then run the tests', 'cancelled']]
  );
  // Nothing else of the old conversation is kept with it.
  assert.deepEqual([s.items.length, s.queue.length], [0, 0]);
});

// -- 4W5 ------------------------------------------------------------------------------------------

const reaped = more => {
  const s = started();
  put(s, 'b', {
    type: 'reaped',
    quiet_s: 86401,
    background: 0,
    scheduled: false,
    ...more,
  });
  return s;
};

test('a conversation stopped because nobody looked for a day says so, whatever it was at', () => {
  // (A card left over a weekend came back as "asleep" with no reason.)
  const s = reaped({});
  assert.deepEqual(notes(s), [
    'Claude Code was stopped: nobody had looked for a day.',
  ]);
  assert.equal(s.run.state, 'stopped');
  // What ended with it is said behind that, in days and not in minutes.
  assert.deepEqual(notes(reaped({ background: 2 })), [
    'Claude Code was stopped: nobody had looked for a day. 2 background tasks ended with it.',
  ]);
  assert.deepEqual(notes(reaped({ scheduled: true })), [
    'Claude Code was stopped: nobody had looked for a day. Its schedule ended with it.',
  ]);
});

test('a conversation at rest that was put to sleep after its half hour says nothing', () => {
  // (Nothing ended with it: the next message wakes it. A line at every sleep would be noise.)
  for (const quiet_s of [301, 1801])
    assert.deepEqual(notes(reaped({ quiet_s })), [], String(quiet_s));
});
