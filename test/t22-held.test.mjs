// 22H1: the held line and a log read in more than one piece: a later piece's start of
// Claude Code took a line said after the first piece for one of the past, for good.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { flush, holdClock, realPane, until } from './stubs/pane.mjs';

await import('../mod/main.js');
holdClock();

const SHELL =
  'The pane was updated. The pane\'s helper for this conversation is updated too once the "!" command that still runs has ended, or after /exit, which puts the conversation to sleep and ends everything it still runs.';
const line = (s, k, d, t = s * 1000) => ({ s, t, k, d });
const START = (from, resume) => [
  line(from, 'b', { type: 'spawn', cwd: '/w', model: 'm', resume }),
  line(from + 1, 'c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' }),
  line(from + 2, 'c', { type: 'system', subtype: 'session_state_changed', state: 'idle' }),
];
const FIRST = [line(1, 'b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }), ...START(2, null)];
// Later in the log Claude Code was started again (a sleep and a wake).
const LATER = START(5, 'S');

for (const pieces of [3])
  test(`22H1: the held line stands behind a log read in ${pieces} piece(s) that has a later start`, async () => {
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
        status: () => ({ alive: true, log: true, meta: { state: 'idle', session_id: 'S' } }),
      },
      tail: call => new Promise(resolve => open.push({ ...call, answer: resolve })),
    });
    const second = async () => {
      cx.elapse(1000);
      await flush();
      await flush();
    };
    s.run(cx);
    await until('the first read waits', () => open.length >= 1);
    if (pieces === 1) open.shift().answer(piece(0, [...FIRST, ...LATER]));
    else {
      const one = piece(0, FIRST, { more: true });
      open.shift().answer(one);
      await until('the start is read', () => Boolean(s.snapshotAt));
      await second();
      // Not said while more of the log is on its way.
      assert.equal(v.error, null);
      await until('the next read waits', () => open.length >= 1);
      // A middle piece with nothing of a start in it, more still to come.
      const two = piece(one[0].o, [line(4, 'c', { type: 'system', subtype: 'session_state_changed', state: 'idle' })], { more: true });
      open.shift().answer(two);
      await second();
      await second();
      assert.equal(v.error, null, 'not said between the second piece and the third');
      await until('the third read waits', () => open.length >= 1);
      open.shift().answer(piece(two[0].o, LATER));
    }
    await until('the log is read', () => Boolean(s.snapshotAt) && !s.behind);
    await second();
    await second();
    assert.equal(v.error, SHELL);
    await second();
    assert.equal(v.error, SHELL);
  });
