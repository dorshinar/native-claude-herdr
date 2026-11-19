// tools/test.sh node
// The loop that reads the log (transport.js `run`, `stream`) and when it is replaced
// (`kick`), both the session's own. A loop that was replaced writes nothing once a newer
// one runs, wherever it wakes; and "silent twice with nothing answered in between" is a
// far side that hangs, said by the session, not by the pane's clock.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');

holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const AWAKE = {
  alive: true,
  log: true,
  meta: { state: 'idle', session_id: 'S' },
};
async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}
const settled = async () => {
  for (let turn = 0; turn < 30; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};

// A session over a log that is read by hand: a read from the beginning answers the next
// of `snapshots`, every other read waits in `open` until the test answers it.
function reading({ snapshots = [], machine = null } = {}) {
  const open = [];
  const far = farSide({
    bridge: { status: AWAKE },
    tail: call => {
      if (call.offset === 0 && snapshots.length) return snapshots.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  const s = new Session({ slot: 't', machine, cwd: '/w' });
  const cx = context();
  return { far, open, s, cx };
}
// Where the loop says it is: the words, the flag the clock goes by, and the record.
const where = s => [s.phase, s.firstRead, s.phases.map(p => p[0]).join(' > ')];

// -- a loop that was replaced writes nothing --------------------------------------------------------------

test("a replaced loop that wakes in the stream leaves the newer loop's place alone: its read of the log's start keeps its time", async () => {
  const { open, s, cx } = reading({ snapshots: [piece(0, [INIT])] });
  const first = s.run(cx);
  await until('it reads on', () => open.length === 1);
  // The clock starts another loop (the first one's read may be lost). The log then
  // starts over, and the new loop reads it from its start: megabytes, over a slow link.
  const second = s.run(cx);
  await until('the second reads', () => open.length === 2);
  open[1].answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }]);
  await until("the log's start is asked for", () => open.length === 3);
  assert.equal(open[2].offset, 0);
  const stood = where(s);
  assert.deepEqual(stood.slice(0, 2), ['snapshot', true]);
  // The first loop's read comes back after all: it ends there.
  open[0].answer(piece(open[0].offset));
  await first;
  assert.deepEqual(where(s), stood, 'it said nothing of where it was');
  // Half a minute on the start is still on its way: no silence, and no third loop that
  // would drop the answer and ask for the same bytes again.
  cx.elapse(30000);
  assert.equal(s.stall(), null);
  assert.equal(s.kick(false, cx), false);
  assert.deepEqual(s.kicks, []);
  s.close();
  open[2].answer(piece(0, [INIT]));
  await second;
});

test('a replaced loop whose question about the slot is answered late takes no link for its own, and asks for no log', async () => {
  const { far, s, cx } = reading();
  // (Each `status` waits until the test lets it go.)
  const held = [];
  const exec = globalThis.__exec;
  globalThis.__exec = async (program, args, options) => {
    if (args[4] === 'status') await new Promise(resolve => held.push(resolve));
    return exec(program, args, options);
  };
  s.run(cx);
  await until('the first asks', () => held.length === 1);
  s.run(cx);
  await until('the second asks', () => held.length === 2);
  held[1]();
  await until("the second reads the log's start", () => far.tails.length === 1);
  assert.equal(s.link, 'live');
  // The link goes (said by whoever found out), and the first loop's answer comes after.
  s.link = 'offline';
  s.error = 'no answer';
  const stood = where(s);
  held[0]();
  await settled();
  assert.deepEqual([s.link, s.error], ['offline', 'no answer']);
  assert.deepEqual(where(s), stood);
  assert.equal(far.tails.length, 1, "no second read of the log's start");
  s.close();
});

test("a replaced loop's reads that run out of time halve nothing: how much the link carries is the newer loop's to say", async () => {
  const { open, s, cx } = reading({
    snapshots: [piece(0, [INIT], { more: true })],
  });
  const first = s.run(cx);
  await until('it reads on, a piece of the past', () => open.length === 1);
  // (The app dropped the read with a copy that closed, twenty seconds on.)
  cx.elapse(20000);
  s.run(cx);
  await until('the second reads', () => open.length === 2);
  assert.equal(s.catchUp, null);
  // The first loop's read is never answered: its deadline ends it, while the second
  // loop's has had half of its time.
  cx.elapse(27000);
  s.tick();
  await first;
  assert.equal(s.catchUp, null);
  s.close();
});

// -- when a loop is replaced ------------------------------------------------------------------------------

test('silent twice with no read answered in between is a far side that hangs: the session says so, and for what machine', async () => {
  const { open, s, cx } = reading({
    snapshots: [piece(0, [INIT])],
    machine: 'cloudtop',
  });
  s.run(cx);
  await until('it reads on', () => open.length === 1);
  assert.equal(s.kick(false, cx), false, 'nothing to replace');
  assert.deepEqual(s.kicks, []);
  // No read comes back for twice as long as one waits: a call the app lost, maybe.
  cx.elapse(25000);
  assert.equal(s.kick(false, cx), true);
  assert.deepEqual(
    s.kicks.map(k => [k.why, k.polls, k.at - Date.now()]),
    [['silent', 0, 0]]
  );
  assert.deepEqual([s.link, s.error], ['live', null]);
  // (The loop to come has its own time from here, though the app starts it later.)
  assert.equal(s.lastPollAt, Date.now());
  assert.equal(s.kick(false, cx), false);
  s.run(cx);
  await until('the new loop reads', () => open.length === 2);
  // It hears nothing either: no call was lost, the far side stopped answering.
  cx.elapse(25000);
  const drawn = cx.notified;
  assert.equal(s.kick(false, cx), true);
  assert.deepEqual([s.link, s.error], ['offline', 'no answer from cloudtop']);
  assert.ok(
    cx.notified > drawn,
    'a frame is asked for: nothing else would show it'
  );
  assert.deepEqual(
    s.kicks.map(k => k.why),
    ['silent', 'silent']
  );
  s.close();
});

test('…not when a read was answered in between, nor when the loop before was replaced for a copy that closed', async () => {
  const { open, s, cx } = reading({ snapshots: [piece(0, [INIT])] });
  s.run(cx);
  await until('it reads on', () => open.length === 1);
  cx.elapse(25000);
  assert.equal(s.kick(false, cx), true);
  s.run(cx);
  await until('the new loop reads', () => open.length === 2);
  open[1].answer(piece(open[1].offset));
  await until('it reads again', () => open.length === 3);
  cx.elapse(25000);
  assert.equal(s.kick(false, cx), true);
  assert.deepEqual([s.link, s.error], ['live', null]);
  // A copy of the mod closed (the app drops every copy's calls then), and silence after.
  assert.equal(s.kick(true, cx), true);
  assert.equal(s.kicks.at(-1).why, 'a copy closed');
  cx.elapse(25000);
  assert.equal(s.kick(false, cx), true);
  assert.deepEqual([s.link, s.error], ['live', null]);
  // On this computer the words name no machine.
  cx.elapse(25000);
  assert.equal(s.kick(false, cx), true);
  assert.deepEqual(
    [s.link, s.error],
    ['offline', "no answer from Claude's machine"]
  );
  s.close();
});

test('a conversation that sleeps, and a recorded log, have no loop to replace; of those replaced the last twenty are kept', async () => {
  const { s, cx } = reading();
  s.link = 'stopped';
  assert.equal(s.kick(true, cx), false);
  s.link = 'live';
  s.recorded = true;
  assert.equal(s.kick(true, cx), false);
  assert.deepEqual(s.kicks, []);
  s.recorded = false;
  for (let n = 0; n < 25; n += 1) {
    cx.elapse(1000);
    assert.equal(s.kick(true, cx), true);
  }
  assert.equal(s.kicks.length, 20);
  assert.equal(s.kicks.at(-1).at, Date.now());
  assert.equal(s.kicks[0].at, Date.now() - 19000);
  await settled();
});
