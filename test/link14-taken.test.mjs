// tools/test.sh node test/link14-taken.test.mjs
// 8R1: `hc run` says the terminal's name is taken, and the slot is asked who holds it. A
// `status` that failed was read as "nobody: a terminal with a dead daemon inside", and
// the pane ran `hc kill` and `hc rm` on `mc-<slot>`: where another start had put a live
// daemon under that name a moment before (and the far side was too slow to say so), that
// daemon was ended with the person's message in its first turn. No answer is not a "no":
// nothing is ended without one, the start fails, and the loop tries again.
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
const STOPPING = {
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
const DOWN = new Error('ssh: connect to host cloudtop: Connection timed out');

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
// A pane that opens on a slot: `status(n)` is what the n-th `status` answers, `hc(n,
// args)` herdr-core's n-th command of that name.
function opening({ status, hc }) {
  const counts = { status: 0 };
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () => status((counts.status += 1) - 1),
      ensure: () => START,
    },
    tail: call =>
      call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {}),
    hc: async args =>
      hc((counts[args[0]] = (counts[args[0]] ?? 0) + 1) - 1, args),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  return { far, s, cx, ran: () => far.hc.map(args => args[0]) };
}

test('the name is taken and the slot does not answer: nothing is ended, and the loop tries again', async () => {
  let down = true;
  const { far, s, cx, ran } = opening({
    // (As the pane connects: nobody. Then no answer, while a daemon another start put
    // there lives under the name; then its answer.)
    status: n => (n === 0 ? NONE : down ? DOWN : ALIVE),
    hc: (n, args) => (args[0] === 'run' ? TAKEN : null),
  });
  await settled();
  // (It ran `run, kill, rm, run`.)
  assert.deepEqual(ran(), ['run']);
  assert.deepEqual([s.link, far.tails.length], ['offline', 0]);
  assert.match(s.error, /Connection timed out/);
  // It stays so for as long as nobody answers.
  await seconds(s, cx, 20);
  assert.deepEqual(
    [ran().includes('kill'), ran().includes('rm'), s.link],
    [false, false, 'offline']
  );
  // The link is back: the daemon that lives there is read, and was never touched.
  down = false;
  assert.notEqual(await seconds(s, cx, 20, () => far.tails.length >= 1), null);
  assert.deepEqual(
    [ran().includes('kill'), ran().includes('rm'), s.link, s.error],
    [false, false, 'live', null]
  );
  s.close();
});

test('a daemon that is ending under the name, and then no answer: its end is not taken for granted', async () => {
  const { s, cx, ran } = opening({
    status: n => (n === 0 ? NONE : n === 1 ? STOPPING : DOWN),
    hc: (n, args) => (args[0] === 'run' ? TAKEN : null),
  });
  await settled();
  assert.notEqual(await seconds(s, cx, 5, () => s.link === 'offline'), null);
  assert.deepEqual(ran(), ['run']);
  assert.match(s.error, /Connection timed out/);
  s.close();
});

test('a message that starts the conversation meets the same: it fails with the reason, and no terminal is ended', async () => {
  let down = false;
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () =>
        down
          ? DOWN
          : {
              alive: false,
              log: true,
              meta: { state: 'stopped', session_id: 'S' },
            },
      ensure: () => START,
    },
    tail: call =>
      call.offset === 0
        ? piece(0, [INIT], { alive: false })
        : new Promise(() => {}),
    hc: async args => (args[0] === 'run' ? TAKEN : null),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  await settled();
  assert.equal(s.link, 'stopped');
  down = true;
  await assert.rejects(s.user({ text: 'hello' }), /Connection timed out/);
  assert.deepEqual(
    far.hc.map(args => args[0]),
    ['run']
  );
  s.close();
});

test('the slot answers that no daemon is there: the terminal that holds the name goes, as before', async () => {
  const { far, s, cx, ran } = opening({
    status: () => NONE,
    hc: (n, args) => (args[0] === 'run' && n === 0 ? TAKEN : null),
  });
  await settled();
  assert.notEqual(await seconds(s, cx, 5, () => far.tails.length >= 1), null);
  // (`get`: at the first "no daemon" herdr-core is asked what is under the name, see
  // test/arm18-taken.test.mjs.)
  assert.deepEqual(ran(), ['run', 'get', 'kill', 'rm', 'run']);
  assert.equal(s.error, null);
  s.close();
});
