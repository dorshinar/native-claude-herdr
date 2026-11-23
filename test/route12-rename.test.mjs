// tools/test.sh node test/route12-rename.test.mjs
// 7C11: the sheet of /rename is a field to type the name in. Opened, the field has the
// keyboard. Handed the keyboard by the app later (the terminal beside the pane ended, its
// tab is shown again: `keyboardCame`), the sheet got it on itself, as every sheet does
// (sheet.js `focusSheet`): the name typed then went nowhere until a click in the field.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, holdClock, realPane, released } from './stubs/pane.mjs';

await import('../mod/main.js');
const { FRESH_MS } = await import('../mod/asks.js');
const { openSheet } = await import('../mod/sheet.js');
const { openRename } = await import('../mod/screens.js');

holdClock();

const MINE = 'pane-mine';
const says = pane => {
  globalThis.__focused = { space: 'sp', tab: 'tab-1', pane, terminal: pane ? null : 't5' };
};
// The pane knows its own name, and the keyboard is in the terminal beside it.
function beside(v, cx) {
  v.keyboard.paneId = MINE;
  globalThis.__panes = [{ pane: MINE, mod: 'my-claude', tab: 'tab-1' }];
  says(null);
  elsewhere();
  // (The clock looks: the app names another. And the pane is past its first two
  // seconds, in which it looks at every moment whether it is the pane the app names,
  // main.js `start`: this file is about the look of the pane's clock.)
  cx.elapse(2000);
}
// The terminal ends: the app names the pane, the pane's clock sees it, and the keyboard
// is taken to where it belongs a moment later.
function handed(cx) {
  says(MINE);
  cx.elapse(1000);
  cx.elapse(60);
}
test.afterEach(() => {
  globalThis.__focused = undefined;
  globalThis.__panes = undefined;
});

test('/rename handed the keyboard by the app has it in its field: the name can be typed', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  openRename(v, cx);
  cx.elapse(40);
  const field = v.sheet.kept.input;
  assert.equal(field.focused, true, 'opened: the field');
  beside(v, cx);
  assert.equal(field.focused, false, 'the keyboard is in a terminal');
  handed(cx);
  assert.equal(field.focused, true, 'handed back: the field again');
  assert.equal(v.keyboard.where(), 'field');
  // The sheet's first moment began again with it: an Enter on its way names nothing.
  field.say('submit', {});
  await cx.settle();
  assert.deepEqual([v.sheet?.what, far.sent()], ['rename', []]);
  cx.elapse(FRESH_MS);
  field.set_value('the table');
  released(v, 'enter');
  field.say('submit', {});
  await cx.settle();
  assert.deepEqual([v.sheet, far.sent()], [null, ['user /rename the table']]);
  v.session.close();
});

test('a sheet without a field of its own is handed the keyboard on itself, as before', async () => {
  farSide();
  const { v, cx } = await realPane();
  openSheet(v, 'help', {}, cx);
  beside(v, cx);
  handed(cx);
  assert.equal(v.keyboard.where(), 'sheet');
  v.session.close();
});
