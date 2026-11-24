// tools/test.sh node test/daemon6b.test.mjs
// The pane's side of the daemon's fourth pass: after /terminal, what leaves that
// conversation alone still starts here; /terminal over a daemon of an earlier build.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { allClosed } from './stubs/ends.mjs';
import { farSide } from './stubs/far.mjs';
import { holdClock } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const { apply } = await import('../mod/store.js');

holdClock();

// What is already answered runs through. (No time passes: the clock is held.)
const settled = async () => {
  for (let turn = 0; turn < 30; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
// The pane's clock, a second at a time, until the call is over.
async function ticking(s, call, most = 20) {
  let over = false;
  const done = call.finally(() => (over = true));
  done.catch(() => {});
  for (let second = 0; second < most && !over; second += 1) {
    await settled();
    globalThis.__held.now += 1000;
    s.tick();
  }
  return done;
}

const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
const GOING = { ok: false, error: 'this conversation is being put to sleep: send that again' };
const IN_TERMINAL = {
  alive: false,
  log: true,
  meta: { state: 'stopped', session_id: 'S', handed_off: 'terminal' },
};
const restarts = far => far.asked.filter(a => a.op === 'restart');

// A pane whose conversation went on in a terminal: its daemon is gone, the log said where.
function inTerminal(side = {}) {
  const far = farSide({ daemon: 'dead', bridge: { ensure: START, status: IN_TERMINAL }, ...side });
  allClosed(); // (a case of a table: the pane of the case before is over)
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  apply(s.state, { k: 'b', t: 1, d: { type: 'handed_off', to: 'terminal', session_id: 'S' } });
  assert.equal(s.handedOff, true);
  return { far, s };
}

test('after /terminal, what leaves that conversation alone starts here: a new conversation, one in a worktree, another one, a copy', async () => {
  // (7C4, `fresh`: a new conversation needs nothing of the one in the terminal, and the
  // daemon is started without it. Started on a new one, it has done all that /clear asks.)
  // (7C4b, `hold`: another conversation and a copy are started by the command itself, on
  // a daemon that was started without starting Claude Code.)
  for (const [options, how, sentOn] of [
    [{ resume: false, reason: 'clear' }, ' --fresh', false],
    [{ resume: false, worktree: true, reason: 'worktree' }, ' --fresh', true],
    [{ resume: 'another-conversation', reason: 'resume' }, ' --hold', true],
    [{ resume: true, fork: true, reason: 'fork' }, ' --hold', true],
  ]) {
    const { far, s } = inTerminal();
    await s.restart(options);
    assert.deepEqual(
      far.ran(),
      [`ensure t --cwd /w --wake${how}`],
      options.reason
    );
    // Found nobody, started a daemon, and that one took it (the daemon itself starts
    // nothing beside a terminal's Claude Code on the same conversation).
    assert.deepEqual(
      restarts(far).map(a => [a.reason, a.waitSock ?? null]),
      [[options.reason, null], ...(sentOn ? [[options.reason, 20]] : [])],
      options.reason
    );
    assert.equal(s.handedOff, false, options.reason);
  }
});

test('…and what would go on with that conversation does not: /restart, a rewind, a question', async () => {
  const { far, s } = inTerminal();
  const refused = { message: /^this conversation is in a terminal: a message here brings it back/ };
  await assert.rejects(() => s.restart({ resume: true, reason: 'restart' }), refused);
  // (No word on which conversation: the daemon takes that for the one it has.)
  await assert.rejects(() => s.restart({ reason: 'restart' }), refused);
  await assert.rejects(() => s.restart({ resume: true, fork: false, reason: 'restart' }), refused);
  await assert.rejects(() => s.send({ op: 'rewind', uuid: 'u1', conversation: true }), refused);
  await assert.rejects(() => s.send({ op: 'bash', command: 'ls' }), refused);
  assert.equal(far.started(), false);
  assert.equal(s.handedOff, true);
});

test('a /clear that met the daemon ending for a terminal starts the new conversation once that daemon is gone', async () => {
  // (A message of the person's sent at that moment is not taken for "bring it back":
  // see stream.test.mjs. A new conversation takes nothing back.)
  let taken = 0;
  const far = farSide({
    bridge: {
      ensure: START,
      status: () => (far.daemon === 'dead' ? IN_TERMINAL : { alive: true, log: true, meta: {} }),
    },
    ops: {
      restart() {
        if ((taken += 1) > 1) return { ok: true };
        far.daemon = 'dead'; // it ends a moment after it said so
        return GOING;
      },
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  await ticking(s, s.restart({ resume: false, reason: 'clear' }));
  // (Asked whether the daemon is gone, then one is started on a new conversation: that
  // is the /clear, and nothing more is sent.)
  assert.deepEqual(far.ran(), ['status t', 'ensure t --cwd /w --wake --fresh']);
  assert.equal(taken, 1);
  assert.equal(s.handedOff, false);
});

// -- /terminal over a daemon of an earlier build --------------------------------------------------

// Such a daemon only says that it will stop: nothing of Claude Code, no `gone`.
function earlierBuild({ ends }) {
  const far = farSide({
    bridge: {
      status: () => ({ alive: far.daemon !== 'dead', log: true, meta: { session_id: 'S' } }),
      handed: { ok: true },
    },
    ops: {
      stop() {
        if (ends) far.daemon = 'dead';
        return { ok: true };
      },
    },
  });
  return { far, s: new Session({ slot: 't', machine: null, cwd: '/w' }) };
}

test('/terminal over a daemon of an earlier build: its answer does not say that Claude Code is gone, so the slot is asked until the daemon is', async () => {
  const { far, s } = earlierBuild({ ends: true });
  assert.equal(await ticking(s, s.handOff()), true);
  assert.equal(s.handedOff, true);
  // That daemon wrote nothing of a terminal: the slot is told, as for one that was gone.
  assert.deepEqual(far.ran(), ['status t', 'handed t']);
  assert.equal(far.started(), false);
});

test('…one that does not end is still running here: no terminal beside it', async () => {
  const { far, s } = earlierBuild({ ends: false });
  assert.equal(await ticking(s, s.handOff()), false);
  assert.equal(s.handedOff, false);
  assert.equal(far.ran().includes('handed t'), false);
  assert.equal(far.ran().filter(call => call === 'status t').length, 8);
});

test("an answer of the sender's that cannot be read is said in the pane's words", async () => {
  farSide();
  globalThis.__exec = async () => ({ code: 0, stdout: 'Traceback (most recent call last)', stderr: '' });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  await assert.rejects(() => s.send({ op: 'status' }, 1000), {
    message: "the pane's helper answered something unexpected: Traceback (most recent call last)",
  });
});

test('a daemon of this build that says Claude Code still runs is believed at once', async () => {
  const far = farSide({ ops: { stop: { ok: true, gone: false, session_id: 'S' } } });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  assert.equal(await s.handOff(), false);
  assert.deepEqual(far.ran(), []);
});
