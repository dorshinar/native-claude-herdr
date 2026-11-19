// tools/test.sh node test/tests3-upgrade.test.mjs
// The pane of a newer build over the daemon of an older one (see upgrade.test.mjs): when
// the far side is asked again whether that daemon can go (transport.js `renew`), by whom,
// how often, and what follows once it went.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');

const clock = holdClock();

const MINUTE = 60000;
const STAYS = { started: false, stale: true, meta: { state: 'running' } };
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
const flush = () => new Promise(resolve => setImmediate(resolve));

// A pane at rest over a daemon of an earlier build that stays: found a moment ago.
async function resting(answer = () => STAYS) {
  const far = farSide({ bridge: { ensure: () => answer() } });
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
  assert.deepEqual([v.session.stale, ensures(far)], [true, 1]);
  return { v, cx, far };
}

test('the far side is asked again a minute after the older daemon was found, not at once', async () => {
  const { v, far } = await resting();
  await v.session.renew();
  clock.now += MINUTE - 1000;
  await v.session.renew();
  assert.equal(ensures(far), 1, 'not within the minute');
  clock.now += 2000;
  await v.session.renew();
  assert.equal(ensures(far), 2);
});

test('each time the daemon stays the next asking is a minute later, and never more than a quarter of an hour', async () => {
  const { v, far } = await resting();
  // Asked every second, as the pane's clock does: the minutes between two askings.
  const waits = [];
  let last = clock.now;
  let asked = ensures(far);
  for (let second = 0; waits.length < 18 && second < 6 * 3600; second += 1) {
    clock.now += 1000;
    await v.session.renew();
    if (ensures(far) === asked) continue;
    asked = ensures(far);
    waits.push((clock.now - last) / MINUTE);
    last = clock.now;
  }
  assert.deepEqual(
    waits,
    [1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 15, 15]
  );
});

test('nothing is asked of a recorded conversation, while a card waits, or while a start is under way', async () => {
  // A recorded conversation has no daemon to replace.
  const recorded = await resting();
  recorded.v.session.recorded = true;
  clock.now += 2 * MINUTE;
  await recorded.v.session.renew();
  assert.equal(ensures(recorded.far), 1, 'recorded');
  // A card waits for the person (Claude Code may say it rests all the same: a question
  // of the pane's own): a daemon replaced now would take the question with it.
  const asking = await resting();
  asking.v.session.state.asks.push({
    id: 'a1',
    request: { subtype: 'can_use_tool' },
  });
  clock.now += 2 * MINUTE;
  await asking.v.session.renew();
  assert.equal(ensures(asking.far), 1, 'a card waits');
  asking.v.session.state.asks.length = 0;
  await asking.v.session.renew();
  assert.equal(ensures(asking.far), 2, 'answered: asked');
  // A start is under way (the pane's own, a wake): its answer is not this asking's.
  const starting = await resting();
  clock.now += 2 * MINUTE;
  const before = starting.v.session.renewAt;
  starting.v.session.starting = new Promise(() => {});
  let back = false;
  starting.v.session.renew().then(() => (back = true));
  await flush();
  assert.equal(back, true, 'it does not wait for that start');
  assert.deepEqual(
    [ensures(starting.far), starting.v.session.renewAt],
    [1, before]
  );
});

test('once the daemon was replaced the reading is woken, and a later older daemon is asked about as the first one was', async () => {
  let answer = STAYS;
  const { v, far } = await resting(() => answer);
  // It stayed three times: the next asking would be three minutes later.
  for (const minutes of [1, 1, 2]) {
    clock.now += minutes * MINUTE;
    await v.session.renew();
  }
  assert.equal(ensures(far), 4);
  // Now it goes. The pane's reading sleeps (the old daemon's log ended): it is woken.
  let woken = 0;
  v.session.wake = () => (woken += 1);
  answer = START;
  clock.now += 3 * MINUTE;
  await v.session.renew();
  assert.deepEqual([ensures(far), v.session.stale, woken], [5, false, 1]);
  // Much later the app is updated again, and this daemon is the older one. Asked again
  // a minute after that was found, then a minute later: not at once, not after four.
  clock.now += 60 * MINUTE;
  answer = STAYS;
  await v.session.ensure();
  assert.deepEqual([ensures(far), v.session.stale], [6, true]);
  await v.session.renew();
  assert.equal(ensures(far), 6, 'not at once');
  clock.now += MINUTE;
  await v.session.renew();
  assert.equal(ensures(far), 7);
  clock.now += MINUTE;
  await v.session.renew();
  assert.equal(ensures(far), 8);
});

test("the pane's own clock does the asking: nobody has to touch the pane", async () => {
  const { cx, far } = await resting();
  cx.elapse(MINUTE - 2000);
  await cx.settle();
  await flush();
  assert.equal(ensures(far), 1);
  cx.elapse(4000);
  await flush();
  assert.equal(ensures(far), 2);
});
