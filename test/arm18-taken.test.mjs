// tools/test.sh node test/arm18-taken.test.mjs
// 10R4: `hc run` says the terminal's name is taken and the slot says no daemon holds it.
// The few seconds that answer is asked again for (9R1, test/link16-taken.test.mjs) are
// for a daemon that may be starting inside a terminal that runs. A terminal whose command
// has ended, or a name no terminal has any more, was waited for as long: five askings of
// the slot and four pauses, most of a minute where a call takes seconds. Now herdr-core is
// asked once what is under the name (`hc get`), at the first "no daemon".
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
const ENDING = {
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
// What herdr-core says of the terminal under the name.
const RUNS = {
  code: 0,
  stdout: '{"address":"mc-t","exit_code":null}',
  stderr: '',
};
const EXITED = {
  code: 0,
  stdout: '{"address":"mc-t","exit_code":1}',
  stderr: '',
};
const ABSENT = { code: 3, stdout: '', stderr: 'error: no terminal named mc-t' };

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
// A pane that opens on a slot nobody holds, and whose first `hc run` finds the name
// taken: `status(n)` is what the slot answers to the n-th asking after that, `get` what
// herdr-core says of the terminal. `ran()`: herdr-core's commands, in order.
function taken(status, get) {
  const counts = { status: 0, run: 0 };
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () =>
        (counts.status += 1) === 1 ? NONE : status(counts.status - 2),
      ensure: () => START,
    },
    tail: call =>
      call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {}),
    hc: async args => {
      if (args[0] === 'get') return get(args);
      return args[0] === 'run' && (counts.run += 1) === 1 ? TAKEN : null;
    },
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  return {
    far,
    s,
    cx,
    asked: () => counts.status - 1,
    ran: () => far.hc.map(args => args[0]),
  };
}

test('a terminal whose command has ended is ended at once: one asking of the slot, no pause', async () => {
  const { far, s, cx, ran, asked } = taken(
    () => NONE,
    () => EXITED
  );
  await settled();
  // (It asked the slot five times, a second apart, before it ended the terminal.)
  assert.deepEqual([ran(), asked()], [['run', 'get', 'kill', 'rm', 'run'], 1]);
  assert.deepEqual(far.hc[1], ['get', '--json', 'cloudtop/mc-t']);
  assert.notEqual(await seconds(s, cx, 3, () => far.tails.length >= 1), null);
  assert.deepEqual([s.link, s.error, asked()], ['live', null, 1]);
  s.close();
});

test('a name no terminal has any more: started at once, and nothing is ended by that name', async () => {
  const { far, s, cx, ran, asked } = taken(
    () => NONE,
    () => ABSENT
  );
  await settled();
  // (A kill by the name would meet whatever another start put under it meanwhile.)
  assert.deepEqual([ran(), asked()], [['run', 'get', 'run'], 1]);
  assert.notEqual(await seconds(s, cx, 3, () => far.tails.length >= 1), null);
  assert.deepEqual([s.link, s.error], ['live', null]);
  s.close();
});

test('a terminal that runs is waited for as before, and herdr-core is asked once', async () => {
  const { far, s, cx, ran, asked } = taken(
    () => NONE,
    () => RUNS
  );
  await settled();
  await seconds(s, cx, 3);
  assert.deepEqual([ran(), asked()], [['run', 'get'], 4]);
  assert.notEqual(await seconds(s, cx, 5, () => far.tails.length >= 1), null);
  assert.deepEqual(
    [ran(), asked(), s.error],
    [['run', 'get', 'kill', 'rm', 'run'], 5, null]
  );
  s.close();
});

test('…and the daemon that starts inside it is left alone', async () => {
  const said = [NONE, NONE, ALIVE];
  const { far, s, cx, ran } = taken(
    n => said[Math.min(n, said.length - 1)],
    () => RUNS
  );
  await settled();
  assert.notEqual(await seconds(s, cx, 6, () => far.tails.length >= 1), null);
  assert.deepEqual([ran(), s.link, s.error], [['run', 'get'], 'live', null]);
  s.close();
});

for (const [what, get] of [
  [
    'fails',
    () => ({ code: 1, stdout: '', stderr: 'error: ssh: connection refused' }),
  ],
  [
    'says something that is no answer',
    () => ({ code: 0, stdout: 'ok', stderr: '' }),
  ],
  [
    'throws',
    () => {
      throw new Error('the app dropped the call');
    },
  ],
])
  test(`herdr-core's answer ${what}: that is no "ended", the terminal is waited for as before`, async () => {
    const { far, s, cx, ran, asked } = taken(() => NONE, get);
    await settled();
    await seconds(s, cx, 3);
    assert.deepEqual([ran(), asked()], [['run', 'get'], 4]);
    assert.notEqual(await seconds(s, cx, 5, () => far.tails.length >= 1), null);
    assert.deepEqual(
      [ran(), s.error],
      [['run', 'get', 'kill', 'rm', 'run'], null]
    );
    s.close();
  });

test('a daemon that was ending is waited for first; its terminal, ended by then, goes at the first "no daemon"', async () => {
  const said = [ENDING, ENDING, NONE];
  const { far, s, cx, ran, asked } = taken(
    n => said[Math.min(n, said.length - 1)],
    () => EXITED
  );
  await settled();
  assert.deepEqual([ran(), asked()], [['run'], 1]);
  assert.notEqual(await seconds(s, cx, 5, () => far.tails.length >= 1), null);
  assert.deepEqual(
    [ran(), asked(), s.error],
    [['run', 'get', 'kill', 'rm', 'run'], 3, null]
  );
  s.close();
});
