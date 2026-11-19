// A loop that was replaced writes nothing from the moment it was replaced (5D11): the
// session's `kick` says so, and the new loop begins later, in a task the app starts when
// it gets to it. In between the old loop was still the newest: its hung call, failing at
// its own deadline, wrote its own reason over the "no answer from …" that `kick` had
// just said, and a late answer let it take the link and ask for the log.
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
const where = s => [s.phase, s.firstRead, s.phases.map(p => p[0]).join(' > ')];
// Whether a loop is over by now (asked so, a loop that goes on fails its test at once
// instead of holding it until the time limit).
async function over(loop) {
  let ended = false;
  loop.then(() => {
    ended = true;
  });
  await settled();
  return ended;
}

// A far side that hangs: silent, replaced, silent again. The session has said "no answer
// from cloudtop"; the loop that hung (`loop`) is still there, and no new one has begun.
async function hung() {
  const side = reading({ snapshots: [piece(0, [INIT])], machine: 'cloudtop' });
  const { open, s, cx } = side;
  s.run(cx);
  await until('it reads on', () => open.length === 1);
  cx.elapse(25000);
  assert.equal(s.kick(false, cx), true);
  const loop = s.run(cx);
  await until('the new loop reads', () => open.length === 2);
  cx.elapse(25000);
  assert.equal(s.kick(false, cx), true);
  assert.deepEqual([s.link, s.error], ['offline', 'no answer from cloudtop']);
  return { ...side, loop };
}

test('the hung call that fails before the new loop begins does not write its reason over "no answer from …"', async () => {
  const { open, s, loop } = await hung();
  const stood = where(s);
  // (The app has not started the new loop's task yet.) The hung read fails after all.
  open[1].answer(
    new Error('ssh: connect to host cloudtop: Operation timed out')
  );
  await settled();
  assert.deepEqual([s.link, s.error], ['offline', 'no answer from cloudtop']);
  assert.deepEqual(where(s), stood, 'it said nothing of where it was');
  // And it is over: it does not wait to try again.
  assert.equal(await over(loop), true, 'the replaced loop is over');
  s.close();
});

test('…nor does its deadline, when the read is never answered', async () => {
  const { s, cx, loop } = await hung();
  const stood = where(s);
  // The hung read's own deadline (46 s from its start) ends it, with "no answer in time".
  cx.elapse(30000);
  s.tick();
  await settled();
  assert.deepEqual([s.link, s.error], ['offline', 'no answer from cloudtop']);
  assert.deepEqual(where(s), stood);
  assert.equal(await over(loop), true, 'the replaced loop is over');
  s.close();
});

test('…and a late answer to it brings nothing into the pane: the new loop reads from where the old one stopped', async () => {
  const { open, s, cx, loop } = await hung();
  const offset = s.offset;
  const rows = s.state.seq;
  open[1].answer(
    piece(open[1].offset, [
      { s: 2, t: 2, k: 'b', d: { type: 'branch', name: 'late' } },
    ])
  );
  assert.equal(await over(loop), true, 'the replaced loop is over');
  assert.equal(s.offset, offset);
  assert.equal(s.state.seq, rows);
  assert.deepEqual([s.link, s.error], ['offline', 'no answer from cloudtop']);
  // The new loop, when the app starts it: the link is found again, and read from there.
  const next = s.run(cx);
  await until('the new loop reads', () => open.length === 3);
  assert.equal(open[2].offset, offset);
  assert.deepEqual([s.link, s.error], ['live', null]);
  s.close();
  open[2].answer(piece(offset));
  await next;
});

test('a loop replaced for a copy that closed takes no link and asks for no log, though its answer comes before the new loop begins', async () => {
  const { far, s, cx } = reading();
  // (Each `status` waits until the test lets it go.)
  const held = [];
  const exec = globalThis.__exec;
  globalThis.__exec = async (program, args, options) => {
    if (args[4] === 'status') await new Promise(resolve => held.push(resolve));
    return exec(program, args, options);
  };
  const loop = s.run(cx);
  await until('it asks about the slot', () => held.length === 1);
  assert.equal(s.link, 'connecting');
  assert.equal(s.kick(true, cx), true);
  const stood = where(s);
  held[0]();
  assert.equal(await over(loop), true, 'the replaced loop is over');
  assert.equal(s.link, 'connecting');
  assert.deepEqual(where(s), stood);
  assert.equal(
    far.tails.length,
    0,
    'no read of the log by a loop that was replaced'
  );
  assert.equal(far.started(), false);
  s.close();
});

test('a kick that replaces nothing leaves the loop as it is: it reads on', async () => {
  const { open, s, cx } = reading({ snapshots: [piece(0, [INIT])] });
  const loop = s.run(cx);
  await until('it reads on', () => open.length === 1);
  // Nothing is silent, no copy closed; a recorded log and a sleeping conversation have no loop.
  assert.equal(s.kick(false, cx), false);
  s.recorded = true;
  assert.equal(s.kick(true, cx), false);
  s.recorded = false;
  open[0].answer(
    piece(open[0].offset, [
      { s: 2, t: 2, k: 'b', d: { type: 'branch', name: 'main' } },
    ])
  );
  await until('it reads again', () => open.length === 2);
  assert.equal(s.state.seq, 2);
  assert.equal(open[1].offset > open[0].offset, true);
  s.close();
  open[1].answer(piece(open[1].offset));
  await loop;
});
