// tools/test.sh node test/a18-conflict.test.mjs
// 18A3. A write to a document on an older version is refused ("conflict"): another
// writer came first, which for a layout is the app at any change of a tab. That is the
// document's way of saying "read again", and nothing went wrong. Where the agent code
// took it for a failure: a block moved to the tab's other end (agent.js `settle`: Herdr
// did not hear the pane for seconds, the pane rang for itself, and the block stayed at
// the wrong end for a minute, counted from a move that never was); a block taken out
// under the watch (`probe`); the block of a pane that does not run (agentabsent.js
// `standFor`: the next try a quarter of a minute on, and later ever more rarely);
// `/agent on` at a machine's own switch (agentswitch.js `turn`: "still switched off").
// Against the fake core; the split beside a lone pane itself: test/a18-split.test.mjs.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  OWN,
  SWITCH,
  blockOf,
  native,
  pane,
  shell,
  standIn,
  standIns,
} from './stubs/agents.mjs';
import { ids, shared, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { agentSwitch } = await import('../mod/agentswitch.js');

const MET = 'the document changed';
// The tab's panes in order, each by what it is.
const order = p =>
  world
    .children(p.tab)
    .map(b =>
      b.content.mod
        ? 'native'
        : b.size?.px === 0
          ? 'stand-in'
          : b.content.terminal
    );
// Another writer saves a machine's layout ahead of the next `n` writes to it.
const others = (n, machine = null) => {
  let left = n;
  world.before = (method, params) => {
    if (method !== 'doc.set' || params.name !== 'herdr-app' || left <= 0)
      return;
    left -= 1;
    const m = world.machine(machine);
    m.doc.value.spaces[0].name = `work ${left}`;
    world.changed(m, true);
  };
};
const refused = () =>
  world.count('doc.set', e => e.name === 'herdr-app' && !e.value);
// A second at a time: how many of them Herdr did not hear the pane.
async function unheard(p, seconds) {
  let n = 0;
  for (let i = 0; i < seconds; i += 1) {
    await world.advance(1000);
    if (!p.agent.speaks) n += 1;
  }
  return n;
}

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

test('a block on its way to the other end meets another write: no failure, read again at the next tick, moved within seconds', async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  world.swap(p.pane, ids.pane(41));
  others(1);
  assert.equal(await unheard(p, 5), 0, 'Herdr hears the pane all along');
  assert.equal(refused(), 1, 'the test: its first write was refused');
  assert.equal(p.agent.error, null);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in']);
  // The minute between two moves is counted from the move that was made.
  world.swap(p.pane, ids.pane(41));
  await world.advance(30000);
  assert.deepEqual(order(p), ['native', 't41', 'stand-in']);
  await world.advance(60000);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
});

test('a layout that changes ahead of every write: four tries a second apart, then left for later as any failure; moved once it rests', async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  world.swap(p.pane, ids.pane(41));
  others(6);
  await world.advance(4000);
  assert.equal(refused(), 4);
  assert.equal(p.agent.error, MET);
  assert.equal(p.agent.speaks, false);
  await world.advance(3000);
  assert.equal(refused(), 4, 'not at once again');
  // And after that wait as from the start: read again, a second apart.
  await world.advance(9000);
  assert.equal(refused(), 6);
  assert.equal(p.agent.error, null);
  assert.equal(p.agent.speaks, true);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in']);
});

test('any other failure of that write counts, and the block is moved as soon as a write lands: no minute to wait for', async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  world.swap(p.pane, ids.pane(41));
  let fails = 1;
  world.before = method => {
    if (method === 'doc.set' && fails-- > 0)
      throw new Error('the core is busy');
  };
  await world.advance(2000);
  assert.equal(p.agent.error, 'the core is busy');
  await world.advance(10000);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in']);
  assert.equal(p.agent.speaks, true);
});

test("the block comes out under the watch and another write came first: no failure of the pane's, out at the next look", async () => {
  // The app cannot read a layout with a stand-in's block in it.
  world.cannotRead = doc => JSON.stringify(doc).includes('"px":0');
  const p = pane('far', 1);
  await world.advance(3000);
  assert.equal(world.machine('far').layout, 'unavailable');
  others(1, 'far');
  let said = null;
  for (let i = 0; i < 20 && world.children(p.tab).length > 1; i += 1) {
    await world.advance(1000);
    said ??= p.agent.error;
  }
  assert.equal(
    refused(),
    1,
    'the test: the first write that took it out was refused'
  );
  assert.equal(world.children(p.tab).length, 1);
  assert.equal(said, null);
  assert.equal(p.agent.failures, 0);
  await world.advance(5000);
  assert.equal(shared(SWITCH)?.off, true);
});

test('the block of a pane that does not run meets another write: placed at the next look, not counted as a try', async () => {
  pane(null, 1);
  const c = {
    ...world.open(null, 3, { props: { slot: 'slot-3' } }),
    machine: null,
  };
  await world.advance(1000);
  const release = world.hold('hc run');
  await world.advance(2000);
  assert.equal(
    world.count('hc run'),
    2,
    'the test: its stand-in is being started'
  );
  others(1);
  release();
  await world.advance(1000);
  assert.equal(refused(), 1, 'the test: its write was refused');
  await world.advance(6000);
  assert.ok(blockOf(c, standIn(c)), 'at the next look, some seconds on');
  assert.equal(standIns(c).length, 1, 'the same stand-in');
});

test('a layout that changes ahead of every such write: four looks some seconds apart, then left for later as after any failure', async () => {
  pane(null, 1);
  const c = { ...world.open(null, 3, { props: { slot: 'slot-3' } }), machine: null };
  await world.advance(1000);
  const release = world.hold('hc run');
  await world.advance(2000);
  others(1000);
  release();
  await world.advance(17000);
  assert.equal(refused(), 4);
  await world.advance(10000);
  assert.equal(refused(), 4, 'not at the next look again');
  await world.advance(600000, 5000);
  assert.ok(refused() <= 28, `${refused()} writes in ten minutes`);
  assert.equal(standIns(c).length, 1, 'one stand-in all along');
  assert.equal(blockOf(c, standIn(c)), null);
  world.before = null;
  await world.advance(600000, 5000);
  assert.ok(blockOf(c, standIn(c)), 'placed once the layout rests');
});

test("/agent on at a machine's own switch that another writer just changed: read again, taken away, nothing said", async () => {
  const own = (world.machine('far').others[OWN] = {
    value: { agent: { off: true, why: 'cleaned', at: 5 }, other: 1 },
    version: 1,
  });
  const far = pane('far', 1);
  const here = pane(null, 2);
  await world.advance(60000);
  assert.equal(agentSwitch('far')?.off, true, 'the test: known to be off');
  let left = 2;
  world.before = (method, params) => {
    if (method !== 'doc.set' || params.name !== OWN || left <= 0) return;
    left -= 1;
    own.value.other += 1;
    own.version += 1;
  };
  assert.equal(await here.agent.turn('on'), null);
  assert.deepEqual(
    own.value,
    { other: 3 },
    "the other writer's change is kept"
  );
  assert.equal(agentSwitch('far'), null);
  await world.advance(120000);
  assert.equal(far.agent.speaks, true);
  // One that changes it every time is not asked without end.
  own.value = { agent: { off: true, why: 'cleaned', at: 6 } };
  own.version += 1;
  assert.equal(await here.agent.switchedOff('far'), true, 'the test: found off again');
  left = 100;
  assert.match(
    await here.agent.turn('on'),
    /Still switched off on far \(the document changed\)/
  );
  assert.equal(100 - left, 4);
});
