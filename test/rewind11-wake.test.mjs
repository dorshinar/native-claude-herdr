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

// A session over a daemon of an earlier build that the far side left as it was.
async function leftAsleep() {
  const far = farSide({ bridge: { ensure: answer } });
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'live';
  await s.ensure();
  assert.deepEqual([s.stale, s.unwoken], [true, true]);
  far.asked.length = 0;
  return { far, s };
}

test('what starts Claude Code at his word has this build’s daemon started first, and waits for its socket', async () => {
  const starts = [
    ['a "!" line', s => s.shell('!ls'), 'bash'],
    [
      '/restart with another model',
      s => s.restart({ resume: true, reason: 'restart', model: 'haiku' }),
      'restart',
    ],
    ['/clear', s => s.restart({ resume: false, reason: 'clear' }), 'restart'],
    [
      '"Go back" in the conversation',
      s => s.send({ op: 'rewind', uuid: 'u1', conversation: true }),
      'rewind',
    ],
    [
      'the answer to the folder’s question',
      s => s.send({ op: 'trust', cwd: '/w' }),
      'trust',
    ],
  ];
  for (const [name, start, op] of starts) {
    const { far, s } = await leftAsleep();
    await start(s);
    assert.deepEqual(
      asked(far),
      ['ensure --wake', `${op} (waits for the socket)`],
      name
    );
    assert.equal(far.hc.filter(args => args[0] === 'run').length, 1, name);
    assert.deepEqual([s.stale, s.unwoken], [false, false], name);
    // The next one goes straight to the daemon that is there.
    far.asked.length = 0;
    await start(s);
    assert.deepEqual(asked(far), [op], name);
  }
});

test('a start asked for and nothing else (the Wake / Restart button, /restart) is the daemon’s own start: Claude Code is started once', async () => {
  // (Sent on, the daemon ended the Claude Code it had just started and read the
  // conversation back a second time: seen in the sandbox.)
  for (const reason of ['wake', 'restart']) {
    const { far, s } = await leftAsleep();
    assert.deepEqual(await s.restart({ resume: true, reason }), { ok: true }, reason);
    assert.deepEqual(asked(far), ['ensure --wake'], reason);
    assert.equal(far.hc.filter(args => args[0] === 'run').length, 1, reason);
    assert.deepEqual([s.stale, s.unwoken], [false, false], reason);
    // Asked again of the daemon that is there now, it is a restart.
    far.asked.length = 0;
    await s.restart({ resume: true, reason });
    assert.deepEqual(asked(far), ['restart'], reason);
  }
  // A daemon the far side leaves in place all the same (it woke meanwhile) is asked.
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

test('what starts nothing goes to the daemon that is there, as before', async () => {
  const { far, s } = await leftAsleep();
  await s.send({ op: 'status' }, 4000, { revive: false });
  await s.send({ op: 'rewind', uuid: 'u1', dry: true }, 45000, {
    revive: false,
  });
  await s.send({ op: 'rewind', uuid: 'u1', code: true, conversation: false });
  await s.interrupt();
  await s.ask({ subtype: 'get_context_usage' });
  assert.deepEqual(asked(far), [
    'status',
    'rewind',
    'rewind',
    'interrupt',
    'control',
  ]);
  assert.deepEqual([far.hc.length, s.unwoken], [0, true]);
});

test('a conversation that went to a terminal is not taken back by them: only by his message', async () => {
  const { far, s } = await leftAsleep();
  s.wentToTerminal();
  await s.shell('!ls');
  await s.restart({ resume: true, reason: 'restart' });
  assert.deepEqual(asked(far), ['bash', 'restart']);
  assert.deepEqual([far.hc.length, s.unwoken, s.handedOff], [0, true, true]);
  // What leaves that conversation alone starts here all the same, in this build's daemon.
  await s.restart({ resume: false, reason: 'clear' });
  assert.deepEqual(asked(far).slice(2), [
    'ensure --wake',
    'restart (waits for the socket)',
  ]);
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
