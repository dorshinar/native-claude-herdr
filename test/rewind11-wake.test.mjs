// tools/test.sh node test/rewind11-wake.test.mjs
// 6D9: a daemon of an earlier build whose Claude Code does not run is left as it is when a
// pane only opens (6D6: `unwoken`), and the person's message has this build's daemon put
// in its place first. The Wake / Restart button, /restart and a "!" line still went to the
// old daemon: it started its own Claude Code, by the older build's rules, and the clock
// replaced it at the next rest (Claude Code started twice, the conversation read back
// twice). Whatever starts Claude Code at the person's word has the daemon replaced first.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { logged, realPane } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

const { Session } = await import('../mod/transport.js');

const ASLEEP = {
  started: false,
  stale: true,
  asleep: true,
  meta: { state: 'exited' },
};
const START = {
  start: { argv: ['python3', 'bridge.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
const answer = args => (args.includes('--wake') ? START : ASLEEP);

// What was asked of the far side, in order: "ensure" with its flags, the daemon's ops.
const asked = far =>
  far.asked.map(a =>
    a.to === 'bridge'
      ? [
          a.verb,
          ...a.args.filter(arg => arg.startsWith('--') && arg !== '--cwd'),
        ].join(' ')
      : `${a.op}${a.waitSock ? ' (waits for the socket)' : ''}`
  );

// (Which command has the daemon replaced first, which is done by the start itself, which
// goes to the daemon that is there, and what a conversation in a terminal is not taken back
// by: test/route12-table.test.mjs, the cells under "old" and "old+T".)
test('a daemon the far side leaves in place all the same (it woke meanwhile) is asked for the restart', async () => {
  const far = farSide({
    bridge: {
      ensure: args =>
        args.includes('--wake') ? { started: false, stale: true, meta: { state: 'running' } } : ASLEEP,
    },
  });
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'live';
  await s.ensure();
  far.asked.length = 0;
  await s.restart({ resume: true, reason: 'restart' });
  assert.deepEqual(
    asked(far).map(a => a.split(' ')[0]),
    ['ensure', 'restart']
  );
});

test('the button under a conversation whose Claude Code stopped does it', async () => {
  const far = farSide({ bridge: { ensure: answer } });
  const { v, cx } = await realPane();
  logged(v, cx, 'b', { type: 'bridge' });
  logged(v, cx, 'b', { type: 'spawn', argv: ['-p'] });
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  await v.session.ensure();
  assert.equal(v.session.unwoken, true);
  far.asked.length = 0;
  click(cx.frame(v), `${v.key}-wake`, cx);
  await cx.settle();
  assert.equal(v.error, null);
  assert.deepEqual(asked(far), ['ensure --wake']);
  assert.equal(far.hc.filter(args => args[0] === 'run').length, 1);
});
