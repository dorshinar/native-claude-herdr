// 21T4: the held line and the log's start, through the pane's real read loop (no
// `snapshotAt` written by the test).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { flush, holdClock, realPane, until } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const SHELL =
  'The pane was updated. The pane\'s helper for this conversation is updated too once the "!" command that still runs has ended, or after /exit, which puts the conversation to sleep and ends everything it still runs.';
const START = [
  ['b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }],
  ['c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' }],
  ['c', { type: 'system', subtype: 'session_state_changed', state: 'idle' }],
];

test("21T4: the held line waits for the log's start as the read loop brings it, and stands behind it", async () => {
  const { v, cx } = await realPane();
  const s = v.session;
  s.link = 'connecting';
  const open = [];
  farSide({
    bridge: {
      ensure: () => ({
        started: false,
        stale: true,
        holds: ['shells'],
        meta: { state: 'idle', shells: 1, session_id: 'S' },
      }),
      status: () => ({
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      }),
    },
    tail: call =>
      new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  s.run(cx);
  await until('the first read waits', () => open.length >= 1);
  // The daemon was asked and named the job; the log's start is still on its way.
  assert.deepEqual(
    [s.stale, s.held, Boolean(s.snapshotAt)],
    [true, 'shells', false]
  );
  for (let second = 0; second < 3; second += 1) {
    cx.elapse(1000);
    await flush();
    await flush();
  }
  assert.equal(v.error, null, "said before the log's start was read");
  assert.equal(v.heldTold.size, 0);
  // The start arrives, by the loop's own read.
  const first = open.shift();
  first.answer(
    piece(
      0,
      START.map(([k, d], i) => ({ s: i + 1, t: 1, k, d }))
    )
  );
  await until('the start is read', () => Boolean(s.snapshotAt));
  cx.elapse(1000);
  await flush();
  await flush();
  assert.equal(v.error, SHELL);
  // …and the lines that follow of the same Claude Code leave it.
  cx.elapse(1000);
  await flush();
  assert.equal(v.error, SHELL);
});
