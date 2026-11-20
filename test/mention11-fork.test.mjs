// tools/test.sh node test/mention11-fork.test.mjs
// 6C7: "Fork from here" in the Rewind sheet goes on in a copy of the conversation as it
// was before that message, and said nothing of a copy: the line pane11 added for /fork
// went by the start's reason, which is "rewind" here. The daemon's word on a start over
// now says that it is a copy (`copy`), whatever the reason.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const put = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const notes = s => s.items.filter(row => row.kind === 'notice').map(row => row.text);
const COPY = 'From here on you are in a copy of the conversation. The original stays in /resume.';

// What the daemon writes when the conversation is started over: its word, then what the
// conversation's file holds up to where it was cut, then the new Claude Code.
function startedOver(s, word) {
  put(s, 'b', { type: 'reset', resume: 'S', at: 'a1', ...word });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 1 });
  put(s, 'h', { type: 'user', uuid: 'u1', message: { role: 'user', content: 'first' } });
  put(s, 'b', { type: 'history_end' });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
}

test('6C7 "Fork from here" says, under what the copy starts with, that the pane goes on in a copy', () => {
  const s = createState();
  startedOver(s, { reason: 'rewind', copy: true });
  assert.deepEqual(notes(s), [COPY]);
  assert.deepEqual(s.items.map(row => row.kind), ['user', 'notice']);
  // A copy that has not begun, started again (/restart, Wake): it is one still.
  const again = createState();
  startedOver(again, { reason: 'restart', copy: true });
  assert.deepEqual(notes(again), [COPY]);
});

test('6C7 a rewind in the conversation itself says nothing of a copy', () => {
  const s = createState();
  startedOver(s, { reason: 'rewind' });
  assert.deepEqual(notes(s), []);
});
