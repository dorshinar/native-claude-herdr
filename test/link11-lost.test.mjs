// tools/test.sh node test/link11-lost.test.mjs
// A call the app drops never answers (it drops a mod's calls when one of its panes closes
// or the mod is saved: a pane's first calls after a save are the ones that vanish). While
// a pane connects nothing watched for that: a lost `status` was waited out for 11 s, a
// lost `ensure` for 67 s, a lost first read of the log for 39 s, after which the link was
// taken for a slow one for good (half the piece, twice the patience). Now a question
// that does no harm asked twice is asked again when its answer is late, and the first
// answer is taken; and what a miss took from the link is given back when reads arrive.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, LOST, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const clock = holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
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
// The log of a conversation that is awake: its start, and then reads that wait for news.
// (Never a piece from the start for a read further on: the loop would ask again at once,
// for ever, and nothing else in the test would get to run.)
const awake = call => (call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {}));
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  cwd: '/w',
  name: 'mc-t',
};

// The pane's clock: each second the deadlines are looked at (`tick`), and a loop that
// went silent is replaced (`kick`, with no pane closed). Until `done()`, or `most` seconds.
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
// Calls of one verb of the bridge's, each answered as `answers(n, args)` says (n: how many
// came before): LOST never answers; anything else goes to the far side as it is.
function verb(name, answers) {
  const exec = globalThis.__exec;
  const calls = [];
  globalThis.__exec = async (program, args, options) => {
    if (args[4] !== name) return exec(program, args, options);
    calls.push(args);
    const said = answers(calls.length - 1, args);
    if (said === LOST) return new Promise(() => {});
    if (said instanceof Promise) await said;
    return exec(program, args, options);
  };
  return calls;
}
const opened = () => {
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  const cx = context();
  return { s, cx, began: clock.now };
};
const phases = (s, began) =>
  s.phases.map(([phase, at]) => `${phase}@${Math.round((at - began) / 1000)}`);

test('a `status` the app dropped is asked again after a few seconds, and the log is read then', async () => {
  const far = farSide({
    bridge: { status: ASLEEP },
    tail: () => piece(0, [INIT], { alive: false }),
  });
  const statuses = verb('status', n => (n === 0 ? LOST : null));
  const { s, cx, began } = opened();
  s.run(cx);
  await settled();
  const sec = await seconds(s, cx, 30, () => far.tails.length >= 1);
  assert.ok(sec !== null && sec <= 4, `the log was asked for after ${sec} s`); // (it was 11 s)
  assert.equal(statuses.length, 2);
  assert.equal(s.link, 'stopped'); // (a sleeping conversation, read and not started)
  // The record of the opening says so.
  assert.deepEqual(phases(s, began).slice(0, 3), [
    'ensure@0',
    'status: asked again@3',
    'snapshot@3',
  ]);
  // The lost call's deadline passes later: nothing comes of it.
  await seconds(s, cx, 15);
  assert.deepEqual([s.link, s.error, far.tails.length], ['stopped', null, 1]);
  s.close();
});

test('an answer that is merely slow is not asked for twice, and a link that is down says so at once', async () => {
  let far = farSide({
    bridge: { status: ASLEEP },
    tail: () => piece(0, [INIT], { alive: false }),
  });
  let let1 = null;
  let statuses = verb('status', n =>
    n === 0 ? new Promise(resolve => (let1 = resolve)) : null
  );
  let { s, cx } = opened();
  s.run(cx);
  await settled();
  await seconds(s, cx, 2);
  let1(); // two seconds: slow, and in time
  await until('the log is read', () => far.tails.length >= 1);
  assert.equal(statuses.length, 1);
  await seconds(s, cx, 5);
  assert.equal(statuses.length, 1);
  s.close();

  far = farSide({
    bridge: { status: new Error('ssh: connect to host cloudtop: no route') },
    tail: awake,
  });
  statuses = verb('status', () => null);
  ({ s, cx } = opened());
  s.run(cx);
  await until('it says so', () => s.link === 'offline');
  assert.deepEqual(
    [statuses.length, s.error],
    [1, 'ssh: connect to host cloudtop: no route']
  );
  assert.deepEqual(far.tails, []);
  s.close();
});

test('an `ensure` the app dropped is asked again, and what it starts is started once', async () => {
  const far = farSide({
    daemon: 'dead',
    bridge: { status: { alive: false, log: false, meta: null }, ensure: START },
    tail: awake,
  });
  const ensures = verb('ensure', n => (n === 0 ? LOST : null));
  const { s, cx, began } = opened();
  s.run(cx);
  await settled();
  const sec = await seconds(s, cx, 30, () => far.tails.length >= 1);
  assert.ok(sec !== null && sec <= 6, `the log was asked for after ${sec} s`); // (it was 67 s)
  assert.equal(ensures.length, 2);
  assert.deepEqual(far.hc.filter(args => args[0] === 'run').length, 1);
  assert.ok(
    phases(s, began).includes('ensure: asked again@4'),
    phases(s, began).join(' > ')
  );
  s.close();
});

test('two answers to `ensure`: one start, whichever says it, and no second one from the answer that comes late', async () => {
  // The first asking is slow (the far side waits for a daemon of an older build to end);
  // the second, asked beside it, meets that daemon as it ends and says "nothing started".
  // A moment later the first says how to start the new one.
  const far = farSide({
    daemon: 'dead',
    bridge: { status: AWAKE },
    tail: awake,
  });
  let first = null;
  const answers = [
    START,
    { started: false, silent: true, meta: { state: 'stopped' } },
  ];
  const exec = globalThis.__exec;
  const asked = [];
  globalThis.__exec = async (program, args, options) => {
    if (args[4] !== 'ensure') return exec(program, args, options);
    const n = asked.push(args) - 1;
    if (n === 0) await new Promise(resolve => (first = resolve));
    return { code: 0, stdout: JSON.stringify(answers[n]), stderr: '' };
  };
  const { s, cx } = opened();
  s.run(cx);
  await settled();
  await seconds(s, cx, 5, () => asked.length === 2);
  assert.equal(asked.length, 2);
  await settled();
  // The second answered that nothing was started: not taken at once.
  assert.deepEqual([far.hc.length, far.tails.length], [0, 0]);
  first();
  await until('the log is read', () => far.tails.length >= 1);
  assert.deepEqual(
    far.hc.map(args => args[0]),
    ['run']
  );
  assert.equal(s.stale, false);
  s.close();

  // The other way round: the first says "start", and the second (late) says it too.
  const again = farSide({
    daemon: 'dead',
    bridge: { status: AWAKE, ensure: START },
    tail: awake,
  });
  let second = null;
  const ensures = verb('ensure', n =>
    n === 0 ? LOST : new Promise(resolve => (second = resolve))
  );
  const other = opened();
  other.s.run(other.cx);
  await settled();
  await seconds(other.s, other.cx, 5, () => ensures.length === 2);
  second();
  await until('the log is read', () => again.tails.length >= 1);
  await seconds(other.s, other.cx, 80);
  assert.deepEqual(again.hc.filter(args => args[0] === 'run').length, 1);
  other.s.close();

  // Nothing started and no other answer: taken after a moment's wait for the other.
  const alone = farSide({
    bridge: {
      status: AWAKE,
      ensure: { started: false, stale: true, meta: { state: 'running' } },
    },
    tail: awake,
  });
  verb('ensure', n => (n === 0 ? LOST : null));
  const third = opened();
  third.s.run(third.cx);
  await settled();
  const sec = await seconds(
    third.s,
    third.cx,
    30,
    () => alone.tails.length >= 1
  );
  assert.ok(sec !== null && sec <= 8, `the log was asked for after ${sec} s`);
  assert.equal(third.s.stale, true);
  third.s.close();
});

test('a first read of the log that the app dropped is asked again beside it: one miss, and the link is not taken for a slow one', async () => {
  let reads = 0;
  const far = farSide({
    bridge: { status: ASLEEP },
    tail: call =>
      (reads += 1) === 1
        ? LOST
        : piece(call.offset, call.offset ? [] : [INIT], { alive: false }),
  });
  const { s, cx, began } = opened();
  s.run(cx);
  await settled();
  const sec = await seconds(s, cx, 60, () => s.link === 'stopped');
  assert.ok(sec !== null && sec <= 7, `read after ${sec} s`); // (it was asked again after 39 s)
  assert.deepEqual(
    far.tails.map(t => t.max ?? 'whole'),
    ['whole', 250000]
  );
  // The second asking has what is left of the first's time (both end together), and
  // asks for the smallest piece: beside megabytes over a slow link it takes little.
  assert.deepEqual(far.waits, [30000, 24000]);
  // (7H5: it came by its second asking, which is a miss here as it is for a later
  // piece. Once changes nothing.)
  assert.deepEqual([s.misses, s.patience, s.catchUp, s.error], [1, null, null, null]);
  assert.ok(
    phases(s, began).includes('snapshot: asked again@6'),
    phases(s, began).join(' > ')
  );
  // The lost read's deadline passes: nothing is said, nothing is asked for again.
  await seconds(s, cx, 45);
  assert.deepEqual(
    [s.link, s.error, far.tails.length, s.patience, s.catchUp],
    ['stopped', null, 2, null, null]
  );
  s.close();
});

test('a first read that is slow and arrives is taken once, whichever asking brings it', async () => {
  const waiting = [];
  const far = farSide({
    bridge: { status: ASLEEP },
    tail: call =>
      call.offset === 0
        ? new Promise(resolve => waiting.push(resolve))
        : piece(call.offset, [], { alive: false }),
  });
  const { s, cx } = opened();
  const news = [];
  s.onChange = () => news.push(s.state.seq);
  s.run(cx);
  await settled();
  await seconds(s, cx, 7, () => waiting.length === 2);
  assert.equal(waiting.length, 2);
  // The first asking's answer comes after nine seconds; the second's a moment later.
  await seconds(s, cx, 2);
  waiting[0](piece(0, [INIT], { alive: false }));
  await until('it is read', () => s.link === 'stopped');
  const heard = news.length;
  waiting[1](
    piece(
      0,
      [INIT, { s: 2, t: 2, k: 'c', d: { type: 'system', subtype: 'status' } }],
      { alive: false }
    )
  );
  await settled();
  // The other asking's answer, with a line more: not read a second time.
  assert.deepEqual(
    [news.length, s.state.seq, s.offset, far.tails.length],
    [heard, 1, piece(0, [INIT])[0].o, 2]
  );
  s.close();
});

test('one read that ran out of time halves nothing; the second in a row does; reads that arrive give it back', async () => {
  const open = [];
  const far = farSide({
    bridge: { status: AWAKE },
    tail: call =>
      call.offset === 0
        ? piece(0, [INIT], { more: true })
        : new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const { s, cx } = opened();
  s.run(cx);
  await until('it reads on, a piece of the past', () => open.length === 1);
  // (Since 6P7 a piece that is late is asked for a second time beside the first, plainly
  // and small: test/rewind11-lost.test.mjs. The pieces here are the first askings.)
  const pieces = () => open.filter(read => read.client);
  const next = async () => {
    const asked = pieces().length;
    assert.notEqual(
      await seconds(s, cx, 120, () => pieces().length > asked),
      null,
      'asked again'
    );
    return pieces().at(-1);
  };
  const size = piece(0, [INIT])[0].o;
  assert.equal(open[0].max, 4000000);
  // Never answered, by either asking (a link that is down): the same again.
  assert.equal((await next()).max, 4000000);
  assert.equal(s.catchUp, null);
  // And once more: now the link is taken for a slow one.
  assert.equal((await next()).max, 2000000);
  assert.equal((await next()).max, 1000000);
  // A piece that takes most of its time leaves things as they are…
  await seconds(s, cx, 30);
  pieces()
    .at(-1)
    .answer(
      piece(size, [{ s: 2, t: 2, k: 'c', d: { type: 'x' } }], { more: true })
    );
  await until('the next piece is asked for', () => pieces().length === 5);
  assert.equal(pieces()[4].max, 1000000);
  // …one miss after it halves nothing (they are not in a row any more)…
  assert.equal((await next()).max, 1000000);
  // …and a piece that came with time to spare for twice as much, before a second asking
  // would go out, is followed by one twice as large.
  await seconds(s, cx, 1);
  pieces()
    .at(-1)
    .answer(
      piece(pieces().at(-1).offset, [{ s: 3, t: 3, k: 'c', d: { type: 'x' } }], {
        more: true,
      })
    );
  await until('the next piece is asked for', () => pieces().length === 7);
  assert.equal(pieces()[6].max, 2000000);
  pieces()[6].answer(
    piece(pieces()[6].offset, [{ s: 4, t: 4, k: 'c', d: { type: 'x' } }], {
      more: true,
    })
  );
  await until('the next piece is asked for', () => pieces().length === 8);
  assert.deepEqual([pieces()[7].max, s.catchUp], [4000000, null]);
  assert.equal(far.started(), true);
  s.close();
});

test("the first read's patience: doubled by a miss, given back by a read that came in good time", async () => {
  let lost = true;
  const far = farSide({
    bridge: { status: ASLEEP },
    tail: call =>
      lost
        ? LOST
        : piece(call.offset, call.offset ? [] : [INIT], { alive: false }),
  });
  const { s, cx } = opened();
  s.run(cx);
  await settled();
  // Both askings of the first try vanish: a miss.
  await seconds(s, cx, 45, () => far.tails.length === 3);
  assert.deepEqual(
    [far.waits.slice(0, 3), s.patience, s.catchUp],
    [[30000, 24000, 60000], 60000, null]
  );
  // A second miss in a row: half the piece from here on.
  await seconds(s, cx, 80, () => far.tails.length === 5);
  assert.deepEqual(
    [far.waits[4], far.tails[4].max, s.patience, s.catchUp],
    [120000, 2000000, 120000, 2000000]
  );
  // The link is back while that try is still out: its second asking brings the log's
  // start, the smallest piece of it. That says nothing of megabytes: a miss like the
  // two before it (7H5: it gave a step of each back, and a later piece that came so
  // took one).
  lost = false;
  far.tails.length = 0;
  await seconds(s, cx, 200, () => s.link === 'stopped');
  assert.equal(s.link, 'stopped');
  assert.deepEqual([far.tails.map(t => t.max), s.misses], [[250000], 3]);
  assert.deepEqual([s.patience, s.catchUp], [120000, 1000000]);
  // A read that arrives at once, by its first asking, gives a step of each back.
  s.offset = 0;
  s.wake();
  await seconds(s, cx, 20, () => far.tails.length === 2);
  await seconds(s, cx, 2, () => s.link === 'stopped');
  assert.deepEqual([far.tails[1].max, s.misses], [1000000, 0]);
  assert.deepEqual([s.patience, s.catchUp], [60000, 2000000]);
  s.close();
});
