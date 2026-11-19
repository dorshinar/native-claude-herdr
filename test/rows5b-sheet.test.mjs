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
  assert.deepEqual([folded, asked], [32, 32]);
  assert.equal(linesOf(calls, 'r'), folded + asked);
  assert.ok(words(calls).includes(`${400 - folded - asked} more lines in the conversation`));
  assert.equal(linesOf(calls, 'e4'), 0, 'the edits have nothing left');
});

test("the sheet's costliest drawing stays under 6,000 calls of the kit: fourteen edits and a file that was read, paged", () => {
  // Every step has its head and, the sum spent, its line for what does not show; the
  // file's lines take both sums. (6,668 calls with a second sum of 2,700; 7,400 before
  // the sums were a budget's.) The sheet is drawn with every frame of the pane, each
  // second while an entry runs.
  const { d } = watching(drive, conversation, [...edits(14), read('r', { parent: 'ag' })]);
  const file = `${d.v.key}-tool-tool:r`;
  d.clickOn(file);
  d.clickOn(`${file}:all:more`);
  const calls = sheetCalls(d);
  assert.ok(calls.length < 6000, `${calls.length} calls`);
  assert.equal(linesOf(calls, 'r'), 64, 'what shows folded, and as much again of the page');
  // Fifteen edits, the newest paged: its diff's own lines, and of the page what the
  // second sum pays.
  const other = watching(drive, conversation, edits(15)).d;
  other.clickOn(`${other.v.key}-tool-tool:e14:all:more`);
  const drawn = sheetCalls(other);
  assert.ok(drawn.length < 6000, `${drawn.length} calls`);
  assert.equal(linesOf(drawn, 'e14'), CAPS.diff + CAPS.sheetAsked / CAPS.diffLine);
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
  assert.ok(calls.length < 6000, `${calls.length} calls with a find standing (${before} without)`);
});

// -- the conversation under the sheet -------------------------------------------------------------

// Rows arrive in the conversation, as from the log.
const more = (d, n, tag) => d.news(conversation(n, { tag }));

// The agent's row in the conversation is unfolded too (what is unfolded is the pane's,
// one for the sheet and the row): a click in the sheet changes the row's shape under it.
function unfolded(d, agent) {
  d.v.open.set(`${d.v.key}-tool-${agent.id}`, true);
  d.heights.set(agent.id, 700);
  d.draw();
  d.run(1500);
}

test('a fold or a paging click in "Background work" leaves the conversation following its end', () => {
  const { d, agent } = watching(drive, conversation, edits(15));
  unfolded(d, agent);
  assert.equal(d.atEnd(), true);
  assert.equal(d.seen.latest, false);
  // A step's diff is paged in the sheet: the agent's row under the sheet grows by as
  // much. The person's hand is on the sheet, not on the conversation.
  d.heights.set(agent.id, 1400);
  d.clickOn(`${d.v.key}-tool-tool:e14:all:more`);
  d.run(1500);
  assert.equal(d.v.pos.following, true, 'still following');
  assert.equal(d.atEnd(), true, 'the end is in view');
  assert.equal(d.seen.latest, false, 'no "Latest" button');
  // A step is folded: the row shrinks. The same.
  d.heights.set(agent.id, 500);
  d.clickOn(`${d.v.key}-tool-tool:e13`);
  d.run(1500);
  assert.equal(d.atEnd(), true);
  // The conversation goes on under the sheet: its end stays in view.
  more(d, 6, 'x');
  d.run(1500);
  assert.equal(d.atEnd(), true);
  assert.equal(d.seen.latest, false);
});

test('everything unfolded (Ctrl+O) while the sheet is open does not stop it either', () => {
  const { d, agent } = watching(drive, conversation, edits(15));
  unfolded(d, agent);
  d.heights.set(agent.id, 2400);
  d.v.toggleDetails(d.cx);
  d.draw();
  d.run(1500);
  assert.equal(d.atEnd(), true);
  assert.equal(d.seen.latest, false);
});

test('with no sheet open a fold in the conversation still leaves the view where the person reads', () => {
  const { d } = watching(drive, conversation, edits(15));
  d.v.sheet = null;
  d.draw();
  d.run(1500);
  assert.equal(d.atEnd(), true);
  // The agent's row is unfolded by a click on its line: it grows by its steps, under the
  // person's hand. The view stays on what it showed; the end is no longer in view.
  d.heights.set('tool:ag', 900);
  d.clickOn(`${d.v.key}-tool-tool:ag`);
  d.run(1500);
  assert.equal(d.atEnd(), false);
  assert.equal(d.seen.latest, true);
});
