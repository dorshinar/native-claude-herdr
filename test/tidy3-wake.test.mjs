// A message sent to a conversation that sleeps starts its daemon, and from that moment a
// daemon runs: the pane reads its log again at once. Not only once the daemon answered
// for the message (a start takes seconds, and its first lines say what happens), and not
// only if it took the message (a daemon that refused it runs all the same).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');

holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const START = {
  start: { argv: ['python3', 'bridge.py', 'daemon', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};

// What is already answered runs through. (No time passes: the clock is held.)
async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

// A session asleep over a log read to its end: its daemon is gone. `ops`: what the daemon
// answers once it runs again. `open`: the reads of the log that wait for news.
async function asleep(ops = {}) {
  const open = [];
  const snapshots = [piece(0, [INIT], { alive: false })];
  const far = farSide({
    daemon: 'dead',
    ops,
    bridge: {
      ensure: START,
      status: () => ({
        alive: far.daemon === 'live',
        log: true,
        meta: { state: 'stopped', session_id: 'S' },
      }),
    },
    tail: call => {
      if (call.offset === 0 && snapshots.length) return snapshots.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const done = s.run(context());
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(open, [], 'nothing waits on a daemon that is gone');
  const end = async () => {
    s.close();
    for (const read of open) read.answer(piece(read.offset));
    await done;
  };
  return { far, open, s, end };
}

test('a message that started the daemon wakes the reading before the daemon has answered for the message', async () => {
  const { far, open, s, end } = await asleep();
  // The send that follows the start is held: the new daemon has not answered yet.
  let answer;
  const held = new Promise(resolve => (answer = resolve));
  const exec = globalThis.__exec;
  globalThis.__exec = async (...call) => {
    const sends = far.asked.filter(a => a.op === 'user').length;
    const reply = exec(...call);
    if (far.asked.filter(a => a.op === 'user').length === 2 && sends === 1)
      await held;
    return reply;
  };
  let sent = false;
  const sending = s
    .send({ op: 'user', text: 'good morning' }, 1000)
    .then(() => (sent = true));
  await until('it reads on', () => open.length === 1);
  assert.equal(sent, false, 'the message is still on its way');
  assert.deepEqual(far.ran(), ['status t', 'ensure t --cwd /w --wake']);
  assert.notEqual(s.link, 'stopped');
  answer();
  await sending;
  assert.equal(open.length, 1, 'woken once: one read waits, not two');
  await end();
});

test('a message the newly started daemon refuses still leaves a daemon running: the pane reads its log', async () => {
  const { far, open, s, end } = await asleep({
    user: { ok: false, error: 'no room for it' },
  });
  await assert.rejects(
    () => s.send({ op: 'user', text: 'good morning' }, 1000),
    /no room for it/
  );
  assert.deepEqual(far.sent(), ['user good morning', 'user good morning']);
  await until('it reads on', () => open.length === 1);
  assert.notEqual(s.link, 'stopped');
  await end();
});
