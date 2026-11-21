// tools/test.sh node test/agents18-reclaim.test.mjs
// 10A1: two panes of one conversation, and the copy of one knows its pane by name (a
// press) while it holds none: it let go, or has not looked at all, and may not look yet
// (its log is being read, a failure put its next try off). 9A1 made a named copy that
// holds the WRONG pane let go at once; one that holds none left the other pane's copy
// on its pane, and that copy handed the keyboard on from the pane's stand-in into its
// own box. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, shown, standIn, standIns } from './stubs/agents.mjs';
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
// The keyboard is on that pane's stand-in (a jump to the agent).
function jumpTo(pane) {
  const standsIn = shown(pane);
  world.focus = { pane: standsIn.pane, terminal: standsIn.terminal };
}
// Every second: the clock (world.advance), then a frame of each pane, in that order.
async function seconds(n, copies) {
  for (let second = 0; second < n; second += 1) {
    await world.advance(1000);
    for (const copy of copies) copy.agent.keys.frame(copy.cx);
    await world.advance(200, 10);
  }
}
// Two panes of the slot side by side in one tab. The right pane's copy looks first and
// takes the left pane; the left pane's copy has not looked: `gate` keeps it from that.
async function oneLooked(gate) {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const left = { tab: at.tab, pane: at.pane };
  const right = { tab: at.tab, pane: ids.pane(2) };
  const inRight = copyOf(at.tab);
  await world.advance(4000);
  const inLeft = copyOf(at.tab);
  if (gate === 'failed') inLeft.agent.retryAt = world.now + 240000;
  else inLeft.view.session.behind = true;
  await world.advance(2000);
  assert.equal(
    inRight.agent.paneId,
    left.pane,
    'the first to look took the first pane'
  );
  assert.equal(inRight.agent.address, standIn(left).address);
  assert.equal(inLeft.agent.paneId, null, 'the other has not looked');
  return { left, right, inLeft, inRight };
}

for (const gate of ['failed', 'reading'])
  test(`10A1: a copy that knows its pane by name, holds none and may not look yet (${gate === 'failed' ? 'a failure put its next try off' : 'its log is being read'}): the copy that took its pane lets go, and the keyboard goes into the pane that is meant`, async () => {
    const { left, right, inLeft, inRight } = await oneLooked(gate);
    inLeft.view.keyboard = { paneId: left.pane }; // a press in the left pane
    await world.advance(1000);
    assert.notEqual(
      inRight.agent.paneId,
      left.pane,
      'let go of at the next tick'
    );
    jumpTo(left);
    // The frame of the pane that is not meant comes first.
    await seconds(5, [inRight, inLeft]);
    assert.equal(inRight.view.took, 0, 'not into the right pane');
    assert.ok(inLeft.view.took > 0, 'into the left pane');
    assert.ok(
      focuses().every(([, to]) => to.pane === left.pane),
      'and to no other pane on the way'
    );
    // The copy that let go found its own pane, and made what stands for it.
    assert.equal(inRight.agent.paneId, right.pane);
    assert.equal(inRight.agent.address, standIn(right).address);
    assert.equal(inLeft.agent.paneId, null, 'still not looked');
    // When it may look, the named copy takes its own, with the stand-in that was there.
    inLeft.view.session.behind = false;
    await world.advance(300000);
    assert.equal(inLeft.agent.paneId, left.pane);
    assert.equal(inLeft.agent.address, standIn(left).address);
    assert.equal(inRight.agent.paneId, right.pane);
    assert.equal(world.count('hc kill'), 0);
    assert.equal(world.count('hc run'), 2, 'one stand-in for each pane');
    for (const pane of [left, right]) assert.equal(standIns(pane).length, 1);
  });

test('10A1: the copy that holds the pane is not made to let go while it is at work for it; meanwhile it hands no keyboard on from what stands for a pane another copy knows by name', async () => {
  const { left, right, inLeft, inRight } = await oneLooked('failed');
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  inRight.agent.aside(() => gate);
  const held = inRight.agent.at;
  inLeft.view.keyboard = { paneId: left.pane };
  jumpTo(left);
  await seconds(4, [inRight, inLeft]);
  assert.equal(inRight.agent.at, held, 'not in the middle of that');
  assert.equal(inRight.view.took, 0, 'not into the right pane');
  assert.ok(inLeft.view.took > 0, 'into the left pane, by the name');
  assert.ok(focuses().every(([, to]) => to.pane === left.pane));
  release();
  await world.advance(6000);
  assert.equal(
    inRight.agent.paneId,
    right.pane,
    'let go of once that was done'
  );
  assert.equal(world.count('hc kill'), 0);
});

test('10A1: the moment after the press, before any clock: of two frames only the one of the pane that knows the name hands the keyboard on', async () => {
  for (const order of ['other first', 'named first']) {
    forgetAll();
    world.reset();
    const { left, inLeft, inRight } = await oneLooked('failed');
    inLeft.view.keyboard = { paneId: left.pane };
    jumpTo(left);
    const frames =
      order === 'named first' ? [inLeft, inRight] : [inRight, inLeft];
    for (const copy of frames) copy.agent.keys.frame(copy.cx);
    await world.advance(200, 10);
    assert.equal(inRight.view.took, 0, `${order}: not into the right pane`);
    assert.ok(inLeft.view.took > 0, `${order}: into the left pane`);
    assert.deepEqual(focuses(), [['pane.focus', { pane: left.pane }]], order);
  }
});

test('10A1: the same with a focus that moves a moment after it was asked for (both frames see the stand-in in front): one handover, by the named pane', async () => {
  for (const order of ['other first', 'named first']) {
    forgetAll();
    world.reset();
    const { left, inLeft, inRight } = await oneLooked('failed');
    world.focusLag = 20;
    inLeft.view.keyboard = { paneId: left.pane };
    jumpTo(left);
    const frames =
      order === 'named first' ? [inLeft, inRight] : [inRight, inLeft];
    for (const copy of frames) copy.agent.keys.frame(copy.cx);
    assert.equal(world.focus.terminal, standIn(left).address, 'not moved yet');
    await world.advance(200, 10);
    assert.equal(world.focus.pane, left.pane, 'moved since');
    assert.deepEqual(focuses(), [['pane.focus', { pane: left.pane }]], order);
    assert.equal(inRight.view.took, 0, `${order}: not into the right pane`);
    assert.ok(inLeft.view.took > 0, `${order}: into the left pane`);
  }
});

test('10A1: a copy is made to let go once: two copies of ONE pane (a second window) share it again, and nothing is asked every second while the named one may not look', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const first = copyOf(at.tab);
  await world.advance(8000);
  assert.equal(first.agent.address, standIn(at).address);
  // The second window's copy: pressed, and nothing of its own for four minutes.
  const second = copyOf(at.tab);
  second.agent.retryAt = world.now + 240000;
  second.view.keyboard = { paneId: at.pane };
  await world.advance(10000);
  assert.equal(
    first.agent.paneId,
    at.pane,
    'the only pane there is: taken again'
  );
  assert.equal(first.agent.address, standIn(at).address);
  const before = ['doc.get', 'feed', 'hc run', 'hc kill'].map(w =>
    world.count(w)
  );
  await world.advance(120000);
  assert.deepEqual(
    ['doc.get', 'feed', 'hc run', 'hc kill'].map(w => world.count(w)),
    before,
    'at rest'
  );
  assert.equal(first.agent.paneId, at.pane);
  assert.equal(world.count('hc run'), 1);
  assert.equal(world.count('hc kill'), 0);
});

test('10A1: a copy that holds no pane and knows no name asks nothing of the others', async () => {
  const { left, inLeft, inRight } = await oneLooked('failed');
  const held = inRight.agent.at;
  await world.advance(30000);
  assert.equal(inRight.agent.at, held);
  assert.equal(inRight.agent.paneId, left.pane);
  assert.equal(inLeft.agent.paneId, null);
});

test('10A1: nor is a copy that knows the pane by name too made to let go (two windows on one pane, both pressed)', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const first = copyOf(at.tab);
  await world.advance(8000);
  first.view.keyboard = { paneId: at.pane };
  const held = first.agent.at;
  const second = copyOf(at.tab);
  second.agent.retryAt = world.now + 240000;
  second.view.keyboard = { paneId: at.pane };
  await world.advance(10000);
  assert.equal(first.agent.at, held, 'never let go of');
  assert.equal(world.count('hc run'), 1);
});
