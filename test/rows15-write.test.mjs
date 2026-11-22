// tools/test.sh node test/rows15-write.test.mjs
// 8B3: the Write counterpart of 7B4. The log's copy of a long file that was written is
// cut in its middle (over 16,000 characters read back after a wake, over 60,000 live),
// and the row's head counted the lines of that copy: a Write of 1,001 lines said
// "405 lines", and one over a file that was there "+405", the line that says how much
// was cut counted as a line that was added. The head says "over N lines" now, the
// counts say "and more" as for a patch the log has in part, and the cut's own line is
// none of the file's: no "+", no tint, not counted.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { describe, diffLines, diffStats } =
  await import('../mod/tools.js');
const { diffRuns, diffView, toolRow } = await import('../mod/transcript.js');
const { fakePane } = await import('./stubs/pane.mjs');
const { elements, texts, theme } = await import('./stubs/tree.mjs');

// A file of `count` lines, each `width` characters with its line break and beginning
// with its number, and the log's copy of it once it was cut at `limit` (bridge.py
// `shrink`).
const fileOf = (count, width) =>
  Array.from({ length: count }, (_, i) =>
    `line ${i + 1} `.padEnd(width - 1, 'x')
  ).join('\n');
const cutAt = (whole, limit) =>
  `${whole.slice(0, limit / 2)}\n… [${whole.length - limit} characters cut] …\n${whole.slice(-limit / 2)}`;
const write = (content, structured = { type: 'create' }) => ({
  id: 'tool:w1',
  kind: 'tool',
  toolId: 'w1',
  name: 'Write',
  state: 'done',
  input: { file_path: '/w/a.txt', content },
  result: structured ? { content: 'ok', structured } : null,
});
const CUT = /^… \[\d+ characters cut\] …$/;

test('a new file of 1,001 lines read back cut: the head says "over" the lines that are left, without the cut\'s own', () => {
  const whole = fileOf(1001, 41);
  const copy = cutAt(whole, 16000);
  // (What the head said: the copy's lines, the cut's among them.)
  assert.equal(copy.split('\n').length, 393);
  for (const row of [write(copy), write(copy, null)]) {
    const d = describe(row, '/w', null);
    assert.equal(d.title, 'Write');
    assert.equal(d.meta, 'over 392 lines');
    assert.equal(d.stats, null);
  }
  // A whole file, and one that only holds the cut's words: counted as it is.
  assert.equal(describe(write(whole), '/w', null).meta, '1001 lines');
  const quoting = `${fileOf(700, 38)}\n… [1234 characters cut] …\n${fileOf(10, 38)}`;
  assert.equal(describe(write(quoting), '/w', null).meta, '711 lines');
  assert.equal(describe(write('one'), '/w', null).meta, '1 line');
});

// (13Q3: it said "+N −0", every line green. With no patch and no file as it was, nobody
// says what changed: a file over 10 MB, or a row of the session file kept without the
// old file, which may be a Write that changed nothing.)
test('the same over a file that was there, where the answer has no patch and no file as it was: its lines, none said to be added', () => {
  const copy = cutAt(fileOf(1001, 41), 16000);
  const row = write(copy, { type: 'update', structuredPatch: [] });
  const d = describe(row, '/w', null);
  assert.equal(d.title, 'Update');
  assert.equal(d.stats, null);
  assert.equal(d.meta, 'over 392 lines written');
  assert.deepEqual([...new Set(diffLines(row).map(l => l.type))].sort(), ['ctx', 'gap']);
  // A whole one.
  const whole = describe(
    write(fileOf(30, 40), { type: 'update', structuredPatch: [] }),
    '/w',
    null
  );
  assert.deepEqual([whole.meta, whole.stats], ['30 lines written', null]);
});

test("the cut's own line is no line that was added: a gap with its words, and every other line as before", () => {
  const whole = fileOf(1001, 41);
  const lines = diffLines(write(cutAt(whole, 16000)));
  const gaps = lines.filter(line => line.type !== 'add');
  assert.equal(gaps.length, 1);
  const [gap] = gaps;
  assert.equal(gap.type, 'gap');
  assert.match(gap.text, CUT);
  assert.equal(gap.uncounted, true);
  assert.deepEqual([gap.old, gap.new], [null, null]);
  assert.deepEqual(diffStats(lines), { added: 392, removed: 0, more: true });
  // Before it the file's own lines, numbered from 1; behind it none has a number.
  const at = lines.indexOf(gap);
  assert.equal(at, 196);
  assert.deepEqual(
    lines.slice(0, at).map(line => line.new),
    Array.from({ length: at }, (_, i) => i + 1)
  );
  assert.deepEqual(
    [...new Set(lines.slice(at + 1).map(line => line.new))],
    [null]
  );
  assert.equal(lines.at(-1).text, whole.split('\n').at(-1));
  // A whole file: all of it added.
  const all = diffLines(write(fileOf(30, 40)));
  assert.deepEqual(diffStats(all), { added: 30, removed: 0 });
  // A file that holds the cut's words only (no cut of the log's): its line is the file's.
  const quoting = `${fileOf(700, 38)}\n… [1234 characters cut] …\n${fileOf(10, 38)}`;
  assert.deepEqual(diffStats(diffLines(write(quoting))), {
    added: 711,
    removed: 0,
  });
});

test('drawn: the line says how much was cut, with no "+" beside it; a gap between hunks is "⋯" as before', () => {
  const lines = diffLines(write(cutAt(fileOf(1001, 41), 16000)));
  const at = lines.findIndex(line => line.type === 'gap');
  const shown = lines.slice(at - 1, at + 2);
  const runs = diffRuns(shown, null);
  assert.deepEqual(runs[1], [[shown[1].text, 'comment']]);
  assert.match(runs[1][0][0], CUT);
  const v = fakePane({ t: theme });
  const said = elements(diffView(v, shown, runs)).flatMap(el =>
    el.calls.flatMap(([name, args]) =>
      name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
    )
  );
  const where = said.findIndex(text => CUT.test(text));
  assert.ok(where > 0, 'the line is drawn');
  // (What stands before a line's words: its number, then its sign.)
  assert.deepEqual(
    said.filter(text => text === '+').length,
    2,
    'a "+" for the line before and the line behind, none for the cut'
  );
  assert.deepEqual(
    diffRuns(
      [
        { type: 'ctx', text: 'a', old: 1, new: 1 },
        { type: 'gap', text: '' },
        { type: 'ctx', text: 'b', old: 9, new: 9 },
      ],
      null
    )[1],
    [['⋯', 'comment']]
  );
});

// 13B1. Claude Code 2.1.328 answers a Write that changed nothing with an update, an
// empty patch and the file as it was: drawn as every line added.
test('a Write over a file that held those very lines says "no change", and shows no line as added', () => {
  const content = 'a\nb\nc\n';
  const row = write(content, { type: 'update', structuredPatch: [], originalFile: content });
  assert.deepEqual(diffLines(row), []);
  const d = describe(row, '/w', null);
  assert.deepEqual([d.title, d.meta, d.body, d.open], ['Update', 'no change', 'none', false]);
  assert.equal(d.stats, null);
  // (13W2: as drawn: the counts took the words' place, and "no change" was never shown.)
  const v = fakePane({ t: theme });
  const said = texts(toolRow(v, row, 0));
  assert.ok(said.includes('no change'), said.join(' | '));
  assert.equal(said.some(text => /^[+−]\d/.test(text)), false, said.join(' | '));
  // (With no file as it was, Claude Code computed no patch: the lines written are shown.)
  const large = describe(write(content, { type: 'update', structuredPatch: [], originalFile: null }), '/w', null);
  assert.deepEqual([large.meta, large.body, large.open], ['4 lines written', 'diff', true]);
});


// 13T10 (t01, t02, t16). The rule is for that answer alone: an update, a patch that is
// there and empty, and a file as it was that is a string, an empty one too.
test('13T10: a new file whose answer has an empty patch is a new file: every line added, as before', () => {
  for (const originalFile of [null, '']) {
    const row = write('a\nb\nc\n', { type: 'create', structuredPatch: [], originalFile });
    const d = describe(row, '/w', null);
    assert.deepEqual([d.title, d.meta, d.body, d.open, d.stats], ['Write', '4 lines', 'diff', true, null]);
    assert.deepEqual(diffStats(diffLines(row)), { added: 4, removed: 0 });
  }
});

test('13T10: an update whose answer has no patch at all says nothing of "no change" nor of lines "written": counted as before', () => {
  for (const more of [{}, { originalFile: 'a\nb\nc\n' }]) {
    const row = write('a\nb\nc\n', { type: 'update', ...more });
    const d = describe(row, '/w', null);
    assert.deepEqual([d.title, d.meta, d.body, d.open], ['Update', '+4 −0', 'diff', true]);
    assert.deepEqual(d.stats, { added: 4, removed: 0 });
  }
});

test('13T10: a Write of nothing over an empty file says "no change": the file as it was is there, and empty', () => {
  const row = write('', { type: 'update', structuredPatch: [], originalFile: '' });
  assert.deepEqual(diffLines(row), []);
  const d = describe(row, '/w', null);
  assert.deepEqual([d.title, d.meta, d.body, d.open, d.stats], ['Update', 'no change', 'none', false, null]);
});

// 13T10 (h01-h04; 13B2). The column of line numbers is drawn where a line of the page
// has a number, an old one or a new one; a gap has neither, and makes none.
test('13T10: a page of a gap and lines without numbers draws no number column; one line with a number, old or new, draws it for every line', () => {
  const v = fakePane({ t: theme });
  // (A number's cell: the one part of a line that keeps 8 px to its right.)
  const cells = shown =>
    elements(diffView(v, shown, diffRuns(shown, null))).filter(el =>
      el.calls.some(([name, args]) => name === 'pr' && args[0] === 8)
    ).length;
  const gap = { type: 'gap', text: '' };
  const bare = { type: 'add', text: 'behind the cut', old: null, new: null };
  assert.equal(cells([gap, bare]), 0, 'a gap and a line with no number');
  // (Behind the log's cut of a long file: as `diffLines` makes them.)
  const lines = diffLines(write(cutAt(fileOf(1001, 41), 16000)));
  const at = lines.findIndex(line => line.type === 'gap');
  assert.equal(cells(lines.slice(at, at + 3)), 0, 'the cut and the lines behind it');
  assert.equal(cells([gap, bare, { type: 'add', text: 'b', old: null, new: 7 }]), 3, 'a new number');
  assert.equal(cells([gap, bare, { type: 'del', text: 'a', old: 7, new: null }]), 3, 'an old number');
});

// 14B1. The same answer (an update, an empty patch, the file as it was) is what Claude
// Code gives when its differ gave up on a large rewrite: the old file is another one.
test('14B1: a Write whose answer has an empty patch beside ANOTHER old file is no "no change": the lines written are shown, none said to be added', () => {
  const content = 'a\nb\nc\n';
  for (const answer of [
    { type: 'update', structuredPatch: [], originalFile: 'x\ny\nz\nw\n' },
    { type: 'update', structuredPatch: [], originalFile: 'x\ny\nz\nw\n', content },
  ]) {
    const row = write(content, answer);
    const d = describe(row, '/w', null);
    assert.deepEqual([d.title, d.meta, d.body, d.open, d.stats], ['Update', '4 lines written', 'diff', true, null]);
    assert.deepEqual(
      diffLines(row).map(l => l.type),
      ['ctx', 'ctx', 'ctx', 'ctx']
    );
  }
  // (And where the answer says what was written, that is what is compared.)
  const same = describe(write(content, { type: 'update', structuredPatch: [], originalFile: content, content }), '/w', null);
  assert.equal(same.meta, 'no change');
});
