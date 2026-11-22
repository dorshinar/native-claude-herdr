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

async function doubleClick(to) {
  const t = await talked();
  const { v, cx } = t;
  const at = { x: 100, y: 200 };
  cx.clipboard = 'The second one.';
  copier(t, () => {});
  v.keyboard.pane.focus();
  press(t, 'msg_1:0', at);
  release(t, 'msg_1:0', at);
  press(t, 'msg_1:0', at, { count: 2 });
  release(t, to.row, to.at, { count: 2 });
  await cx.settle();
  cx.elapse(1000);
  return t;
}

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

test('…and let go outside every row: the word is still in the row of the press', async () => {
  const dragged = await doubleClick({ row: null, at: { x: 260, y: 420 } });
  assert.deepEqual(chipWords(dragged), ['Quote']);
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
