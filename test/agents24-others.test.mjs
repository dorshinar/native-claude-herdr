// tools/test.sh node test/agents24-others.test.mjs
// 13A3: the stand-ins of machines on which no copy of this app holds a pane (agent.js
// `sweepOthers`, 11A1) are asked about once in 20 s for all copies, and a machine that
// reads ready and does not answer is asked ever more rarely: 15 times an hour. But one
// count was kept for all such machines, and one clock: beside a machine whose orphans
// end, the count began anew each time (48 asks an hour here), and that machine's
// orphans waited for the silent one's turn. And a machine that answers and keeps what
// the lists call an orphan (its document has the pane, the app's list has not; or its
// end is asked and does not come) was asked every 20 s for good: 180 times an hour.
// Each machine has its own count now, and asking in vain counts. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, pane, standIns } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const HOUR = 3600000;
// How often a machine's layout document was asked for since `from` (an index of the log).
const asked = (machine, from = 0) =>
  world.log
    .slice(from)
    .filter(e => e.what === 'doc.get' && e.machine === machine).length;
const kills = (from = 0) =>
  world.log
    .slice(from)
    .filter(e => e.what === 'hc kill')
    .map(e => e.address);

// A pane that runs here, with its stand-in.
async function here() {
  const p = pane(null, 1);
  await world.advance(30000);
  assert.equal(p.agent.seen, true);
  return p;
}
// A machine with a stand-in from before whose pane the app does not list, while that
// machine's document has it: by the lists an orphan, by the document none.
async function listOrphan(machine, n) {
  const there = absent(machine, n, `slot-${machine}`, { said: 'idle' });
  await world.advance(3000);
  world.machine(machine).model = { spaces: [] };
  return there;
}
// …and such a machine that reads ready and does not answer.
const silent = machine => {
  world.before = (method, params) => {
    if (params.on === machine && method === 'doc.get')
      throw new Error(`${machine} does not answer`);
  };
};
// A stand-in on a machine whose pane closed with no copy of its own: an orphan.
async function orphan(machine, n) {
  const there = absent(machine, n, `slot-${machine}-${n}`, { said: 'idle' });
  await world.advance(1000);
  world.closePane(there.pane);
  return there;
}

test('13A3: a machine that reads ready and never answers, alone: asked 15 times in an hour, as before', async () => {
  await here();
  await listOrphan('x', 2);
  silent('x');
  const from = world.log.length;
  await world.advance(HOUR);
  assert.equal(asked('x', from), 15);
  assert.deepEqual(kills(from), []);
});

test('13A3: …beside a machine whose orphans end, one every five minutes: still 15 times, and none of those orphans waits for the silent machine’s turn', async () => {
  await here();
  await listOrphan('x', 2);
  silent('x');
  world.machine('z');
  const from = world.log.length;
  const ended = [];
  for (let n = 0; n < 12; n += 1) {
    const there = await orphan('z', 10 + n);
    const before = kills().length;
    await world.advance(60000);
    assert.deepEqual(
      kills().slice(before),
      [there.terminal.address],
      'ended within the minute'
    );
    assert.equal(standIns(there).length, 0);
    ended.push(there.terminal.address);
    await world.advance(HOUR / 12 - 61000);
  }
  assert.equal(asked('x', from), 15);
  assert.deepEqual(kills(from), ended);
});

test('13A3: a machine that answers and keeps what the lists call an orphan (its document has the pane): asked ever more rarely too, not every 20 s for good', async () => {
  await here();
  const there = await listOrphan('y', 3);
  const from = world.log.length;
  await world.advance(HOUR);
  assert.equal(asked('y', from), 15);
  assert.deepEqual(kills(from), []);
  assert.equal(
    standIns(there).length,
    1,
    'the pane lives: what stands for it stays'
  );
  // The pane is closed after all: what stood for it ends at the next asking.
  world.closePane(there.pane);
  world.machine('y').model = { spaces: [] };
  await world.advance(300000);
  assert.deepEqual(kills(from), [there.terminal.address]);
});

test('13A3: the two side by side, as measured (90 asks an hour each before): 15 each', async () => {
  await here();
  await listOrphan('x', 2);
  await listOrphan('y', 3);
  silent('x');
  const from = world.log.length;
  await world.advance(HOUR);
  assert.deepEqual([asked('x', from), asked('y', from)], [15, 15]);
  assert.deepEqual(kills(from), []);
});

test('13A3: a machine asked in vain whose lists then say nothing is left there begins anew: its next orphan is asked about within the round', async () => {
  await here();
  const there = await listOrphan('y', 3);
  await world.advance(HOUR);
  // The app lists the pane again: nothing of that machine is an orphan.
  world.changed(world.machine('y'), true);
  await world.advance(60000);
  const from = world.log.length;
  await world.advance(600000);
  assert.equal(asked('y', from), 0);
  // The same again: asked as a machine that was never asked in vain (at once, then
  // after 40 s, 80 s, 160 s), not every five minutes as at the hour's end.
  world.machine('y').model = { spaces: [] };
  await world.advance(300000);
  assert.equal(asked('y', from), 4);
  world.changed(world.machine('y'), true);
  await world.advance(60000);
  world.closePane(there.pane);
  await world.advance(41000);
  assert.deepEqual(kills(from), [there.terminal.address]);
});

test('13A3: something new ends on a machine that was asked in vain for an hour: it is asked by the round again, and its next orphan does not wait five minutes', async () => {
  await here();
  await listOrphan('y', 3);
  await world.advance(HOUR);
  // (14A1. To just after an asking: the machine's turn is five minutes from here, and
  // an orphan the lists did not have then does not wait for it.)
  const before = asked('y');
  while (asked('y') === before) await world.advance(20000);
  const first = await orphan('y', 6);
  world.machine('y').model = { spaces: [] };
  await world.advance(60000);
  assert.deepEqual(kills(), [first.terminal.address], 'within the minute');
  const second = await orphan('y', 7);
  world.machine('y').model = { spaces: [] };
  await world.advance(60000);
  assert.deepEqual(kills(), [first.terminal.address, second.terminal.address]);
});

test('13A3: the copy that asked closes while a machine asked in vain for an hour is read: that asking counts for nothing, and the next copy that runs asks at once', async () => {
  const p = await here();
  const there = await listOrphan('y', 3);
  await world.advance(HOUR);
  // (To the moment it was last asked: the next asking is five minutes from here.)
  const before = asked('y');
  while (asked('y') === before) await world.advance(20000);
  world.closePane(there.pane);
  world.machine('y').model = { spaces: [] };
  const release = world.hold('doc.get');
  await world.advance(300000);
  world.closePane(p.pane);
  world.agents.splice(world.agents.indexOf(p.agent), 1);
  void p.agent.close(p.cx);
  release();
  await world.advance(900, 100);
  assert.equal(asked('y'), before + 2, 'the read was out, and came back');
  assert.equal(kills().includes(there.terminal.address), false);
  pane(null, 4);
  await world.advance(60000);
  assert.equal(kills().includes(there.terminal.address), true);
});

test('13A3: an end that is asked for and does not come (the same stand-in is listed at every round): asked ever more rarely, not every 20 s for good', async () => {
  await here();
  world.machine('z');
  const there = await orphan('z', 5);
  const release = world.hold('hc kill');
  const from = world.log.length;
  await world.advance(HOUR);
  release();
  assert.ok(kills(from).length >= 2, 'asked again');
  assert.ok(kills(from).every(address => address === there.terminal.address));
  assert.ok(asked('z', from) <= 16, `${asked('z', from)} asks`);
  await world.advance(1000);
  assert.equal(standIns(there).length, 0);
});
