// tools/test.sh node test/robust5-renew.test.mjs
// 5R1: the pane of a newer build over the daemon of an older one that stayed (see
// upgrade.test.mjs, tests3-upgrade.test.mjs). `stale` was never taken back, and `renew`
// never asked whether a daemon still lived: when that daemon ended by itself (/exit,
// /terminal, a day unread, its machine restarted) `renew` asked the far side again, which
// found no daemon and answered a start, and a conversation that slept was started
// unasked; after /terminal beside the terminal's own Claude Code.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');

const clock = holdClock();

const STAYS = {
  started: false,
  stale: true,
  meta: { state: 'idle', scheduled: true },
};
const START = {
  start: { argv: ['python3', 'bridge.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const ensures = far =>
  far.asked.filter(a => a.to === 'bridge' && a.verb === 'ensure').length;
const runs = far => far.hc.filter(args => args[0] === 'run').length;
const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};

// A pane at rest over a daemon of an earlier build that stays (it keeps a schedule):
// found a moment ago. `far`: what the far side answers besides.
async function resting(answer = () => STAYS, far = {}) {
  const side = farSide({
    ...far,
    bridge: { ...far.bridge, ensure: () => answer() },
  });
  const { v, cx } = await realPane();
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
  });
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  });
  await v.session.ensure();
  assert.deepEqual(
    [v.session.stale, v.session.link, ensures(side)],
    [true, 'live', 1]
  );
  return { v, cx, far: side };
}
// The pane's clock asks every second, for `minutes`.
async function asksFor(v, minutes) {
  for (let second = 0; second < minutes * 60; second += 1) {
    clock.now += 1000;
    await v.session.renew();
  }
}

test('5R1: the older daemon ended by itself and the reading sleeps: there is none left to replace, and however much time passes the far side is not asked and nothing is started', async () => {
  let answer = STAYS;
  const { v, cx, far } = await resting(() => answer);
  // Its log ends, and the loop, which has read it to its end, sleeps.
  logged(v, cx, 'b', { type: 'bridge_exit' });
  v.session.sleepUntilWoken(cx);
  assert.equal(v.session.link, 'stopped');
  assert.deepEqual([v.session.stale, v.session.renewAt], [false, null]);
  // No daemon is there: asked now, the far side would answer a start.
  answer = START;
  await asksFor(v, 180);
  assert.deepEqual([ensures(far), runs(far)], [1, 0]);
  assert.equal(v.session.link, 'stopped', 'still asleep');
});

test('5R1: nothing is asked while the reading is not live (asleep, the link lost, connecting), whatever is remembered of an older daemon; live again over a daemon that rests, it is asked and replaced as before', async () => {
  for (const link of ['stopped', 'offline', 'connecting']) {
    let answer = STAYS;
    const { v, far } = await resting(() => answer);
    // (No daemon is there: asked now, the far side would answer a start.)
    answer = START;
    v.session.link = link;
    await asksFor(v, 20);
    assert.deepEqual([ensures(far), runs(far)], [1, 0], link);
    // The link is back and the same daemon lives: at rest it is asked about, and stays.
    answer = STAYS;
    v.session.link = 'live';
    await v.session.renew();
    assert.deepEqual(
      [ensures(far), runs(far), v.session.stale],
      [2, 0, true],
      link
    );
    // Then it holds nothing: replaced, and the reading is woken.
    let woken = 0;
    v.session.wake = () => (woken += 1);
    answer = START;
    await asksFor(v, 1);
    assert.deepEqual(
      [ensures(far), runs(far), v.session.stale, woken],
      [3, 1, false, 1],
      link
    );
  }
});

test("5R1: nor while the conversation is in a terminal, though the reading is still live: no daemon is started beside the terminal's own Claude Code", async () => {
  let answer = STAYS;
  const { v, far } = await resting(() => answer);
  answer = START;
  // /terminal: the older daemon ended for it, and the pane knows before its loop has
  // read the log's end.
  v.session.wentToTerminal();
  assert.deepEqual(
    [v.session.handedOff, v.session.link, v.session.stale],
    [true, 'live', true]
  );
  await asksFor(v, 20);
  assert.deepEqual([ensures(far), runs(far)], [1, 0]);
});

test('5R1: the link was lost and the older daemon ended meanwhile: when the pane connects again the slot says no daemon is there, and while the log is read, live, nothing is asked or started', async () => {
  let answer = STAYS;
  let status = { alive: true, log: true, meta: { session_id: 'S' } };
  const { v, cx, far } = await resting(() => answer, {
    bridge: { status: () => status },
  });
  v.session.link = 'offline';
  status = { alive: false, log: true, meta: { session_id: 'S' } };
  answer = START;
  // The loop connects again: the conversation sleeps, so it starts nothing, and reads
  // the log (a read that is not answered here).
  v.session.run(cx);
  await turns();
  assert.equal(v.session.link, 'live');
  assert.equal(far.tails.length, 1, 'the log is being read');
  assert.deepEqual([v.session.stale, v.session.renewAt], [false, null]);
  await asksFor(v, 20);
  assert.deepEqual([ensures(far), runs(far)], [1, 0]);
  v.session.close();
});
