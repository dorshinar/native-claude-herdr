// tools/test.sh node test/daemon10-store.test.mjs
// The reducer (mod/store.js) with what the daemon says since the fifth pass's leftovers:
// a loop that stopped with the Claude Code that had its next wake-up.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState } from '../mod/store.js';

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const notices = state => state.items.filter(row => row.kind === 'notice');
const notes = state => notices(state).map(row => row.text);

// -- 5V1 ------------------------------------------------------------------------------------------

const LOST =
  'The loop stopped: its next wake-up was lost when Claude Code stopped or was restarted. To start it again, send';

test('a loop that stopped with its Claude Code is said in the conversation, with the command that starts it again', () => {
  const s = createState();
  put(s, 'b', { type: 'exit', code: 0 });
  put(s, 'b', {
    type: 'loop_lost',
    due: 1795119000000,
    prompt: '/loop check the deploy',
  });
  assert.deepEqual(notes(s), [`${LOST}: /loop check the deploy`]);
  const [row] = notices(s);
  assert.deepEqual([row.level, row.subtype], ['warning', 'loop']);
  // It says nothing of how Claude Code stands: asleep stays asleep.
  assert.equal(s.run.state, 'exited');
});

test('read back behind its message it is one row there, and the log said anew does not double it', () => {
  const s = createState();
  const line = { type: 'loop_lost', due: 5, prompt: '/loop check' };
  put(s, 'b', line);
  put(s, 'b', { type: 'reset', resume: 'S' });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 1 });
  put(s, 'h', {
    type: 'assistant',
    uuid: 'a1',
    message: {
      id: 'm1',
      role: 'assistant',
      content: [{ type: 'text', text: 'tick' }],
    },
  });
  put(s, 'b', line);
  put(s, 'b', { type: 'history_end', session_id: 'S' });
  assert.deepEqual(
    s.items.map(row => row.kind),
    ['text', 'notice']
  );
  assert.deepEqual(notes(s), [`${LOST}: /loop check`]);
});

test("a command that is not the loop's own line, or too long to read in a row, is not named", () => {
  const said = prompt => {
    const s = createState();
    put(s, 'b', { type: 'loop_lost', due: 5, prompt });
    return notes(s)[0];
  };
  const plain = `${LOST} its /loop command again.`;
  // No command known (an older call, a daemon that read none), or something that is no text.
  assert.equal(said(null), plain);
  assert.equal(said(undefined), plain);
  assert.equal(said(['/loop x']), plain);
  // Not a /loop line: sending it would run it once and start no loop.
  assert.equal(said('check the deploy'), plain);
  assert.equal(said('/looping check'), plain);
  assert.equal(said('<<autonomous-loop-dynamic>>'), plain);
  // The bare command is one.
  assert.equal(said('/loop'), `${LOST}: /loop`);
  // Long, or of several lines: the row would be a page, and cut it would not be the command.
  assert.equal(said(`/loop ${'x'.repeat(200)}`), plain);
  assert.equal(
    said(`/loop ${'x'.repeat(194)}`),
    `${LOST}: /loop ${'x'.repeat(194)}`
  );
  assert.equal(said('/loop check\nthe deploy'), plain);
  // Characters that do not show are written out, as everywhere a row names what Claude wrote.
  assert.equal(said('/loop a‮b'), `${LOST}: /loop a\\u{202E}b`);
});
