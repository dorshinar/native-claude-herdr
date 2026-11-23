// tools/test.sh node test/a21-order.test.mjs
// 21A1, the order alone (agent.js `docsFor`, through `whichPanes` on a made-up view, as
// a20-order): among the machines the app names (a listed pane's, the tab in front's)
// this computer's document is asked first, wherever the app's list has its panes; a far
// machine whose layout the app calls "unavailable" is asked after every other. (The walk
// with the real pane: a21-far.)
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
// The app's list with the far machines' panes ahead of this computer's.
const farFirst = () => {
  const inList = Object.getPrototypeOf(world).panes.bind(world);
  world.panes = () => {
    const all = inList();
    const far = x => x.pane.includes('/');
    return [...all.filter(far), ...all.filter(x => !far(x))];
  };
};

test('21A1: a far machine’s pane listed ahead of this computer’s: this computer’s document is asked first all the same, and the far one only where it has not the pane', async t => {
  fresh();
  t.after(() => delete world.panes);
  world.machine('third');
  world.open('far', 1, { blocks: [block(P(2), { slot: 'ra' })] });
  world.open(null, 2, { blocks: [block(P(9), { slot: 'rz' })] });
  farFirst();
  assert.deepEqual(
    world.panes().map(x => x.pane),
    [`far/${P(2)}`, P(9)]
  );
  // A pane of this computer, its Claude here or far off: the far machine is not asked.
  for (const claude of [null, 'far', 'third']) {
    const from = world.log.length;
    assert.deepEqual(await whichPanes(slotCopy('rz', claude)), [P(9)]);
    assert.deepEqual(asked(from), ['local'], `Claude on ${claude}`);
  }
  // A pane of the far tab: this computer first (its answer needs no link), then far.
  let from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('ra', 'far')), [`far/${P(2)}`]);
  assert.deepEqual(asked(from), ['local', 'far']);
  // No document has it: every machine once.
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('zz', 'third')), []);
  assert.deepEqual(asked(from), ['local', 'far', 'third']);
});

test('21A1: a pane just made in a tab of this computer is not listed yet, a far pane is: the tab in front is this computer’s, and its document is asked ahead of the listed far machine’s', async () => {
  fresh();
  world.open('far', 1, { blocks: [block(P(2), { slot: 'ra' })] });
  const at = world.open(null, 2, { blocks: [block(P(9), { slot: 'rz' })] });
  // (This computer's document has the pane's block; the app's list has no such pane yet.)
  world.machine(null).model = { spaces: [] };
  assert.deepEqual(
    world.panes().map(x => x.pane),
    [`far/${P(2)}`]
  );
  world.focus = { pane: null, terminal: 't1', tab: at.tab };
  const from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('rz', 'far')), [P(9)]);
  assert.deepEqual(asked(from), ['local']);
});

test('21A1: a far machine the app says is away ("unavailable") is asked after every other, the listed and Claude’s among them; this computer is never put behind', async () => {
  fresh();
  world.machine('third');
  world.open('gone', 1, { blocks: [block(P(1), { slot: 'rg' })] });
  world.open('far', 2, { blocks: [block(P(2), { slot: 'ra' })] });
  assert.deepEqual(
    world.panes().map(x => x.pane),
    [`gone/${P(1)}`, `far/${P(2)}`]
  );
  // Both there: in the list's order.
  let from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('ra', null)), [`far/${P(2)}`]);
  assert.deepEqual(asked(from), ['gone', 'far']);
  // `gone` is away, its pane still listed as the app last read it: the pane of the far
  // tab is found with `gone` not asked.
  world.away('gone', true);
  assert.deepEqual(
    world.panes().map(x => x.pane),
    [`gone/${P(1)}`, `far/${P(2)}`]
  );
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('ra', null)), [`far/${P(2)}`]);
  assert.deepEqual(asked(from), ['far']);
  // Claude's own machine away: behind the rest too. And asked all the same, last.
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('zz', 'gone')), []);
  assert.deepEqual(asked(from), ['far', 'local', 'third', 'gone']);
  // It is back before the app has read it again: found there, behind the others.
  world.machine('gone').away = false;
  assert.equal(world.machine('gone').layout, 'unavailable');
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('rg', null)), [`gone/${P(1)}`]);
  assert.deepEqual(asked(from), ['far', 'local', 'third', 'gone']);
  // This computer's layout "unavailable" (a document the app cannot read: its core
  // answers): its pane is listed as last read, and its document is still the first.
  world.open(null, 3, { blocks: [block(P(9), { slot: 'rz' })] });
  world.machine(null).layout = 'unavailable';
  from = world.log.length;
  assert.deepEqual(await whichPanes(slotCopy('rz', 'far')), [P(9)]);
  assert.deepEqual(asked(from), ['local']);
});
