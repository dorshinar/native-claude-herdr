// tools/test.sh node test/link12-slow.test.mjs
// 7P1: a read of the past that is late is asked for a second time beside the first, for
// the smallest piece. Over a link where megabytes take longer than that, the small piece
// arrived first and was taken, and the megabytes of the first, seconds away, were thrown
// away though they still travelled: 3.87 MB at 3 s a megabyte took 29.8 s where it had
// taken 11.6 s. Now the small piece waits for the first for as long as the first can
// take by what the small one took, and no longer: one that the app dropped is not waited
// for.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const clock = holdClock();

const line = n => ({
  s: n,
  t: n,
  k: 'c',
  d: { type: 'system', subtype: n === 1 ? 'init' : 'status' },
});
const ASLEEP = {
  alive: false,
  log: true,
  meta: { state: 'stopped', session_id: 'S' },
};
const AWAKE = {
  alive: true,
  log: true,
  meta: { state: 'idle', session_id: 'S' },
};

// The pane's clock, a second at a time (`tick`, `kick`), until `done()` or `most` seconds.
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
// A far side whose reads of the log wait until the test answers them: `reads` has each,
// in the order they were asked, with `answer(lines, more)`.
function slowFar(status = ASLEEP) {
  const reads = [];
  const far = farSide({
    bridge: { status },
    tail: call =>
      new Promise(resolve =>
        reads.push({
          ...call,
          at: clock.now,
          answer: (lines, more = {}) =>
            resolve(piece(call.offset, lines, more)),
        })
      ),
  });
  return { far, reads };
}
const opened = () => {
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  return { s, cx: context() };
};

test("the log's start by its second asking waits for the first, which is only slow", async () => {
  const { reads } = slowFar();
  const { s, cx } = opened();
  s.run(cx);
  await settled();
  await seconds(s, cx, 7, () => reads.length === 2);
  assert.deepEqual(
    reads.map(r => r.max ?? 'whole'),
    ['whole', 250000]
  );
  // The small piece takes two seconds: sixteen times as much would take the first half a
  // minute. It says that the log holds more.
  await seconds(s, cx, 2);
  reads[1].answer([line(1)], { alive: false, more: true });
  await settled();
  // Not taken, a moment later (it was, after one second), nor six seconds later.
  await seconds(s, cx, 6);
  assert.deepEqual([s.snapshotAt, s.state.seq, reads.length], [0, 0, 2]);
  // The first arrives, with all of it: that is what is read, and nothing was missed.
  reads[0].answer([line(1), line(2), line(3)], { alive: false });
  await until('it is read', () => s.link === 'stopped');
  assert.deepEqual(
    [s.state.seq, s.misses, s.catchUp, reads.length],
    [3, 0, null, 2]
  );
  s.close();
});

test('a first read the app dropped is not waited for: the small piece that came quickly is taken as it comes', async () => {
  const { reads } = slowFar();
  const { s, cx } = opened();
  s.run(cx);
  await settled();
  await seconds(s, cx, 7, () => reads.length === 2);
  // (Answered at once: a link that carries 250 kB in no time had carried the megabytes
  // of the first long ago.)
  reads[1].answer([line(1)], { alive: false, more: true });
  await settled();
  // Taken with no tick of the clock in between (it waited a second for the other).
  assert.deepEqual([s.state.seq, s.misses], [1, 1]);
  assert.ok(s.snapshotAt > 0);
  s.close();
});

test('a small piece that is the whole log is taken as it comes, however long it took', async () => {
  const { reads } = slowFar();
  const { s, cx } = opened();
  s.run(cx);
  await settled();
  await seconds(s, cx, 7, () => reads.length === 2);
  await seconds(s, cx, 5);
  // (No `more`: the first can bring nothing else.)
  reads[1].answer([line(1), line(2)], { alive: false });
  await settled();
  assert.deepEqual([s.state.seq, s.link], [2, 'stopped']);
  s.close();
});

test('a first read that never comes is waited for no longer than its megabytes can take, by what a call costs', async () => {
  // A call takes a second here (`status` said so by its own answer), and the small piece
  // took one and a half: half a second for its bytes, sixteen times that for the first's
  // and half as much again, and the call: 13 s after the first was asked. (By the time
  // the small piece took alone, the wait would be 36 s: to the end of the first's time.)
  const { far, reads } = slowFar();
  const exec = globalThis.__exec;
  let held = null;
  globalThis.__exec = async (program, args, options) => {
    if (args[4] === 'status') await new Promise(resolve => (held = resolve));
    return exec(program, args, options);
  };
  const { s, cx } = opened();
  s.run(cx);
  await settled();
  await seconds(s, cx, 1);
  held();
  await until('the log is asked for', () => reads.length === 1);
  const asked = clock.now;
  await seconds(s, cx, 7, () => reads.length === 2);
  assert.equal(s.trip, 1000);
  cx.elapse(1500);
  reads[1].answer([line(1)], { alive: false, more: true });
  await settled();
  assert.equal(s.snapshotAt, 0);
  const sec = await seconds(s, cx, 40, () => s.snapshotAt > 0);
  assert.notEqual(sec, null);
  const after = (clock.now - asked) / 1000;
  assert.ok(
    after >= 13 && after <= 14.5,
    `taken ${after} s after the first was asked`
  );
  assert.deepEqual([s.state.seq, s.misses, far.tails.length], [1, 1, 3]);
  s.close();
});

test('a later piece is read the same way: the first asking is waited for, and the next piece is asked for once', async () => {
  const { reads } = slowFar(AWAKE);
  const { s, cx } = opened();
  s.run(cx);
  await until('the log is asked for', () => reads.length === 1);
  reads[0].answer([line(1)], { more: true });
  await until('a piece of the past is asked for', () => reads.length === 2);
  assert.equal(reads[1].max, 4000000);
  await seconds(s, cx, 7, () => reads.length === 3);
  assert.equal(reads[2].max, 250000);
  await seconds(s, cx, 2);
  reads[2].answer([line(2)], { more: true });
  await settled();
  await seconds(s, cx, 4);
  assert.deepEqual([s.state.seq, reads.length], [1, 3]);
  // (It was taken after a second, and the loop asked for the piece behind it: 4 MB
  // again beside the 4 MB that still travelled.)
  reads[1].answer([line(2), line(3)], { more: true });
  await until('the next piece is asked for', () => reads.length === 4);
  assert.deepEqual(
    [s.state.seq, s.misses, reads[3].max, reads[3].offset],
    [3, 0, 4000000, reads[1].offset + piece(0, [line(2), line(3)])[0].o]
  );
  s.close();
});
