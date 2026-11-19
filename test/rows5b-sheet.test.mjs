// tools/test.sh node
// What "Background work" draws of an agent is held to the sheet's own budget
// (mod/transcript.js `Budget`, the policy `SHEET`): less than a row has, and stricter.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { edit, pieces, read, watching, words } from './stubs/heavy.mjs';

const { CAPS } = await import('../mod/rowparts.js');
const { sheetView } = await import('../mod/sheet.js');

// The calls of the kit for one drawing of the sheet.
function sheetCalls(d) {
  const kit = globalThis.__kit;
  const from = kit.calls.length;
  sheetView(d.v, d.v.t);
  return kit.calls.splice(from);
}
// How many lines of the step `name` are drawn.
const linesOf = (calls, name) => {
  const drawn = pieces(calls);
  let n = 0;
  while (drawn.includes(`"text ${name}-${n}"`)) n += 1;
  return n;
};
const edits = n => Array.from({ length: n }, (_, i) => edit(`e${i}`, { parent: 'ag' }));

test("the sheet's two sums: so many lines show by themselves, so many more of a block the person paged", () => {
  // Five edits and, newest, a file of 400 lines that was read.
  const { d } = watching(drive, conversation, [...edits(5), read('r', { parent: 'ag' })]);
  let calls = sheetCalls(d);
  // By itself: the newest edit's 28 lines, and of the one before what is left of the sum.
  assert.equal(linesOf(calls, 'e4'), CAPS.diff);
  const left = CAPS.sheet - CAPS.diff * CAPS.diffLine;
  assert.equal(linesOf(calls, 'e3'), Math.floor(left / CAPS.diffLine));
  assert.equal(Math.floor(left / CAPS.diffLine), 2);
  assert.equal(linesOf(calls, 'e2'), 0);
  // The file is unfolded by hand and paged: what is left of the first sum is nothing
  // (the file is drawn first, newest), so its lines that show folded take that, and the
  // page comes from the second sum, as far as it goes. Not one line more: the sheet is
  // drawn with every frame, and the rest is in the conversation.
  const file = `${d.v.key}-tool-tool:r`;
  d.clickOn(file);
  d.clickOn(`${file}:all:more`);
  calls = sheetCalls(d);
  const folded = Math.floor(CAPS.sheet / CAPS.numberedLine);
  const asked = Math.floor(CAPS.sheetAsked / CAPS.numberedLine);
  assert.deepEqual([folded, asked], [32, 49]);
  assert.equal(linesOf(calls, 'r'), folded + asked);
  assert.ok(words(calls).includes(`${400 - folded - asked} more lines in the conversation`));
  assert.equal(linesOf(calls, 'e4'), 0, 'the edits have nothing left');
});

test('a find that stands in a block lifts nothing in the sheet', async () => {
  const { d } = watching(drive, conversation, [...edits(5), read('r', { parent: 'ag' })]);
  const before = sheetCalls(d).length;
  // The find goes to line 300 of the file: in the row of the conversation the block is
  // opened that far and shows the page. The sheet, opened again over it, draws what it did.
  d.v.sheet = null;
  await d.command('find:text r-300"');
  d.run(500);
  assert.ok(d.v.find?.now, 'the find stands on the line');
  d.v.openTasks(d.cx, 'agent1');
  d.v.kept.tasks.open = 'agent1';
  d.draw();
  const calls = sheetCalls(d);
  // The file is open at its third page there too (what is unfolded is the pane's): as
  // many of that page's lines show as the sheet's two sums pay, not the whole page.
  const drawn = pieces(calls);
  let lines = 0;
  for (let n = 240; n < 340; n += 1) if (drawn.includes(`"text r-${n}"`)) lines += 1;
  assert.equal(
    lines,
    Math.floor(CAPS.sheet / CAPS.numberedLine) + Math.floor(CAPS.sheetAsked / CAPS.numberedLine)
  );
  assert.ok(calls.length < 8000, `${calls.length} calls with a find standing (${before} without)`);
});
