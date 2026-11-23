// tools/test.sh node test/d21-held.test.mjs
// Pass 21, the pane over the daemon of an older build that stays (d20-held.test.mjs has
// what it says, upgrade.test.mjs the turn).
// 21D3 = 21R3: an answer of `ensure` that says nothing of the build (`silent`: the
// daemon gave no answer in time; `frozen`; `starting`) was read as "this build's": the
// clock stopped asking for the replacement until the next connect, Send now was offered
// against the older daemon, and the line over the box was said a second time at the
// next answer that named the job.
// 21R5: a daemon that stays for a job was asked about a minute later each time, up to
// a quarter of an hour: a job that ended by itself left the conversation on the older
// build that long, under a Send now line that named a command that was over. Once a
// minute while something that is no turn holds it.
// 21W3: the line over the box is news, and was drawn as a failure (the alert sign, in
// the error's colour).
// 21S3: a row of the daemon's that names a "!" line is one line, and a row of one line
// is drawn as it is written (bridge.py `fenced` rests on that: test_d21.py).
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
import { elements, given, ids, texts, theme } from './stubs/tree.mjs';

holdClock();
// (The theme a frame is drawn with: a colour for news and one for a failure.)
globalThis.__theme = { muted: '#888888', ansi1: '#cc0000', dim: '#555555' };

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
// What the far side answers of a daemon it could say nothing of.
const UNSAID = {
  silent: { started: false, silent: true, meta: { state: 'idle', shells: 1 } },
  frozen: { started: false, frozen: true, meta: { pid: 7 } },
  starting: { started: false, starting: true, meta: {} },
};
const HELD_LINE =
  'The pane was updated. The pane\'s helper for this conversation is updated too once the "!" command that still runs has ended, or after /exit, which puts the conversation to sleep and ends everything it still runs.';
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
const offered = v => ids(v.queue(theme)).includes(`${v.key}-queued-now-0`);

test('21D3: an answer that says nothing of the build leaves what the pane knew of the daemon', async () => {
  for (const [kind, unsaid] of Object.entries(UNSAID)) {
    let answer = stays(['shells'], { shells: 1 });
    const { v } = await resting(() => answer);
    await v.session.ensure();
    assert.deepEqual([v.session.stale, v.session.held], [true, 'shells']);
    answer = unsaid;
    await v.session.ensure();
    assert.deepEqual([v.session.stale, v.session.held], [true, 'shells'], kind);
    // …and a pane that knew nothing of it knows nothing more.
    const fresh = await resting(() => unsaid);
    await fresh.v.session.ensure();
    assert.deepEqual(
      [fresh.v.session.stale, fresh.v.session.held],
      [false, null],
      kind
    );
  }
  // What does say: a daemon of this build, a start, no daemon at all.
  for (const [said, now] of [
    [{ started: false, stale: false, meta: {} }, [false, null]],
    [START, [false, null]],
    [{ started: false, gone: true }, [false, null]],
    [stays(['scheduled']), [true, 'scheduled']],
    [stays(['turn']), [true, null]],
  ]) {
    let answer = stays(['shells']);
    const { v } = await resting(() => answer);
    await v.session.ensure();
    answer = said;
    await v.session.ensure();
    assert.deepEqual(
      [v.session.stale, v.session.held],
      now,
      JSON.stringify(said)
    );
  }
});

test('21D3: after a silent answer the line is not said again, and the clock goes on asking', async () => {
  let answer = stays(['shells'], { shells: 1 });
  const { v, cx, far } = await resting(() => answer);
  await v.session.ensure();
  await seconds(cx, 1);
  assert.equal(v.error, HELD_LINE);
  v.error = null;
  // A quiet `!make`: the daemon gives no answer to the clock's next asking.
  answer = UNSAID.silent;
  await seconds(cx, 90);
  assert.deepEqual([v.session.stale, v.session.held], [true, 'shells']);
  const before = ensures(far);
  await seconds(cx, 5 * 60);
  assert.ok(
    ensures(far) - before >= 3,
    `the clock stopped asking (${ensures(far) - before} askings in five minutes)`
  );
  // It answers again, and names the job: no second line.
  answer = stays(['shells'], { shells: 1 });
  await seconds(cx, 3 * 60);
  assert.deepEqual(
    [v.session.stale, v.session.held, v.error],
    [true, 'shells', null]
  );
});

test('21D3: after a silent answer Send now is still not offered against the older daemon', async () => {
  let answer = stays(['turn', 'shells'], { state: 'running' });
  const { v, cx, far } = await resting(() => answer);
  works(v, cx);
  await v.session.ensure();
  assert.equal(offered(v), false);
  answer = UNSAID.silent;
  await v.session.ensure();
  assert.equal(offered(v), false);
  await v.sendNowKey(cx);
  assert.deepEqual(
    far.asked.filter(a => a.to === 'daemon'),
    []
  );
  assert.match(v.error, /^Send now comes once the "!" command that still runs/);
});

test('21R5: while a job holds the older daemon the far side is asked once a minute, and a job that ends by itself is replaced within the minute', async () => {
  let answer = stays(['shells'], { shells: 1 });
  const { v, cx, far } = await resting(() => answer);
  await v.session.ensure();
  await seconds(cx, 30 * 60);
  const asked = ensures(far);
  assert.ok(asked >= 28 && asked <= 31, `${asked} askings in half an hour`);
  // The job is over: the next asking replaces the daemon.
  answer = START;
  await seconds(cx, 62);
  assert.deepEqual([v.session.stale, v.session.held], [false, null]);
  assert.ok(far.hc.some(args => args.includes('mc-t')));
  // This build's daemon: nothing more is asked.
  const then = ensures(far);
  await seconds(cx, 10 * 60);
  assert.equal(ensures(far), then);
});

test('21R5: held by nothing the far side names, the askings still come a minute later each time', async () => {
  const { v, cx, far } = await resting(() => stays(['turn']));
  await v.session.ensure();
  await seconds(cx, 30 * 60);
  // 1, 2, 3 … minutes apart: seven in half an hour, not thirty.
  const asked = ensures(far) - 1;
  assert.ok(asked >= 6 && asked <= 8, `${asked} askings in half an hour`);
});

// The line over the box as it is drawn: its colour, and the sign before it.
function line(v, cx) {
  const root = cx.frame(v);
  const id = `${v.key}-error`;
  if (!ids(root).includes(id)) return null;
  const at = elements(root).find(el =>
    el.calls.some(([name, args]) => name === 'id' && args[0] === id)
  );
  const kids = at.calls
    .filter(([name]) => name === 'child')
    .map(([, args]) => args[0]);
  const sign = kids
    .flatMap(kid => elements(kid))
    .map(el => /icons\/([a-z-]+)\.svg$/.exec(String(el.args?.[0]))?.[1])
    .filter(Boolean);
  return {
    colour: given(root, id, 'text_color')[0],
    sign: sign[0],
    words: kids.flatMap(kid => texts(kid)),
  };
}

test('21W3: the line that says what holds the older helper is drawn as news, a failure as a failure', async () => {
  const { v, cx } = await resting(() => stays(['shells'], { shells: 1 }));
  await v.session.ensure();
  await seconds(cx, 1);
  assert.equal(v.error, HELD_LINE);
  const news = line(v, cx);
  assert.deepEqual(
    [news.colour, news.sign, news.words.includes(HELD_LINE)],
    [v.t.muted, 'info', true]
  );
  // A failure said after it is drawn as one, and so is the next failure after the
  // news was taken away.
  v.error = 'Could not cancel: no answer';
  const failed = line(v, cx);
  assert.deepEqual([failed.colour, failed.sign], [v.t.bad, 'alert']);
  assert.notEqual(v.t.muted, v.t.bad);
  v.error = null;
  assert.equal(line(v, cx), null);
  v.errorWhile('Not sent', () => true);
  assert.deepEqual([line(v, cx).colour, line(v, cx).sign], [v.t.bad, 'alert']);
});

test('21W3: the news goes with the next turn, as a line about the conversation does', async () => {
  const { v, cx } = await resting(() => stays(['shells'], { shells: 1 }));
  await v.session.ensure();
  await seconds(cx, 1);
  assert.equal(v.error, HELD_LINE);
  works(v, cx);
  assert.equal(v.error, null);
});

test('21S3: a row of the daemon\'s that names a "!" line on one line is drawn as it is written', async () => {
  const { v, cx } = await resting(() => stays([]));
  const text =
    'What ``!echo `date` > x⏎# Heading⏎[link](http://x) **b** &`` left running ended with Claude Code.';
  logged(v, cx, 'b', { type: 'error', text, left: 1 });
  const root = cx.frame(v);
  assert.ok(
    texts(root).includes(text),
    'the row is not drawn in its own words'
  );
  assert.deepEqual(
    elements(root).filter(
      el =>
        el.kind === 'TextView.markdown' &&
        String(el.args[1]).includes('left running')
    ),
    [],
    'drawn as markdown'
  );
});
