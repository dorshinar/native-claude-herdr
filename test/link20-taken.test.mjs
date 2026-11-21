// tools/test.sh node test/link20-taken.test.mjs
// 11R4: `hc run` says the terminal's name is taken, the slot says no daemon holds it,
// and herdr-core says no terminal has the name any more (10R4, test/arm18-taken.test.mjs):
// the run goes at once. Where another start of the slot (its other pane, after an install)
// put its terminal under the name in between, that run finds the name taken once more,
// and `launch` threw though a daemon stands: "Not sent: could not start the
// conversation's terminal: … the name is taken", the words back in the box. Now the slot
// is asked again, as for a terminal that runs: a daemon that holds it is a start.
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
// (A daemon in its first moment stands over what the one before left.)
const FIRST_MOMENT = {
  alive: true,
  log: true,
  meta: { state: 'stopped', stopping: true, pid: 8 },
};
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  cwd: '/w',
  name: 'mc-t',
};
const TAKEN = { code: 1, stdout: '', stderr: 'error: the name mc-t is taken' };
const ABSENT = { code: 3, stdout: '', stderr: 'error: no terminal named mc-t' };

// The far side of a slot whose other pane starts it at the same moment: this pane's
// first `hc run` finds the name taken (by the terminal of the daemon before, which
// herdr-core is about to remove), the slot says no daemon, herdr-core says the name is
// absent, and the other pane's run lands right after that answer. `slot(n)`: what the
// slot says to the n-th asking after the other pane's terminal is there.
function between(slot, ops = {}) {
  const counts = { status: 0, since: 0 };
  let other = false;
  const far = farSide({
    daemon: 'dead',
    ops,
    bridge: {
      status: () => {
        counts.status += 1;
        return other ? slot((counts.since += 1) - 1) : NONE;
      },
      ensure: () => START,
    },
    tail: call =>
      call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {}),
    hc: async args => {
      if (args[0] === 'get') {
        other = true;
        return ABSENT;
      }
      return args[0] === 'run' ? TAKEN : null;
    },
  });
  return {
    far,
    counts,
    ran: () => far.hc.map(args => args[0]),
  };
}

test('the name is taken again by the other start, whose daemon holds the slot: that is a start', async () => {
  const { far, counts, ran } = between(() => ALIVE);
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  await settled();
  // (It threw: the pane said "offline: could not start the conversation's terminal".)
  assert.deepEqual(
    [ran(), s.link, s.error, counts.since],
    [['run', 'get', 'run'], 'live', null, 1]
  );
  assert.equal(far.tails.length >= 1, true, 'the log is read');
  s.close();
});

test('…and one that takes a moment to hold the slot is waited for, a second apart', async () => {
  const said = [NONE, FIRST_MOMENT, ALIVE];
  const { counts, ran } = between(n => said[Math.min(n, said.length - 1)]);
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  await settled();
  assert.deepEqual([s.link, s.error, counts.since], ['connecting', null, 1]);
  for (let sec = 1; sec <= 2; sec += 1) {
    cx.elapse(1000);
    s.tick();
    await settled();
  }
  // (Nothing was ended by the name, and nothing run a third time.)
  assert.deepEqual(
    [ran(), s.link, s.error, counts.since],
    [['run', 'get', 'run'], 'live', null, 3]
  );
  s.close();
});

test('no daemon comes to hold it: the start fails with the reason, after a few askings and no more', async () => {
  const { counts, ran } = between(() => NONE);
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  s.link = 'stopped';
  let said = null;
  s.ensure('wake').then(
    () => (said = 'started'),
    e => (said = e.message)
  );
  const cx = context();
  for (let sec = 1; sec <= 8 && said === null; sec += 1) {
    await settled();
    cx.elapse(1000);
    s.tick();
  }
  await settled();
  assert.match(
    said,
    /^could not start the conversation's terminal: .*the name mc-t is taken$/
  );
  assert.deepEqual([ran(), counts.since], [['run', 'get', 'run'], 5]);
  s.close();
});

test('a message that wakes a sleeping conversation at that moment is sent', async () => {
  const { far, ran } = between(() => ALIVE, { user: () => ({ ok: true }) });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  s.link = 'stopped';
  let said = null;
  s.user({ text: 'hello', person: true, takeBack: true }).then(
    () => (said = 'sent'),
    e => (said = `Not sent: ${e.message}`)
  );
  const cx = context();
  for (let i = 0; i < 40 && said === null; i += 1) {
    await settled();
    cx.elapse(500);
    s.tick();
  }
  // ("Not sent: could not start the conversation's terminal: error: the name mc-t is taken")
  assert.equal(said, 'sent');
  assert.deepEqual(ran(), ['run', 'get', 'run']);
  assert.equal(far.asked.filter(a => a.op === 'user').length >= 1, true);
  s.close();
});

// 11T9: "taken" is said of a run that failed. herdr-core's answer to a run that started
// names the terminal (`--json`: its "name"), and the slot says "no daemon" for the
// daemon's first moment (python starts, the helper is read): read as a taken name, the
// terminal just started was waited on for seconds, then ended with its daemon starting
// inside, and another was run.
const STARTED_AS = {
  code: 0,
  stdout: '{"ok":true,"terminal":{"name":"mc-t","id":"t-1","exists":true,"unique":true}}',
  stderr: '',
};
function started(said = STARTED_AS) {
  const counts = { status: 0 };
  const far = farSide({
    daemon: 'dead',
    bridge: {
      // (No daemon holds the slot yet, at every asking.)
      status: () => {
        counts.status += 1;
        return NONE;
      },
      ensure: () => START,
    },
    tail: call => (call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {})),
    hc: async args => {
      if (args[0] === 'run') return said;
      if (args[0] === 'get') return { code: 0, stdout: '{"exit_code":null}', stderr: '' };
      return { code: 0, stdout: '{}', stderr: '' };
    },
  });
  return { far, counts, ran: () => far.hc.map(args => args[0]) };
}

test('a run that started and names its terminal is a start: nothing is asked after it, nothing ended', async () => {
  const { far, counts, ran } = started();
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  await settled();
  const asked = counts.status;
  assert.deepEqual([ran(), s.link, s.error], [['run'], 'live', null]);
  for (let sec = 1; sec <= 8; sec += 1) {
    cx.elapse(1000);
    s.tick();
    await settled();
  }
  assert.deepEqual([ran(), s.link, s.error], [['run'], 'live', null]);
  assert.equal(counts.status, asked, 'the slot is not asked whether the name was taken');
  assert.equal(far.tails.length >= 1, true, 'the log is read');
  s.close();
});

test('…and so is one whose words say "taken" on stderr beside its success', async () => {
  const { ran } = started({ ...STARTED_AS, stderr: 'warning: the name mc-t was taken a moment ago' });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  s.link = 'stopped';
  let said = null;
  s.ensure('wake').then(
    () => (said = 'started'),
    e => (said = e.message)
  );
  const cx = context();
  for (let sec = 1; sec <= 8 && said === null; sec += 1) {
    await settled();
    cx.elapse(1000);
    s.tick();
  }
  await settled();
  assert.deepEqual([said, ran()], ['started', ['run']]);
  s.close();
});
