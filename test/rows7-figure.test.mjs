// tools/test.sh node
// A text figure (a fenced block named "figure") was drawn whole whatever its length,
// outside the row's budget: a run of words is three to five calls of the kit, a line of a
// few runs over twenty, and a figure of 1,000 lines was 21,000 calls for one drawing. It
// pages now as a fenced block does (mod/transcript.js `pagedBlock`): forty lines, a
// hundred more at each click, paid from what the row may draw; a find reads it by the
// same pages. Counted as test/rows5b-budget.test.mjs counts.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { CAPS, ids, pagesFor, rowTexts } = await import('../mod/rowparts.js');

const figureOf = (n, tag = '') =>
  Array.from(
    { length: n },
    (_, i) =>
      `{accent:step ${tag}${i}} --> {ok:done ${tag}${i}} plain {warn:w${i}}`
  ).join('\n');
const answer = (n, more = {}) => ({
  id: 'fig',
  kind: 'text',
  rev: 1,
  text: `A figure:\n\n\`\`\`figure\n${figureOf(n)}\n\`\`\`\n`,
  ...more,
});
const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
const wordsOf = calls =>
  calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
// Which of the figure's lines a drawing shows, by their numbers.
const linesIn = calls =>
  wordsOf(calls).flatMap(w => {
    const m = /^step (\d+)$/.exec(w);
    return m ? [Number(m[1])] : [];
  });
function shown(row) {
  const d = drive([...conversation(6), row]);
  d.run(500);
  // (The figure is the answer's second part: words, then the block.)
  const name = ids.all(ids.md(d.v.key, row, 1));
  return { d, name };
}

test('a figure of 1,000 lines shows its first forty, and the line that shows more', () => {
  const row = answer(1000);
  const { d } = shown(row);
  const calls = callsOf(d, row);
  // (All of it: 21,031 calls.)
  assert.ok(calls.length < 1500, `${calls.length} calls for the figure`);
  assert.deepEqual(
    linesIn(calls),
    Array.from({ length: CAPS.code }, (_, i) => i)
  );
  assert.ok(
    wordsOf(calls).includes('Show 100 more lines (960 not shown)'),
    `${wordsOf(calls).filter(w => w.startsWith('Show'))}`
  );
});

test('…paged to its end: no drawing is more than a page and a bit, and every line is reached', () => {
  const row = answer(1000);
  const { d, name } = shown(row);
  const seen = new Set(linesIn(callsOf(d, row)));
  let most = 0;
  for (let page = 1; page <= 10; page += 1) {
    d.clickOn(`${name}:more`);
    d.run(300);
    const calls = callsOf(d, row);
    most = Math.max(most, calls.length);
    for (const n of linesIn(calls)) seen.add(n);
    assert.ok(wordsOf(calls).includes('Show less'), `page ${page}`);
  }
  // A page of a hundred lines with the forty that show folded.
  assert.ok(most < 4500, `${most} calls for the costliest drawing`);
  assert.equal(seen.size, 1000, 'every line showed on some page');
});

test('a figure of a few lines is drawn whole, with no line to page it', () => {
  const row = answer(12);
  const { d } = shown(row);
  const calls = callsOf(d, row);
  assert.equal(linesIn(calls).length, 12);
  assert.equal(
    wordsOf(calls).some(w => w.startsWith('Show')),
    false
  );
  // Its marks colour the runs, and are not drawn themselves.
  assert.ok(wordsOf(calls).includes('done 3'));
  assert.equal(
    wordsOf(calls).some(w => w.includes('{ok:')),
    false
  );
});

test("a figure takes its lines from the row's budget: of two long ones the second shows what is left", () => {
  const row = {
    id: 'fig',
    kind: 'text',
    rev: 1,
    text: [0, 1, 2, 3, 4, 5, 6, 7]
      .map(
        i => `Figure ${i}:\n\n\`\`\`figure\n${figureOf(40, `f${i}n`)}\n\`\`\`\n`
      )
      .join('\n'),
  };
  const { d } = shown(row);
  const calls = callsOf(d, row);
  // (Eight figures of forty lines, all of them: 7,000 calls and more with what else the
  // row draws; the budget is what a row draws unasked.)
  assert.ok(calls.length < CAPS.row * 1.25, `${calls.length} calls`);
  const drawn = wordsOf(calls);
  assert.ok(drawn.includes('step f0n39'), 'the first figure is whole');
  assert.equal(drawn.includes('step f7n39'), false, 'the last is not');
  assert.ok(
    drawn.some(w => /^Show \d+ more lines$/.test(w)),
    'and says how many lines it has besides'
  );
});

test('what a find reads of a figure pages as it is drawn: the line found is on the page the find opens', async () => {
  const row = answer(1000);
  const { d, name } = shown(row);
  const text = rowTexts(row, { key: d.v.key }).texts[1];
  assert.deepEqual(text.more, {
    id: name,
    after: CAPS.code,
    page: CAPS.page,
    window: CAPS.window,
  });
  assert.equal(linesIn(callsOf(d, row)).includes(543), false);
  await d.command('find:done 543 plain');
  d.run(600);
  assert.ok(
    linesIn(callsOf(d, row)).includes(543),
    'the line that was found is drawn'
  );
  assert.equal(d.v.open.get(name), pagesFor(text.more, 543));
  await d.command('find:close');
  d.run(600);
});
