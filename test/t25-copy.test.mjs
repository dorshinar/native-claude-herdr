// tools/test.sh node test/t25-copy.test.mjs
// 25T5, mod/store.js, the `reset` line (the lens' d03, lived every test): a daemon of
// an earlier build names a copy by the start's reason alone (`reason: "fork"`, no
// `copy`): the store's own comment. No test read such a line, so the half of the rule
// that reads it could go unseen: a log an earlier build wrote (a daemon that still
// runs across an install, a log read back) lost the one line that says "From here on
// you are in a copy of the conversation".
// What backs the shape: the daemon wrote `reason` alone until `copy` came (bridge.py
// `start_over` writes both today: test/test_rows12.py); the reasons are the daemon's
// own words (`clear`, `resume`, `fork`, `worktree`, `rewind`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const put = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const notes = s =>
  s.items.filter(row => row.kind === 'notice').map(row => row.text);
const COPY =
  'From here on you are in a copy of the conversation. The original stays in /resume.';

test("an earlier build's daemon starts a copy and says so by the reason alone: the pane says once that it goes on in a copy", () => {
  const s = createState();
  put(s, 'b', { type: 'reset', resume: 'S', reason: 'fork' });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  assert.deepEqual(notes(s), [COPY]);
  // Another Claude Code in the same daemon: nothing twice.
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  assert.deepEqual(notes(s), [COPY]);
});

test('a start over for any other reason, with no word of a copy, says nothing of one', () => {
  for (const reason of ['clear', 'resume', 'worktree', 'rewind', undefined]) {
    const s = createState();
    put(s, 'b', { type: 'reset', resume: 'S', ...(reason ? { reason } : {}) });
    put(s, 'b', { type: 'spawn', cwd: '/w' });
    assert.deepEqual(notes(s), [], String(reason));
  }
  // (Today's daemon: "Fork from here" in the Rewind sheet is a copy for the reason
  // "rewind", and says `copy`.)
  const s = createState();
  put(s, 'b', { type: 'reset', resume: 'S', reason: 'rewind', copy: true });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  assert.deepEqual(notes(s), [COPY]);
});
