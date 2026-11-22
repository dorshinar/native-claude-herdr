// tools/test.sh node test/sel15-word.test.mjs
// A double click held and dragged on (FB4: "selecting text via mouse double-click and
// drag behaves weird"). Seen in the sandbox: the kit selects the word at the second
// press and does not carry the selection on with the drag. The pane took the drag's end
// for the selection's: its button came up where the pointer was let go, over other
// lines, and it took everything from the press to there for what may be quoted.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();

const { chipWords, copier, press, release, talked } = await import('./quote7-pane.mjs');

// `how`: the second press and its release as the kit says them (`count: 3`: a third
// press, `shift`); `more`: a second answer of Claude's stands under the first ("msg_2:0").
async function doubleClick(to, how = { count: 2 }, more = false) {
  const t = await talked();
  const { v, cx } = t;
  const at = { x: 100, y: 200 };
  if (more) {
    t.say('c', {
      type: 'assistant',
      session_id: 'S',
      parent_tool_use_id: null,
      uuid: 'a2',
      message: {
        id: 'msg_2',
        type: 'message',
        role: 'assistant',
        model: 'm',
        content: [{ type: 'text', text: OTHER }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 2 },
      },
    });
    v.changed(cx);
    t.draw();
  }
  cx.clipboard = 'The second one.';
  copier(t, () => {});
  v.keyboard.pane.focus();
  press(t, 'msg_1:0', at);
  release(t, 'msg_1:0', at);
  press(t, 'msg_1:0', at, how);
  release(t, to.row, to.at, how);
  await cx.settle();
  cx.elapse(1000);
  return t;
}
const OTHER = 'Another answer, which no double click in the first one selects.';
// What the pane takes for the text the selection is in (quote.js `Known`).
const source = t => t.v.quote.known.sel?.source();

test('a double click dragged on: what the pane offers comes up at the word, as after a double click let go where it was', async () => {
  const still = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } });
  assert.deepEqual(chipWords(still), ['Quote']);
  const place = still.v.quote.chip.at;
  assert.ok(place);
  for (const at of [
    { x: 400, y: 200 },
    { x: 260, y: 420 },
    { x: 60, y: 40 },
  ]) {
    const dragged = await doubleClick({ row: 'msg_1:0', at });
    assert.deepEqual(chipWords(dragged), ['Quote']);
    assert.deepEqual(dragged.v.quote.chip.at, place, JSON.stringify(at));
  }
});

// (15T10: this test's name said "the word is still in the row of the press" and asked
// only that the button came. Now what the pane takes for the selection's text is asked.)
test('…and let go outside every row: the button comes, and what may be quoted is the text of the row of the press alone', async () => {
  const still = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } }, { count: 2 }, true);
  const own = source(still);
  assert.ok(own.includes('The second one.') && !own.includes(OTHER), own);
  const dragged = await doubleClick({ row: null, at: { x: 260, y: 420 } }, { count: 2 }, true);
  assert.deepEqual(chipWords(dragged), ['Quote']);
  assert.equal(source(dragged), own);
});

// 15T4 (q52): FB4's second half. The whole suite held with the source read from the
// press to the row of the release.
test('15T4: a double click let go on another row: what may be quoted is the text of the row of the press alone', async () => {
  const still = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } }, { count: 2 }, true);
  const own = source(still);
  for (const [row, at] of [
    ['msg_2:0', { x: 260, y: 420 }],
    ['user:u1', { x: 60, y: 40 }],
    ['turn:5', { x: 260, y: 480 }],
  ]) {
    const dragged = await doubleClick({ row, at }, { count: 2 }, true);
    assert.deepEqual(chipWords(dragged), ['Quote'], row);
    assert.equal(source(dragged), own, row);
  }
  // (A plain drag down to that row does take both answers.)
  const t = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } }, { count: 2 }, true);
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_2:0', { x: 260, y: 420 });
  assert.ok(source(t).includes(OTHER) && source(t).includes('The second one.'), source(t));
});

// 15T9 (q57): a third press selects the line, which the kit does not carry on with a
// drag either.
test('15T9: a triple click dragged on is placed and read as the double click: at the press, in its row', async () => {
  const still = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } }, { count: 2 }, true);
  const dragged = await doubleClick({ row: 'msg_2:0', at: { x: 260, y: 420 } }, { count: 3 }, true);
  assert.deepEqual(chipWords(dragged), ['Quote']);
  assert.deepEqual(dragged.v.quote.chip.at, still.v.quote.chip.at);
  assert.equal(source(dragged), source(still));
});

// 15T9 (q54): with Shift the kit extends the selection to the pointer: that is no word.
test('15T9: Shift held at a double click: what the pane offers comes up where the button was let go, as after a drag to there', async () => {
  const word = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } }, { count: 2 }, true);
  const t = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } }, { count: 2 }, true);
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_2:0', { x: 400, y: 420 });
  await t.cx.settle();
  t.cx.elapse(1000);
  const drag = { at: t.v.quote.chip.at, source: source(t) };
  assert.ok(drag.at);
  const shifted = await doubleClick({ row: 'msg_2:0', at: { x: 400, y: 420 } }, { count: 2, shift: true }, true);
  assert.deepEqual(shifted.v.quote.chip.at, drag.at);
  assert.notDeepEqual(shifted.v.quote.chip.at, word.v.quote.chip.at);
  assert.equal(source(shifted), drag.source);
});

test('a plain drag still ends where the button was let go', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'The second one.';
  copier(t, () => {});
  v.keyboard.pane.focus();
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_1:0', { x: 400, y: 200 });
  await cx.settle();
  cx.elapse(1000);
  const far = v.quote.chip.at;
  const still = await doubleClick({ row: 'msg_1:0', at: { x: 100, y: 200 } });
  assert.notDeepEqual(far, still.v.quote.chip.at);
});
