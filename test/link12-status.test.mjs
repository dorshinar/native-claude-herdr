// tools/test.sh node test/link12-status.test.mjs
// 7P3: over a link where each call takes seconds. The ten seconds a `status` has covered
// the finding of the pane's helper too, a call of its own once in each run of the app:
// at 7 s a call the first `status` always failed ("offline", then shown at 28 s). And a
// question that is asked a second time when its answer is late (`twice`) was asked twice
// for ever where every answer is later than that: now a second asking that was for
// nothing (the first answered) moves the next one out, and a call the app really
// dropped moves it back.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const clock = holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const line = n => ({ s: n, t: n, k: 'c', d: { type: 'x' } });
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
// Every call to the far side from here on is answered `ms` later, by the held clock;
// one that `lost(args)` says was dropped by the app, never. What was asked: `calls`,
// each by its word ('where': the helper's place; a verb of the bridge's; 'read').
function slowly(cx, ms, lost = () => false) {
  const exec = globalThis.__exec;
  const calls = [];
  const word = args =>
    args.includes('--wait')
      ? 'read'
      : String(args[3] ?? '').endsWith('.py')
        ? args[4]
        : 'where';
  globalThis.__exec = (program, args, options) =>
    new Promise(resolve => {
      calls.push(word(args));
      if (lost(word(args), calls)) return;
      const answer = exec(program, args, options);
      cx.timer.after(ms, () => resolve(answer));
    });
  return calls;
}
const count = (calls, word) => calls.filter(c => c === word).length;
const phases = (s, began) =>
  s.phases.map(([phase, at]) => `${phase}@${Math.round((at - began) / 1000)}`);

test('at 7 s a call the first `status` of an app run is answered: its ten seconds begin once the helper is found', async () => {
  const far = farSide({
    bridge: { status: ASLEEP },
    tail: () => piece(0, [INIT], { alive: false }),
  });
  // (A machine no other test of this file asked: the helper's place is asked for once.)
  const s = new Session({ slot: 't', machine: 'seven-a', cwd: '/w' });
  const cx = context();
  const calls = slowly(cx, 7000);
  const began = clock.now;
  s.run(cx);
  await settled();
  const sec = await seconds(s, cx, 40, () => far.tails.length >= 1);
  // Where the helper is, 7 s; the status, 7 s. (It was 21 s: "no answer (status)" at 13.)
  assert.equal(sec, 14);
  assert.deepEqual(
    phases(s, began).filter(p => p.startsWith('failed')),
    []
  );
  assert.deepEqual([s.error, count(calls, 'where')], [null, 2]);
  await seconds(s, cx, 8, () => s.link === 'stopped');
  assert.equal(s.link, 'stopped');
  s.close();
});

test('a link where every answer is late settles to one asking; a call the app dropped brings the second asking back', async () => {
  const far = farSide({
    bridge: { status: ASLEEP },
    tail: () => piece(0, [INIT], { alive: false }),
  });
  const s = new Session({ slot: 't', machine: 'seven-b', cwd: '/w' });
  const cx = context();
  let drop = false;
  const calls = slowly(cx, 7000, (word, all) => {
    if (!drop || word !== 'status') return false;
    drop = false;
    return all.length > 0;
  });
  s.run(cx);
  await settled();
  await seconds(s, cx, 30, () => s.link === 'stopped');
  assert.equal(s.link, 'stopped');
  // The first `status` was asked twice (after 2.5 s), and answered by its first asking.
  assert.equal(count(calls, 'status'), 2);
  // The next is asked once: its answer comes after 7 s, as the one before did.
  let before = count(calls, 'status');
  let looked = s.lookAgain();
  await settled();
  await seconds(s, cx, 10);
  await looked;
  assert.equal(count(calls, 'status') - before, 1, 'asked once'); // (it was asked twice, every time)
  assert.equal(far.started(), false);
  // One that the app drops is asked again, later than the rule's own 2.5 s (after 7.5 s:
  // half as long again as an answer took, three times the rule's own at the most)…
  drop = true;
  before = count(calls, 'status');
  looked = s.lookAgain();
  await settled();
  await seconds(s, cx, 7);
  assert.equal(count(calls, 'status') - before, 1);
  await seconds(s, cx, 1);
  assert.equal(count(calls, 'status') - before, 2);
  await seconds(s, cx, 8);
  await looked;
  // …and the next one that is dropped after the rule's own 2.5 s again: the first's
  // deadline passed with no answer, which a link that is only slow does not do.
  drop = true;
  before = count(calls, 'status');
  looked = s.lookAgain();
  await settled();
  await seconds(s, cx, 3);
  assert.equal(count(calls, 'status') - before, 2);
  await seconds(s, cx, 8);
  await looked;
  s.close();
});

test('a piece of the past that came by its first asking after it was asked for twice: the next is asked for once', async () => {
  const reads = [];
  farSide({
    bridge: { status: AWAKE },
    tail: call =>
      new Promise(resolve =>
        reads.push({
          ...call,
          answer: (lines, more = {}) =>
            resolve(piece(call.offset, lines, more)),
        })
      ),
  });
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  s.run(cx);
  await until('the log is asked for', () => reads.length === 1);
  reads[0].answer([INIT], { more: true });
  await until('a piece of the past is asked for', () => reads.length === 2);
  await seconds(s, cx, 7, () => reads.length === 3);
  assert.deepEqual([reads[2].max, reads[2].client], [250000, null]);
  // The first's megabytes arrive after 8 s: the second asking was for nothing.
  await seconds(s, cx, 2);
  reads[1].answer([line(2)], { more: true });
  await until('the next piece is asked for', () => reads.length === 4);
  assert.equal(reads[3].max, 4000000);
  // The next piece is not asked for twice after six seconds (it was), but after twelve:
  // half as long again as the one before took.
  await seconds(s, cx, 11);
  assert.equal(reads.length, 4);
  await seconds(s, cx, 2);
  assert.deepEqual([reads.length, reads[4].max], [5, 250000]);
  s.close();
});
