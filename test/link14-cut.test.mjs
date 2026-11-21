// tools/test.sh node test/link14-cut.test.mjs
// 8P1: `status` says what a start of the conversation is given, and left out a "Go
// back" that no longer holds: for that the far side reads the conversation's file back
// to the cut (0.6 s on a file of 58 MB) at every `status`, and the pane asks one at every
// opening, twice a minute while a conversation sleeps in view, and in a start that
// finds its name taken. Only /terminal reads the cut from the answer (`startedWith`):
// only that asking says so now (`--cut`; the far side: test/test_link14.py).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const ASLEEP = { alive: false, log: true, meta: { state: 'stopped', session_id: 'S' }, start: { mode: 'plan', at: 'a1' } };
const statuses = far => far.ran().filter(ran => ran.startsWith('status'));

test('only the asking that reads the cut asks for it: a pane that opens, looks again or starts does not', async () => {
  const far = farSide({
    daemon: 'dead',
    bridge: { status: ASLEEP },
    tail: call => (call.offset === 0 ? piece(0, [INIT], { alive: false }) : new Promise(() => {})),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w', opts: { model: 'haiku' } });
  const cx = context();
  s.run(cx);
  await until('it sleeps', () => s.link === 'stopped');
  await s.lookAgain();
  await s.status();
  await settled();
  assert.equal(statuses(far).length, 3);
  assert.deepEqual(
    statuses(far).filter(ran => ran.includes('--cut')),
    []
  );
  // /terminal: what the conversation is started with, the cut among it.
  assert.deepEqual(await s.startedWith(), ASLEEP.start);
  assert.match(statuses(far).at(-1), /^status t --opts \S+ --cut$/);
  s.close();
});
