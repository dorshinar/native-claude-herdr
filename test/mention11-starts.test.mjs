// tools/test.sh node test/mention11-starts.test.mjs
// 6Q5: a start asked for and nothing else (the Wake / Restart button, /restart), sent to a
// slot whose daemon is gone, started a daemon (which starts Claude Code on the
// conversation) and was then sent again: that daemon ended the Claude Code it had just
// started and started another. rewind11's 6D9 stopped that for a daemon of an older
// build; the same holds where there was none.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';

const { Session } = await import('../mod/transport.js');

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
