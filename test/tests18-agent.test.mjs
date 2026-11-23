// tools/test.sh node test/tests18-agent.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), 18T6 (g02):
// agent.js `settle` bears a few refused writes in a row ("conflict": another writer of
// the layout came first) before it takes them for a failure, and the count is of
// writes in a row: a move that was made sets it back. With that line out the count ran
// across moves: the next move's first conflict was a failure, Herdr did not hear the
// pane for seconds, and test/a18-conflict.test.mjs stayed green.
// Against the fake core, as that file (its `order`, `others`, `refused`, `unheard`).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, pane, shell } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

// The tab's panes in order, each by what it is.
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
// A second at a time: how many of them Herdr did not hear the pane, or the pane said a failure.
async function unheard(p, seconds) {
  let n = 0;
  for (let i = 0; i < seconds; i += 1) {
    await world.advance(1000);
    if (!p.agent.speaks || p.agent.error) n += 1;
  }
  return n;
}

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('18T6 (g02): three writes refused, the move made, and at the next move three more: conflicts are counted in a row, not across moves; no failure, Herdr hears the pane all along', async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  // The block is to go to the other end, and the layout changes ahead of three writes.
  world.swap(p.pane, ids.pane(41));
  others(3);
  assert.equal(await unheard(p, 8), 0);
  assert.equal(refused(), 3, 'the test: three writes were refused');
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in'], 'the fourth moved it');
  // Back, a minute after that move: three more ahead of the next one.
  world.swap(p.pane, ids.pane(41));
  others(3);
  assert.equal(await unheard(p, 75), 0, 'the first conflict of the next move is no failure');
  assert.equal(refused(), 6);
  assert.equal(p.agent.error, null);
  assert.equal(p.agent.failures, 0);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
});

test('18T6: the bound itself still holds within one move: a fourth conflict in a row is a failure', async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  world.swap(p.pane, ids.pane(41));
  others(4);
  await world.advance(4000);
  assert.equal(refused(), 4);
  assert.equal(p.agent.error, 'the document changed');
  assert.equal(p.agent.speaks, false);
});
