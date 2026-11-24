// tools/test.sh node test/t24-asleep.test.mjs
// 24T6 (pass 24's tests lens): the look of a pane that sleeps asks the reader whether
// its log started over (transport.js `startedOver`, 24R5), and nobody waits for the
// answer. It is an answer about the place and the log the pane held WHEN IT ASKED: he
// may have sent something meanwhile, the conversation ran, and it sleeps again, on
// another log, before the answer comes. Taken then, it woke the loop once more: one
// more question to the slot and one more read for a log the pane had already read.
// (The other half of that line, "a pane that closed": `close` wakes the sleep itself, so
// a closed pane is never asleep with a sleep to end; test/d24b-asleep.test.mjs has it.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');

holdClock();

let seq = 0;
const line = (k, d) => ({ s: (seq += 1), t: 1, k, d });
const INIT = () =>
  line('c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' });
const said = (uuid, text) =>
  line('u', { type: 'user', uuid, text, images: [], files: [] });
const users = s =>
  s.state.items
    .filter(row => String(row.id ?? '').startsWith('user:'))
    .map(row => row.text);

async function until(what, holds) {
  for (let turn = 0; turn < 400; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}
const settled = async () => {
  for (let turn = 0; turn < 40; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};

// The slot as it stands while nobody runs it: a log, a conversation of its own.
const ASLEEP = {
  alive: false,
  log: true,
  meta: { state: 'exited', session_id: 'S' },
};
// What the reader answers a place in a log that is not the slot's any more.
const REWOUND = [{ from: 0, o: 0, alive: false, g: 2, rewound: true }, ''];

// A pane that read the slot's first log (its number: 1) to its end and sleeps on it.
// Every read waits in `reads` until the test answers it.
async function asleep() {
  const reads = [];
  const far = farSide({
    daemon: 'dead',
    bridge: { status: ASLEEP },
    tail: call =>
      new Promise(resolve => reads.push({ ...call, answer: resolve })),
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  s.run(context());
  await until('the log is asked for', () => reads.length === 1);
  const old = piece(0, [INIT(), said('u1', 'in the old log')], {
    alive: false,
    g: 1,
  });
  reads[0].answer(old);
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual([s.gen, s.offset], [1, old[0].o]);
  return { far, reads, s, at: old[0].o, before: reads.length };
}

test("24T6: woken while the look's reader was asked, and asleep again on the newer log before it answers: the late answer is about a place the pane left, and wakes nothing", async () => {
  const { far, reads, s, at, before } = await asleep();
  assert.equal(await s.lookAgain(), false);
  await until('the look asks the reader', () => reads.length === before + 1);
  assert.deepEqual([reads[before].offset, reads[before].gen], [at, 1]);
  // He sends something (as a message does: the sleep ends), the loop reads on, finds
  // the newer log, reads it from its start, and the conversation sleeps again.
  s.wake();
  await until('the loop reads on', () => reads.length === before + 2);
  reads[before + 1].answer(REWOUND);
  await until('it reads the new log', () => reads.length === before + 3);
  assert.equal(reads[before + 2].offset, 0);
  reads[before + 2].answer(
    piece(
      0,
      [INIT(), said('u1', 'in the old log'), said('u2', 'sent meanwhile')],
      {
        alive: false,
        g: 2,
      }
    )
  );
  await until('it sleeps again', () => s.link === 'stopped' && s.gen === 2);
  await settled();
  assert.ok(s.offset > at);
  const asked = far.ran().length;
  // Now the look's reader answers: the log the pane held then is not the slot's.
  reads[before].answer(REWOUND);
  await settled();
  assert.deepEqual([s.link, s.gen, s.error], ['stopped', 2, null]);
  assert.equal(reads.length, before + 3, 'no read more');
  assert.equal(far.ran().length, asked, 'no question more');
  assert.deepEqual(users(s), ['in the old log', 'sent meanwhile']);
  assert.equal(far.started(), false);
  // (And the next look asks for the log it holds now, as any look does.)
  assert.equal(await s.lookAgain(), false);
  await until('the next look asks', () => reads.length === before + 4);
  assert.deepEqual(
    [reads[before + 3].offset, reads[before + 3].gen],
    [s.offset, 2]
  );
  s.close();
});

test('24T6, the twin: asleep at the same place on the same log when the answer comes: it wakes the loop, which reads the newer log', async () => {
  const { reads, s, at, before } = await asleep();
  assert.equal(await s.lookAgain(), false);
  await until('the look asks the reader', () => reads.length === before + 1);
  reads[before].answer(REWOUND);
  await until('the loop reads on', () => reads.length === before + 2);
  assert.equal(reads[before + 1].offset, at);
  s.close();
});
