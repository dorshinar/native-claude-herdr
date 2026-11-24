// tools/test.sh node test/card23-read.test.mjs
// 23R5, through the pane's real read loop (the far side answers what the test gives it):
//  - a first read whose answer names no place in the log (no `o`, an `o` that is no whole
//    number) left the place at 0 and the loop read again at once, with no pause, for
//    ever; an answer that was `null` threw a TypeError, and that was the offline line.
//    Each is a read that failed now: said, and tried again after the loop's own pause.
//  - the answer that passes that guard and still goes round: a log that holds nothing
//    yet (`o` 0), read again at once every time. Past the third such read in a row,
//    each no sooner than half a second after the one before (transport.js `breathe`).
//  - the same once the log's start was read: "nothing", said at once, was asked again
//    at once.
// Before the fix the first of these never gives the thread back: run it bounded
// (`timeout 20 node --max-old-space-size=256 --test test/card23-read.test.mjs`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { flush, holdClock, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const START = [
  ['b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }],
  ['c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' }],
  ['c', { type: 'system', subtype: 'session_state_changed', state: 'idle' }],
].map(([k, d], i) => ({ s: i + 1, t: 1, k, d }));

// A pane whose read loop runs against `tail(call, n)`: what the n-th read is answered.
// A read is answered at once, as a reader that does not wait would; one that is never
// answered waits for ever, as the far side's long poll does.
const NEVER = new Promise(() => {});
// The most reads a loop may make before the test ends it itself: one that goes round
// with no pause would otherwise keep the thread, and nothing could fail.
const MOST = 5000;
async function reading(t, tail) {
  const { v, cx } = await realPane();
  const s = v.session;
  t.after(() => s.close());
  s.link = 'connecting';
  const reads = [];
  farSide({
    bridge: {
      ensure: () => ({
        started: false,
        meta: { state: 'idle', session_id: 'S' },
      }),
      status: () => ({
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      }),
    },
    tail: call => {
      reads.push(call);
      if (reads.length > MOST) {
        s.close();
        return NEVER;
      }
      return tail(call, reads.length);
    },
  });
  s.run(cx);
  // `seconds` of the pane's clock, a quarter at a time.
  const pass = async seconds => {
    for (let step = 0; step < seconds * 4; step += 1) {
      for (let turn = 0; turn < 8; turn += 1) await flush();
      cx.elapse(250);
    }
    for (let turn = 0; turn < 8; turn += 1) await flush();
  };
  return { v, cx, s, reads, pass };
}

const NO_PLACE = [
  ['no o', [{ from: 0, alive: true, g: 1 }, '']],
  ['o that is a text', [{ from: 0, o: 'str', alive: true, g: 1 }, '']],
  ['o that is null', [{ from: 0, o: null, alive: true, g: 1 }, '']],
  ['o below 0', [{ from: 0, o: -5, alive: true, g: 1 }, '']],
  ['o that is no whole number', [{ from: 0, o: 0.5, alive: true, g: 1 }, '']],
  ['an empty header', [{}, '']],
  ['null', [null, '']],
  ['a list', [[], '']],
  ['a number', [5, '']],
  ['a text', ['str', '']],
];

for (const [name, answer] of NO_PLACE)
  test(`23R5: a first read answered with ${name} is a read that failed: said, and tried again after a pause`, async t => {
    const { s, reads, pass } = await reading(t, () => answer);
    await pass(30);
    // The loop's pause doubles from a second: a handful of reads in half a minute.
    assert.ok(
      reads.length >= 2 && reads.length <= 8,
      `${reads.length} reads in 30 s`
    );
    assert.equal(s.link, 'offline');
    assert.match(String(s.error), /^the log reader answered something unexpected/);
    assert.equal(s.offset, 0);
    assert.equal(s.state.items.length, 0);
  });

test('23R5: after reads that failed so, the log is read as soon as the reader answers with it', async t => {
  const { s, reads, pass } = await reading(t, (call, n) =>
    n <= 2 ? [null, ''] : call.offset === 0 ? piece(0, START) : NEVER
  );
  await pass(10);
  assert.equal(s.link, 'live');
  assert.equal(s.error, null);
  assert.equal(s.state.session.id ?? s.state.session.sessionId ?? 'S', 'S');
  assert.ok(s.offset > 0);
  assert.ok(reads.length <= 5, `${reads.length} reads`);
});

test('23R5: a log that holds nothing yet, said at once every time: past the third read, one every half second', async t => {
  // (The answer that passes the guard: a place, 0, and a daemon that lives.)
  const { s, reads, pass } = await reading(t, () => piece(0, []));
  await pass(30);
  assert.ok(
    reads.length >= 20 && reads.length <= 66,
    `${reads.length} reads in 30 s`
  );
  assert.equal(s.link, 'live');
  assert.equal(s.offset, 0);
});

test('23R5: once the start was read, "nothing" said at once every time: past the third read, one every half second', async t => {
  for (const nothing of [
    from => piece(from, []),
    () => [{ from: null, o: null, alive: true }, ''],
  ]) {
    const { s, reads, pass } = await reading(t, call =>
      call.offset === 0 ? piece(0, START) : nothing(call.offset)
    );
    await pass(30);
    assert.ok(
      reads.length >= 20 && reads.length <= 68,
      `${reads.length} reads in 30 s`
    );
    assert.equal(s.link, 'live');
  }
});

test('23R5: a later read that names no place is a read that failed, and the place stays where it was', async t => {
  let from = null;
  const { s, reads, pass } = await reading(t, call => {
    if (call.offset === 0) return piece(0, START);
    from = call.offset;
    return [{ from: call.offset, o: 'str', alive: true, g: 1 }, ''];
  });
  await pass(30);
  assert.equal(s.link, 'offline');
  assert.match(String(s.error), /^the log reader answered something unexpected/);
  assert.equal(s.offset, from);
  // (A read that fails once the start was read is tried again a second later, each
  // time: the loop's pause for it, as it was.)
  assert.ok(reads.length <= 34, `${reads.length} reads in 30 s`);
});
