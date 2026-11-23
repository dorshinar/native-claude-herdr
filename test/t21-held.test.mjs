// 21T6, 21T7: what d21-held leaves unpinned (the third field of 21D3; 21R5's three causes).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { flush, holdClock, logged, realPane } from './stubs/pane.mjs';

holdClock();

const stays = (holds, meta = {}) => ({
  started: false,
  stale: true,
  holds,
  meta: { state: 'idle', ...meta },
});
const ASLEEP = {
  started: false,
  stale: true,
  asleep: true,
  meta: { state: 'exited' },
};
const UNSAID = {
  silent: { started: false, silent: true, meta: { state: 'idle', shells: 1 } },
  frozen: { started: false, frozen: true, meta: { pid: 7 } },
  starting: { started: false, starting: true, meta: {} },
};
const ensures = far =>
  far.asked.filter(a => a.to === 'bridge' && a.verb === 'ensure').length;

async function resting(answer) {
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
  v.session.snapshotAt = Date.now();
  return { v, cx, far };
}
async function seconds(cx, n) {
  for (let second = 0; second < n; second += 1) {
    cx.elapse(1000);
    await flush();
    await flush();
  }
}

test('21D3: an answer that says nothing of the build leaves `unwoken` as it was', async () => {
  for (const [kind, unsaid] of Object.entries(UNSAID)) {
    let answer = ASLEEP;
    const { v } = await resting(() => answer);
    await v.session.ensure();
    assert.deepEqual([v.session.stale, v.session.unwoken], [true, true]);
    answer = unsaid;
    await v.session.ensure();
    assert.deepEqual([v.session.stale, v.session.unwoken], [true, true], kind);
  }
});

for (const cause of ['shells', 'background', 'scheduled'])
  test(`21R5: held by ${cause}, the far side is asked once a minute, and no more once nothing holds it`, async () => {
    let answer = stays(['turn', cause]);
    const { v, cx, far } = await resting(() => answer);
    await v.session.ensure();
    assert.equal(v.session.held, cause);
    await seconds(cx, 30 * 60);
    const asked = ensures(far);
    assert.ok(asked >= 28 && asked <= 31, `${asked} askings in half an hour`);
    // What held it is over and this build's daemon answers: the asking stops.
    answer = { started: false, stale: false, meta: { state: 'idle' } };
    await seconds(cx, 62);
    const then = ensures(far);
    await seconds(cx, 10 * 60);
    assert.deepEqual(
      [v.session.stale, v.session.held, ensures(far)],
      [false, null, then]
    );
  });
