// tools/test.sh node test/tests4-agent.test.mjs
// mod/agent.js against the fake core (stubs/core.mjs): lines that could be broken with
// every other test still green (3Y2: the rows of tools/reviews/mutations-pass3.tsv whose
// lines were written anew since, tried again as they stand now). Each test was seen to
// fail with its line broken.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  SWITCH,
  bare,
  layoutWrites,
  native,
  pane,
  shell,
  standIn,
} from './stubs/agents.mjs';
import { ids, shared, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

// The tab's blocks in order, by what each shows.
const order = p =>
  world
    .children(p.tab)
    .map(b =>
      b.content.mod
        ? 'native'
        : b.content.terminal === bare(standIn(p).address)
          ? 'stand-in'
          : b.content.terminal
    );
const hasNoRoom = doc => JSON.stringify(doc).includes('"px":0');

// watch: the app has read what was written when it lists the block, not when the tab's
// panes are merely others than before the write.
test('the panes of the tab change before the app has read the block that was written: it is watched until the app lists it', async () => {
  // An app that cannot read a block of no room, and takes five seconds to read a write.
  world.cannotRead = hasNoRoom;
  world.appLag = 5000;
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(1000);
  assert.equal(layoutWrites(), 1);
  assert.equal(world.machine(null).layout, 'ready', 'not read yet');
  // Meanwhile the person closes the other pane: the app lists the tab's panes as it has
  // them now, the block not among them.
  const listed = world
    .machine(null)
    .model.spaces[0].tabs.find(t => t.id === bare(p.tab)).root;
  listed.children = listed.children.filter(b => b.id !== ids.pane(41));
  await world.advance(2000);
  assert.ok(p.agent.written, 'still watched');
  // Then it reads what was written, and cannot: the block comes out, and the switch
  // goes off.
  await world.advance(5000);
  assert.equal(world.machine(null).layout, 'unavailable');
  await world.advance(30000);
  assert.equal(world.machine(null).layout, 'ready');
  assert.equal(
    world.children(p.tab).some(b => b.max === 0),
    false,
    'the block came out'
  );
  assert.equal(shared(SWITCH)?.off, true);
});

// settle: a write that failed leaves the order to be looked into again. (One that met a
// newer document is no failure: read again at the next tick. It waited a minute, counted
// from the move that was not made: 18A3, test/a18-conflict.test.mjs.)
test("the block's move to the tab's other end meets a newer document: it is made again at the next tick, not left where it no longer belongs", async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  // The person swaps the native pane with its neighbour, and opens another tab in the
  // moment the pane writes its block to the other end.
  world.swap(p.pane, ids.pane(41));
  let first = true;
  world.before = (method, params) => {
    if (method !== 'doc.set' || params.name !== 'herdr-app' || !first) return;
    first = false;
    world.open(null, 2);
  };
  await world.advance(1000);
  assert.equal(first, false, 'the write was tried');
  assert.deepEqual(order(p), ['stand-in', 't41', 'native'], 'and refused');
  await world.advance(4000);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in']);
  assert.equal(p.agent.speaks, true);
});
