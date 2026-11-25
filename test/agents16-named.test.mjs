// tools/test.sh node test/agents16-named.test.mjs
// 9R2: the name a press told a pane (8A1: `own`) and the layout document. A name that
// is no pane of the pane's conversation is dropped for the copy's life (`notOwn`), and
// "in the document as another conversation's pane" and "not in the document" answered
// the same. But a pane just made is in the app's list (a press names it) before its
// machine's document has it: a second pane of a conversation, split off in the same tab
// and pressed at once, lost its name at its first look, shared the first pane and its
// stand-in from then on, and no later press gave the name back. Now a name that is in
// no document is looked for once more before it is dropped. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, pane, standIn, standIns } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const SLOT = 'both';
function copyOf(tab = null) {
  world.paneProps = { slot: SLOT };
  const view = world.view({ tab, slot: SLOT });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
// One pane of the conversation in a tab, its copy with its stand-in; then a second
// pane is split off beside it and pressed at once: its copy knows its name, and the
// document does not have its block yet.
async function splitOff() {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const inLeft = copyOf(at.tab);
  await world.advance(8000);
  assert.equal(inLeft.agent.address, standIn(at).address);
  const right = { tab: at.tab, pane: ids.pane(2) };
  const inRight = copyOf(at.tab);
  inRight.view.keyboard = { paneId: right.pane };
  return { left: at, right, inLeft, inRight };
}
// The document has the second pane's block.
function written(right) {
  world.children(right.tab).push(native(2, { slot: SLOT }));
  world.changed(world.machine(null), true);
}

test('9R2: a pane split off and pressed before the layout document has it keeps its name: it gets a stand-in of its own once the document shows it', async () => {
  const { left, right, inLeft, inRight } = await splitOff();
  // Its first look: the document is without it.
  await world.advance(3000);
  assert.ok(world.count('doc.get') > 0);
  assert.equal(inRight.agent.paneId, null, 'not the first pane meanwhile');
  written(right);
  await world.advance(60000);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(standIns(right).length, 1, 'a stand-in of its own');
  assert.equal(inRight.agent.address, standIn(right).address);
  assert.equal(inRight.agent.speaks, true);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.equal(inLeft.agent.address, standIn(left).address);
  assert.equal(world.count('hc run'), 2);
  assert.equal(world.count('hc kill'), 0);
});

test('9R2: a name that no document has at the next look either is dropped, as before: the copy goes on as one that knows no name', async () => {
  const { left, inRight } = await splitOff();
  const gets = world.count('doc.get');
  await world.advance(300000);
  assert.equal(
    inRight.agent.paneId,
    left.pane,
    'the one pane there is, shared'
  );
  assert.equal(inRight.agent.own, null);
  assert.equal(inRight.agent.speaks, true);
  assert.equal(world.count('hc run'), 1);
  // Looked for twice, not at every tick of the clock.
  // (Two of them the looks into the first order of the tab it is in now: agent.js `astray`.)
  assert.ok(
    world.count('doc.get') - gets <= 5,
    `${world.count('doc.get') - gets} reads`
  );
});

test("9R2: a name the document has as another conversation's pane is dropped at the first look: nothing is waited for", async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const other = world.open(null, 7, {
    blocks: [native(7, { slot: 'another' })],
  });
  const mine = copyOf(at.tab);
  mine.view.keyboard = { paneId: other.pane };
  await world.advance(3000);
  assert.equal(mine.agent.paneId, at.pane);
  assert.equal(mine.agent.own, null);
  assert.equal(mine.agent.failures, 0);
  assert.equal(standIns(at).length, 1);
});

test('9R2: so is, for a pane known by its tab, a name the document has as a pane of another tab', async () => {
  const mine = pane(null, 1);
  const other = world.open(null, 2);
  mine.view.keyboard = { paneId: other.pane };
  await world.advance(3000);
  assert.equal(mine.agent.paneId, mine.pane);
  assert.equal(mine.agent.own, null);
  assert.equal(mine.agent.failures, 0);
  assert.equal(standIns(mine).length, 1);
});

test("9R2: a name that is not of the app's make is never taken from a document (it would name the stand-in's fifo), and nothing is waited for", async () => {
  const odd = 'pane-of-another-make';
  const at = world.open(null, 1, {
    blocks: [
      native(1, { slot: SLOT }),
      {
        type: 'block',
        id: odd,
        content: { mod: 'my-claude', props: { slot: SLOT } },
      },
    ],
  });
  const mine = copyOf(at.tab);
  mine.view.keyboard = { paneId: odd };
  await world.advance(3000);
  assert.equal(mine.agent.paneId, at.pane);
  assert.equal(mine.agent.failures, 0);
  assert.ok(world.log.every(e => e.pane !== odd));
});
