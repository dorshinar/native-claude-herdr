// tools/test.sh node test/d24b-asleep.test.mjs
// 24R5 (r24's walk, seed 2000482: `born; kill; jump; replace; mode send half 1; send 2;
// kill`): a conversation that sleeps in this pane was woken from elsewhere and is
// asleep again before the pane looks (another pane's turn that is over; his own message
// that the daemon took while its answer came back as none). The look heard "no daemon"
// and the pane stayed on the log it had read: the rows of the newer log were missing
// until it was loaded again or he sent something. Now the look asks the reader once
// whether the log started over (transport.js `startedOver`: one read from the pane's
// place with the log's number, which waits for nothing), and the loop reads the new log
// from its start. Nothing is started by it, and the look itself does not wait for the
// reader: its answer is what the slot said, as before. (The walk: test/r24-walk.test.mjs.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOST, farSide, piece } from './stubs/far.mjs';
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
async function asleep(side = {}) {
  const reads = [];
  const far = farSide({
    daemon: 'dead',
    bridge: { status: ASLEEP },
    ...side,
    tail: call =>
      new Promise(resolve => reads.push({ ...call, answer: resolve })),
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const cx = context();
  s.run(cx);
  await until('the log is asked for', () => reads.length === 1);
  const old = piece(0, [INIT(), said('u1', 'in the old log')], {
    alive: false,
    g: 1,
  });
  reads[0].answer(old);
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(
    [s.gen, s.offset, users(s)],
    [1, old[0].o, ['in the old log']]
  );
  return { far, reads, s, cx, at: old[0].o, before: reads.length };
}

test('24R5: asleep on a log that another one replaced: the look asks the reader once, the loop reads the new log from its start, and nothing is started', async () => {
  const { far, reads, s, at, before } = await asleep();
  // (The look's own answer is the slot's word, and does not wait for the reader.)
  assert.equal(await s.lookAgain(), false);
  await until('the look asks the reader', () => reads.length === before + 1);
  // (From the pane's place, by the log's number, waiting for nothing, in nobody's turn.)
  assert.deepEqual(
    [
      reads[before].offset,
      reads[before].wait,
      reads[before].gen,
      reads[before].client,
    ],
    [at, 0, 1, null]
  );
  assert.equal(s.link, 'stopped');
  reads[before].answer(REWOUND);
  // The loop is awake: it reads from its place, hears the same, and begins at 0.
  await until('the loop reads on', () => reads.length === before + 2);
  assert.equal(reads[before + 1].offset, at);
  reads[before + 1].answer(REWOUND);
  await until('it reads the new log', () => reads.length === before + 3);
  assert.equal(reads[before + 2].offset, 0);
  reads[before + 2].answer(
    piece(
      0,
      [INIT(), said('u1', 'in the old log'), said('u2', 'sent from elsewhere')],
      { alive: false, g: 2 }
    )
  );
  await until('it sleeps again', () => s.link === 'stopped' && s.gen === 2);
  assert.deepEqual(users(s), ['in the old log', 'sent from elsewhere']);
  assert.deepEqual([s.error, s.away], [null, null]);
  await settled();
  assert.equal(reads.length, before + 3, 'and it reads nothing more');
  assert.equal(far.started(), false);
  assert.ok(
    far.ran().every(call => call.startsWith('status ')),
    `only questions: ${far.ran()}`
  );
  // The next look finds the log it holds: one read, and it stays asleep.
  assert.equal(await s.lookAgain(), false);
  await until('the next look asks', () => reads.length === before + 4);
  assert.deepEqual(
    [reads[before + 3].offset > at, reads[before + 3].gen],
    [true, 2]
  );
  reads[before + 3].answer(
    piece(reads[before + 3].offset, [], { alive: false, g: 2 })
  );
  await settled();
  assert.deepEqual([s.link, reads.length], ['stopped', before + 4]);
  s.close();
});

test("24R5, the twin: the log it read is still the slot's: one read, nothing changes, the pane sleeps on", async () => {
  const { far, reads, s, at, before } = await asleep();
  assert.equal(await s.lookAgain(), false);
  await until('the look asks the reader', () => reads.length === before + 1);
  reads[before].answer(piece(at, [], { alive: false, g: 1 }));
  await settled();
  assert.deepEqual(
    [s.link, s.gen, s.offset, reads.length],
    ['stopped', 1, at, before + 1]
  );
  assert.equal(far.started(), false);
  s.close();
});

test('24R5: no reader is asked where the woken loop would start something, or where the pane holds no place: a log that is gone, a slot without a conversation, a place of 0, a log without a number', async () => {
  for (const [what, status, bend] of [
    ['the log was tidied away', { ...ASLEEP, log: false }, null],
    ['the slot has no conversation of its own', { ...ASLEEP, meta: {} }, null],
    ['a daemon is there', { ...ASLEEP, alive: true }, null],
    ['the pane holds no place', ASLEEP, s => (s.offset = 0)],
    ['the log has no number', ASLEEP, s => (s.gen = null)],
  ]) {
    let now = ASLEEP;
    const { far, reads, s, before } = await asleep({
      bridge: { status: () => now },
    });
    now = status;
    bend?.(s);
    const woken = [];
    const wake = s.wake;
    s.wake = () => woken.push(1);
    const looked = await s.lookAgain();
    await settled();
    assert.equal(reads.length, before, what);
    assert.deepEqual(
      [looked, woken.length],
      status.alive ? [true, 1] : [false, 0],
      what
    );
    assert.equal(far.started(), false, what);
    s.wake = wake;
    s.close();
  }
});

test('24R5: a read that fails, never answers or answers something else is no yes: the pane sleeps on, one such read at a time, and the next look asks again', async () => {
  for (const [what, answer] of [
    [
      'an error',
      new Error('ssh: connect to host box port 22: Connection timed out'),
    ],
    ['never', LOST],
    ['no place', { alive: false, g: 2 }],
    [
      'half an answer',
      [{ from: 3, o: 90, alive: false, g: 1 }, '{"s":1,"t":1,"k":"u","d":{"ty'],
    ],
    ['another log, said of no place', { rewound: 'yes', alive: false }],
  ]) {
    const { reads, s, before } = await asleep();
    assert.equal(await s.lookAgain(), false, what);
    await until('the look asks the reader', () => reads.length === before + 1);
    // (While that read is on its way, a look asks the slot and no second reader.)
    assert.equal(await s.lookAgain(), false, what);
    await settled();
    assert.equal(reads.length, before + 1, what);
    reads[before].answer(answer);
    await settled();
    // (One that never answers ends at the call's own deadline: ten seconds.)
    if (answer === LOST) s.tick(Date.now() + 11000);
    await settled();
    assert.deepEqual([s.link, s.gen, s.error], ['stopped', 1, null], what);
    assert.equal(await s.lookAgain(), false, what);
    await until('the next look asks', () => reads.length === before + 2);
    reads[before + 1].answer(REWOUND);
    await until('the loop wakes', () => s.link !== 'stopped');
    s.close();
  }
});

test("24R5: he sends while the look's reader is asked: the message wakes the conversation, and the reader's answer wakes nothing a second time", async () => {
  const { reads, s, before } = await asleep();
  assert.equal(await s.lookAgain(), false);
  await until('the look asks the reader', () => reads.length === before + 1);
  // (As a message does: the sleep ends, and the loop connects.)
  s.wake();
  await settled();
  assert.notEqual(s.link, 'stopped');
  const woken = [];
  s.wake = () => woken.push(1);
  reads[before].answer(REWOUND);
  await settled();
  assert.deepEqual(woken, []);
  s.close();
});

test('24R5: a pane that closed is not woken by a reader that answers late', async () => {
  const { reads, s, before } = await asleep();
  assert.equal(await s.lookAgain(), false);
  await until('the look asks the reader', () => reads.length === before + 1);
  const woken = [];
  s.close();
  s.wake = () => woken.push(1);
  reads[before].answer(REWOUND);
  await settled();
  assert.deepEqual([woken, reads.length], [[], before + 1]);
});

test('24R5: a far side that says "started over" at every read: each look is one question, one read and one round of the loop, never more', async () => {
  const reads = [];
  let n = 0;
  const far = farSide({
    daemon: 'dead',
    bridge: { status: ASLEEP },
    tail: call => {
      reads.push(call);
      // The first read of all is the log; from then on every place is "another log's",
      // and the log's start is the same line under a number that goes up.
      if (reads.length === 1 || call.offset === 0)
        return piece(0, [INIT(), said('u1', 'the same line')], {
          alive: false,
          g: (n += 1),
        });
      return [{ from: 0, o: 0, alive: false, g: n, rewound: true }, ''];
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  s.run(context());
  await until('it sleeps', () => s.link === 'stopped');
  const looks = 40;
  for (let look = 0; look < looks; look += 1) {
    const before = reads.length;
    assert.equal(await s.lookAgain(), false);
    await until(
      'it sleeps again',
      () => s.link === 'stopped' && reads.length >= before + 3
    );
    await settled();
    // The look's read, the loop's from its place, the new log's start.
    assert.equal(reads.length, before + 3, `look ${look}`);
    assert.equal(s.link, 'stopped');
  }
  assert.equal(reads.length, 1 + 3 * looks);
  assert.ok(far.ran().length <= 1 + 2 * looks, `${far.ran().length} questions`);
  assert.equal(far.started(), false);
  assert.deepEqual(users(s), ['the same line']);
  s.close();
});
