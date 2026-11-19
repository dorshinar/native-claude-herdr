// tools/test.sh node test/renew-replace.test.mjs
// The pane's clock asks the far side only to replace an older build's daemon (`ensure
// --replace`): where no daemon lives any more the far side then answers "gone" and starts
// nothing (asked plainly it answers a start, and a conversation that slept would be
// woken: the window between a daemon's end and the pane's reading of it, which 5R1 left).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');

const clock = holdClock();

const STAYS = { started: false, stale: true, meta: { state: 'idle', scheduled: true } };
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
const asks = far => far.asked.filter(a => a.to === 'bridge' && a.verb === 'ensure');
const runs = far => far.hc.filter(args => args[0] === 'run').length;

// A pane at rest over a daemon of an earlier build that stays, found a moment ago.
async function resting(answer) {
  const far = farSide({ bridge: { ensure: args => answer(args) } });
  const { v, cx } = await realPane();
  logged(v, cx, 'c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' });
  logged(v, cx, 'c', { type: 'system', subtype: 'session_state_changed', state: 'idle' });
  await v.session.ensure();
  assert.deepEqual([v.session.stale, v.session.link], [true, 'live']);
  return { v, cx, far };
}
async function aMinute(v) {
  for (let second = 0; second < 61; second += 1) {
    clock.now += 1000;
    await v.session.renew();
  }
}

test("the pane's own start asks plainly; the clock's ask says it is only to replace", async () => {
  const { v, far } = await resting(() => STAYS);
  assert.equal(asks(far)[0].args.includes('--replace'), false, 'the start');
  await aMinute(v);
  assert.equal(asks(far).length, 2);
  assert.equal(asks(far)[1].args.at(-1), '--replace', "the clock's");
  // What goes before it is what a start says: the slot first.
  assert.equal(asks(far)[1].args[0], asks(far)[0].args[0]);
  // A message's own ask (it wakes what sleeps) is plain again.
  await v.session.ensure();
  assert.equal(asks(far)[2].args.includes('--replace'), false);
});

test('told the daemon is gone, the pane starts nothing and has none left to replace', async () => {
  let answer = STAYS;
  const { v, far } = await resting(args =>
    // The far side as it is: a plain ask of a slot with no daemon answers a start.
    answer === 'gone' ? (args.includes('--replace') ? { started: false, gone: true } : START) : answer
  );
  answer = 'gone';
  await aMinute(v);
  assert.deepEqual([asks(far).length, runs(far)], [2, 0]);
  assert.deepEqual([v.session.stale, v.session.renewAt], [false, null]);
  // However long: nothing more is asked.
  for (let n = 0; n < 30; n += 1) await aMinute(v);
  assert.deepEqual([asks(far).length, runs(far)], [2, 0]);
});

test('a daemon whose Claude Code has ended is left as it is: still of the older build, nothing started', async () => {
  let answer = STAYS;
  const { v, far } = await resting(() => answer);
  answer = { started: false, stale: true, asleep: true, meta: { state: 'exited' } };
  await aMinute(v);
  assert.deepEqual([asks(far).length, runs(far), v.session.stale], [2, 0, true]);
});

test('one that rests is stopped by the far side and started anew, as before', async () => {
  let answer = STAYS;
  const { v, far } = await resting(() => answer);
  let woken = 0;
  v.session.wake = () => (woken += 1);
  answer = START;
  await aMinute(v);
  assert.deepEqual([runs(far), v.session.stale, woken], [1, false, 1]);
});
