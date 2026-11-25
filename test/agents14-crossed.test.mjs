// tools/test.sh node test/agents14-crossed.test.mjs
// 8A1: two panes of one conversation (one slot). A copy that looks before it knows where
// it is takes the first of them that no other copy holds: the panes were taken in the
// order the copies looked, and stayed so for good, each stand-in told by the other
// pane's copy. With one of the panes closed, the copy that lived fed the closed pane's
// stand-in (the only block left in that tab) and its own pane's said "idle" through a
// turn. The rule: each pane's stand-in says what its own pane does, and no stand-in is
// left in a tab whose pane is gone. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, pane, shown, standIn, standIns } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const SLOT = 'both';
// A copy of the mod for a pane opened with that slot; `tab`: the tab it knows, or null.
function copyOf(tab = null) {
  world.paneProps = { slot: SLOT };
  const view = world.view({ tab, slot: SLOT });
  world.paneProps = {};
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
// The pane closes, with the copy that is really in it.
function closes(pane, copy) {
  world.closePane(pane.pane);
  world.agents.splice(world.agents.indexOf(copy.agent), 1);
  return copy.agent.close(copy.cx);
}
const lastWord = pane =>
  standIn(pane)
    ?.heard.findLast(line => line.startsWith('s '))
    ?.match(/state=(\w+)/)?.[1] ?? null;
const terminalsIn = tab =>
  world.children(tab).filter(block => block.content.terminal);

// Two panes of the slot in two tabs; both copies look before they know their tab, the
// second pane's copy first: each holds the other's pane.
async function crossed() {
  const a = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const b = world.open(null, 4, { blocks: [native(4, { slot: SLOT })] });
  const inB = copyOf();
  await world.advance(3000);
  const inA = copyOf();
  await world.advance(8000);
  assert.equal(
    inB.agent.paneId,
    a.pane,
    'the first to look took the first pane'
  );
  assert.equal(inA.agent.paneId, b.pane);
  return { a, b, inA, inB };
}

test("8A1: two copies that took each other's pane before they knew their tabs take their own once they know them", async () => {
  const { a, b, inA, inB } = await crossed();
  // Each is drawn, and learns its tab (main.js `learnTab`).
  inB.view.tabIs(b.tab);
  inA.view.tabIs(a.tab);
  await world.advance(30000);
  assert.equal(
    inA.agent.paneId,
    a.pane,
    'the copy drawn in tab 1 holds its pane'
  );
  assert.equal(
    inB.agent.paneId,
    b.pane,
    'the copy drawn in tab 4 holds its pane'
  );
  // Nothing was ended or started for it: each took the stand-in that was there.
  assert.equal(world.count('hc run'), 2);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(standIns(a).length, 1);
  assert.equal(standIns(b).length, 1);
  assert.equal(inA.agent.address, standIn(a).address);
  assert.equal(inB.agent.address, standIn(b).address);
  assert.equal(inA.agent.speaks, true);
  assert.equal(inB.agent.speaks, true);
  // Each stand-in says what its own pane's copy says.
  inA.view.status = 'working';
  await world.advance(3000);
  assert.equal(lastWord(a), 'working');
  assert.equal(lastWord(b), 'idle');
  inA.view.status = 'idle';
  inB.view.status = 'blocked';
  await world.advance(3000);
  assert.equal(lastWord(a), 'idle');
  assert.equal(lastWord(b), 'blocked');
});

test('8A1: only one of the two learns its tab: it takes its pane, and the other takes the one that is left', async () => {
  const { a, b, inA, inB } = await crossed();
  inA.view.tabIs(a.tab);
  await world.advance(30000);
  assert.equal(inA.agent.paneId, a.pane);
  assert.equal(inB.agent.paneId, b.pane);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(inA.agent.address, standIn(a).address);
  assert.equal(inB.agent.address, standIn(b).address);
});

test('8A1: the copy that holds the other pane is at work for it when its own tab is learned: it lets go when that is done', async () => {
  const { a, b, inA, inB } = await crossed();
  // Both are busy while their panes learn their tabs (a job for another pane's sake).
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  for (const copy of [inA, inB]) copy.agent.aside(() => gate);
  inA.view.tabIs(a.tab);
  inB.view.tabIs(b.tab);
  await world.advance(3000);
  assert.equal(inA.agent.paneId, b.pane, 'not in the middle of that');
  release();
  await world.advance(30000);
  assert.equal(inA.agent.paneId, a.pane);
  assert.equal(inB.agent.paneId, b.pane);
  assert.equal(world.count('hc kill'), 0);
  inA.view.status = 'working';
  await world.advance(3000);
  assert.equal(lastWord(a), 'working');
  assert.equal(lastWord(b), 'idle');
});

test('8A1: one of two crossed panes is closed: no stand-in stays behind in its tab, and the pane that lives is told by its own copy', async () => {
  const { a, b, inA, inB } = await crossed();
  // The person closes the second pane: the copy that is really in it (and holds the
  // first pane) closes.
  const gone = closes(b, inB);
  await world.advance(1000, 10);
  await gone;
  await world.advance(60000);
  assert.equal(standIns(b).length, 0, 'nothing stands for the closed pane');
  assert.deepEqual(
    terminalsIn(b.tab),
    [],
    'and no block of a stand-in is left in its tab'
  );
  assert.equal(
    inA.agent.paneId,
    a.pane,
    'the copy that lives holds the pane that lives'
  );
  assert.equal(standIns(a).length, 1);
  assert.equal(inA.agent.address, standIn(a).address);
  assert.equal(inA.agent.speaks, true);
  // A turn begins and ends in the pane that lives: its own stand-in says so.
  const before = world.count('feed');
  inA.view.status = 'working';
  await world.advance(3000);
  assert.equal(lastWord(a), 'working');
  inA.view.status = 'idle';
  await world.advance(3000);
  assert.equal(lastWord(a), 'idle');
  const fed = world.log.filter(e => e.what === 'feed').slice(before);
  assert.ok(fed.length >= 2 && fed.every(e => e.pane === a.pane));
});

test('8A1: the first of two crossed panes is closed: the same', async () => {
  const { a, b, inA, inB } = await crossed();
  const gone = closes(a, inA);
  await world.advance(1000, 10);
  await gone;
  await world.advance(60000);
  assert.equal(standIns(a).length, 0);
  assert.deepEqual(terminalsIn(a.tab), []);
  assert.equal(inB.agent.paneId, b.pane);
  assert.equal(inB.agent.address, standIn(b).address);
  inB.view.status = 'working';
  await world.advance(3000);
  assert.equal(lastWord(b), 'working');
});

test('8A1: a pane the app does not list for a moment, and that is still in its layout document, keeps its stand-in', async () => {
  const a = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const mine = copyOf(a.tab);
  await world.advance(10000);
  const address = standIn(a).address;
  assert.equal(mine.agent.speaks, true);
  // The app's list is without the pane (its model, not the document), for a minute.
  const model = world.machine(null).model;
  const root = model.spaces[0].tabs[0].root;
  const block = root.children.find(c => c.content.mod);
  root.children = root.children.filter(c => c !== block);
  assert.ok(!world.panes().some(p => p.pane === a.pane));
  await world.advance(60000);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(standIn(a).address, address);
  assert.equal(mine.agent.address, address);
  root.children.unshift(block);
  await world.advance(30000);
  assert.equal(mine.agent.paneId, a.pane);
  assert.equal(world.count('hc run'), 1);
});

test('8A1: a copy whose pane is gone from the list and from the document, with no other pane to take, ends what stood for it', async () => {
  const a = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const mine = copyOf(a.tab);
  await world.advance(10000);
  assert.equal(standIns(a).length, 1);
  // Its pane goes and the copy is not told (it is not closed).
  world.closePane(a.pane);
  await world.advance(60000);
  assert.equal(standIns(a).length, 0);
  assert.equal(mine.agent.paneId, null);
  assert.equal(mine.agent.speaks, false);
  assert.equal(
    world.count('hc run'),
    1,
    'and nothing is started for a pane that is not there'
  );
});

// Two panes of the slot side by side in one tab: nothing in the layout tells them apart.
// A press in a pane tells it its own name (keyboard.js `pressed`).
async function sideBySide() {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const left = { tab: at.tab, pane: at.pane };
  const right = { tab: at.tab, pane: world.panes()[1].pane };
  // The copy of the right pane looks first, and takes the left one.
  const inRight = copyOf(at.tab);
  await world.advance(3000);
  const inLeft = copyOf(at.tab);
  await world.advance(8000);
  assert.equal(inRight.agent.paneId, left.pane);
  assert.equal(inLeft.agent.paneId, right.pane);
  return { left, right, inLeft, inRight };
}

test('8A1: two panes of one conversation in one tab, crossed: a press in one tells it which it is, and each takes its own', async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  inLeft.view.keyboard = { paneId: left.pane };
  await world.advance(30000);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(world.count('hc run'), 2);
  assert.equal(inLeft.agent.address, standIn(left).address);
  assert.equal(inRight.agent.address, standIn(right).address);
  // And it stays so when the other is pressed too.
  inRight.view.keyboard = { paneId: right.pane };
  await world.advance(30000);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(world.count('hc kill'), 0);
});

test('8A1: a pane that knows its name is not taken from its copy by one that goes by the tab alone', async () => {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const right = world.panes()[1].pane;
  // The left pane's copy has its pane, and a press tells it so before it has learned
  // its tab.
  const inLeft = copyOf();
  await world.advance(8000);
  assert.equal(inLeft.agent.paneId, at.pane);
  inLeft.view.keyboard = { paneId: at.pane };
  const held = inLeft.agent.at;
  const inRight = copyOf(at.tab);
  await world.advance(30000);
  assert.equal(inRight.agent.paneId, right);
  assert.equal(inLeft.agent.at, held, 'never let go of');
  assert.equal(world.count('hc kill'), 0);
});

test('8A1: two copies of one pane that both know its name (a second window) share it, as before', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const one = copyOf(at.tab);
  const two = copyOf(at.tab);
  for (const copy of [one, two]) copy.view.keyboard = { paneId: at.pane };
  await world.advance(10000);
  const held = [one.agent.at, two.agent.at];
  assert.deepEqual(
    held.map(h => h?.pane),
    [at.pane, at.pane]
  );
  await world.advance(60000);
  assert.equal(one.agent.at, held[0], 'neither takes it from the other');
  assert.equal(two.agent.at, held[1]);
  assert.equal(standIns(at).length, 1);
});

test('8A1: a pane known by its tab does not go by a name that is a pane of another tab', async () => {
  const mine = pane(null, 1);
  const other = world.open(null, 2);
  mine.view.keyboard = { paneId: other.pane };
  await world.advance(30000);
  assert.equal(mine.agent.paneId, mine.pane);
  assert.equal(standIns(mine).length, 1);
  assert.equal(standIns(other).length, 0);
});

test('8A1: a name a press gave that is no pane of this conversation in any layout is not gone by: the copy keeps a pane', async () => {
  const { right, inLeft } = await sideBySide();
  const gets = world.count('doc.get');
  inLeft.view.keyboard = { paneId: 'pffffffffffffffffffffffffffffffff' };
  await world.advance(120000);
  assert.equal(inLeft.agent.paneId, right.pane);
  assert.equal(inLeft.agent.speaks, true);
  assert.equal(world.count('hc kill'), 0);
  // Looked for once, not at every tick of the clock.
  // (Two of them the looks into the first order of the tab it is in now: agent.js `astray`.)
  assert.ok(
    world.count('doc.get') - gets <= 5,
    `${world.count('doc.get') - gets} reads`
  );
});

test("8A1: nor is a name that is another conversation's pane", async () => {
  const { right, inLeft } = await sideBySide();
  const other = world.open(null, 7, { blocks: [native(7, { slot: 'another' })] });
  inLeft.view.keyboard = { paneId: other.pane };
  await world.advance(60000);
  assert.equal(inLeft.agent.paneId, right.pane);
  assert.equal(world.count('hc kill'), 0);
});

test('8A1: the keyboard is handed on by the copy of the pane the stand-in stands for, not taken into the other pane', async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  // The left pane's stand-in gets the keyboard (a jump to the agent). The copy that
  // holds the left pane is the right pane's, and a press has just told it so.
  inRight.view.keyboard = { paneId: right.pane };
  const standsIn = shown(left);
  world.focus = { pane: standsIn.pane, terminal: standsIn.terminal };
  const frames = () => {
    for (const copy of [inLeft, inRight]) copy.agent.keys.frame(copy.cx);
  };
  frames();
  await world.advance(200, 10);
  assert.equal(inRight.view.took, 0, 'not into the right pane');
  assert.ok(!world.ran.some(([name]) => name === 'pane.focus'));
  // Each has its own pane a moment later, and the left pane's copy hands it on.
  for (let second = 0; second < 5; second += 1) {
    await world.advance(1000);
    frames();
    await world.advance(200, 10);
  }
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.deepEqual(world.ran.at(-1), ['pane.focus', { pane: left.pane }]);
  assert.ok(inLeft.view.took > 0, 'into the left pane');
  assert.equal(inRight.view.took, 0);
});
