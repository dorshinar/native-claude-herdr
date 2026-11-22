// tools/test.sh node test/agents20-keys.test.mjs
// 11A4: two panes of one conversation whose copies hold each other's pane, and a press
// in one: its copy knows its name now, and both let go, unless the copy that holds the
// named pane is at work for it ("both or neither", agent.js `giveBack`). Until that job
// ended nobody handed the keyboard on from the named pane's stand-in: its own copy went
// by the address of the stand-in it held (the other pane's), the other copy leaves alone
// what a named copy knows for its own. And in the second before the two let go, the
// same. A copy that knows its name goes by the labels for that name, whatever it holds.
// On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, shown, standIn } from './stubs/agents.mjs';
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
const focuses = () => world.ran.filter(([name]) => name === 'pane.focus');
function jumpTo(pane) {
  const standsIn = shown(pane);
  world.focus = { pane: standsIn.pane, terminal: standsIn.terminal };
}
async function seconds(n, copies) {
  for (let second = 0; second < n; second += 1) {
    await world.advance(1000);
    for (const copy of copies) copy.agent.keys.frame(copy.cx);
    await world.advance(200, 10);
  }
}
// Two panes of the slot side by side in one tab; the right pane's copy looks first:
// each holds the other's pane, with a stand-in for it.
async function crossed() {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const left = { tab: at.tab, pane: at.pane };
  const right = { tab: at.tab, pane: ids.pane(2) };
  const inRight = copyOf(at.tab);
  await world.advance(3000);
  const inLeft = copyOf(at.tab);
  await world.advance(30000);
  assert.equal(inRight.agent.paneId, left.pane, 'crossed');
  assert.equal(inLeft.agent.paneId, right.pane, 'crossed');
  assert.equal(inLeft.agent.address, standIn(right).address);
  return { left, right, inLeft, inRight };
}

for (const order of ['other first', 'named first'])
  test(`11A4: the copy that holds the named pane is at work, so neither lets go: a jump to the named pane's agent goes into that pane all the same (frames: ${order})`, async () => {
    const { left, right, inLeft, inRight } = await crossed();
    let release;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    inRight.agent.aside(() => gate);
    inLeft.view.keyboard = { paneId: left.pane }; // a press in the left pane
    const frames =
      order === 'named first' ? [inLeft, inRight] : [inRight, inLeft];
    jumpTo(left);
    await seconds(4, frames);
    assert.equal(inLeft.agent.paneId, right.pane, 'both or neither');
    assert.equal(inRight.agent.paneId, left.pane);
    assert.ok(inLeft.view.took > 0, 'into the left pane, by its name');
    assert.equal(inRight.view.took, 0, 'not into the right pane');
    assert.ok(focuses().every(([, to]) => to.pane === left.pane));
    // The other pane's agent meanwhile: into no box that is not meant.
    const took = inLeft.view.took;
    const handed = focuses().length;
    jumpTo(right);
    await seconds(4, frames);
    assert.equal(inLeft.view.took, took, 'not into the left pane');
    assert.equal(focuses().length, handed, 'nor handed to any pane by it');
    // The job ends: each takes its own, and its own agent's keyboard.
    release();
    await world.advance(8000);
    assert.equal(inLeft.agent.paneId, left.pane);
    assert.equal(inRight.agent.paneId, right.pane);
    for (const [pane, copy, other] of [
      [right, inRight, inLeft],
      [left, inLeft, inRight],
    ]) {
      const before = [copy.view.took, other.view.took];
      jumpTo(pane);
      await seconds(3, frames);
      assert.ok(copy.view.took > before[0]);
      assert.equal(other.view.took, before[1]);
    }
    assert.equal(world.count('hc kill'), 0);
    assert.equal(world.count('hc run'), 2);
  });

test('11A4: the moment after the press, before any clock (each still holds the other’s pane): one handover, into the pane that knows the name', async () => {
  for (const order of ['other first', 'named first'])
    for (const lag of [0, 20]) {
      forgetAll();
      world.reset();
      const { left, inLeft, inRight } = await crossed();
      world.focusLag = lag;
      inLeft.view.keyboard = { paneId: left.pane };
      jumpTo(left);
      const frames =
        order === 'named first' ? [inLeft, inRight] : [inRight, inLeft];
      for (const copy of frames) copy.agent.keys.frame(copy.cx);
      await world.advance(200, 10);
      const what = `${order}, focus lag ${lag}`;
      assert.deepEqual(focuses(), [['pane.focus', { pane: left.pane }]], what);
      assert.ok(inLeft.view.took > 0, what);
      assert.equal(inRight.view.took, 0, what);
    }
});

test('11A4: a copy that knows its name does not answer for the stand-in it holds where that is another pane’s: not into its own box, and nothing asked of the app', async () => {
  const { left, right, inLeft, inRight } = await crossed();
  inLeft.view.keyboard = { paneId: left.pane };
  jumpTo(right);
  for (const copy of [inLeft, inRight]) copy.agent.keys.frame(copy.cx);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), []);
  assert.equal(inLeft.view.took, 0);
  // A second later each holds its own, and the right pane's copy hands it on.
  await seconds(3, [inLeft, inRight]);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.ok(inRight.view.took > 0);
  assert.equal(inLeft.view.took, 0);
  assert.ok(focuses().every(([, to]) => to.pane === right.pane));
});

test('11A4: a copy that knows its name and holds that pane answers by its address, also where the labels do not name it (a stand-in of another conversation’s name, kept)', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const only = copyOf(at.tab);
  await world.advance(30000);
  only.view.keyboard = { paneId: at.pane };
  standIn(at).labels['my-claude.slot'] = 'another';
  jumpTo(at);
  only.agent.keys.frame(only.cx);
  await world.advance(200, 10);
  assert.ok(only.view.took > 0);
  assert.deepEqual(focuses(), [['pane.focus', { pane: at.pane }]]);
});

// (13A2: the list is read for such a terminal after all, once when the focus comes to
// it and not at each frame: test/agents24-keys.test.mjs has the counts over time. It
// was "no list at all" here, counted at `leftovers`, which nothing asks any more.)
test('12A1: a copy that knows its name and holds that pane asks no list of terminals at each frame for a terminal that is not its own (while a shell has the focus)', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const only = copyOf(at.tab);
  await world.advance(30000);
  only.view.keyboard = { paneId: at.pane };
  assert.equal(only.agent.paneId, at.pane);
  const mine = standIn(at).address;
  let asked = 0;
  const live = world.live.bind(world);
  // (The mod's `terminals()`: the fake core's own reads name a machine.)
  world.live = (...of) => {
    if (!of.length) asked += 1;
    return live(...of);
  };
  try {
    assert.equal(only.agent.keys.standsFor(mine), at.pane);
    assert.equal(asked, 0, 'its own, by the address');
    world.focus = { pane: 'a-shell', terminal: 'local/t99' };
    for (let i = 0; i < 5; i += 1) only.agent.keys.frame(only.cx);
    assert.equal(only.agent.keys.standsFor('local/t99'), null);
    assert.equal(asked, 1);
  } finally {
    delete world.live;
  }
});

test('11A4: a copy that knows no name and has learned by its tab that the pane it took is another’s still hands no keyboard on from what it holds, in the second before it lets go', async () => {
  // One conversation, a pane in each of two tabs. The second pane's copy looks before
  // it knows its tab, and takes the first pane of its conversation anywhere.
  const one = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const two = world.open(null, 2, { blocks: [native(2, { slot: SLOT })] });
  const copy = copyOf(null);
  await world.advance(30000);
  assert.equal(copy.agent.paneId, one.pane);
  copy.view.p.tab = two.tab; // drawn: it learns its tab
  jumpTo(one);
  copy.agent.keys.frame(copy.cx);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), [], 'not handed to the pane of the other tab');
  assert.equal(copy.view.took, 0, 'nor taken into this one’s box');
  await world.advance(8000);
  assert.equal(copy.agent.paneId, two.pane);
});

// h02, h05 (tools/reviews/mutations-pass11.tsv).
test('11A4: what was typed under a stand-in is taken by the pane it stands for alone: not by a copy that knows its name and holds that stand-in for another pane', async () => {
  const { left, right, inLeft, inRight } = await crossed();
  inLeft.view.keyboard = { paneId: left.pane };
  const [forLeft, forRight] = [standIn(left).address, standIn(right).address];
  assert.equal(inLeft.agent.address, forRight, 'it holds the right pane\'s');
  // (Through a frame the same answer only waits a moment: `typed` takes at once.)
  assert.equal(inLeft.agent.keys.standsFor(forRight), null);
  assert.equal(inLeft.agent.keys.typed(`${forRight} 1 for the right pane`, inLeft.cx), false);
  assert.equal(inLeft.view.box, '');
  // Its own, by the labels for its name, whatever it holds.
  assert.equal(inLeft.agent.keys.standsFor(forLeft), left.pane);
  assert.equal(inRight.agent.keys.standsFor(forLeft), null, 'the named pane\'s own copy answers');
});

test("a pane left out of Herdr's agents (`agent: false`) answers for no stand-in of its conversation: neither the keyboard nor what was typed there", async () => {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT, agent: false })],
  });
  const wanted = copyOf(at.tab);
  await world.advance(30000);
  assert.equal(wanted.agent.paneId, at.pane);
  world.paneProps = { slot: SLOT };
  const view = world.view({ tab: at.tab, slot: SLOT, agent: false });
  world.paneProps = {};
  const cx = world.cx();
  const none = new Agent(view, cx);
  world.agents.push(none);
  await world.advance(5000);
  assert.deepEqual([none.wanted, none.address], [false, null]);
  const terminal = standIn(at).address;
  jumpTo(at);
  none.keys.frame(cx);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), []);
  assert.equal(view.took, 0);
  assert.equal(none.keys.typed(`${terminal} 1 typed there`, cx), false);
  assert.equal(view.box, '');
  // The pane it stands for takes the keyboard.
  wanted.agent.keys.frame(wanted.cx);
  await world.advance(200, 10);
  assert.deepEqual(focuses(), [['pane.focus', { pane: at.pane }]]);
  assert.ok(wanted.view.took > 0);
  assert.equal(view.took, 0);
});
