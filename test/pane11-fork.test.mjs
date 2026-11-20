// tools/test.sh node test/pane11-fork.test.mjs
// After /fork the pane goes on in a copy of the conversation, and nothing on screen said
// so: the rows and the header were the original's. Only the next message, or /terminal's
// refusal, showed it. One line of the conversation says it, where the copy begins.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const put = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const notes = s => s.items.filter(row => row.kind === 'notice').map(row => row.text);

const COPY = 'From here on you are in a copy of the conversation. The original stays in /resume.';
// What the daemon writes when the conversation is started over: its word, then what the
// conversation's file holds, then the new Claude Code.
function startedOver(s, reason) {
  put(s, 'b', { type: 'reset', resume: 'S', reason, at: null });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 1 });
  put(s, 'h', { type: 'user', uuid: 'u1', message: { role: 'user', content: 'first' } });
  put(s, 'b', { type: 'history_end' });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
}

test('6W15 after /fork the conversation says, under what was said so far, that the pane goes on in a copy', () => {
  const s = createState();
  startedOver(s, 'fork');
  assert.deepEqual(notes(s), [COPY]);
  assert.deepEqual(
    s.items.map(row => row.kind),
    ['user', 'notice'],
    'after the history, where the copy begins'
  );
  assert.equal(s.items.at(-1).level, 'info');
  // What is said next comes under it.
  put(s, 'u', { type: 'user', uuid: 'u2', text: 'go on', images: [], files: [] });
  assert.deepEqual(s.items.map(row => row.kind), ['user', 'notice', 'user']);
});

test('6W15 any other start over says nothing of a copy', () => {
  for (const reason of ['wake', 'resume', 'restart', 'rewind', undefined]) {
    const s = createState();
    startedOver(s, reason);
    assert.deepEqual(notes(s), [], String(reason));
  }
  // Nor does the daemon that starts next: it reads the copy's own file.
  const s = createState();
  startedOver(s, 'fork');
  put(s, 'b', { type: 'bridge' });
  put(s, 'b', { type: 'history_begin', session_id: 'S2', count: 1 });
  put(s, 'b', { type: 'history_end' });
  assert.deepEqual(notes(s), []);
});
