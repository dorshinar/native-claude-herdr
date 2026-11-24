// tools/test.sh node test/thermo23-budget.test.mjs
// 23C7: `Budget.top` (what a block's long lines cost over their charge as lines) told
// the rule of `take` a second time: which sum pays, that the frame's sum is asked, that
// it is charged. Three one-line changes of it lived under every test: the paged block's
// pieces paid from what shows by itself, the frame's sum not asked, the frame's sum not
// charged. It is `take` now (one line of that cost, from the first sum that has all of
// it), and each of the three is held here: through the budget a row is drawn with
// (`rowBudget`), and through a real row with a block the person paged.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf } from './stubs/heavy.mjs';

await import('../mod/main.js');
const { CAPS, rowTexts } = await import('../mod/rowparts.js');
const { rowBudget } = await import('../mod/transcript.js');

const sums = b => [b.own, b.asked, b.all, b.capped];

test("23C7: what a block's pieces cost over its lines is paid whole or not at all, and the frame's sum is asked and charged", () => {
  const b = rowBudget(1000);
  assert.equal(b.top(400), true);
  assert.deepEqual(sums(b), [CAPS.row - 400, CAPS.rowAsked, 600, false]);
  // The frame has not so much left: not paid, nothing charged, and the row was cut
  // short by the frame (its own view draws it whole).
  assert.equal(b.top(700), false);
  assert.deepEqual(sums(b), [CAPS.row - 400, CAPS.rowAsked, 600, true]);
  assert.equal(b.top(600), true);
  assert.deepEqual(sums(b), [CAPS.row - 1000, CAPS.rowAsked, 0, true]);
  // What it paid is in what the row says it cost.
  assert.equal(b.cost, 1000);
});

test('23C7: the sum that pays them: what shows by itself; inside a call unfolded by hand, then what was asked; of a paged block, what was asked first', () => {
  // By itself: never from what the person asked for.
  let b = rowBudget();
  b.pay(CAPS.row - 100);
  assert.equal(b.top(300), false);
  assert.deepEqual(sums(b), [100, CAPS.rowAsked, Infinity, false]);
  // Inside a call the person unfolded: what shows by itself while it has it, then the other.
  b.hand = true;
  assert.equal(b.top(80), true);
  assert.deepEqual(sums(b), [20, CAPS.rowAsked, Infinity, false]);
  assert.equal(b.top(300), true);
  assert.deepEqual(sums(b), [20, CAPS.rowAsked - 300, Infinity, false]);
  // A block the person paged: from what was asked, and from the other once that has
  // not all of it.
  b = rowBudget();
  assert.equal(b.top(300, true), true);
  assert.deepEqual(sums(b), [CAPS.row, CAPS.rowAsked - 300, Infinity, false]);
  assert.equal(b.lines(1, CAPS.rowAsked - 400, { asked: true }), 1);
  assert.equal(b.top(300, true), true);
  assert.deepEqual(sums(b), [CAPS.row - 300, 100, Infinity, false]);
  // Never past them, and from one sum: two that have it only together pay nothing.
  // (It took 200 of one and 100 of the other: the one place a charge was split.)
  b = rowBudget();
  b.pay(CAPS.row - 200);
  assert.equal(b.lines(1, CAPS.rowAsked - 200, { asked: true }), 1);
  assert.equal(b.top(300, true), false);
  assert.deepEqual(sums(b), [200, 200, Infinity, false]);
});

// An answer of four fenced blocks: three of short lines that take what the row draws
// unasked, then one of 140 lines with eleven pieces each (38 calls, three over a
// line's charge).
const short = (n, tag) =>
  Array.from({ length: n }, (_, i) => `let ${tag}${i} = ${i};`).join('\n');
const long = Array.from(
  { length: 140 },
  (_, i) => `x${i} = call(a, "b", c[0], d.e, 1, "f");`
).join('\n');
const fence = text => `\`\`\`js\n${text}\n\`\`\`\n`;
const ANSWER = {
  id: 'mm',
  kind: 'text',
  rev: 1,
  text: `Here:\n\n${fence(short(45, 'a'))}\nthen\n\n${fence(short(45, 'b'))}\nthen\n\n${fence(short(45, 'c'))}\nlast\n\n${fence(long)}`,
};

// The row drawn by its own view with its last block paged `pages` times: the lines of
// that block drawn whole (plain), its coloured pieces, and what the row says it cost.
function paged(pages) {
  const d = drive([...conversation(3), ANSWER]);
  const blocks = rowTexts(ANSWER, {
    key: d.v.key,
    cwd: d.v.cwd,
    home: d.v.home,
  }).texts.filter(text => text.more);
  assert.equal(blocks.length, 4);
  if (pages) d.v.open.set(blocks[3].more.id, pages);
  d.draw();
  d.run(500);
  const calls = callsOf(d, ANSWER);
  const said = [];
  calls.forEach(([name, args], i) => {
    if (name === 'child' && typeof args[0] === 'string')
      said.push([args[0], calls[i + 1]?.[0] === 'text_color']);
  });
  const from = said.findIndex(([text]) => /^x0\b/.test(text));
  return {
    plain: said.filter(([text]) => /^x\d+ = call\(.*;$/.test(text)).length,
    coloured: said.slice(from).filter(([, coloured]) => coloured).length,
    cost: d.v.rows.views.get(ANSWER).cost,
  };
}

test('23C7: a block the person paged, in a row whose other blocks took what it draws unasked: its lines keep their colours, paid from what was asked', () => {
  // Folded, the row pays eight of its lines, plain: nothing is left for their pieces.
  const folded = paged(0);
  assert.deepEqual(folded, { plain: 8, coloured: 0, cost: CAPS.row });
  // Paged: its forty lines whatever is left, a hundred from what was asked, and the
  // three calls a line that their pieces cost over that. (Paid from what shows by
  // itself, which has nothing: 140 plain lines.)
  const open = paged(1);
  assert.equal(open.plain, 0);
  assert.equal(open.coloured, 140 * 5);
  const lines = CAPS.frame * 4 + (3 * 40 + 140) * CAPS.codeLine;
  assert.equal(open.cost, lines + 140 * 3, `the lines alone: ${lines}`);
});
