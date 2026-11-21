// tools/test.sh node test/agents16-keys.test.mjs
// 9A1: the keyboard between two panes of one conversation that took each other's pane,
// after a press told one of them its name (8A1). Herdr gives the keyboard to a stand-in;
// the copy of the pane it stands for hands it on. That held only where the copy that
// knew better could look at once:
// (a) a copy that may do nothing of its own yet (a failure put its next try off, its log
//     is being read) still held the other's pane, so nobody handed the keyboard on;
// (b) a copy that has just let go has no stand-in, and went by the conversation's name:
//     it took the other pane's stand-in for its own, and the keyboard into its own box.
// On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { native, shown, standIn } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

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
// Two panes of the slot side by side in one tab; the right pane's copy looks first and
// takes the left one.
async function sideBySide() {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const left = { tab: at.tab, pane: at.pane };
  const right = { tab: at.tab, pane: world.panes()[1].pane };
  const inRight = copyOf(at.tab);
  await world.advance(3000);
  const inLeft = copyOf(at.tab);
  await world.advance(8000);
  assert.equal(inRight.agent.paneId, left.pane);
  assert.equal(inLeft.agent.paneId, right.pane);
  return { left, right, inLeft, inRight };
}
const focuses = () => world.ran.filter(([name]) => name === 'pane.focus');
// The keyboard is on that pane's stand-in (a jump to the agent).
function jumpTo(pane) {
  const standsIn = shown(pane);
  world.focus = { pane: standsIn.pane, terminal: standsIn.terminal };
}
// Every second: the clock (world.advance), then a frame of each pane.
async function seconds(n, copies) {
  for (let second = 0; second < n; second += 1) {
    await world.advance(1000);
    for (const copy of copies) copy.agent.keys.frame(copy.cx);
    await world.advance(200, 10);
  }
}

test('9A1 (a): a copy that knows it holds the wrong pane and may not look yet (a failure put its next try off) lets go all the same: the keyboard is handed on', async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  inRight.view.keyboard = { paneId: right.pane };
  // As after failures: nothing of its own before this.
  inRight.agent.retryAt = world.now + 240000;
  jumpTo(left);
  await seconds(10, [inLeft, inRight]);
  assert.equal(inRight.agent.paneId, null, 'it holds the left pane no more');
  assert.equal(inLeft.agent.paneId, left.pane, 'whose own copy has it');
  assert.equal(inLeft.agent.address, standIn(left).address);
  assert.deepEqual(focuses().at(-1), ['pane.focus', { pane: left.pane }]);
  assert.ok(inLeft.view.took > 0, 'into the left pane');
  assert.equal(inRight.view.took, 0, 'not into the right pane');
  assert.ok(
    focuses().every(([, to]) => to.pane === left.pane),
    'and to no other pane on the way'
  );
  assert.equal(world.count('hc kill'), 0);
  // When it may look again it takes its own, by its name.
  await world.advance(300000);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(inRight.agent.address, standIn(right).address);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(world.count('hc run'), 2);
});

test('9A1 (a): the other way round (the pressed pane is the first of the tab): the pane a press named is left for its own copy, and each stand-in has someone to hand its keyboard on', async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  inLeft.view.keyboard = { paneId: left.pane };
  inLeft.agent.retryAt = world.now + 240000;
  jumpTo(right);
  await seconds(10, [inLeft, inRight]);
  assert.equal(inLeft.agent.paneId, null);
  assert.equal(
    inRight.agent.paneId,
    right.pane,
    'not the first pane again: that one knows its name'
  );
  assert.deepEqual(focuses().at(-1), ['pane.focus', { pane: right.pane }]);
  assert.ok(inRight.view.took > 0, 'into the right pane');
  assert.equal(inLeft.view.took, 0);
  assert.ok(focuses().every(([, to]) => to.pane === right.pane));
  // The pressed pane's own stand-in: handed on by its own copy, which has not found it
  // yet and knows it by the pane's name.
  const before = inRight.view.took;
  jumpTo(left);
  await seconds(3, [inLeft, inRight]);
  assert.deepEqual(focuses().at(-1), ['pane.focus', { pane: left.pane }]);
  assert.ok(inLeft.view.took > 0, 'into the left pane');
  assert.equal(inRight.view.took, before);
  await world.advance(300000);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.equal(inLeft.agent.address, standIn(left).address);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(world.count('hc run'), 2);
});

test('9A1 (a): nor does it hold on to the wrong pane while its log is being read', async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  inRight.view.keyboard = { paneId: right.pane };
  // The log is read anew, in pieces (states.js `readToEnd`).
  inRight.view.session.behind = true;
  jumpTo(left);
  await seconds(10, [inLeft, inRight]);
  assert.equal(inRight.agent.paneId, null);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.deepEqual(focuses().at(-1), ['pane.focus', { pane: left.pane }]);
  assert.ok(inLeft.view.took > 0);
  assert.equal(inRight.view.took, 0);
  inRight.view.session.behind = false;
  await world.advance(30000);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(inRight.agent.address, standIn(right).address);
  assert.equal(world.count('hc kill'), 0);
});

test('9A1 (a): the copy that holds the pane a press named is not let go of while it is at work for it', async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  inLeft.agent.aside(() => gate);
  const held = inLeft.agent.at;
  inRight.view.keyboard = { paneId: right.pane };
  inRight.agent.retryAt = world.now + 240000;
  await world.advance(5000);
  assert.equal(inLeft.agent.at, held, 'not in the middle of that');
  release();
  await world.advance(5000);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.equal(world.count('hc kill'), 0);
});

test('9A1 (a): two copies that both know one pane by its name (a second window) are not let go of by a third', async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  // The right pane has a second copy that knows it by a press, as the one that holds
  // it does.
  inLeft.view.keyboard = { paneId: right.pane };
  const held = inLeft.agent.at;
  assert.equal(inLeft.agent.paneId, right.pane);
  inRight.view.keyboard = { paneId: right.pane };
  await world.advance(30000);
  assert.equal(inLeft.agent.at, held, 'never let go of');
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(world.count('hc kill'), 0);
  void left;
});

test("9A1 (b): the second in which the copy lets go: it does not take the other pane's stand-in for its own", async () => {
  const { left, right, inLeft, inRight } = await sideBySide();
  inRight.view.keyboard = { paneId: right.pane };
  jumpTo(left);
  // The layout is on its way for a while: what was let go of is not found again yet.
  const release = world.hold('doc.get');
  // main.js `everySecond`: the agent's clock, then the keyboard's frame.
  world.now += 1000;
  for (const copy of [inRight, inLeft]) {
    copy.agent.tick(true);
    copy.agent.keys.frame(copy.cx);
  }
  await world.drain();
  assert.equal(inRight.agent.address, null, 'let go of');
  await world.advance(400, 10);
  assert.equal(inRight.view.took, 0, 'not into the right pane');
  release();
  await seconds(5, [inLeft, inRight]);
  assert.equal(inRight.agent.paneId, right.pane);
  assert.equal(inLeft.agent.paneId, left.pane);
  assert.deepEqual(focuses().at(-1), ['pane.focus', { pane: left.pane }]);
  assert.ok(inLeft.view.took > 0, 'into the left pane');
  assert.equal(inRight.view.took, 0);
});

test('9A1 (b): in that second the copy that knows no name leaves alone what stands for the pane the other knows for its own', async () => {
  const { left, inLeft, inRight } = await sideBySide();
  inLeft.view.keyboard = { paneId: left.pane };
  jumpTo(left);
  const release = world.hold('doc.get');
  world.now += 1000;
  // The clock of the pane that was pressed, then a frame of the other, which comes
  // first to the keyboard.
  inLeft.agent.tick(true);
  assert.equal(inLeft.agent.address, null, 'let go of');
  assert.equal(inRight.agent.address, null, 'and so has the other');
  for (const copy of [inRight, inLeft]) copy.agent.keys.frame(copy.cx);
  await world.advance(400, 10);
  assert.equal(inRight.view.took, 0, 'not into the right pane');
  assert.ok(inLeft.view.took > 0, 'into the left pane, by its own copy');
  assert.ok(focuses().every(([, to]) => to.pane === left.pane));
  release();
  await world.advance(5000);
  assert.equal(inLeft.agent.paneId, left.pane);
});

test('9A1 (b): a copy that knows its name and has not found its stand-in yet still hands the keyboard on from its own', async () => {
  const at = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const first = copyOf(at.tab);
  await world.advance(8000);
  const address = standIn(at).address;
  assert.equal(first.agent.address, address);
  // The mod is loaded anew: a new copy, which a press has told its name, and which has
  // not looked yet.
  world.agents.splice(world.agents.indexOf(first.agent), 1);
  forgetAll();
  const anew = copyOf(at.tab);
  anew.view.keyboard = { paneId: at.pane };
  jumpTo(at);
  anew.agent.keys.frame(anew.cx);
  await world.advance(200, 10);
  assert.deepEqual(focuses().at(-1), ['pane.focus', { pane: at.pane }]);
  assert.ok(anew.view.took > 0);
});
