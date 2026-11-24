// tools/test.sh node test/p22t-held.test.mjs
// 22T9: 22D2 through a turn is pinned for a "!" job alone (d22-held: every answer names
// `shells`). Claude's work in the background and a schedule hold the older daemon the
// same way and end with no word the same way (21T7 found the same of "once a minute").
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  flush,
  holdClock,
  lifecycle,
  logged,
  realPane,
} from './stubs/pane.mjs';
import { ids, theme } from './stubs/tree.mjs';

holdClock();

const KNOWS = [
  'interrupt_receipt_v1',
  'interrupt_cancel_queued_v1',
  'interrupt_send_now_v1',
];
const stays = (holds, meta = {}) => ({
  started: false,
  stale: true,
  holds,
  meta: { state: 'idle', ...meta },
});
const THIS_BUILDS = {
  started: false,
  stale: false,
  meta: { state: 'running' },
};
const STARTING = { started: false, starting: true, meta: {} };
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
    capabilities: KNOWS,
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
function works(v, cx) {
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'running',
  });
  logged(v, cx, 'u', { type: 'user', uuid: 't2', text: 'say t2' });
  logged(v, cx, 'c', lifecycle('t2', 'queued'));
}
const offered = v => ids(v.queue(theme)).includes(`${v.key}-queued-now-0`);

for (const cause of ['background', 'scheduled']) {
  test(`22T9: held by \`${cause}\`, replaced by another pane's asking, answered \`starting\` here, then a turn: this build's daemon is known within the minute`, async () => {
    let answer = stays([cause]);
    const { v, cx } = await resting(() => answer);
    await v.session.ensure();
    assert.deepEqual([v.session.stale, v.session.held], [true, cause]);
    answer = STARTING;
    await seconds(cx, 61);
    assert.deepEqual([v.session.stale, v.session.held], [true, cause]);
    answer = THIS_BUILDS;
    works(v, cx);
    assert.equal(offered(v), false);
    await seconds(cx, 62);
    assert.deepEqual([v.session.stale, v.session.held], [false, null]);
    assert.equal(
      offered(v),
      true,
      'Send now is not offered over the new daemon'
    );
  });

  test(`22T9: held by \`${cause}\`, the far side is asked once a minute through a turn too`, async () => {
    const { v, cx, far } = await resting(() =>
      stays(['turn', cause], { state: 'running' })
    );
    works(v, cx);
    await v.session.ensure();
    assert.deepEqual([v.session.stale, v.session.held], [true, cause]);
    await seconds(cx, 10 * 60);
    const asked = ensures(far) - 1;
    assert.ok(
      asked >= 9 && asked <= 11,
      `${asked} askings in a turn of ten minutes`
    );
  });
}
