// tools/test.sh node test/d22-held.test.mjs
// 22D2: the pane's clock asked nothing of the far side while a turn ran or a card was
// open. A pane that knew the older daemon as held by a job (`held`) and then got an
// answer that says nothing of the build (`starting`: another pane's asking had just
// replaced the daemon; `silent`; `frozen`) kept `stale` and `held` through the whole
// next turn: Send now was not offered against a daemon that knows it, and its line named
// a job long over. Where something that is no turn is known to hold the daemon the
// asking goes on through a turn, once a minute: the far side replaces nothing under a
// turn (test_d22.py), it only says what holds.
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
const START = {
  start: { argv: ['python3', 'bridge.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
const UNSAID = {
  silent: { started: false, silent: true, meta: { state: 'idle', shells: 1 } },
  frozen: { started: false, frozen: true, meta: { pid: 7 } },
  starting: { started: false, starting: true, meta: {} },
};
const ensures = far =>
  far.asked.filter(a => a.to === 'bridge' && a.verb === 'ensure').length;

// A pane at rest whose Claude Code knows Send now, the log's start read.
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
// The pane's clock for so many seconds, each with what it set off settled.
async function seconds(cx, n) {
  for (let second = 0; second < n; second += 1) {
    cx.elapse(1000);
    await flush();
    await flush();
  }
}
// A turn on "t1" with "t2" typed behind it.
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
function rests(v, cx) {
  for (const uuid of ['t1', 't2'])
    logged(v, cx, 'c', lifecycle(uuid, 'completed'));
  logged(v, cx, 'c', { type: 'result', subtype: 'success', session_id: 'S' });
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  });
}
const offered = v => ids(v.queue(theme)).includes(`${v.key}-queued-now-0`);

for (const [kind, unsaid] of Object.entries(UNSAID))
  test(`22D2: replaced by another pane's asking, answered \`${kind}\` here, then a turn: the pane knows this build's daemon within the minute`, async () => {
    let answer = stays(['shells'], { shells: 1 });
    const { v, cx, far } = await resting(() => answer);
    await v.session.ensure();
    assert.deepEqual([v.session.stale, v.session.held], [true, 'shells']);
    // The other pane's asking replaced the daemon; this pane's next one says nothing
    // of the build.
    answer = unsaid;
    await seconds(cx, 61);
    assert.deepEqual([v.session.stale, v.session.held], [true, 'shells']);
    assert.equal(ensures(far), 2);
    // From here on the far side says "this build's" to whoever asks. A turn of ten
    // minutes on the new daemon.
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
    // …and nothing more is asked of it.
    const then = ensures(far);
    await seconds(cx, 10 * 60);
    assert.equal(ensures(far), then);
    assert.equal(v.error, null);
  });

test('22D2: held by a job, the far side is asked once a minute through a turn too; the job over, the turn alone holds and nothing more is asked', async () => {
  let answer = stays(['turn', 'shells'], { state: 'running', shells: 1 });
  const { v, cx, far } = await resting(() => answer);
  works(v, cx);
  await v.session.ensure();
  assert.deepEqual([v.session.stale, v.session.held], [true, 'shells']);
  await seconds(cx, 10 * 60);
  const asked = ensures(far) - 1;
  assert.ok(
    asked >= 9 && asked <= 11,
    `${asked} askings in a turn of ten minutes`
  );
  assert.deepEqual(
    [v.session.stale, v.session.held, offered(v)],
    [true, 'shells', false]
  );
  // The job ends by itself in the turn: the older daemon stays for the turn alone,
  // and Send now's line says so, not "once the "!" command … has ended".
  answer = stays(['turn'], { state: 'running' });
  await seconds(cx, 62);
  assert.deepEqual([v.session.stale, v.session.held], [true, null]);
  await v.sendNowKey(cx);
  assert.match(v.error, /^Send now comes when this turn ends/);
  // Held by the turn alone: nothing is asked until it ends, however long.
  const then = ensures(far);
  await seconds(cx, 20 * 60);
  assert.equal(ensures(far), then);
  // The turn ends: asked again, and the daemon is replaced.
  answer = START;
  rests(v, cx);
  await seconds(cx, 62);
  assert.deepEqual([v.session.stale, v.session.held], [false, null]);
  assert.ok(far.hc.some(args => args.includes('mc-t')));
});

test('22D2: held by a job, the asking goes on under a card that waits', async () => {
  const { v, cx, far } = await resting(() => stays(['shells'], { shells: 1 }));
  await v.session.ensure();
  logged(v, cx, 'c', {
    type: 'control_request',
    request_id: 'q1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      input: { command: 'ls' },
    },
  });
  assert.equal(v.session.state.asks.length, 1);
  await seconds(cx, 10 * 60);
  const asked = ensures(far) - 1;
  assert.ok(asked >= 9 && asked <= 11, `${asked} askings in ten minutes`);
});

test('22D2: held by nothing the far side names, a turn or a card still stops the asking', async () => {
  // The turn alone (an older helper's bare `stale` reads the same: `held` is null).
  const turn = await resting(() => stays(['turn'], { state: 'running' }));
  works(turn.v, turn.cx);
  await turn.v.session.ensure();
  await seconds(turn.cx, 30 * 60);
  assert.equal(ensures(turn.far), 1);
  const card = await resting(() => stays(['question']));
  await card.v.session.ensure();
  logged(card.v, card.cx, 'c', {
    type: 'control_request',
    request_id: 'q1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      input: { command: 'ls' },
    },
  });
  await seconds(card.cx, 30 * 60);
  assert.equal(ensures(card.far), 1);
});
