// tools/test.sh node test/link16-taken.test.mjs
// 9R1: `hc run` says the terminal's name is taken, the slot is asked who holds it, and
// one answer "no daemon" led straight to `hc kill`, `hc rm` and a second `hc run`. But a
// daemon holds its slot only once python has started and the helper is read, checked and
// compiled (0.1 s and more), and the question takes half as long: asked of a daemon that
// another start of the same conversation put under the name a moment ago (two panes of a
// slot after an install, both told to start), it says "no daemon" of one that is starting.
// The loser ended the winner's daemon and started another; where the winner's pane had a
// message waiting for that daemon's socket, a turn was cut. Now that answer is asked
// again, a second apart, and the terminal is ended only when the slot still says so
// after a few seconds.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const NONE = { alive: false, log: false, meta: null };
const ALIVE = { alive: true, log: true, meta: { state: 'idle', pid: 8 } };
// A daemon in its first moment holds the slot over what the one before left.
const OVER_THE_LAST = {
  alive: true,
  log: true,
  meta: { state: 'stopped', stopping: true, pid: 7 },
};
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  cwd: '/w',
  name: 'mc-t',
};
const TAKEN = { code: 1, stdout: '', stderr: 'error: the name mc-t is taken' };

async function seconds(s, cx, most, done = () => false) {
  for (let sec = 1; sec <= most; sec += 1) {
    cx.elapse(1000);
    s.tick();
    if (s.kick(false, cx)) s.run(cx);
    await settled();
    if (done()) return sec;
  }
  return null;
}
// A pane that opens on a slot nobody holds, and whose `hc run` finds the name taken:
// `status(n)` is what the slot answers to the n-th asking after that (the first asking of
// all, as the pane connects, says nobody is there). `ran()`: herdr-core's commands.
function taken(status, { always = false } = {}) {
  const counts = { status: 0, run: 0 };
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () =>
        (counts.status += 1) === 1 ? NONE : status(counts.status - 2),
      ensure: () => START,
    },
    tail: call =>
      call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {}),
    hc: async args =>
      args[0] === 'run' && ((counts.run += 1) === 1 || always) ? TAKEN : null,
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  return {
    far,
    s,
    cx,
    asked: () => counts.status - 1,
    // (What it started and ended. Its one question of the terminal under the name, at
    // the first "no daemon", is test/arm18-taken.test.mjs's: here that terminal runs.)
    ran: () => far.hc.map(args => args[0]).filter(did => did !== 'get'),
  };
}

test('the name is taken by a daemon that is starting: "no daemon" is asked again, and the daemon is left alone', async () => {
  // (0.1 s of a start against a question of 0.05 s: one answer too early.)
  const { far, s, cx, ran, asked } = taken(n => (n === 0 ? NONE : ALIVE));
  await settled();
  // (It ran `run, kill, rm, run` on the first answer.)
  assert.deepEqual([ran(), asked()], [['run'], 1]);
  assert.notEqual(await seconds(s, cx, 5, () => far.tails.length >= 1), null);
  assert.deepEqual(
    [ran(), asked(), s.link, s.error],
    [['run'], 2, 'live', null]
  );
  s.close();
});

test('one that takes seconds to start (a slow machine), and stands over what the last one left for a moment: left alone too', async () => {
  const said = [NONE, NONE, NONE, OVER_THE_LAST, ALIVE];
  const { far, s, cx, ran } = taken(n => said[Math.min(n, said.length - 1)]);
  await settled();
  assert.notEqual(await seconds(s, cx, 8, () => far.tails.length >= 1), null);
  assert.deepEqual([ran(), s.link, s.error], [['run'], 'live', null]);
  s.close();
});

test('a terminal whose slot still says "no daemon" after a few seconds is ended, and not before', async () => {
  const { far, s, cx, ran, asked } = taken(() => NONE);
  await settled();
  await seconds(s, cx, 3);
  assert.deepEqual([ran(), asked()], [['run'], 4]);
  assert.notEqual(await seconds(s, cx, 5, () => far.tails.length >= 1), null);
  assert.deepEqual([ran(), s.error], [['run', 'kill', 'rm', 'run'], null]);
  // (Each asking a second after the one before: five in all.)
  assert.equal(asked(), 5);
  s.close();
});

test('a daemon that says it is ending is still waited for, and what comes after its end is asked again as well', async () => {
  // It ends (the slot is free, its terminal not yet removed), and the other pane's start
  // comes under the name: no daemon for a moment, then that one.
  const said = [OVER_THE_LAST, OVER_THE_LAST, NONE, NONE, ALIVE];
  const { far, s, cx, ran } = taken(n => said[Math.min(n, said.length - 1)]);
  await settled();
  assert.notEqual(await seconds(s, cx, 8, () => far.tails.length >= 1), null);
  assert.deepEqual([ran(), s.link, s.error], [['run'], 'live', null]);
  s.close();
});

test('the two answers are counted apart: the seconds a daemon took to end are not taken from the one that starts after it (9T6)', async () => {
  // Three seconds of "stopping", then the whole of what a start is given: four askings
  // that say "no daemon", and the fifth finds it. (Counted as one, the terminal was
  // ended at the second "no daemon", with the daemon starting inside.)
  const said = [
    OVER_THE_LAST,
    OVER_THE_LAST,
    OVER_THE_LAST,
    NONE,
    NONE,
    NONE,
    NONE,
    ALIVE,
  ];
  const { far, s, cx, ran, asked } = taken(
    n => said[Math.min(n, said.length - 1)]
  );
  await settled();
  assert.notEqual(await seconds(s, cx, 12, () => far.tails.length >= 1), null);
  assert.deepEqual([ran(), s.link, s.error], [['run'], 'live', null]);
  assert.ok(asked() >= said.length, `asked ${asked()} times`);
  s.close();
});

test('…nor the other way round: "no daemon" for some seconds, and the one that then ends is waited for its own time (9T6)', async () => {
  const said = [
    NONE,
    NONE,
    NONE,
    NONE,
    ...Array.from({ length: 6 }, () => OVER_THE_LAST),
    ALIVE,
  ];
  const { far, s, cx, ran } = taken(n => said[Math.min(n, said.length - 1)]);
  await settled();
  assert.notEqual(await seconds(s, cx, 14, () => far.tails.length >= 1), null);
  assert.deepEqual([ran(), s.link, s.error], [['run'], 'live', null]);
  s.close();
});
