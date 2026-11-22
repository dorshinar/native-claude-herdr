// tools/test.sh node test/agents24-wrong.test.mjs
// 13A1, from the press to the agents: two panes of one conversation, each copy with
// the pane's real Keyboard (keyboard.js `pressed` names the pane) and its real Agent.
// A press in one, and the focus moves to the other within the moment: the pressed pane
// took the other's name. Where the other knew its name, both copies then went by one
// pane for good (10 minutes on this clock, until a press in the misnamed pane): a jump
// to the first pane's agent was handed on by nobody, and what was typed under the
// second's stand-in went into both boxes. Where the other knew none, the two crossed,
// and a press in the other made them share. On the fake core.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { native, shown, standIn } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { Keyboard } = await import('../mod/keyboard.js');

const made = [];
beforeEach(() => {
  forgetAll();
  world.reset();
});
afterEach(() => {
  for (const keyboard of made.splice(0)) keyboard.close();
});

const SLOT = 'both';
const handle = () => ({ is_focused: () => false, focus() {} });
function copyOf(tab) {
  world.paneProps = { slot: SLOT };
  const view = world.view({ tab, slot: SLOT });
  world.paneProps = {};
  const cx = { ...world.cx(), focus_handle: handle };
  view.keyboard = new Keyboard(view, cx);
  made.push(view.keyboard);
  const agent = new Agent(view, cx);
  world.agents.push(agent);
  return { view, agent, cx };
}
// The mouse goes down in a copy's pane, and the app names `pane` a moment later.
async function press(copy, pane) {
  copy.view.keyboard.pressed(copy.cx);
  world.focus = { pane, terminal: null };
  await world.advance(200, 10);
}
const focuses = () =>
  world.ran.filter(([name]) => name === 'pane.focus').map(([, to]) => to.pane);
async function seconds(n, copies) {
  for (let second = 0; second < n; second += 1) {
    await world.advance(1000);
    for (const copy of copies) copy.agent.keys.frame(copy.cx);
    await world.advance(200, 10);
  }
}
// Two panes of the conversation side by side in one tab, each copy on its own pane.
async function sideBySide() {
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: SLOT }), native(2, { slot: SLOT })],
  });
  const A = { tab: at.tab, pane: at.pane };
  const B = { tab: at.tab, pane: ids.pane(2) };
  const inA = copyOf(at.tab);
  const inB = copyOf(at.tab);
  await world.advance(30000);
  assert.deepEqual([inA.agent.paneId, inB.agent.paneId], [A.pane, B.pane]);
  return { A, B, inA, inB };
}
// Each copy holds its own pane and tells its stand-in; a jump to either agent ends in
// that pane's box alone, and what was typed under its stand-in goes there alone.
async function eachItsOwn({ A, B, inA, inB }) {
  assert.deepEqual([inA.agent.paneId, inB.agent.paneId], [A.pane, B.pane]);
  assert.equal(inA.agent.address, standIn(A).address);
  assert.equal(inB.agent.address, standIn(B).address);
  for (const [pane, copy, other] of [
    [A, inA, inB],
    [B, inB, inA],
  ]) {
    const before = [copy.view.took, other.view.took, focuses().length];
    const standsIn = shown(pane);
    world.focus = { pane: standsIn.pane, terminal: standsIn.terminal };
    await seconds(3, [inA, inB]);
    assert.ok(copy.view.took > before[0], 'into its own box');
    assert.equal(other.view.took, before[1], 'not into the other');
    assert.deepEqual(focuses().slice(before[2]), [pane.pane]);
    const typed = `${standsIn.terminal} 1 hello`;
    assert.equal(copy.agent.keys.typed(typed, copy.cx), true);
    assert.equal(other.agent.keys.typed(typed, other.cx), false);
    assert.deepEqual([copy.view.box, other.view.box], ['hello', '']);
    copy.view.box = '';
  }
  inA.view.status = 'working';
  await world.advance(5000);
  const says = pane =>
    standIn(pane).heard.findLast(l => l.startsWith('s state='));
  assert.match(says(A), /state=working/);
  assert.match(says(B), /state=idle/);
  assert.equal(world.count('hc run'), 2);
  assert.equal(world.count('hc kill'), 0);
}

test('13A1: the other pane knows its name, and a press in this one is named that pane: ten minutes later each copy still holds its own, and each agent’s keyboard goes to its own box', async () => {
  const both = await sideBySide();
  const { B, inA, inB } = both;
  await press(inB, B.pane);
  assert.equal(inB.agent.own, B.pane);
  await world.advance(5000);
  // The press in the first pane; the focus is on the second a moment later.
  await press(inA, B.pane);
  assert.equal(inA.agent.own, null, 'not named the other pane');
  await world.advance(600000);
  await eachItsOwn(both);
});

test('13A1: the other pane knows no name: the two cross on the wrong name (nothing says it is wrong), and two presses in the other pane put each on its own', async () => {
  const both = await sideBySide();
  const { A, B, inA, inB } = both;
  await press(inA, B.pane);
  await world.advance(60000);
  assert.deepEqual([inA.agent.paneId, inB.agent.paneId], [B.pane, A.pane]);
  // The first takes the wrong name away, the second names the pane.
  await press(inB, B.pane);
  assert.deepEqual([inA.agent.own, inB.agent.own], [null, null]);
  await press(inB, B.pane);
  assert.deepEqual([inA.agent.own, inB.agent.own], [null, B.pane]);
  await world.advance(30000);
  await eachItsOwn(both);
});

test('13A1: …and one press in the misnamed pane does, as before', async () => {
  const both = await sideBySide();
  const { A, B, inA } = both;
  await press(inA, B.pane);
  await world.advance(60000);
  assert.equal(inA.agent.paneId, B.pane);
  await press(inA, A.pane);
  await world.advance(30000);
  await eachItsOwn(both);
});
