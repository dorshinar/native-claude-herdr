// tools/test.sh node test/rows12-copy.test.mjs
// 7B6: the line "From here on you are in a copy of the conversation…" was said by the
// daemon's word on a start over alone (`reset` with `copy`). A copy that has not had its
// first turn is a copy still when its daemon starts anew (a wake, the daemon replaced
// after an install) or its log starts over: the pane reads from a `bridge` line then,
// with nothing of what it showed, and the line was gone. The `bridge` line of such a
// slot says `copy` (test/test_rows12.py), and the store reads it as it reads `reset`.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const put = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const notes = s =>
  s.items.filter(row => row.kind === 'notice').map(row => row.text);
const COPY =
  'From here on you are in a copy of the conversation. The original stays in /resume.';

// What a daemon writes at its start (and when its log starts over): its word, the
// conversation so far from its file, then the Claude Code it starts (or the one that
// runs on, said again).
function daemonStarted(s, word = {}) {
  put(s, 'b', { type: 'bridge', version: 1, pid: 7, cwd: '/w', ...word });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 1 });
  put(s, 'h', {
    type: 'user',
    uuid: 'u1',
    message: { role: 'user', content: 'first' },
  });
  put(s, 'b', { type: 'history_end' });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
}

test('7B6 a copy that has not begun is said to be one again when its daemon starts anew', () => {
  const s = createState();
  // The copy is made: said once.
  put(s, 'b', { type: 'reset', resume: 'S', reason: 'fork', copy: true });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  assert.deepEqual(notes(s), [COPY]);
  // Its daemon starts anew before the copy's first turn: the rows are read again, and
  // the line with them, under what the copy starts with.
  daemonStarted(s, { copy: true });
  assert.deepEqual(notes(s), [COPY]);
  assert.deepEqual(
    s.items.map(row => row.kind),
    ['user', 'notice']
  );
  // The log starts over under it: the same.
  daemonStarted(s, { copy: true, again: 4096 });
  assert.deepEqual(notes(s), [COPY]);
  // Another Claude Code in the same daemon, with no word of a copy: nothing twice.
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  assert.deepEqual(notes(s), [COPY]);
});

test('7B6 a daemon that starts for a conversation that is itself says nothing of a copy', () => {
  const s = createState();
  daemonStarted(s);
  assert.deepEqual(notes(s), []);
  // Nor once the copy began: its daemon's next start names no copy, and what a start
  // over had said is not kept past a daemon's start.
  put(s, 'b', { type: 'reset', resume: 'S', reason: 'fork', copy: true });
  daemonStarted(s);
  assert.deepEqual(notes(s), []);
});

test('7B6 a copy whose conversation has no file any more is a new conversation: no word of a copy', () => {
  // (The daemon knows it only when it starts Claude Code, after its first word.)
  for (const first of [
    { type: 'bridge', version: 1, pid: 7, cwd: '/w', copy: true },
    { type: 'reset', resume: 'S', reason: 'fork', copy: true },
  ]) {
    const s = createState();
    put(s, 'b', first);
    put(s, 'b', { type: 'history', session_id: 'S', found: false, count: 0 });
    put(s, 'b', { type: 'spawn', cwd: '/w' });
    assert.deepEqual(notes(s), ["This conversation's file was not found: starting without its history."], first.type);
  }
});
