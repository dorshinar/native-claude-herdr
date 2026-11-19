// tools/test.sh node
// A long message of the person (a pasted log) shows its head; opened, it was drawn whole,
// outside every count: three calls of the kit a line, so 5,000 short lines were 15,095
// calls for one drawing, which the kit cut short: the row then said "This row took too
// long to draw." and the line that folds it back was gone with it. It pages now as what a
// command printed does (mod/transcript.js `pagedBlock`): a hundred lines more at each
// click, a thousand at once, and a find reads it by the same pages (rowparts.js).
// Counted as test/rows5b-budget.test.mjs counts: every call of the kit the row's own view
// makes for one drawing.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { CAPS, ids, pagesFor, rowTexts } = await import('../mod/rowparts.js');

const message = n => ({
  id: 'user:big',
  kind: 'user',
  rev: 1,
  uuid: 'big',
  delivery: 'delivered',
  text: Array.from({ length: n }, (_, i) => `pasted line ${i}.`).join('\n'),
});
const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
const wordsOf = calls =>
  calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
// Which of the message's lines a drawing shows, by their numbers.
const linesIn = calls =>
  wordsOf(calls).flatMap(w => {
    const m = /^pasted line (\d+)\.$/.exec(w);
    return m ? [Number(m[1])] : [];
  });
function shown(n) {
  const row = message(n);
  const d = drive([
    ...conversation(6),
    row,
    { id: 'a-last', kind: 'text', rev: 1, text: 'ok' },
  ]);
  d.run(500);
  const name = ids.all(ids.userAll(d.v.key, row));
  return { d, row, name };
}

// What a view has time for is about 12,000 calls; a thousand plain lines are 3,000.
const MOST = 3500;

test('a message of 5,000 lines, opened: a page of it is drawn, not all of it, and the line that folds it back is there', () => {
  const { d, row, name } = shown(5000);
  const folded = callsOf(d, row);
  assert.deepEqual(
    linesIn(folded),
    Array.from({ length: CAPS.userHead }, (_, i) => i),
    'folded: its head'
  );
  assert.ok(
    wordsOf(folded).includes('Show 100 more lines (4,988 not shown)'),
    `the line that opens it: ${wordsOf(folded).filter(w => w.startsWith('Show'))}`
  );
  d.clickOn(`${name}:more`);
  d.run(300);
  const opened = callsOf(d, row);
  // (All 5,000 lines: 15,095 calls.)
  assert.ok(
    opened.length < MOST,
    `${opened.length} calls for the opened message`
  );
  assert.equal(linesIn(opened).length, CAPS.userHead + CAPS.page);
  assert.ok(wordsOf(opened).includes('Show less'), 'it folds back');
  d.clickOn(`${name}:less`);
  d.run(300);
  assert.equal(linesIn(callsOf(d, row)).length, CAPS.userHead);
});

test('…paged to its end: no drawing is more than a thousand lines and a bit, every line is reached, and "Show less" is there all the way', () => {
  const { d, row, name } = shown(5000);
  const seen = new Set();
  let most = 0;
  for (let page = 1; page <= 50; page += 1) {
    d.clickOn(`${name}:more`);
    d.run(300);
    const calls = callsOf(d, row);
    most = Math.max(most, calls.length);
    for (const n of linesIn(calls)) seen.add(n);
    const words = wordsOf(calls);
    assert.ok(
      words.includes('Show less'),
      `page ${page}: the line that folds it back`
    );
    assert.equal(
      words.includes('This row took too long to draw.'),
      false,
      `page ${page}`
    );
  }
  assert.ok(most < MOST, `${most} calls for the costliest drawing`);
  assert.equal(seen.size, 5000, 'every line showed on some page');
  // Paged that far its first lines have folded away, behind a line that brings them back.
  assert.ok(
    wordsOf(callsOf(d, row)).some(w => /^Show 100 lines before/.test(w)),
    'the page before is one click away'
  );
});

test('a message a few lines over the fold opens whole at one click', () => {
  const { d, row, name } = shown(CAPS.userLong + 1);
  const folded = wordsOf(callsOf(d, row));
  assert.ok(
    folded.includes('Show 5 more lines'),
    `${folded.filter(w => w.startsWith('Show'))}`
  );
  d.clickOn(`${name}:more`);
  d.run(300);
  const calls = callsOf(d, row);
  assert.equal(linesIn(calls).length, CAPS.userLong + 1);
  assert.ok(wordsOf(calls).includes('Show less'));
  assert.equal(
    wordsOf(calls).some(w => /^Show \d+ more/.test(w)),
    false
  );
});

test('a message of as many lines as the fold allows is drawn whole, with no line to page it', () => {
  const { d, row } = shown(CAPS.userLong);
  const calls = callsOf(d, row);
  assert.equal(linesIn(calls).length, CAPS.userLong);
  assert.equal(
    wordsOf(calls).some(w => w.startsWith('Show')),
    false
  );
});

test('what a find reads of a long message pages as it is drawn: the line found is on the page the find opens', async () => {
  const { d, row, name } = shown(5000);
  const [text] = rowTexts(row, { key: d.v.key }).texts;
  assert.deepEqual(text.more, {
    id: name,
    after: CAPS.userHead,
    page: CAPS.page,
    window: CAPS.windowPlain,
  });
  // A line far down: not drawn until a find stands on it, then drawn, the message opened
  // as many pages as the line is down.
  assert.equal(linesIn(callsOf(d, row)).includes(2345), false);
  await d.command('find:pasted line 2345.');
  d.run(600);
  const calls = callsOf(d, row);
  assert.ok(linesIn(calls).includes(2345), 'the line that was found is drawn');
  assert.equal(d.v.open.get(name), pagesFor(text.more, 2345));
  assert.ok(calls.length < MOST, `${calls.length} calls with the find on it`);
  await d.command('find:close');
  d.run(600);
});

test('a short message has nothing to page, for a find either', () => {
  const row = message(3);
  assert.equal(rowTexts(row, { key: 'k' }).texts[0].more, null);
});
