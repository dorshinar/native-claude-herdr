// tools/test.sh node test/link12-ending.test.mjs
// 7D9: a daemon that takes long to end still holds its slot. The far side says so
// (`ensure` answers `{"started": false, "ending": true}`), and the pane read that as
// "nothing to start": it went on to read a log that was about to end, and the
// conversation slept until the next message. And where the terminal's name was taken by
// a daemon that lives, the pane took that for the start it had asked for, also when
// that daemon was the one on its way out. Now the far side is asked again after a
// moment, a few times, and then the pane says what is the case; and a daemon that says
// it is ending is no start.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const NONE = { alive: false, log: false, meta: null };
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  cwd: '/w',
  name: 'mc-t',
};
const ENDING = {
  started: false,
  ending: true,
  meta: { state: 'stopped', stopping: true, pid: 7 },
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
// A pane that opens on a slot: `ensures(n)` is what the n-th `ensure` answers,
// `status(n)` the n-th `status`, `hc(n, args)` herdr-core's n-th command of that name.
function opening({ ensures, status = () => NONE, hc = () => null }) {
  const counts = { ensure: 0, status: 0 };
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () => status((counts.status += 1) - 1),
      ensure: () => ensures((counts.ensure += 1) - 1),
    },
    tail: call =>
      call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {}),
    hc: async args =>
      hc((counts[args[0]] = (counts[args[0]] ?? 0) + 1) - 1, args),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  const asked = verb => far.ran().filter(ran => ran.startsWith(verb)).length;
  const ran = () => far.hc.map(args => args[0]);
  return { far, s, cx, asked, ran };
}

test('a daemon that is still ending: the far side is asked again after a moment, and what it then says is done', async () => {
  const { far, s, cx, asked, ran } = opening({
    ensures: n => (n === 0 ? ENDING : START),
  });
  await settled();
  // (It read the log from here, with nothing started, and slept when the log ended.)
  assert.deepEqual(
    [asked('ensure'), far.tails.length, s.link],
    [1, 0, 'connecting']
  );
  const sec = await seconds(s, cx, 10, () => far.tails.length >= 1);
  assert.ok(sec !== null && sec <= 3, `asked again after ${sec} s`);
  assert.deepEqual(
    [asked('ensure'), ran(), s.link, s.error],
    [2, ['run'], 'live', null]
  );
  s.close();
});

test('still ending after three askings: the pane says so, and asks again later', async () => {
  let ending = true;
  const { far, s, cx, asked, ran } = opening({
    ensures: () => (ending ? ENDING : START),
  });
  await settled();
  await seconds(s, cx, 10, () => s.link === 'offline');
  assert.equal(asked('ensure'), 3);
  assert.deepEqual([s.link, far.tails.length, ran()], ['offline', 0, []]);
  assert.match(s.error, /^Claude Code is still ending here/);
  // The loop tries again, as after any failure: once the daemon is gone, it starts.
  ending = false;
  assert.notEqual(await seconds(s, cx, 20, () => far.tails.length >= 1), null);
  assert.deepEqual([ran(), s.link, s.error], [['run'], 'live', null]);
  s.close();
});

test("the person's own word waits the same way: a message is not told that nothing runs", async () => {
  // A conversation that sleeps here; its daemon, woken elsewhere, is on its way out again.
  let ending = true;
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: {
        alive: false,
        log: true,
        meta: { state: 'stopped', session_id: 'S' },
      },
      ensure: () => (ending ? ENDING : START),
    },
    tail: call =>
      call.offset === 0
        ? piece(0, [INIT], { alive: false })
        : new Promise(() => {}),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  await settled();
  assert.equal(s.link, 'stopped');
  const sent = s.user({ text: 'hello' });
  let failed = null;
  sent.catch(e => (failed = e));
  await settled();
  await seconds(s, cx, 2);
  ending = false;
  await seconds(s, cx, 3);
  await sent;
  assert.equal(failed, null);
  assert.deepEqual(
    far.hc.map(args => args[0]),
    ['run']
  );
  // (Sent once to find nobody there, and once to the daemon that was started for it.)
  assert.deepEqual(far.sent(), ['user hello', 'user hello']);
  s.close();
});

test('the name taken by a daemon that says it is ending is no start: its end is waited for, and the terminal is started then', async () => {
  const stopping = {
    alive: true,
    log: true,
    meta: { state: 'stopped', stopping: true, pid: 7 },
  };
  const { far, s, cx, ran } = opening({
    ensures: () => START,
    // (As the pane connects: nobody; then the daemon on its way out, twice; then gone.)
    status: n => (n === 0 || n >= 3 ? NONE : stopping),
    hc: (n, args) => (args[0] === 'run' && n === 0 ? TAKEN : null),
  });
  await settled();
  // (It was a start: nothing more was run, and the log that was read ended.)
  assert.deepEqual([ran(), far.tails.length], [['run'], 0]);
  assert.notEqual(await seconds(s, cx, 10, () => far.tails.length >= 1), null);
  // (`get`: at the first "no daemon" herdr-core is asked what is under the name, see
  // test/arm18-taken.test.mjs.)
  assert.deepEqual(ran(), ['run', 'get', 'kill', 'rm', 'run']);
  assert.equal(s.error, null);
  s.close();
});

test('taken by a daemon that lives and is not ending, it is the start that was asked for, as before', async () => {
  const alive = { alive: true, log: true, meta: { state: 'idle', pid: 8 } };
  const first = opening({
    ensures: () => START,
    status: n => (n === 0 ? NONE : alive),
    hc: (n, args) => (args[0] === 'run' ? TAKEN : null),
  });
  await settled();
  assert.deepEqual(
    [first.ran(), first.far.tails.length > 0, first.s.link],
    [['run'], true, 'live']
  );
  first.s.close();
  // A daemon in its first moment stands over the state the one before left ("stopping"),
  // until it has written its own: a start too, once it has.
  const stale = {
    alive: true,
    log: true,
    meta: { state: 'stopped', stopping: true, pid: 7 },
  };
  const second = opening({
    ensures: () => START,
    status: n => (n === 0 ? NONE : n === 1 ? stale : alive),
    hc: (n, args) => (args[0] === 'run' ? TAKEN : null),
  });
  await settled();
  assert.notEqual(
    await seconds(second.s, second.cx, 5, () => second.far.tails.length >= 1),
    null
  );
  assert.deepEqual(
    [second.ran(), second.s.link, second.s.error],
    [['run'], 'live', null]
  );
  second.s.close();
});

test('a daemon that never ends under the name: the pane says so instead of taking it for a start', async () => {
  const stopping = {
    alive: true,
    log: true,
    meta: { state: 'stopped', stopping: true, pid: 7 },
  };
  const { far, s, cx, ran } = opening({
    ensures: () => START,
    status: n => (n === 0 ? NONE : stopping),
    hc: (n, args) => (args[0] === 'run' ? TAKEN : null),
  });
  await settled();
  assert.notEqual(await seconds(s, cx, 15, () => s.link === 'offline'), null);
  assert.match(s.error, /^Claude Code is still ending here/);
  assert.deepEqual([ran(), far.tails.length], [['run'], 0]);
  s.close();
});
