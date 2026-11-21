// tools/test.sh node test/rewind11-lost.test.mjs
// 6P7: two calls the app can drop were still waited out to their deadline. A read of a
// later piece of a long log (46 s: one piece of the past is on its way at a time, and the
// watchdog leaves it alone), and the `hc run` that starts a daemon (40 s: the third call
// of a pane after a save of the mod, where a daemon of the older build is replaced).
// Each is asked again when it is late, in a way that does no harm asked twice: the piece
// plainly and small; the terminal only once it is known that the first did not arrive.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, LOST, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const clock = holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const AWAKE = {
  alive: true,
  log: true,
  meta: { state: 'idle', session_id: 'S' },
};
const GONE = { alive: false, log: false, meta: null };
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  cwd: '/w',
  name: 'mc-t',
};
const line = n => ({ s: n, t: n, k: 'c', d: { type: 'x' } });

// The pane's clock: each second the deadlines are looked at, and a loop that went silent
// is replaced. Until `done()`, or `most` seconds: how many passed, or null.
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
const opened = () => {
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  return { s, cx: context(), began: clock.now };
};
const phases = (s, began) =>
  s.phases.map(([phase, at]) => `${phase}@${Math.round((at - began) / 1000)}`);

// -- a later piece of the log ----------------------------------------------------------------------

// A session that has read a long log's start and reads on: `open` has each read of what
// follows, to be answered by the test (`answer`) or never.
async function readingOn() {
  const open = [];
  const far = farSide({
    bridge: { status: AWAKE },
    tail: call =>
      call.offset === 0
        ? piece(0, [INIT], { more: true })
        : new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const { s, cx, began } = opened();
  s.run(cx);
  await until('it reads on, a piece of the past', () => open.length === 1);
  return { far, open, s, cx, began, size: piece(0, [INIT])[0].o };
}
const more = (read, n) =>
  read.answer(piece(read.offset, [line(n)], { more: true }));

test('a later piece that the app dropped is asked for again after six seconds, plainly and small, and the log is read on', async () => {
  const { open, s, cx, began, size } = await readingOn();
  assert.deepEqual(
    [open[0].max, Boolean(open[0].client), open[0].wait],
    [4000000, true, 12]
  );
  const sec = await seconds(s, cx, 60, () => open.length === 2);
  assert.equal(sec, 6); // (the one read was waited out for 46 s, and then the link was "offline")
  // From the same place, by no client's cursor (the lost one may have moved it), the
  // smallest piece, and with nothing to wait for.
  assert.deepEqual(
    [open[1].offset, open[1].client, open[1].max, open[1].wait],
    [size, null, 250000, 0]
  );
  assert.ok(
    phases(s, began).includes('piece: asked again@6'),
    phases(s, began).join(' > ')
  );
  more(open[1], 2);
  // (It came in no time: over such a link the megabytes of the first would be here
  // long since. The first is not waited for: 7P1, test/link12-slow.test.mjs.)
  await until('the next piece is asked for', () => open.length === 3);
  assert.deepEqual([s.state.seq, s.link, s.error], [2, 'live', null]);
  // What follows is read by a new client, as large as before: one miss halves nothing.
  assert.deepEqual([open[2].max, s.catchUp], [4000000, null]);
  assert.ok(open[2].client && open[2].client !== open[0].client);
  assert.equal(open[2].offset, open[1].offset + (piece(0, [line(2)])[0].o - 0));
  // The lost read's deadline passes: nothing is said, and nothing counts as a miss.
  more(open[2], 3);
  await until('the next piece is asked for', () => open.length === 4);
  await seconds(s, cx, 50, () => open.length > 5);
  assert.deepEqual([s.link, s.error, s.catchUp], ['live', null, null]);
  s.close();
});

test('over a link too slow for the piece it gets smaller, until a piece arrives before it is asked for twice', async () => {
  const { open, s, cx } = await readingOn();
  const firsts = () => open.filter(read => read.client);
  // Each piece comes by its second asking: the first is still on its way, past the time
  // its megabytes can take by what the small piece took (7P1: a second here, so 24 s
  // for 4 MB, 12 s for two, and one megabyte is overdue already).
  const bySecond = async n => {
    const asked = open.length;
    assert.equal(await seconds(s, cx, 10, () => open.length === asked + 1), 6);
    assert.equal(open.at(-1).client, null);
    more(open.at(-1), n);
    assert.notEqual(
      await seconds(s, cx, 30, () => open.length === asked + 2),
      null
    );
  };
  await bySecond(2);
  assert.equal(firsts().at(-1).max, 4000000);
  await bySecond(3);
  assert.equal(firsts().at(-1).max, 2000000);
  await bySecond(4);
  assert.equal(firsts().at(-1).max, 1000000);
  // A piece that arrives by its first asking, in most of the time it has: left as it is.
  await seconds(s, cx, 4);
  more(firsts().at(-1), 5);
  await until('the next piece is asked for', () => firsts().length === 5);
  assert.deepEqual(
    [firsts().at(-1).max, open.at(-1).client !== null],
    [1000000, true]
  );
  // …and it was read by the same client: nothing began again.
  assert.equal(firsts().at(-1).client, firsts().at(-2).client);
  // One with time to spare for twice as much is followed by one twice as large.
  await seconds(s, cx, 1);
  more(firsts().at(-1), 6);
  await until('the next piece is asked for', () => firsts().length === 6);
  assert.equal(firsts().at(-1).max, 2000000);
  s.close();
});

test('a first asking that is only a moment behind the second is the one taken: its megabytes are not asked for again', async () => {
  const { open, s, cx } = await readingOn();
  await seconds(s, cx, 6, () => open.length === 2);
  cx.elapse(500);
  more(open[1], 2); // (a quarter megabyte in half a second: 4 MB take 12 s by that)
  await settled();
  assert.equal(s.state.seq, 1, 'not taken at once');
  // The first's answer, with more in it, comes within the second.
  open[0].answer(piece(open[0].offset, [line(2), line(3)], { more: true }));
  await until('the next piece is asked for', () => open.length === 3);
  assert.deepEqual(
    [s.state.seq, s.misses, open[2].client, open[2].max],
    [3, 0, open[0].client, 4000000]
  );
  s.close();
});

test('both askings lost: the read ends at its deadline as before, and the loop connects again', async () => {
  const { far, open, s, cx } = await readingOn();
  const sec = await seconds(s, cx, 60, () => s.link === 'offline');
  assert.equal(sec, 46);
  assert.deepEqual([open.length, s.error], [2, 'no answer (reading the log)']);
  // (Both ended together: the second had what was left of the first's time.)
  assert.deepEqual(far.waits.slice(-2), [42000, 30000]);
  assert.notEqual(await seconds(s, cx, 10, () => open.length === 3), null);
  assert.deepEqual([open[2].max, Boolean(open[2].client)], [4000000, true]);
  s.close();
});

test('news is not asked for twice: a read that waits for it has its twelve seconds', async () => {
  const open = [];
  farSide({
    bridge: { status: AWAKE },
    tail: call =>
      call.offset === 0
        ? piece(0, [INIT])
        : new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const { s, cx } = opened();
  s.run(cx);
  await until('it waits for news', () => open.length === 1);
  await seconds(s, cx, 11);
  assert.deepEqual(
    [open.length, Boolean(open[0].client), open[0].max],
    [1, true, undefined]
  );
  s.close();
});

// -- hc run ----------------------------------------------------------------------------------------

const NOT_THERE = {
  code: 3,
  stdout:
    '{"error":{"kind":"not_found","message":"no terminal \\"cloudtop/mc-t\\""}}',
  stderr: '',
};
const TAKEN = { code: 1, stdout: '', stderr: 'error: the name mc-t is taken' };
const THERE = {
  code: 0,
  stdout: '{"address":"t9","exit_code":null}',
  stderr: '',
};

// A session that starts its daemon: `hc(n, args)` answers herdr-core's commands (n: how
// many of that name came before; nothing: done). `status`: what the slot says of itself;
// unless the test says, a daemon holds it from the moment an `hc run` was answered "started".
async function starting(hc, status = null) {
  const counts = {};
  let up = false;
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () => (status ? status() : up ? AWAKE : GONE),
      ensure: () => (up ? { started: false, meta: {} } : START),
    },
    tail: call => (call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {})),
    // (herdr-core's stand-in knows no LOST: a call that never answers never settles.)
    hc: async args => {
      const said = hc((counts[args[0]] = (counts[args[0]] ?? 0) + 1) - 1, args);
      if (said === LOST) return new Promise(() => {});
      const answer = await said;
      if (args[0] === 'run' && (answer ?? { code: 0 }).code === 0) up = true;
      return answer;
    },
  });
  const { s, cx, began } = opened();
  s.run(cx);
  await settled();
  const runs = () => far.hc.map(args => args[0]);
  return { far, s, cx, began, runs };
}

test('an `hc run` the app dropped is run again once neither a daemon nor its terminal is there: one start', async () => {
  const { far, s, cx, began, runs } = await starting((n, args) =>
    args[0] === 'run'
      ? n === 0
        ? LOST
        : null
      : args[0] === 'get'
        ? NOT_THERE
        : null
  );
  const sec = await seconds(s, cx, 60, () => far.tails.length >= 1);
  assert.ok(sec !== null && sec <= 7, `the log was asked for after ${sec} s`); // (it was 40 s, then "offline")
  assert.deepEqual(runs(), ['run', 'get', 'run']);
  assert.deepEqual(far.hc[1], ['get', '--json', 'cloudtop/mc-t']);
  assert.deepEqual(far.hc[2], far.hc[0]);
  assert.ok(
    phases(s, began).includes('hc run: asked again@5'),
    phases(s, began).join(' > ')
  );
  // The lost one's deadline passes: nothing is said, nothing more is started or ended.
  await seconds(s, cx, 45);
  assert.deepEqual(
    [runs(), s.link, s.error],
    [['run', 'get', 'run'], 'live', null]
  );
  s.close();
});

test('where the first did arrive nothing is run a second time: a daemon holds the slot, or its terminal is there', async () => {
  let alive = false;
  const held = await starting(
    (n, args) => (args[0] === 'run' ? ((alive = true), LOST) : null),
    () => (alive ? AWAKE : GONE)
  );
  assert.notEqual(
    await seconds(held.s, held.cx, 20, () => held.far.tails.length >= 1),
    null
  );
  assert.deepEqual(held.runs(), ['run']);
  held.s.close();

  const there = await starting((n, args) =>
    args[0] === 'run' ? LOST : args[0] === 'get' ? THERE : null
  );
  assert.notEqual(
    await seconds(there.s, there.cx, 20, () => there.far.tails.length >= 1),
    null
  );
  assert.deepEqual(there.runs(), ['run', 'get']);
  there.s.close();
});

test('a terminal of that name that has ended is no start: it is run again, and the name is cleared as before', async () => {
  const ended = {
    code: 0,
    stdout: '{"address":"t9","exit_code":1}',
    stderr: '',
  };
  const { far, s, cx, runs } = await starting((n, args) =>
    args[0] === 'run'
      ? [LOST, TAKEN, null][n]
      : args[0] === 'get'
        ? ended
        : null
  );
  assert.notEqual(await seconds(s, cx, 30, () => far.tails.length >= 1), null);
  // (The second `get`: the name is taken and the slot says "no daemon", and what is
  // under the name is asked then, see test/arm18-taken.test.mjs. Ended: it goes at once.)
  assert.deepEqual(runs(), ['run', 'get', 'run', 'get', 'kill', 'rm', 'run']);
  s.close();
});

test('a first `hc run` that was only slow: the one that started is taken, and the one that lost the name ends nothing', async () => {
  // The first reaches herdr-core after the second asked whether it had; its answer, that
  // it started, comes a moment after the second's, that the name is taken.
  let first = null;
  const { far, s, cx, runs } = await starting((n, args) =>
    args[0] === 'run'
      ? n === 0
        ? new Promise(resolve => (first = resolve))
        : TAKEN
      : args[0] === 'get'
        ? NOT_THERE
        : null
  );
  await seconds(s, cx, 6, () => runs().length === 3);
  assert.deepEqual(runs(), ['run', 'get', 'run']);
  await settled();
  assert.equal(
    far.tails.length,
    0,
    'the name taken is not taken for the answer at once'
  );
  first({ code: 0, stdout: '{}', stderr: '' });
  await until('the log is read', () => far.tails.length >= 1);
  await seconds(s, cx, 50);
  assert.deepEqual(runs(), ['run', 'get', 'run']);
  s.close();
});

test('an `hc run` that answers in time is asked once, and one that fails says so at once', async () => {
  const fine = await starting(() => null);
  await until('the log is read', () => fine.far.tails.length >= 1);
  assert.deepEqual(fine.runs(), ['run']);
  fine.s.close();

  const failed = await starting((n, args) =>
    args[0] === 'run'
      ? { code: 1, stdout: '', stderr: 'error: no such machine' }
      : null
  );
  await until('it says so', () => failed.s.error !== null);
  assert.match(
    failed.s.error,
    /could not start the conversation's terminal: error: no such machine/
  );
  assert.deepEqual(failed.runs(), ['run']);
  failed.s.close();
});
