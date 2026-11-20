// tools/test.sh node test/link12-asleep.test.mjs
// 7L1: a pane took about 11 s to say "asleep" after its daemon was stopped from outside.
// For 25 s after a pane starts a daemon, what it reads may be the end of the daemon
// before (its log, its last word), so the log's word of an end was not believed in that
// time: the read that brought the daemon's last line was followed by another, which
// waited its full twelve seconds on a log nobody wrote. Now the time ends when the
// daemon that was started has been seen: a read asked since the start that came to the
// log's end, found a daemon holding the slot and no last word there.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const clock = holdClock();

const BRIDGE = {
  s: 1,
  t: 1,
  k: 'b',
  d: { type: 'bridge', version: 1, pid: 7, cwd: '/w' },
};
const INIT = { s: 2, t: 2, k: 'c', d: { type: 'system', subtype: 'init' } };
const EXIT = { s: 3, t: 3, k: 'b', d: { type: 'exit', code: 0 } };
const LAST = { s: 4, t: 4, k: 'b', d: { type: 'bridge_exit' } };
const NONE = { alive: false, log: false, meta: null };
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  cwd: '/w',
  name: 'mc-t',
};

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
// A pane that opens on a slot with no daemon and starts one: `reads` has each read of
// the log, to be answered by the test (`answer(lines, more)`).
async function started() {
  const reads = [];
  const far = farSide({
    daemon: 'dead',
    bridge: { status: NONE, ensure: START },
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
  await until("the log's start is asked for", () => reads.length === 1);
  assert.deepEqual(
    far.hc.map(args => args[0]),
    ['run']
  );
  assert.equal(s.justLaunched, true);
  return { far, reads, s, cx };
}

test('a daemon started here, seen alive, and stopped from outside ten seconds later: asleep with the read that brings its last line', async () => {
  const { far, reads, s, cx } = await started();
  reads[0].answer([BRIDGE, INIT], { alive: true });
  await until('it reads on', () => reads.length === 2);
  await seconds(s, cx, 10);
  assert.equal(s.justLaunched, true);
  reads[1].answer([EXIT, LAST], { alive: false });
  await settled();
  // (It read on: a third read, which waited twelve seconds for nothing, and then asleep.)
  assert.deepEqual(
    [s.link, reads.length, s.state.run.state],
    ['stopped', 2, 'stopped']
  );
  // Nothing was asked of the slot for it: the log's own word was enough.
  assert.deepEqual(far.ran(), ['status t', 'ensure t --cwd /w']);
  s.close();
});

test('so is one that was killed without a word: seen alive, then nobody holds the slot and the log says nothing new', async () => {
  const { reads, s, cx } = await started();
  reads[0].answer([BRIDGE, INIT], { alive: true });
  await until('it reads on', () => reads.length === 2);
  await seconds(s, cx, 5);
  reads[1].answer([], { alive: false });
  await settled();
  assert.deepEqual([s.link, reads.length], ['stopped', 2]);
  s.close();
});

test('what is read before the daemon was seen is not believed: the end of the one before, in the log it left', async () => {
  // The log of the daemon before, read as the new one starts: nobody holds the slot yet.
  const { reads, s, cx } = await started();
  reads[0].answer([BRIDGE, INIT, EXIT, LAST], { alive: false });
  await until('it reads on', () => reads.length === 2);
  assert.equal(s.link, 'live');
  // The new one holds the slot and has not started its log over: still the old log.
  reads[1].answer([], { alive: true });
  await until('it reads on', () => reads.length === 3);
  assert.deepEqual([s.link, s.met], ['live', false]);
  // Its own log, from the start: seen. Its end, seconds later, is believed.
  reads[2].answer([], { alive: true, rewound: true, g: 2 });
  await until(
    "the new log's start is asked for",
    () => reads.length === 4 && reads[3].offset === 0
  );
  reads[3].answer([BRIDGE, INIT], { alive: true, g: 2 });
  await until('it reads on', () => reads.length === 5);
  assert.equal(s.met, true);
  await seconds(s, cx, 3);
  reads[4].answer([EXIT, LAST], { alive: false, g: 2 });
  await settled();
  assert.deepEqual([s.link, reads.length], ['stopped', 5]);
  s.close();
});

test('a read that was asked before the start says nothing of the daemon that was started', async () => {
  // A daemon of an earlier build is read; the clock has it replaced (`renew`): it ends,
  // and this build's is started from here. A read that was out all along answers after
  // that with what it saw before: a daemon alive, the old one.
  const reads = [];
  let replaced = false;
  farSide({
    bridge: {
      status: {
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      },
      ensure: () =>
        replaced
          ? START
          : { started: false, stale: true, meta: { state: 'idle' } },
    },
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
  await until("the log's start is asked for", () => reads.length === 1);
  reads[0].answer([BRIDGE, INIT], { alive: true });
  await until('it reads on', () => reads.length === 2);
  assert.equal(s.stale, true);
  replaced = true;
  clock.now += 61000;
  s.lastPollAt = clock.now;
  await s.renew();
  assert.equal(s.justLaunched, true);
  reads[1].answer([], { alive: true });
  await until('it reads on', () => reads.length === 3);
  assert.equal(s.met, false);
  // The old daemon's last line, read in the new one's first seconds: not the new one's.
  reads[2].answer([EXIT, LAST], { alive: false });
  await until('it reads on', () => reads.length === 4);
  assert.equal(s.link, 'live');
  s.close();
});

test('nor is a piece of a long log that does not reach its end: the last word of the one before may be behind it', async () => {
  // The new daemon holds the slot and reads the old log before it starts its own: the
  // pane reads that log in pieces, each answered "a daemon is there".
  const { reads, s } = await started();
  reads[0].answer([BRIDGE, INIT], { alive: true, more: true });
  await until('the next piece is asked for', () => reads.length === 2);
  assert.equal(s.met, false);
  reads[1].answer([EXIT, LAST], { alive: true });
  await until('it reads on', () => reads.length === 3);
  assert.deepEqual([s.link, s.met], ['live', false]);
  s.close();
});
