// tools/test.sh node test/daemon11-wake.test.mjs
// 6D6: a pane that opens or connects again asks `ensure` plainly, after every install each
// pane does: the far side then leaves a daemon of an earlier build whose Claude Code does
// not run as it is (replaced, the new daemon started Claude Code with nobody asking). The
// person's own word says that it is one (`ensure --wake`: a message, the button), and his
// message has this build's daemon in place before it is sent.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';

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
async function leftAsleep(answer) {
  const far = farSide({ bridge: { ensure: args => answer(args) } });
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'live';
  await s.ensure();
  assert.deepEqual([s.stale, s.unwoken], [true, true]);
  far.asked.length = 0;
  return { far, s };
}

test('the pane that opens asks plainly, the clock only to replace, the person to wake', async () => {
  const far = farSide({ bridge: { ensure: () => ASLEEP } });
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'live';
  await s.ensure();
  await s.ensure({ replace: true });
  await s.takeBack();
  assert.deepEqual(asked(far), ['ensure', 'ensure --replace', 'ensure --wake']);
});

test("the person's message has this build's daemon started first, and waits for its socket", async () => {
  const { far, s } = await leftAsleep(args =>
    args.includes('--wake') ? START : ASLEEP
  );
  await s.post({ text: 'go on', takeBack: true }).sent;
  assert.deepEqual(asked(far), [
    'ensure --wake',
    'user (waits for the socket)',
  ]);
  assert.equal(far.hc.filter(args => args[0] === 'run').length, 1);
  assert.deepEqual([s.stale, s.unwoken], [false, false]);
  // The next one goes straight to the daemon that is there.
  far.asked.length = 0;
  await s.post({ text: 'and on', takeBack: true }).sent;
  assert.deepEqual(asked(far), ['user']);
});

// (A "!" line stood here too, until 6D9: it starts Claude Code at his word, and has the
// daemon replaced first as his message does. test/rewind11-wake.test.mjs)
test('what starts nothing goes to the daemon that is there, as before', async () => {
  const { far, s } = await leftAsleep(() => ASLEEP);
  await s.send({ op: 'status' }, 4000, { revive: false });
  assert.deepEqual(asked(far), ['status']);
  assert.equal(s.unwoken, true);
});

test('a daemon the far side leaves in place all the same still gets the message', async () => {
  // (It woke meanwhile and is at a turn: nothing is replaced under that.)
  const { far, s } = await leftAsleep(args =>
    args.includes('--wake')
      ? { started: false, stale: true, meta: { state: 'running' } }
      : ASLEEP
  );
  await s.post({ text: 'go on', takeBack: true }).sent;
  assert.deepEqual(
    asked(far).map(a => a.split(' ')[0]),
    ['ensure', 'user']
  );
  assert.deepEqual([far.hc.length, s.stale, s.unwoken], [0, true, false]);
});

test('where the start fails the message is not sent, and says why', async () => {
  const { far, s } = await leftAsleep(args =>
    args.includes('--wake') ? { error: 'no such folder: /w' } : ASLEEP
  );
  await assert.rejects(
    () => s.post({ text: 'go on', takeBack: true }).sent,
    /no such folder/
  );
  assert.deepEqual(asked(far), ['ensure --wake']);
  assert.equal(s.unsent.text, 'go on');
});
