// Which end of its tab a stand-in's block is at (3G4). The frame keeps its space between
// panes beside the block too (8 px in the shipped layout; only a hidden block has none,
// and a hidden agent is never looked at): at the tab's left edge where the block is
// first. So a native pane that is alone in its tab has the block last, as every block
// was before blocks went first: its left edge is where every other tab's is.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  bare,
  blockOf,
  layoutWrites,
  native,
  pane,
  shell,
  standIn,
} from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { atItsEnd, belongsFirst, withStandIn } =
  await import('../mod/standin.js');

// The tab's blocks as words, in order.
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

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('where the block belongs: first for the first of several panes, last for the only one and for any other', () => {
  const TAB = ids.tab(1);
  const doc = blocks => ({
    spaces: [
      {
        id: ids.space(1),
        tabs: [{ id: TAB, root: { type: 'row', id: TAB, children: blocks } }],
      },
    ],
  });
  const term = (n, terminal) => ({
    type: 'block',
    id: ids.pane(n),
    content: { terminal },
  });
  const [P1, NEW] = [ids.pane(1), ids.pane(99)];
  const alone = doc([native(1)]);
  assert.equal(belongsFirst(alone, TAB, P1), false);
  assert.equal(belongsFirst(doc([native(1), term(2, 't2')]), TAB, P1), true);
  assert.equal(belongsFirst(doc([term(2, 't2'), native(1)]), TAB, P1), false);
  assert.equal(belongsFirst(alone, `far/${TAB}`, `far/${P1}`), false);
  // Another pane's stand-in is no pane beside it.
  const two = withStandIn(alone, TAB, 't8', ids.pane(98));
  assert.equal(belongsFirst(two, TAB, P1), false);
  // With the tab's only pane the block is last: one that is first (the other pane
  // closed) goes there.
  const last = withStandIn(alone, TAB, 't9', NEW);
  assert.equal(atItsEnd(last, TAB, 't9', P1), null);
  const back = atItsEnd(withStandIn(alone, TAB, 't9', NEW, true), TAB, 't9', P1);
  assert.deepEqual(
    back.doc.spaces[0].tabs[0].root.children.map(c => c.id),
    [P1, NEW]
  );
  assert.equal(back.first, false);
  // A second pane comes: the block of the first one belongs in front of it.
  const split = withStandIn(alone, TAB, 't9', NEW);
  split.spaces[0].tabs[0].root.children.splice(1, 0, term(2, 't2'));
  const moved = atItsEnd(split, TAB, 't9', P1);
  assert.deepEqual(
    moved.doc.spaces[0].tabs[0].root.children.map(c => c.id),
    [NEW, P1, ids.pane(2)]
  );
  assert.equal(moved.first, true);
});

test('a native pane alone in its tab has its block last, at the right edge', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  assert.deepEqual(order(p), ['native', 'stand-in']);
  assert.equal(p.agent.speaks, true);
  // And nothing is read or written while it stays alone, once the first order of its
  // tab was looked into (twice, two seconds apart: agent.js `astray`).
  await world.advance(3000);
  const calls = world.count('doc.get') + world.count('doc.set');
  await world.advance(600000);
  assert.equal(world.count('doc.get') + world.count('doc.set'), calls);
});

test('the tab is split: the block goes in front of the native pane; the other pane closes: it goes back to the end', async () => {
  const p = pane(null, 1);
  await world.advance(90000);
  assert.equal(layoutWrites(), 1);
  // pane.split to the right: the new pane comes after the native one.
  world.children(p.tab).splice(1, 0, shell(41, 't41'));
  world.changed(world.machine(null), true);
  assert.deepEqual(order(p), ['native', 't41', 'stand-in']);
  await world.advance(5000);
  // From t41 a step to the right would land on the block, and so in the native pane.
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  assert.equal(layoutWrites(), 2);
  assert.equal(p.agent.speaks, true);
  // The shell ends at once: alone again. A block moves once a minute at most.
  world.terms.get('t41').state = 'gone';
  await world.advance(30000);
  assert.deepEqual(order(p), ['stand-in', 'native']);
  await world.advance(60000);
  assert.deepEqual(order(p), ['native', 'stand-in']);
  assert.equal(layoutWrites(), 3);
  assert.equal(p.agent.speaks, true);
  // And nothing is read or written while the panes stay as they are.
  const calls = world.count('doc.get') + world.count('doc.set');
  await world.advance(600000);
  assert.equal(world.count('doc.get') + world.count('doc.set'), calls);
  // A pane that takes the block's place still gets its own back.
  const block = blockOf(p, standIn(p));
  world.swap(p.pane, block.id);
  assert.deepEqual(order(p), ['stand-in', 'native']);
  assert.equal(world.children(p.tab)[1].size.px, 0);
  await world.advance(2000);
  assert.deepEqual(order(p), ['native', 'stand-in']);
  assert.equal(world.children(p.tab)[1].size.px, 0);
});
