// tools/test.sh node test/d20-held.test.mjs
// 20D1: the pane of a newer build over the daemon of an older one that stays for
// something that is no turn (upgrade.test.mjs has the turn): what a "!" line left running,
// Claude's work in the background, a loop or a schedule. The far side says which
// (`ensure`: `holds`, bridge.py `holds`). Nothing in the pane said so: it stayed on the
// older build for as long as the job lived, and Send now's line said "comes when this
// turn ends", which was false there. The pane says one line that names what holds it
// and how to let go, once and not at every asking; and Send now's line names it.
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

const clock = holdClock();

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
const START = {
  start: { argv: ['python3', 'bridge.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
// (21W3: what is updated by the pane's name for it, and one tail for the three: /exit
// ends all that the conversation runs, not the one thing the line names.)
const TAIL =
  'or after /exit, which puts the conversation to sleep and ends everything it still runs.';
const SHELL = `The pane was updated. The pane's helper for this conversation is updated too once the "!" command that still runs has ended, ${TAIL}`;
const WORK = `The pane was updated. The pane's helper for this conversation is updated too once Claude's work in the background has ended, ${TAIL}`;
const SCHEDULE = `The pane was updated. The pane's helper for this conversation is updated too once no loop or schedule is left, ${TAIL}`;
const ensures = far =>
  far.asked.filter(a => a.to === 'bridge' && a.verb === 'ensure').length;
const toDaemon = far => far.asked.filter(a => a.to === 'daemon');

// A pane at rest whose Claude Code knows Send now.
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
  // (The log's start has been read: the pane says nothing of the daemon before that.)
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

test('20D1: what holds the older daemon beside a turn is what the far side names first of a job, work in the background, a schedule', async () => {
  for (const [holds, held] of [
    [['shells'], 'shells'],
    [['background'], 'background'],
    [['scheduled'], 'scheduled'],
    [['turn', 'shells'], 'shells'],
    [['turn', 'question', 'background', 'scheduled'], 'background'],
    [['scheduled', 'shells'], 'shells'],
    [['turn'], null],
    [['question'], null],
    [[], null],
    [undefined, null],
    ['shells', null],
    [['something new'], null],
  ]) {
    const { v } = await resting(() => stays(holds));
    await v.session.ensure();
    assert.deepEqual(
      [v.session.stale, v.session.held],
      [true, held],
      JSON.stringify(holds)
    );
  }
  // A daemon of this build, and one just started, hold nothing of the kind.
  const same = await resting(() => ({
    started: false,
    stale: false,
    holds: ['shells'],
    meta: {},
  }));
  await same.v.session.ensure();
  assert.deepEqual([same.v.session.stale, same.v.session.held], [false, null]);
  const started = await resting(() => ({
    ...START,
    stale: true,
    holds: ['shells'],
  }));
  await started.v.session.ensure();
  assert.deepEqual(
    [started.v.session.stale, started.v.session.held],
    [false, null]
  );
});

test('20D1: a job a "!" line left running holds the older daemon: the pane says so once, and not again at any later asking', async () => {
  const { v, cx, far } = await resting(() => stays(['shells'], { shells: 1 }));
  await v.session.ensure();
  assert.equal(v.error, null, 'said by the clock, not by the asking');
  await seconds(cx, 1);
  assert.equal(v.error, SHELL);
  // It stands until the next turn, as a line about the conversation does; taken away
  // (here by hand), it does not come back, however often the far side is asked.
  await seconds(cx, 5);
  assert.equal(v.error, SHELL);
  v.error = null;
  const before = ensures(far);
  await seconds(cx, 40 * 60);
  assert.ok(
    ensures(far) - before >= 3,
    `the clock asked again (${ensures(far) - before} times)`
  );
  assert.deepEqual(
    [v.session.stale, v.session.held, v.error],
    [true, 'shells', null]
  );
});

test('20D1: each thing that holds it has its line, and a line that stands is not written over', async () => {
  let answer = stays(['background'], { background: 1 });
  const { v, cx } = await resting(() => answer);
  await v.session.ensure();
  v.error = 'Could not cancel: no answer';
  await seconds(cx, 3);
  assert.equal(v.error, 'Could not cancel: no answer');
  v.error = null;
  await seconds(cx, 1);
  assert.equal(v.error, WORK);
  // Something else holds it now: said, once.
  v.error = null;
  answer = stays(['scheduled'], { scheduled: true });
  await seconds(cx, 120);
  assert.deepEqual([v.session.held, v.error], ['scheduled', SCHEDULE]);
  v.error = null;
  await seconds(cx, 20 * 60);
  assert.equal(v.error, null);
});

test('20D1: replaced, the pane says nothing more; held again by a later job under a later build, it says so again', async () => {
  let answer = stays(['shells']);
  const { v, cx } = await resting(() => answer);
  await v.session.ensure();
  await seconds(cx, 1);
  assert.equal(v.error, SHELL);
  v.error = null;
  answer = START;
  await seconds(cx, 120);
  assert.deepEqual(
    [v.session.stale, v.session.held, v.error],
    [false, null, null]
  );
  await seconds(cx, 5);
  assert.equal(v.error, null);
  answer = stays(['shells']);
  await v.session.ensure();
  await seconds(cx, 1);
  assert.equal(v.error, SHELL);
});

test('20D1: held by a turn alone the pane says nothing, and Send now comes when the turn ends', async () => {
  const { v, cx, far } = await resting(() =>
    stays(['turn'], { state: 'running' })
  );
  works(v, cx);
  await v.session.ensure();
  await seconds(cx, 5);
  assert.equal(v.error, null);
  await v.sendNow('t2', cx);
  assert.deepEqual(toDaemon(far), []);
  assert.equal(
    v.error,
    'Send now comes when this turn ends: the conversation was started before the pane was updated'
  );
});

test("20D1: Send now's line names what holds the older daemon, not the turn", async () => {
  for (const [holds, says] of [
    [
      ['turn', 'shells'],
      'Send now comes once the "!" command that still runs has ended (or after /exit): the conversation was started before the pane was updated',
    ],
    [
      ['turn', 'background'],
      "Send now comes once Claude's work in the background has ended (or after /exit): the conversation was started before the pane was updated",
    ],
    [
      ['turn', 'scheduled'],
      'Send now comes once no loop or schedule is left (or after /exit): the conversation was started before the pane was updated',
    ],
  ]) {
    const { v, cx, far } = await resting(() =>
      stays(holds, { state: 'running' })
    );
    works(v, cx);
    await v.session.ensure();
    await v.sendNowKey(cx);
    assert.deepEqual(toDaemon(far), []);
    assert.equal(v.error, says);
    assert.ok(!/this turn/.test(v.error));
  }
  assert.ok(clock.now > 0);
});

test('21H1: the line is not said before the log\'s start is read, and is said once it is', async () => {
  const { v, cx } = await resting(() => stays(['shells'], { shells: 1 }));
  // A pane just started: the daemon was asked, the log's start is still on its way.
  v.session.snapshotAt = 0;
  await v.session.ensure();
  await seconds(cx, 3);
  assert.equal(v.error, null);
  assert.equal(v.heldTold.size, 0);
  // The start arrives.
  v.session.snapshotAt = Date.now();
  await seconds(cx, 1);
  assert.equal(v.error, SHELL);
});

test('21H4: two things that hold it in turn: each is said once, not at every ask', async () => {
  let holds = ['scheduled'];
  const { v, cx } = await resting(() => stays(holds));
  const said = [];
  for (let round = 0; round < 6; round += 1) {
    holds = round % 2 ? ['scheduled', 'shells'] : ['scheduled'];
    await v.session.ensure();
    await seconds(cx, 1);
    if (v.error) said.push(v.error);
    v.error = null;
  }
  assert.deepEqual(said, [SCHEDULE, SHELL]);
  // Held no more, then held again: said again.
  v.session.held = null;
  await seconds(cx, 1);
  holds = ['shells'];
  await v.session.ensure();
  await seconds(cx, 1);
  assert.equal(v.error, SHELL);
});
