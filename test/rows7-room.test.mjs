// tools/test.sh node
// A coloured block (a fenced block, a file that was read, a diff, a figure) draws one
// page of lines at once: "Show 100 more lines" folds the lines before away, and their
// height stays as room so that the view does not move (test/rowparts.test.mjs). That
// room was blank: the lines the person had just read, right over the line they clicked,
// were gone, with nothing where they stood. The room shows the page before as plain
// text now (three calls a line where a coloured one is 45 to 60), up to the lines that
// are drawn in colour.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, code, edit, read, says } from './stubs/heavy.mjs';

const { CAPS, ids } = await import('../mod/rowparts.js');

const LINE = 19; // px
// The layout's part: each box of a page of the block says how tall it came out.
function laid(d, row, name, after) {
  const calls = callsOf(d, row);
  calls.forEach(([n, a], i) => {
    if (n !== 'id' || !String(a[0]).startsWith(`${name}:page:`)) return;
    const index = Number(String(a[0]).split(':').pop());
    const say = calls
      .slice(i)
      .find(([call]) => call === 'on_size_change')[1][0];
    say({ width: 600, height: (index ? CAPS.page : after) * LINE });
  });
}
// What the room over the block's first line drawn is given, up to the line under it.
function room(d, row, name) {
  const calls = callsOf(d, row);
  const from = calls.findIndex(
    ([n, a]) => n === 'id' && a[0] === `${name}:room`
  );
  if (from < 0) return null;
  const end = calls.findIndex(([n], i) => i > from && n === 'id');
  const own = calls.slice(from + 1, end);
  return {
    calls: own.length,
    height: own.find(([n]) => n === 'h')[1][0],
    words: own.flatMap(([n, a]) =>
      n === 'child' && typeof a[0] === 'string' ? [a[0]] : []
    ),
  };
}
// A pane whose last row is `row`, drawn; its block `name` paged `times` by its own line,
// the layout saying its sizes after each drawing.
function paged(row, nameOf, after, times) {
  const d = drive(conversation(4));
  d.news([row]);
  if (row.kind === 'tool') {
    d.v.open.set(ids.tool(d.v.key, row), true);
    d.v.userScrolled();
    d.draw();
  }
  d.run(500);
  const name = nameOf(d);
  laid(d, row, name, after);
  for (let n = 0; n < times; n += 1) {
    d.clickOn(`${name}:more`);
    d.run(300);
    laid(d, row, name, after);
  }
  return { d, name };
}

const fenced = lines => ({
  id: 'said',
  kind: 'text',
  rev: 1,
  text: `Some code:\n\n\`\`\`ts\n${code(lines).join('\n')}\n\`\`\`\n`,
});
const blockOf = row => d => ids.all(ids.md(d.v.key, row, 1));

test('a fenced block of 300 lines paged twice: where its first 140 lines stood, the hundred before the ones drawn show as plain text', () => {
  const row = fenced(300);
  const { d, name } = paged(row, blockOf(row), CAPS.code, 2);
  assert.equal(d.v.open.get(name), 2);
  const kept = room(d, row, name);
  // The height of the two boxes that folded away, less the line that pages back.
  assert.equal(kept.height, 140 * LINE - 24);
  // (It said "Lines 1–140 are not shown." and nothing else.)
  assert.deepEqual(kept.words, [
    'Lines 1–40 are not shown.',
    ...code(300).slice(40, 140),
  ]);
  assert.ok(
    kept.calls <= 100 * CAPS.plainLine + 30,
    `${kept.calls} calls for the room`
  );
  assert.equal(
    says(callsOf(d, row), `${name}:before`),
    'Show 140 lines before (lines 1–40 not shown)'
  );
  // The lines drawn in colour begin where the plain ones end.
  assert.equal(says(callsOf(d, row), `${name}:more`), 'Show 60 more lines');
});

test('…paged once more: the hundred before again, and what is over them is said', () => {
  const row = fenced(400);
  const { d, name } = paged(row, blockOf(row), CAPS.code, 3);
  const kept = room(d, row, name);
  assert.equal(kept.height, 240 * LINE - 24);
  assert.deepEqual(kept.words, [
    'Lines 1–140 are not shown.',
    ...code(400).slice(140, 240),
  ]);
  assert.equal(
    says(callsOf(d, row), `${name}:before`),
    'Show 100 lines before (lines 1–140 not shown)'
  );
});

test('the row pays for the plain lines, three calls each', () => {
  const row = fenced(300);
  const { d, name } = paged(row, blockOf(row), CAPS.code, 2);
  const cost = () => d.v.rows.views.get(row).cost;
  const withRoom = cost();
  // The same pages with no room kept (as a find opens them): no plain line.
  d.v.open.delete(`${name}:room`);
  d.v.userScrolled();
  d.draw();
  d.run(300);
  assert.equal(room(d, row, name), null);
  assert.equal(withRoom - cost(), 100 * CAPS.plainLine);
  assert.equal(
    says(callsOf(d, row), `${name}:before`),
    'Show 140 lines before (lines 1–140 not shown)'
  );
});

test('a diff: the lines before, each with its number and its sign', () => {
  const row = edit('e1', {}, 300);
  const { d, name } = paged(
    row,
    d => ids.all(ids.tool(d.v.key, row)),
    CAPS.diff,
    2
  );
  const kept = room(d, row, name);
  assert.equal(kept.words[0], 'Lines 1–28 are not shown.');
  assert.equal(kept.words.length, 101);
  // Line 28 of the diff (from 0): the third of each three is a line that stayed.
  const lines = code(300, 'e1-');
  assert.ok(kept.words[1].endsWith(`+ ${lines[28]}`), kept.words[1]);
  assert.ok(kept.words[2].endsWith(`  ${lines[29]}`), kept.words[2]);
  assert.ok(kept.words[3].endsWith(`− ${lines[30]}`), kept.words[3]);
  assert.ok(kept.words.at(-1).includes(lines[127]), kept.words.at(-1));
});

test('a file that was read: the lines before, each with its number', () => {
  const row = read('r1', {}, 400);
  const { d, name } = paged(
    row,
    d => ids.all(ids.tool(d.v.key, row)),
    CAPS.code,
    2
  );
  const kept = room(d, row, name);
  const lines = code(400, 'r1-');
  assert.deepEqual(kept.words, [
    'Lines 1–40 are not shown.',
    ...lines.slice(40, 140).map((line, i) => `${41 + i}  ${line}`),
  ]);
});

test('a figure: the lines before, without their marks', () => {
  const figure = Array.from(
    { length: 300 },
    (_, i) => `{accent:step ${i}} --> {ok:done ${i}} plain {warn:w${i}}`
  );
  const row = {
    id: 'fig',
    kind: 'text',
    rev: 1,
    text: `A figure:\n\n\`\`\`figure\n${figure.join('\n')}\n\`\`\`\n`,
  };
  const { d, name } = paged(row, blockOf(row), CAPS.code, 2);
  const kept = room(d, row, name);
  assert.deepEqual(kept.words, [
    'Lines 1–40 are not shown.',
    ...Array.from(
      { length: 100 },
      (_, i) => `step ${40 + i} --> done ${40 + i} plain w${40 + i}`
    ),
  ]);
});

test('"Show less" takes the room and its lines away', () => {
  const row = fenced(300);
  const { d, name } = paged(row, blockOf(row), CAPS.code, 2);
  d.clickOn(`${name}:less`);
  d.run(300);
  assert.equal(room(d, row, name), null);
  assert.equal(d.v.open.has(`${name}:room`), false);
});
