// tools/test.sh node test/mention11-starts.test.mjs
// 6Q5: a start asked for and nothing else (the Wake / Restart button, /restart), sent to a
// slot whose daemon is gone, started a daemon (which starts Claude Code on the
// conversation) and was then sent again: that daemon ended the Claude Code it had just
// started and started another. rewind11's 6D9 stopped that for a daemon of an older
// build; the same holds where there was none.
// 6Q6: "Continue here", under a conversation that went on in a terminal, is the person's
// word to take it back, as his message is. Over a daemon of an older build that still
// read on, it went to that daemon: started by the older build's rules, and replaced at
// the next rest with a second start.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { logged, realPane } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

const { Session } = await import('../mod/transport.js');

const ASLEEP = { started: false, stale: true, asleep: true, meta: { state: 'stopped' } };
const START = {
  start: { argv: ['python3', 'bridge.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
// What was asked of the far side, in order: "ensure" with its flags, the daemon's ops.
const asked = far =>
  far.asked.map(a =>
    a.to === 'bridge'
      ? [a.verb, ...a.args.filter(arg => arg.startsWith('--') && arg !== '--cwd')].join(' ')
      : `${a.op}${a.waitSock ? ' (waits for the socket)' : ''}`
  );
const runs = far => far.hc.filter(args => args[0] === 'run').length;

test('6Q5 a start asked for and nothing else, with no daemon there: the daemon that is started did it, Claude Code starts once', async () => {
  for (const reason of ['wake', 'restart']) {
    const far = farSide({ daemon: 'dead', bridge: { ensure: START } });
    const s = new Session({ slot: 't', cwd: '/w' });
    s.link = 'live';
    assert.deepEqual(await s.restart({ resume: true, reason }), { ok: true }, reason);
    assert.deepEqual(asked(far), ['restart', 'ensure --wake'], reason);
    assert.equal(runs(far), 1, reason);
  }
  // What asks for more than a start is sent to the daemon that was started.
  const far = farSide({ daemon: 'dead', bridge: { ensure: START } });
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'live';
  await s.restart({ resume: true, reason: 'restart', model: 'haiku' });
  assert.deepEqual(asked(far), ['restart', 'ensure --wake', 'restart (waits for the socket)']);
  // And a daemon that was there after all (the far side started none) is asked.
  const there = farSide({
    daemon: 'starting',
    bridge: { ensure: { started: false, starting: true, meta: {} } },
  });
  const t = new Session({ slot: 't', cwd: '/w' });
  t.link = 'live';
  await t.restart({ resume: true, reason: 'restart' });
  assert.deepEqual(asked(there), ['restart', 'ensure --wake', 'restart (waits for the socket)']);
});

// A session over a daemon of an earlier build, left as it was, whose conversation went on
// in a terminal.
async function inTerminal() {
  const far = farSide({ bridge: { ensure: args => (args.includes('--wake') ? START : ASLEEP) } });
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'live';
  await s.ensure();
  s.wentToTerminal();
  assert.deepEqual([s.stale, s.unwoken, s.handedOff], [true, true, true]);
  far.asked.length = 0;
  return { far, s };
}

test('6Q6 a start that takes the conversation back from a terminal has this build’s daemon put in place first', async () => {
  const { far, s } = await inTerminal();
  assert.deepEqual(await s.restart({ resume: true, reason: 'wake' }, { takeBack: true }), { ok: true });
  assert.deepEqual(asked(far), ['ensure --wake']);
  assert.equal(runs(far), 1);
  assert.deepEqual([s.stale, s.unwoken, s.handedOff], [false, false, false]);
  // One that does not say so leaves the terminal's conversation alone, as before.
  const other = await inTerminal();
  await other.s.restart({ resume: true, reason: 'restart' });
  assert.deepEqual(asked(other.far), ['restart']);
  assert.deepEqual([runs(other.far), other.s.handedOff], [0, true]);
});

test('6Q6 "Continue here" over such a daemon: one start, by this build’s daemon', async () => {
  const far = farSide({ bridge: { ensure: args => (args.includes('--wake') ? START : ASLEEP) } });
  const { v, cx } = await realPane();
  logged(v, cx, 'b', { type: 'bridge' });
  logged(v, cx, 'b', { type: 'spawn', argv: ['-p'] });
  logged(v, cx, 'b', { type: 'handed_off', to: 'terminal' });
  await v.session.ensure();
  v.session.link = 'live';
  assert.deepEqual([v.session.unwoken, v.session.handedOff], [true, true]);
  far.asked.length = 0;
  click(cx.frame(v), `${v.key}-wake`, cx);
  await cx.settle();
  assert.equal(v.error, null);
  assert.deepEqual(asked(far), ['ensure --wake']);
  assert.equal(runs(far), 1);
});
