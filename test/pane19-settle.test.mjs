// tools/test.sh node test/pane19-settle.test.mjs
// 19A4: agent.js `settle` bears WRITES - 1 refused writes IN A ROW ("conflict": another
// writer of the layout came first) before it takes one for a failure. The count is of
// writes one after the other: a look that writes nothing ends the row (the block is at
// its end after all, the move is not due yet, the document was not read), as a move
// that was made does (test/tests18-agent.test.mjs). It was not set back there: one old
// conflict made a later row give up a write early, and Herdr did not hear the pane for
// seconds.
// Against the fake core, as tests18-agent (its `order`, `others`, `refused`, `unheard`).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, pane, shell } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { WRITES } = await import('../mod/agentlists.js');

const order = p =>
  world.children(p.tab).map(b => (b.content.mod ? 'native' : b.size?.px === 0 ? 'stand-in' : b.content.terminal));
// Another writer saves the layout ahead of the next `n` writes to it.
const others = n => {
  let left = n;
  world.before = (method, params) => {
    if (method !== 'doc.set' || params.name !== 'herdr-app' || left <= 0) return;
    left -= 1;
    const m = world.machine(null);
    m.doc.value.spaces[0].name = `work ${left}`;
    world.changed(m, true);
  };
};
const refused = () => world.count('doc.set', e => e.name === 'herdr-app' && !e.value);
async function unheard(p, seconds) {
  let n = 0;
  for (let i = 0; i < seconds; i += 1) {
    await world.advance(1000);
    if (!p.agent.speaks || p.agent.error) n += 1;
  }
  return n;
}
// A pane with its stand-in first and a terminal behind it, and one write of a move that
// met another writer's: the row stands at one.
async function oneMet() {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  world.swap(p.pane, ids.pane(41));
  others(1);
  for (let i = 0; i < 8 && !refused(); i += 1) await world.advance(250);
  assert.equal(refused(), 1, 'the test: one write was refused');
  assert.equal(p.agent.met, 1);
  return p;
}

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('19A4: the test itself: WRITES is four, and three refused writes in a row are borne', () => {
  assert.equal(WRITES, 4);
});

test('19A4: one write refused, then a look that finds nothing to move: the row is over, and the next move bears three refused writes again', async () => {
  const p = await oneMet();
  // He puts the panes back before the pane's next look: the block is at its end.
  world.swap(p.pane, ids.pane(41));
  assert.equal(await unheard(p, 6), 0);
  assert.equal(refused(), 1, 'nothing more was written');
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  assert.equal(p.agent.met, 0, 'a look that wrote nothing ended the row');
  // A later move, with the layout changing ahead of three writes: the fourth makes it.
  world.swap(p.pane, ids.pane(41));
  others(3);
  assert.equal(await unheard(p, 8), 0, 'the third conflict of the new row is no failure');
  assert.equal(refused(), 4);
  assert.equal(p.agent.error, null);
  assert.equal(p.agent.failures, 0);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in'], 'the fourth write of the row moved it');
});

test('19A4: one write refused, then a look whose read of the document fails: the row is over too', async () => {
  const p = await oneMet();
  let fails = 1;
  world.before = (method, params) => {
    if (method !== 'doc.get' || params.name !== 'herdr-app' || fails <= 0) return;
    fails -= 1;
    throw new Error('the core is away');
  };
  for (let i = 0; i < 40 && fails; i += 1) await world.advance(250);
  assert.equal(fails, 0, 'the test: a read failed');
  assert.equal(p.agent.met, 0);
});

test('19A4: in a row, exactly: three refused, a look that writes nothing, three refused: no failure; four with nothing between: a failure at the fourth', async () => {
  const p = await oneMet();
  others(2);
  for (let i = 0; i < 40 && refused() < 3; i += 1) await world.advance(250);
  assert.equal(refused(), 3);
  assert.equal(p.agent.met, 3, 'three in a row');
  assert.equal(p.agent.error, null);
  // The panes are put back: a look that writes nothing.
  world.swap(p.pane, ids.pane(41));
  assert.equal(await unheard(p, 6), 0);
  assert.equal(refused(), 3);
  // Three more, and the fourth of that row is made.
  world.swap(p.pane, ids.pane(41));
  others(3);
  assert.equal(await unheard(p, 8), 0);
  assert.equal(refused(), 6);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in']);
  // And four in one row: the fourth is a failure, and the count begins again.
  await world.advance(61000);
  world.swap(p.pane, ids.pane(41));
  others(4);
  await world.advance(5000);
  assert.equal(refused(), 10);
  assert.equal(p.agent.error, 'the document changed');
  assert.equal(p.agent.met, 0);
});
