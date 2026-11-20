// tools/test.sh node test/agents8-unshown.test.mjs
// 5A6: a pane with a slot of its own begins when its copy is made, shown or not, and
// knows no tab until it is first drawn. After the mod's files were saved such a pane in
// a tab that is not shown finds its stand-in of an older make, ends it, and makes the
// new one in the same go: it does not wait for its tab to be shown. (Seen in the
// sandbox app with a copy that was never drawn: the old stand-in gone and the new one
// there with its block two seconds later, only that block changed in the document.)
// This holds it against the fake core: nothing in the replacement may come to need the
// tab the pane is drawn in.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, layoutWrites, standIn, standIns } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { MADE, MAKE } = await import('../mod/standin.js');

const kills = () =>
  world.log.filter(e => e.what === 'hc kill').map(e => e.address);
// The copy of a pane opened with `slot` in its props, made while its tab is not shown:
// it was never drawn, and has no tab.
function unshown(slot) {
  world.paneProps = { slot };
  const view = world.view({ tab: null, slot });
  world.paneProps = {};
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  return { view, agent };
}

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('5A6: a pane with a slot of its own that was never shown replaces a stand-in of an older make all the same: ended, and made anew within seconds, one stand-in and one block', async () => {
  const p = absent(null, 3, 'slot-3', {
    said: 'idle',
    make: MAKE - 1,
    props: { slot: 'slot-3' },
  });
  const blocks = () =>
    world.children(p.tab).filter(b => b.content.terminal).length;
  const copy = unshown('slot-3');
  await world.advance(8000);
  assert.deepEqual(kills(), [p.terminal.address]);
  assert.equal(standIns(p).length, 1);
  assert.equal(standIn(p).labels[MADE], String(MAKE));
  assert.equal(blocks(), 1);
  assert.equal(layoutWrites(), 1);
  assert.equal(copy.agent.speaks, true);
  // (Its tab is still unknown to it: nobody drew it.)
  assert.equal(copy.view.p.tab, null);
  // And nothing more is ended, started or written after that.
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});

test('5A6: where no new one could be made now, such a pane keeps the old one and tells it: the conversation stays in Herdr\'s list', async () => {
  const p = absent(null, 3, 'slot-3', {
    said: 'idle',
    make: MAKE - 1,
    props: { slot: 'slot-3' },
  });
  // The app does not read that layout at the moment: no block could be written.
  world.machine(null).layout = 'loading';
  const copy = unshown('slot-3');
  await world.advance(30000, 1000);
  assert.deepEqual(kills(), [], 'the old one stays');
  assert.equal(standIn(p).labels[MADE], String(MAKE - 1));
  assert.equal(copy.agent.address, p.terminal.address, 'and is told as it is');
});
