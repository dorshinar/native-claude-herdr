// tools/test.sh node test/pane11-keyboard.test.mjs
// After the terminal of /terminal ended, the app named the pane as the one with the
// keyboard and gave the keyboard to nothing in it: typed keys went nowhere until a click
// (seen in the sandbox; the same after a tab is shown again). When the app's word comes
// to the pane by itself, with no press in the pane, the pane takes the keyboard to where
// it belongs: the box, or the card that waits over an empty box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, elsewhere, holdClock, realPane } from './stubs/pane.mjs';

holdClock();

const MINE = 'pane-mine';
const says = pane => {
  globalThis.__focused = { space: 'sp', tab: 'tab-1', pane, terminal: pane ? null : 't5' };
};
// A pane that knows its own name, as after the first press in it; the keyboard is in the
// terminal beside it (which the app names).
function beside(v, cx) {
  v.keyboard.paneId = MINE;
  globalThis.__panes = [{ pane: MINE, mod: 'my-claude', tab: 'tab-1' }];
  says(null);
  elsewhere();
  cx.elapse(1000); // (the clock looks: the app names another)
}
test.afterEach(() => {
  globalThis.__focused = undefined;
  globalThis.__panes = undefined;
});

test('6D12 the terminal beside the pane ended and the app names the pane: the keyboard is in the box a moment later', async () => {
  farSide();
  const { v, cx } = await realPane();
  beside(v, cx);
  assert.equal(v.keyboard.where(), null, 'the keyboard is in the terminal');
  // The terminal ends: the app names the pane, and nothing in it has the keyboard.
  says(MINE);
  assert.equal(v.keyboard.place(), null);
  assert.equal(v.keyboard.where(), 'pane', "by the app's word only");
  cx.elapse(1000);
  cx.elapse(200);
  assert.equal(v.composer.input.focused, true, 'the box has it');
  assert.equal(v.keyboard.where(), 'box');
  v.session.close();
});

test('6D12 …seen at the frame the app draws for it, not only at the next second', async () => {
  farSide();
  const { v, cx } = await realPane();
  beside(v, cx);
  says(MINE);
  v.render(cx);
  cx.elapse(200);
  assert.equal(v.composer.input.focused, true);
  v.session.close();
});

test('6D12 with a card waiting over an empty box, the card gets it, and takes no answer in that first moment', async () => {
  const pane = await askingPane();
  const { v, cx, ask } = pane;
  pane.draw();
  cx.elapse(5000);
  beside(v, cx);
  says(MINE);
  cx.elapse(1000);
  cx.elapse(200);
  assert.equal(v.keyboard.where(), 'card');
  assert.equal(v.asks.fresh(ask), true, 'a key on its way was meant for the terminal');
  v.session.close();
});

test("6D12 the keyboard is left where it is while the app's word stays on the pane: something of the app's own has it", async () => {
  // (Its command list over the pane: the box lost the keyboard, the app still names the
  // pane, and gives the keyboard back itself when the list closes.)
  farSide();
  const { v, cx } = await realPane();
  v.keyboard.paneId = MINE;
  globalThis.__panes = [{ pane: MINE, mod: 'my-claude', tab: 'tab-1' }];
  says(MINE);
  v.composer.input.focus();
  cx.elapse(1000);
  elsewhere();
  cx.elapse(3000);
  assert.notEqual(v.composer.input.focused, true, 'not taken back');
  v.session.close();
});

test('6D12 a press in the pane that brought the app\'s word is the press\'s own: a text that was pressed keeps the keyboard', async () => {
  farSide();
  const { v, cx } = await realPane();
  beside(v, cx);
  // The press on a text of the conversation: the app names the pane from then on, and
  // the kit's text has the keyboard for its selection (none of the pane's places).
  v.keyboard.pressed(cx);
  says(MINE);
  v.render(cx);
  cx.elapse(1000);
  cx.elapse(200);
  assert.notEqual(v.composer.input.focused, true);
  assert.equal(v.keyboard.onText(), true);
  v.session.close();
});
