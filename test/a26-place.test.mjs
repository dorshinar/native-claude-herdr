// tools/test.sh node test/a26-place.test.mjs
// What a fresh walk of pass 26 found (two panes of one conversation, seed 26900754,
// shrunk to: newTab, pair, wait, swap, close, reload; on main at 13be713 too): a pane
// traded places with another pane's stand-in (pane.swap toward the tab's edge), was
// closed in the stand-in's place a moment later, and the mod's files were saved before
// the stand-in's copy had looked. The block stayed in a pane's place (sized by weight,
// not `px: 0`): the copy made anew saw no order before this one, and with the block
// at its own end of the tab nothing had "moved" (agent.js `astray`). `max: 0` keeps
// it at no room, so he sees nothing; a drag in the gap beside it gives it a size
// (standin.js `standInBlock`), and the walk's oracle holds a stand-in's block to its
// own place. Now the copy looks into its block's place when it begins (attach), and
// `atItsEnd` puts it at its end, sized as its own. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { once } from './stubs/a24-walk.mjs';
import { SLOT as SLOT_LABEL, layoutWrites, native, shell } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL, MADE, MAKE } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const SLOT = 'one';
function copyOf(tab) {
  world.paneProps = { slot: SLOT };
  const view = world.view({ tab, slot: SLOT });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
// The stand-in of pane 1 from before this copy, its block in a pane's place: no size
// of its own, `max: 0` (what a swap with a pane that then closed leaves).
function strayBlock() {
  world.terms.set('t5', {
    address: 't5',
    machine: null,
    state: 'live',
    labels: { [LABEL]: ids.pane(1), [SLOT_LABEL]: SLOT, [MADE]: String(MAKE) },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code', 't Claude Code'],
    fifo: true,
  });
  return {
    type: 'block',
    id: ids.pane(905),
    content: { terminal: 't5' },
    max: 0,
  };
}
const shape = tab =>
  world
    .children(tab)
    .map(
      b =>
        `${b.content.terminal ?? b.id.slice(-1)}${b.size ? JSON.stringify(b.size) : ''}${b.max === 0 ? ' max0' : ''}`
    );

test('26A4: the walk that found it (two panes of one conversation, seed 26900754, shrunk to six acts): a stand-in’s block has no room of a pane’s', async () => {
  const fails = await once(
    [
      ['newTab', 0],
      ['pair', 658611569],
      ['wait', 854520569],
      ['swap', 559093362],
      ['close', 275290722],
      ['reload', 790809374],
    ],
    { drop: true, lag: null }
  );
  assert.deepEqual(fails, []);
});

test('26A4: a copy begins with its stand-in’s block in a pane’s place, first in a tab of two panes: the block is sized as its own again, by one write', async () => {
  const at = world.open(null, 1, {
    blocks: [
      strayBlock(),
      native(1, { slot: SLOT }),
      shell(2, 't9'),
    ],
  });
  const before = layoutWrites();
  copyOf(at.tab);
  await world.advance(12000);
  assert.deepEqual(shape(at.tab), ['t5{"px":0} max0', '1', 't9']);
  assert.equal(layoutWrites(), before + 1);
  await world.advance(180000);
  assert.equal(layoutWrites(), before + 1, 'and no more at rest');
});

test('26A4: the same beside the tab’s only pane: the block goes to the tab’s end, sized as its own', async () => {
  const at = world.open(null, 1, {
    blocks: [strayBlock(), native(1, { slot: SLOT })],
  });
  const before = layoutWrites();
  copyOf(at.tab);
  await world.advance(12000);
  assert.deepEqual(shape(at.tab), ['1', 't5{"px":0} max0']);
  assert.equal(layoutWrites(), before + 1);
});

// (It was "looked into no more than before: nothing is read for it", one read in
// all. The first order of its tab that a copy sees is looked into by the document
// now, whatever the copy read as it began: twice, two seconds apart.)
test('26A4: a block in its own place: the first order is looked into twice, and nothing is written for it', async () => {
  const block = { ...strayBlock(), size: { px: 0 } };
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), block],
  });
  const before = layoutWrites();
  const copy = copyOf(at.tab);
  await world.advance(12000);
  assert.equal(copy.agent.address, 't5');
  assert.equal(copy.agent.cramped, 0);
  assert.equal(layoutWrites(), before);
  assert.equal(
    world.count('doc.get'),
    3,
    'the read of its first look, and two of the first order of its tab'
  );
});
