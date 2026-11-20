// tools/test.sh node test/pane11-quote.test.mjs
// A press on a message's text whose release the pane never hears (the drag ended over
// another pane, or outside the window) left the press standing: the next click in the
// header or the box was taken for the drag's end. The copy key was pressed or the hint
// came up for it, and with an older selection still in the clipboard the "ok" typed next
// became a quote. A press that is not the one the pane holds lets go of that one.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();

const { HINT, chipWords, copier, heard, press, release, talked, typeOnPane } =
  await import('./quote7-pane.mjs');

const ON_TEXT = { x: 100, y: 200 };
const IN_HEAD = { x: 400, y: 10 };

// What the kit tells first of any press, wherever it lands and whatever stops it on its
// way up: the elements that asked to hear a press outside themselves (the line under the
// conversation's end is one).
function pressOut(t, at) {
  const e = { button: 'left', click_count: 1, position: at, modifiers: {} };
  for (const handler of heard(t.draw(), `${t.v.key}-end`, 'on_mouse_down_out'))
    handler(e, t.cx);
}

// A press on the answer's text that is never let go where the pane hears it; an older
// selection is still in the clipboard.
async function strayed() {
  const t = await talked();
  t.cx.clipboard = 'The second one.';
  const keys = copier(t, () => {}); // (nothing is selected when the key arrives)
  press(t, 'msg_1:0', ON_TEXT);
  assert.ok(t.v.quote.down, 'the press is held: a selection may begin');
  t.cx.elapse(60000);
  t.v.keyboard.pane.focus();
  return { t, keys };
}

async function nothingCame(t, keys) {
  await t.cx.settle();
  t.cx.elapse(1000);
  assert.equal(keys.length, 0, 'no copy key was pressed');
  assert.equal(
    t.v.quote.chip,
    null,
    'and nothing floats over the conversation'
  );
  assert.equal(chipWords(t), null);
  typeOnPane(t, 'o');
  typeOnPane(t, 'k');
  assert.equal(
    t.v.composer.text(),
    'ok',
    'what is typed next is itself, no quote before it'
  );
}

test("6C3 a press whose release was never heard, then a click in the header: the click is no drag's end", async () => {
  const { t, keys } = await strayed();
  press(t, null, IN_HEAD, { view: false });
  assert.equal(t.v.quote.down, null, 'the press that stood is let go of');
  release(t, null, IN_HEAD, { view: false });
  await nothingCame(t, keys);
});

test('6C3 …nor is a click on something that keeps its press to itself (a button over the rows)', async () => {
  // Its press does not reach the pane's root; the release does.
  const { t, keys } = await strayed();
  pressOut(t, { x: 400, y: 560 });
  assert.equal(t.v.quote.down, null);
  release(t, null, { x: 400, y: 560 }, { view: false });
  await nothingCame(t, keys);
});

test('6C3 a drag that begins after such a press is one: the selection it ends is offered as ever', async () => {
  const { t, keys } = await strayed();
  // A new press on the text, as the kit says it: first to what hears a press outside
  // itself, then to the text, its row, the view and the root.
  const at = { x: 120, y: 220 };
  pressOut(t, at);
  press(t, 'msg_1:0', at);
  assert.deepEqual(
    [t.v.quote.down?.x, t.v.quote.down?.y],
    [120, 220],
    'the new press is the one held'
  );
  release(t, 'msg_1:0', { x: 300, y: 260 });
  await t.cx.settle();
  assert.equal(keys.length, 1, 'the copy key is pressed for it');
});

test('6C3 a selection without copy on select still gets its hint after such a press', async () => {
  const t = await talked();
  press(t, 'msg_1:0', ON_TEXT);
  t.cx.elapse(60000);
  // (The keyboard is not on the pane: the key is not pressed for him.)
  pressOut(t, { x: 120, y: 220 });
  press(t, 'msg_1:0', { x: 120, y: 220 });
  release(t, 'msg_1:0', { x: 300, y: 260 });
  assert.deepEqual(chipWords(t), [HINT]);
});
