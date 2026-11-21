// tools/test.sh node test/link14-handed.test.mjs
// 8R5: /terminal on a conversation whose daemon is gone tells the slot where the
// conversation went (`handed`: no daemon is there to write it in its log). A daemon in
// its last moments still holds the slot, and the far side then answers
// `{ok: false, busy: true}` "so that the pane can ask again": the pane never read the
// answer. Nothing in the slot said "terminal" then: after a reload the pane showed the
// conversation asleep, and a message started a daemon beside the terminal's Claude Code.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, holdClock, settled } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const clock = holdClock();

const BUSY = { ok: false, busy: true };

// /terminal on a slot with no daemon to send the stop to: `handed(n)` is what the n-th
// `handed` answers. The answer of `handOff`, when each `handed` was asked (seconds from
// the first), and the session.
async function handOff(handed) {
  const at = [];
  const far = farSide({
    daemon: 'dead',
    bridge: {
      handed: () => {
        at.push(clock.now);
        return handed(at.length - 1);
      },
    },
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  let gone;
  s.handOff().then(
    value => (gone = value),
    error => (gone = error)
  );
  for (let sec = 0; sec < 60 && gone === undefined; sec += 1) {
    await settled();
    cx.elapse(1000);
    s.tick();
  }
  await settled();
  s.close();
  return { gone, far, s, asked: at.map(t => (t - at[0]) / 1000) };
}

test('a slot that is busy for a moment is told again, a second later, and then it knows', async () => {
  const { gone, asked, s } = await handOff(n => (n < 2 ? BUSY : { ok: true }));
  assert.deepEqual([gone, asked, s.handedOff], [true, [0, 1, 2], true]);
});

test('three times in all: a slot that stays busy is not asked for ever, and the terminal still opens', async () => {
  const { gone, asked, s } = await handOff(() => BUSY);
  assert.deepEqual([gone, asked, s.handedOff], [true, [0, 1, 2], true]);
});

test('an answer that is not "busy" is the answer: told, or a daemon that lives says it itself', async () => {
  for (const said of [{ ok: true }, { ok: false }]) {
    const { gone, asked } = await handOff(() => said);
    assert.deepEqual([gone, asked], [true, [0]], JSON.stringify(said));
  }
});

test('no answer is not a "told": asked again as for a busy slot', async () => {
  const { gone, asked } = await handOff(n => (n < 1 ? new Error('ssh: connection reset') : { ok: true }));
  assert.deepEqual([gone, asked], [true, [0, 1]]);
});
