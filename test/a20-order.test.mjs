// tools/test.sh node test/a20-order.test.mjs
// 20A1, the order alone: which machines' layout documents a copy with a slot of its own
// that does not know its tab asks for its pane (agent.js `whichPanes`, by `docsFor`),
// on a made-up view. (The walk with the real pane: a20-far.)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fresh, world } from './stubs/a16-world.mjs';

const { whichPanes } = await import('../mod/agent.js');

const guard = { guard: p => p };
const P = n => `p${String(n).padStart(32, '0')}`;
const block = (id, props) => ({
  type: 'block',
  id,
  content: { mod: 'my-claude', ...(props ? { props } : {}) },
});
const slotCopy = (slot, machine) => ({
  p: { tab: null, machine },
  ownSlot: true,
  slot,
  session: guard,
});
const asked = from => world.log.slice(from).map(e => e.machine ?? 'local');

test('20A1: the machines the app lists a pane of the mod on are asked first, in the list’s order; Claude’s machine only where none of them has the pane', async () => {
  fresh();
  world.machine('far');
  world.machine('third');
  world.open(null, 2, { blocks: [block(P(9), { slot: 'rz' })] });
  // Its pane is on this computer, its Claude far off: this computer's document says.
  let from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('rz', 'far')), [P(9)]);
  assert.deepEqual(asked(from), ['local']);
  // A pane in a tab of the far machine, listed behind this computer's: found there,
  // and `third`, with no pane listed, is not asked.
  world.open('far', 1, { blocks: [block(P(2), { slot: 'ra' })] });
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('ra', 'third')), [`far/${P(2)}`]);
  assert.deepEqual(asked(from), ['local', 'far']);
  // No document has it: every machine was asked once, the listed ones first, then
  // Claude's, then the rest.
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('zz', 'third')), []);
  assert.deepEqual(asked(from), ['local', 'far', 'third']);
  // A listed machine that is away has nothing on screen either: the next is asked.
  world.away('far', true);
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('rz', 'far')), [P(9)]);
  assert.deepEqual(asked(from), ['local']);
});

test('20A1: a pane just made is not listed yet: the machine of the tab the app has in front is asked first; with nothing listed and nothing in front, Claude’s machine first, as before', async () => {
  fresh();
  world.machine('far');
  const at = world.open('far', 1, { blocks: [block(P(2), { slot: 'ra' })] });
  // (The far document has the pane's block; the app's list has no pane yet.)
  world.machine('far').model = { spaces: [] };
  assert.deepEqual(world.panes(), []);
  world.focus = { pane: null, terminal: 'far/t1', tab: at.tab };
  let from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('ra', null)), [`far/${P(2)}`]);
  assert.deepEqual(asked(from), ['far']);
  world.focus = null;
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('ra', null)), [`far/${P(2)}`]);
  assert.deepEqual(asked(from), ['local', 'far']);
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('zz', 'far')), []);
  assert.deepEqual(asked(from), ['far', 'local']);
});
