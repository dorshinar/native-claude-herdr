// tools/test.sh node test/rows12-lines.test.mjs
// 7B1: a line of a patch that the log cut as a string holds two line breaks (bridge.py
// `shrink`: "\n… [N characters cut] …\n" where its middle was). The diff's lines were
// coloured joined by "\n" and read back by their place, so every line after such a one
// showed the words of the line two above beside its own number and sign, and the last
// two never showed. A line of a diff is one line whatever it holds.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { describe, diffLines, diffStats } = await import('../mod/tools.js');
const { diffRuns } = await import('../mod/transcript.js');
const { bodyParts } = await import('../mod/rowparts.js');

const LONG = `+${'a'.repeat(8000)}\n… [4000 characters cut] …\n${'b'.repeat(8000)}`;
const HUNK = {
  oldStart: 1,
  oldLines: 3,
  newStart: 1,
  newLines: 5,
  lines: [' one', LONG, ' two', '+three', ' four'],
};
const edit = (patch, more = {}) => ({
  id: 'tool:e1',
  kind: 'tool',
  toolId: 'e1',
  name: 'Edit',
  rev: 1,
  state: 'done',
  input: { file_path: '/w/src/big.ts', old_string: 'a', new_string: 'b' },
  result: {
    content: 'ok',
    structured: { filePath: '/w/src/big.ts', structuredPatch: patch },
  },
  ...more,
});
const said = runs => runs.map(run => run.map(piece => piece[0]).join(''));

test('7B1 a line of a patch is one line, with the cut said inside it', () => {
  const shown = diffLines(edit([HUNK]));
  assert.deepEqual(
    shown.map(line => [line.type, line.old, line.new]),
    [
      ['ctx', 1, 1],
      ['add', null, 2],
      ['ctx', 2, 3],
      ['add', null, 4],
      ['ctx', 3, 5],
    ]
  );
  assert.deepEqual(
    shown.map(line => line.text.includes('\n')),
    [false, false, false, false, false]
  );
  // Nothing of the line is lost: its two ends, and between them how much went.
  assert.equal(
    shown[1].text,
    `${'a'.repeat(8000)} … [4000 characters cut] … ${'b'.repeat(8000)}`
  );
  assert.deepEqual(
    [shown[0].text, shown[2].text, shown[3].text, shown[4].text],
    ['one', 'two', 'three', 'four']
  );
});

test('7B1 each line is coloured as itself: the words of a line stand beside its own number', () => {
  const shown = diffLines(edit([HUNK]));
  const runs = diffRuns(shown, 'ts');
  assert.equal(runs.length, shown.length);
  assert.deepEqual(
    said(runs),
    shown.map(line => line.text)
  );
});

test('7B1 colouring never shifts, whatever a line holds', () => {
  // (Lines as nothing makes them now: a line break inside one, and one at an end.)
  const shown = [
    { type: 'add', text: 'const a = 1;\nconst b = 2;', old: null, new: 1 },
    { type: 'ctx', text: 'two', old: 1, new: 2 },
    { type: 'gap', text: '' },
    { type: 'del', text: 'three\n', old: 9, new: null },
    { type: 'ctx', text: 'four', old: 10, new: 9 },
  ];
  const runs = diffRuns(shown, 'ts');
  assert.equal(runs.length, 5);
  assert.deepEqual(said(runs).slice(1), ['two', '⋯', 'three ', 'four']);
  assert.ok(
    said(runs)[0].includes('const a = 1;') &&
      said(runs)[0].includes('const b = 2;'),
    said(runs)[0]
  );
});

test('7B1 on screen: number, sign and words of every line, the last two as well', () => {
  const row = edit([HUNK]);
  const d = drive([...conversation(4), row]);
  // (fold24: an edit is one line until its head is clicked.)
  d.clickOn(`${d.v.key}-tool-${row.id}`);
  const drawn = stateOf(d.v.rows.views.get(row).entity).calls.flatMap(
    ([name, args]) =>
      name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
  const from = drawn.indexOf('1');
  assert.deepEqual(drawn.slice(from, from + 3), ['1', ' ', 'one']);
  const rest = drawn.slice(drawn.indexOf('3', from));
  assert.deepEqual(rest, [
    '3',
    ' ',
    'two',
    '4',
    '+',
    'three',
    '5',
    ' ',
    'four',
  ]);
  // The long line between them, whole: its number, its sign, then its words.
  const long = drawn.slice(from + 3, drawn.indexOf('3', from));
  assert.deepEqual(long.slice(0, 2), ['2', '+']);
  assert.equal(
    long.slice(2).join(''),
    `${'a'.repeat(8000)} … [4000 characters cut] … ${'b'.repeat(8000)}`
  );
});

test('7B1 find counts the lines the row has: a line for each', () => {
  const row = edit([HUNK]);
  const part = bodyParts(row, describe(row, '/w', '/home/x'), 'id').parts[0];
  assert.equal(part.type, 'diff');
  assert.equal(part.texts()[0].text.split('\n').length, 5);
});

// 7B3: where the log cut whole hunks out of a long patch, the gap carried `more` ("the
// count is not all there is"), which is the field a card's rows have for "goes on with
// the row before" and the diff's view draws as "↪"; and the hunk after the mark got the
// gap every later hunk gets, a second one right under it.
const small = n => ({ oldStart: n * 10, oldLines: 1, newStart: n * 10, newLines: 2, lines: [' same', '+one more'] });
const HUNKS_CUT = [small(1), small(2), '… [596 items cut] …', small(599), small(600)];

test('7B3 a patch that lost hunks has one gap where they were, and it is a gap like any other', () => {
  const lines = diffLines(edit(HUNKS_CUT));
  assert.deepEqual(
    lines.map(line => (line.type === 'gap' ? 'gap' : `${line.old ?? ''}/${line.new ?? ''}`)),
    ['10/10', '/11', 'gap', '20/20', '/21', 'gap', '5990/5990', '/5991', 'gap', '6000/6000', '/6001']
  );
  // No field of a card's rows on it: what it does not count has a name of its own.
  assert.deepEqual(lines.filter(line => 'more' in line), []);
  assert.deepEqual(lines.filter(line => line.type === 'gap').map(line => Boolean(line.uncounted)), [false, true, false]);
  // The head still says that there is more than it counts (mention11-diff.test.mjs).
  assert.deepEqual(diffStats(lines), { added: 4, removed: 0, more: true });
  // …and so does a hunk that does not say how long it is, by the same name.
  const unsaid = { oldStart: 1, newStart: 1, lines: [' a', '+b', '… [990 items cut] …', '+y', ' z'] };
  assert.deepEqual(diffLines(edit([unsaid])).filter(line => 'more' in line), []);
  assert.deepEqual(diffStats(diffLines(edit([unsaid]))), { added: 2, removed: 0, more: true });
});

test('7B3 on screen: "⋯" once between the hunks, and no "↪"', () => {
  const row = edit([small(1), '… [596 items cut] …', small(600)]);
  const d = drive([...conversation(4), row]);
  // (fold24: an edit is one line until its head is clicked.)
  d.clickOn(`${d.v.key}-tool-${row.id}`);
  const drawn = stateOf(d.v.rows.views.get(row).entity).calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
  assert.deepEqual(drawn.slice(drawn.indexOf('10')), ['10', ' ', 'same', '11', '+', 'one more', '', ' ', '⋯', '6000', ' ', 'same', '6001', '+', 'one more']);
});

// 6T8: the numbers behind a gap are counted back from the hunk's end by the lines that
// are left, each on the side it is of: an added line is none of the old file, a line
// taken out none of the new one, and the note "\ No newline…" is no line at all.
test('6T8 behind the gap of a cut hunk, lines with signs have the numbers the whole patch gives them', () => {
  const whole = [
    '-old first',
    ...Array.from({ length: 900 }, (_, n) => `+added ${n}`),
    ...Array.from({ length: 90 }, (_, n) => ` stays ${n}`),
    '-gone a',
    '+new a',
    ' between',
    '-gone b',
    '+new b',
    '\\ No newline at end of file',
  ];
  const hunk = { oldStart: 10, oldLines: 94, newStart: 10, newLines: 993 };
  const row = lines => edit([{ ...hunk, lines }]);
  for (const keep of [2, 4, 6]) {
    const cut = [...whole.slice(0, keep), `… [${whole.length - 2 * keep} items cut] …`, ...whole.slice(-keep)];
    // (The note is one of the kept items and no line of the diff.)
    const behind = keep - 1;
    assert.deepEqual(diffLines(row(cut)).slice(-behind), diffLines(row(whole)).slice(-behind), `${keep} kept`);
  }
  assert.deepEqual(
    diffLines(row(whole))
      .slice(-5)
      .map(line => [line.type, line.old, line.new]),
    [
      ['del', 101, null],
      ['add', null, 1000],
      ['ctx', 102, 1001],
      ['del', 103, null],
      ['add', null, 1002],
    ]
  );
});

// 7B4: a file that was read is numbered from the line the read began at. The log's copy
// of a long one is cut in its middle, and the numbers ran straight through the cut: for
// a read of 1,000 lines read back, the head said "1000 lines", 404 showed, and line 1000
// was numbered 404. Behind the cut the lines are counted back from the last line read.
const { lineNumbers } = await import('../mod/tools.js');

// A file of `count` lines, each `width` characters with its line break and beginning
// with its number, as the log has it once it was cut at `limit`.
const fileOf = (count, width) =>
  Array.from({ length: count }, (_, i) => `line ${i + 1} `.padEnd(width - 1, 'x')).join('\n');
const cutAt = (whole, limit) =>
  `${whole.slice(0, limit / 2)}\n… [${whole.length - limit} characters cut] …\n${whole.slice(-limit / 2)}`;
const readRow = (content, file = {}) => ({
  id: 'tool:r1',
  kind: 'tool',
  toolId: 'r1',
  name: 'Read',
  rev: 1,
  state: 'done',
  input: { file_path: '/w/a.txt' },
  result: { content: 'x', structured: { type: 'text', file: { filePath: '/w/a.txt', content, ...file } } },
});

test('7B4 the lines of a file read back cut: before the cut from the first, behind it back from the last', () => {
  for (const [from, limit] of [
    [1, 16000],
    [250, 60000],
  ]) {
    const whole = fileOf(3000, 38);
    const code = cutAt(whole, limit);
    const d = describe(readRow(code, { numLines: 3000, startLine: from, totalLines: 5000 }), '/w', '/home/x');
    assert.equal(d.endLine, from + 2999);
    const number = lineNumbers(d.code, d.startLine, d.endLine);
    const lines = d.code.split('\n');
    const gap = lines.findIndex(text => /^… \[\d+ characters cut\] …$/.test(text));
    assert.ok(gap > 0 && gap < lines.length - 2, `${gap}`);
    // Every line that begins with its own number shows that number (the file's lines
    // here count from 1, the read from `from`).
    for (const [index, text] of lines.entries()) {
      const own = /^line (\d+) /.exec(text);
      if (own) assert.equal(number(index), from - 1 + Number(own[1]), `line ${index}: ${text.slice(0, 12)}`);
    }
    assert.equal(number(0), from);
    assert.equal(number(gap), null, 'the line that says what went has no number');
    assert.equal(number(lines.length - 1), from + 2999, 'the last line read');
    // The line cut off before the gap and the one cut off behind it: each its own.
    assert.equal(number(gap - 1), number(gap - 2) + 1);
    assert.equal(number(gap + 1), number(gap + 2) - 1);
  }
});

test('7B4 a file that is whole counts on from its first line, and so does one whose end nobody says', () => {
  const whole = fileOf(50, 38);
  const number = lineNumbers(whole, 7, 56);
  assert.deepEqual([number(0), number(1), number(49)], [7, 8, 56]);
  // A file that only holds the cut's words is whole.
  const quoting = `${fileOf(700, 38)}\n… [1234 characters cut] …\n${fileOf(10, 38)}`;
  assert.equal(lineNumbers(quoting, 1, 711)(705), 706);
  // Cut, and no word on how many lines were read: no numbers behind the cut, none wrong.
  const code = cutAt(fileOf(3000, 38), 16000);
  const lines = code.split('\n');
  const unsaid = lineNumbers(code, 1, null);
  assert.deepEqual([unsaid(0), unsaid(lines.length - 1)], [1, null]);
  assert.equal(describe(readRow(code, { startLine: 1 }), '/w', '/home/x').endLine, null);
  // …nor where what is said cannot be (fewer lines than are left).
  const short = lineNumbers(code, 1, 100);
  assert.deepEqual([short(0), short(lines.length - 1)], [1, null]);
});

test('7B4 on screen: the number beside each line of a file read back cut is the line’s own', () => {
  // (Lines of 500 characters: the cut at 16,000 stands among the first lines drawn.)
  const row = readRow(cutAt(fileOf(100, 500), 16000), { numLines: 100, startLine: 1, totalLines: 100 });
  const d = drive([...conversation(4), row]);
  d.run(2000);
  d.v.toggleDetails(d.cx);
  d.draw();
  d.run(2000);
  const drawn = stateOf(d.v.rows.views.get(row).entity).calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
  // What stands before each line's words is the number the line begins with.
  const beside = [];
  for (const [at, text] of drawn.entries()) {
    const own = /^line (\d+) /.exec(text);
    if (own) beside.push([drawn[at - 1], own[1]]);
  }
  assert.ok(beside.length > 20, `${beside.length} lines drawn`);
  assert.deepEqual(
    beside.filter(([number, own]) => number !== own),
    []
  );
  assert.ok(
    beside.some(([, own]) => own === '100'),
    'the last line read is drawn'
  );
  // The line that says what went stands without a number.
  const gap = drawn.findIndex(text => text.includes('characters cut'));
  assert.ok(gap > 0);
  assert.equal(drawn.slice(0, gap).reverse().find(text => /^\d*$/.test(text)), '');
});

test('7B4 a file that was written, its copy cut: no number behind the cut, where nobody knows them', () => {
  const whole = fileOf(3000, 38);
  const write = content => ({ name: 'Write', input: { file_path: '/w/a.txt', content }, result: null });
  const lines = diffLines(write(cutAt(whole, 60000)));
  const gap = lines.findIndex(line => /^… \[\d+ characters cut\] …$/.test(line.text));
  assert.ok(gap > 0);
  assert.deepEqual(
    lines.slice(0, gap).map(line => line.new),
    Array.from({ length: gap }, (_, i) => i + 1)
  );
  assert.deepEqual([...new Set(lines.slice(gap).map(line => line.new))], [null]);
  // A whole file, and one that only holds the cut's words: every line its number.
  for (const content of [whole, `${fileOf(700, 38)}\n… [1234 characters cut] …\n${fileOf(10, 38)}`]) {
    const all = diffLines(write(content));
    assert.deepEqual(
      all.map(line => line.new),
      Array.from({ length: all.length }, (_, i) => i + 1)
    );
  }
});
