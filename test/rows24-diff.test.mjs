// tools/test.sh node test/rows24-diff.test.mjs
// 24P2: tools.js `diffLines` made an object for every line of a patch before the first
// 28 showed, and three times over: for the row's "+N −M", for its body, for a find. A
// patch of 50,000 lines (a `replace_all` across a long file, a Write over one) was 140 ms
// of JS inside the frame that first drew its row, and a find's reading of it 32 to 71 ms.
// `diffOf` now: the lines are counted by their first characters and made for the page
// that shows; a find reads their words and makes none; one diff serves all three.
// What is pinned, by COUNTS and never by a clock (`diffTally.made`: the lines made as
// objects; the reads of a patch's lines, counted by a list that counts them):
// (a) the lazy diff says what the plain rule says (`plainLines` below: the rule as it
//     was, every line made), for every call of the recordings, the shapes the log's
//     cuts make and 4,000 generated patches: every line, every range, the counts, the
//     words;
// (b) the first drawing of a diff of 50,000 lines makes the 28 lines that show and
//     reads each line of the patch once; a drawing after it reads none; a page more
//     makes that page; a find's reading makes none.
// Measured on this box (node 26, the stand-in kit; `/tmp/mc-rows24/diffrow.mjs`, the
// lens' probe): first drawing of 50,000 lines in 6,250 hunks 105 ms before, 31 after
// (10 of them any row's); in one hunk 56 → 17; the find's reading 67 → 15.
// Red before: at e98d8ca there is no `diffOf`, so all 7 fail; of what they check, the
// three of (b) and the test of one diff for all three were not so (a patch's every line
// was made, three times over), and (a) is the plain rule itself.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { mulberry32 } from './stubs/rows24-walk.mjs';

await import('../mod/main.js');
const { CAPS, ids, rowTexts } = await import('../mod/rowparts.js');
const { applyLines, createState } = await import('../mod/store.js');
const tools = await import('../mod/tools.js');
const { ITEMS_CUT, asText, cutMarks, describe, diffStats, lineNumbers } = tools;
const diffOf = row => tools.diffOf(row);
const tally = () => tools.diffTally.made;

// -- the plain rule: every line of a diff made at once, as tools.js had it ----------------------

function cutLine(code) {
  const [cut] = cutMarks(code);
  if (!cut) return -1;
  let line = 1;
  for (let i = code.indexOf('\n'); i >= 0 && i < cut.at; i = code.indexOf('\n', i + 1)) line += 1;
  return line;
}

function cutHeld(hunk, all, went) {
  const kept = mark => all.filter(l => l[0] === mark).length;
  const stay = all.filter(l => !'+-\\'.includes(l[0])).length - 1; // (without the mark itself)
  const added = went - (hunk.oldLines - stay - kept('-'));
  const removed = went - (hunk.newLines - stay - kept('+'));
  const whole = Number.isInteger(added) && Number.isInteger(removed);
  return whole && added >= 0 && removed >= 0 && added + removed <= went ? { added, removed } : { uncounted: true };
}

const patchless = s => s?.type === 'update' && Array.isArray(s.structuredPatch) && !s.structuredPatch.length;
// (`input`: the call's, where the answer does not repeat what was written.)
const unchanged = (s, input) =>
  patchless(s) && typeof s.originalFile === 'string' && s.originalFile === asText(s.content ?? input?.content);
// …and otherwise nobody says what changed (a file over 10 MB; a row of Claude Code's
// session file kept without the old file; a differ that gave up): the lines that were
// written, none of them said to be added. ("+N −0", all green, over a file that held
// them.)
const unknown = (s, input) => patchless(s) && !unchanged(s, input);

function plainLines(row) {
  const s = row.result?.structured;
  if (unchanged(s, row.input)) return [];
  const patch = s && typeof s === 'object' ? s.structuredPatch : null;
  const lines = [];
  if (Array.isArray(patch) && patch.length) {
    patch.forEach((hunk, index) => {
      // (A long list of hunks is cut as a hunk's lines are: the mark stands for hunks.)
      const hunks = typeof hunk === 'string' && ITEMS_CUT.test(hunk);
      // (The mark is the gap between the hunks around it: none of its own for the next.)
      const marked = index > 0 && typeof patch[index - 1] === 'string' && ITEMS_CUT.test(patch[index - 1]);
      if (hunks) lines.push({ type: 'gap', text: '', uncounted: true });
      else if (index > 0 && !marked) lines.push({ type: 'gap', text: '' });
      let oldAt = hunk.oldStart;
      let newAt = hunk.newStart;
      const all = hunk.lines ?? [];
      for (const [at, raw] of all.entries()) {
        const mark = raw[0];
        if (mark === '…' && ITEMS_CUT.test(raw)) {
          // The middle of a long patch, cut out: a gap, and behind it the numbers the
          // file has, by the hunk's own lengths and the lines that are left.
          const left = all.slice(at + 1);
          lines.push({ type: 'gap', text: '', ...cutHeld(hunk, all, Number(ITEMS_CUT.exec(raw)[1])) });
          oldAt = hunk.oldStart + hunk.oldLines - left.filter(l => l[0] !== '+' && l[0] !== '\\').length;
          newAt = hunk.newStart + hunk.newLines - left.filter(l => l[0] !== '-' && l[0] !== '\\').length;
          continue;
        }
        // One line whatever it holds: the log's copy of a very long line has two line
        // breaks around the words that say how much of it went (bridge.py `shrink`), and
        // every reader of these lines takes each for one (transcript.js `diffRuns`, find).
        const text = raw.slice(1).replace(/\n/g, ' ');
        if (mark === '+')
          lines.push({ type: 'add', text, old: null, new: newAt++ });
        else if (mark === '-')
          lines.push({ type: 'del', text, old: oldAt++, new: null });
        else if (mark === '\\') continue;
        else lines.push({ type: 'ctx', text, old: oldAt++, new: newAt++ });
      }
    });
    return lines;
  }
  const input = row.input ?? {};
  if (row.name === 'Write' || (s && s.type === 'create')) {
    const content = asText(input.content ?? s?.content);
    // (Numbered as a file that was read is: none behind the log's cut of a long one,
    // where nobody says how many lines went.)
    const number = lineNumbers(content, 1, null);
    // The cut's own line is no line that was written: a gap that says so in its words,
    // behind which more was added than is counted (`uncounted`).
    const cut = cutLine(content);
    const type = unknown(s, input) ? 'ctx' : 'add';
    return content
      .split('\n')
      .map((text, i) =>
        i === cut
          ? { type: 'gap', text, uncounted: true, old: null, new: null }
          : { type, text, old: null, new: number(i) }
      );
  }
  const edits =
    row.name === 'NotebookEdit'
      ? [
          {
            old_string: s?.old_source,
            new_string: input.edit_mode === 'delete' ? '' : (input.new_source ?? s?.new_source ?? ''),
          },
        ]
      : Array.isArray(input.edits)
        ? input.edits
        : input.old_string !== undefined || input.new_string !== undefined
          ? [input]
          : [];
  edits.forEach((edit, index) => {
    if (index > 0) lines.push({ type: 'gap', text: '' });
    // Nothing on a side is no lines, not one empty line (a cell added or deleted).
    const linesOf = text => (text === '' ? [] : text.split('\n'));
    const before = linesOf(asText(edit?.old_string));
    const after = linesOf(asText(edit?.new_string));
    let head = 0;
    while (
      head < before.length &&
      head < after.length &&
      before[head] === after[head]
    )
      head += 1;
    let tail = 0;
    while (
      tail < before.length - head &&
      tail < after.length - head &&
      before[before.length - 1 - tail] === after[after.length - 1 - tail]
    )
      tail += 1;
    for (let i = Math.max(0, head - 3); i < head; i += 1)
      lines.push({ type: 'ctx', text: before[i], old: null, new: null });
    for (let i = head; i < before.length - tail; i += 1)
      lines.push({ type: 'del', text: before[i], old: null, new: null });
    for (let i = head; i < after.length - tail; i += 1)
      lines.push({ type: 'add', text: after[i], old: null, new: null });
    for (
      let i = before.length - tail;
      i < Math.min(before.length, before.length - tail + 3);
      i += 1
    )
      lines.push({ type: 'ctx', text: before[i], old: null, new: null });
  });
  return lines;
}

// -- (a) -----------------------------------------------------------------------------------------

const tool = (name, input, structured, content = 'ok') => ({
  id: 'tool:x',
  kind: 'tool',
  toolId: 'x',
  name,
  rev: 1,
  state: 'done',
  input,
  result: structured === undefined ? null : { content, structured },
});

// The lazy diff of a row against the plain rule: its lines, its counts, its words, and
// some of its ranges.
function same(row, what, rnd = null) {
  const want = plainLines(row);
  const diff = diffOf(row);
  assert.equal(diff.count, want.length, `${what}: how many lines`);
  assert.deepEqual(diff.lines(), want, `${what}: the lines`);
  assert.deepEqual(diff.stats, diffStats(want), `${what}: the counts`);
  assert.equal(diff.text(), want.map(line => line.text).join('\n'), `${what}: the words`);
  const ranges = [
    [0, 0],
    [0, 1],
    [0, CAPS.diff],
    [CAPS.diff, CAPS.diff + CAPS.page],
    [want.length - 1, want.length],
    [want.length, want.length + 5],
    [3, 2],
  ];
  if (rnd)
    for (let n = 0; n < 6; n += 1) {
      const from = Math.floor(rnd() * (want.length + 1));
      ranges.push([from, from + Math.floor(rnd() * 40)]);
    }
  for (const [from, to] of ranges)
    assert.deepEqual(diff.lines(Math.max(0, from), to), want.slice(Math.max(0, from), Math.max(from, to)), `${what}: lines ${from} to ${to}`);
  return want.length;
}

const CUT = n => `… [${n} items cut] …`;
const hunk = (at, lines, more = {}) => ({
  oldStart: at,
  newStart: at,
  oldLines: lines.filter(l => l[0] !== '+' && l[0] !== '\\').length,
  newLines: lines.filter(l => l[0] !== '-' && l[0] !== '\\').length,
  lines,
  ...more,
});
// A text the log cut in its middle (bridge.py `shrink`): half a limit, the line that
// says how much went, half a limit.
const shrunk = lines => {
  const side = n => Array.from({ length: lines }, (_, i) => `line ${n} ${i} ${'x'.repeat(40)}`).join('\n').slice(0, 8000);
  return `${side(1)}\n… [5000 characters cut] …\n${side(2)}`;
};

test('24P2 (a): the lazy diff says what the plain rule says: every call of the recordings, and the shapes the log makes', () => {
  let rows = 0;
  let lines = 0;
  for (const file of fs.readdirSync(new URL('../fixtures/', import.meta.url))) {
    if (!file.endsWith('.jsonl')) continue;
    const state = createState();
    applyLines(state, fs.readFileSync(new URL(`../fixtures/${file}`, import.meta.url), 'utf8'));
    for (const row of state.tools.values()) {
      rows += 1;
      lines += same(row, `${file} ${row.name} ${row.id}`);
    }
  }
  assert.ok(rows > 100 && lines > 40, `${rows} calls, ${lines} lines`);
  assert.ok(cutMarks(shrunk(400)).length === 1, 'the cut text is one the log makes');
  const SHAPES = {
    'one hunk': tool('Edit', { file_path: '/w/a' }, { structuredPatch: [hunk(5, [' a', '-b', '+c', ' d'])] }),
    'three hunks': tool('Edit', {}, { structuredPatch: [hunk(1, ['-a', '+b']), hunk(40, [' x', '+y']), hunk(90, ['-z'])] }),
    'a note that a file ends without a line break': tool('Edit', {}, { structuredPatch: [hunk(1, [' a', '-b', '\\ No newline at end of file', '+c', '\\ No newline at end of file'])] }),
    "lines cut out of a hunk's middle, counted": tool('Edit', {}, {
      structuredPatch: [{ oldStart: 10, newStart: 10, oldLines: 9, newLines: 12, lines: [' a', '-b', CUT(9), '+y', ' z'] }],
    }),
    '…and not counted': tool('Edit', {}, { structuredPatch: [{ oldStart: 10, newStart: 10, lines: [' a', CUT(9), ' z'] }] }),
    '…twice in one hunk, with a note behind': tool('Edit', {}, {
      structuredPatch: [{ oldStart: 3, newStart: 3, oldLines: 30, newLines: 31, lines: ['-a', CUT(4), '+b', CUT(20), ' c', '\\ No newline at end of file'] }],
    }),
    'hunks cut out of a long list': tool('Edit', {}, { structuredPatch: [hunk(1, ['-a', '+b']), CUT(120), hunk(900, [' x', '+y']), hunk(950, ['-q'])] }),
    'a list that begins with the mark of hunks cut out': tool('Edit', {}, { structuredPatch: [CUT(3), hunk(900, [' x', '+y'])] }),
    'a hunk with no lines, one that is no record, a line that is no text': tool('Edit', {}, { structuredPatch: [hunk(1, []), { oldStart: 1, newStart: 1, lines: ['+a', ''] }, hunk(7, ['-b'])] }),
    'a line with line breaks inside (the log\'s cut of a long one)': tool('Edit', {}, { structuredPatch: [hunk(1, ['-a\n… [9 characters cut] …\nb', '+c'])] }),
    'a Write of a new file': tool('Write', { file_path: '/w/a', content: 'a\nb\n\nc' }, { type: 'create', content: 'a\nb\n\nc', structuredPatch: [] }),
    'a Write not answered yet': tool('Write', { file_path: '/w/a', content: 'a\nb' }, undefined),
    'a Write of nothing': tool('Write', { file_path: '/w/a', content: '' }, undefined),
    'a Write the log cut': tool('Write', { file_path: '/w/a', content: shrunk(400) }, { type: 'create', structuredPatch: [] }),
    'a Write over the same lines': tool('Write', { content: 'a\nb' }, { type: 'update', structuredPatch: [], originalFile: 'a\nb', content: 'a\nb' }),
    'a Write with nobody saying what changed': tool('Write', { content: 'a\nb' }, { type: 'update', structuredPatch: [], originalFile: null }),
    'a created file told by the answer alone': tool('SomeWriter', {}, { type: 'create', content: 'x\ny' }),
    'an Edit not answered yet': tool('Edit', { old_string: 'a\nb\nc\nd\ne\nf', new_string: 'a\nb\nX\nY\ne\nf' }, undefined),
    'an Edit that adds at the end': tool('Edit', { old_string: 'a', new_string: 'a\nb' }, undefined),
    'an Edit of nothing to nothing': tool('Edit', { old_string: '', new_string: '' }, undefined),
    'a MultiEdit': tool('MultiEdit', { edits: [{ old_string: '1\n2\n3\n4\n5\n6\n7\n8', new_string: '1\n2\n3\n4\nfive\n6\n7\n8' }, { old_string: 'x', new_string: '' }, { new_string: 'only new' }] }, null),
    'a cell added, one deleted, one changed': tool('NotebookEdit', { edit_mode: 'insert', new_source: 'x = 1\ny = 2' }, null),
    'a cell deleted': tool('NotebookEdit', { edit_mode: 'delete' }, { old_source: 'x = 1\ny = 2' }),
    'a cell changed': tool('NotebookEdit', { new_source: 'x = 1\ny = 3' }, { old_source: 'x = 1\ny = 2' }),
    'a call with nothing of a diff': tool('Edit', {}, null),
  };
  for (const [what, row] of Object.entries(SHAPES)) same(row, what);
  // (A patch that is no list of hunks is read as far as it can be, and never throws.)
  for (const patch of [[null], [5], ['x'], [{ lines: 'x' }], [{ lines: [null, 5, {}] }]])
    assert.doesNotThrow(() => diffOf(tool('Edit', {}, { structuredPatch: patch })).lines());
});

test('24P2 (a): 4,000 generated patches, edits and files: the lazy diff and the plain rule agree line by line and range by range', () => {
  const rnd = mulberry32(240002);
  const pick = list => list[Math.floor(rnd() * list.length)];
  const some = n => Math.floor(rnd() * n);
  const text = () => pick(['', 'a', 'let x = 1;', '  return y', 'z\tq', '+', '-']);
  let lines = 0;
  for (let n = 0; n < 4000; n += 1) {
    let row;
    const kind = some(4);
    if (kind < 2) {
      const patch = [];
      for (let h = some(5) + 1; h > 0; h -= 1) {
        if (rnd() < 0.08) patch.push(CUT(some(300) + 1));
        const all = [];
        for (let l = some(kind ? 60 : 9); l > 0; l -= 1) {
          const r = rnd();
          all.push(r < 0.03 ? CUT(some(30) + 1) : r < 0.06 ? '\\ No newline at end of file' : `${pick([' ', ' ', '+', '-'])}${text()}`);
        }
        patch.push(rnd() < 0.85 ? hunk(some(900) + 1, all, rnd() < 0.3 ? { oldLines: some(90), newLines: some(90) } : {}) : { oldStart: 1, newStart: 1, lines: all });
      }
      row = tool('Edit', { file_path: '/w/a' }, { structuredPatch: patch });
    } else if (kind === 2) {
      const lines = Array.from({ length: some(40) }, text);
      const edit = () => {
        const next = [...lines];
        for (let c = some(4); c > 0; c -= 1) next.splice(some(next.length + 1), some(3), ...Array.from({ length: some(3) }, text));
        return { old_string: lines.join('\n'), new_string: next.join('\n') };
      };
      row = tool('MultiEdit', { edits: Array.from({ length: some(3) + 1 }, edit) }, null);
    } else {
      const content = Array.from({ length: some(80) }, text).join('\n');
      row = tool('Write', { content }, pick([undefined, { type: 'create', structuredPatch: [] }, { type: 'update', structuredPatch: [], originalFile: null }]));
    }
    lines += same(row, `patch ${n}: ${JSON.stringify(row).slice(0, 300)}`, rnd);
  }
  assert.ok(lines > 60000, `${lines} lines`);
});

// -- (b) -----------------------------------------------------------------------------------------

const code = i => `  const value${i} = compute(${i}, "text ${i}"); // line ${i}`;
// A list that counts how often its items are read.
function counting(list) {
  const reads = { n: 0 };
  return [
    reads,
    new Proxy(list, {
      get(target, key, receiver) {
        if (typeof key === 'string' && key.charCodeAt(0) <= 57 && key.charCodeAt(0) >= 48) reads.n += 1;
        return Reflect.get(target, key, receiver);
      },
    }),
  ];
}
const LONG = 50000;
// The lens' two shapes: a `replace_all` across a long file (hunks of one line changed,
// three around), and one hunk of all the lines.
function long(how) {
  const patch = [];
  const counts = [];
  const counted = lines => {
    const [reads, list] = counting(lines);
    counts.push(reads);
    return list;
  };
  if (how === 'one') {
    const lines = [];
    for (let i = 0; i < LONG; i += 1) lines.push(`${i % 2 ? '+' : '-'}${code(i)}`);
    patch.push({ oldStart: 1, newStart: 1, oldLines: LONG / 2, newLines: LONG / 2, lines: counted(lines) });
  } else
    for (let i = 0; patch.length * 8 < LONG; i += 20)
      patch.push({
        oldStart: i + 1,
        newStart: i + 1,
        oldLines: 7,
        newLines: 7,
        lines: counted([` ${code(i)}`, ` ${code(i + 1)}`, ` ${code(i + 2)}`, `-${code(i + 3)}`, `+${code(i + 3)}x`, ` ${code(i + 4)}`, ` ${code(i + 5)}`, ` ${code(i + 6)}`]),
      });
  const row = tool('Edit', { file_path: '/w/big.ts', old_string: 'value', new_string: 'valuex', replace_all: true }, { filePath: '/w/big.ts', structuredPatch: patch, replaceAll: true });
  return { row, reads: () => counts.reduce((sum, c) => sum + c.n, 0), lines: patch.reduce((sum, h) => sum + h.lines.length, 0) };
}

for (const how of ['hunks', 'one'])
  test(`24P2 (b): the first drawing of a diff of 50,000 lines (${how === 'one' ? 'one hunk' : '6,250 hunks'}) makes the 28 lines that show and reads each line once; later drawings read none; a find makes none`, () => {
    const { row, reads, lines } = long(how);
    const d = drive(conversation(3));
    d.draw();
    const [made, read] = [tally(), reads()];
    // (fold24: an edit is one line until it is unfolded: here it is before it comes, so
    // that its first drawing is the one with the diff, as it was.)
    d.v.open.set(ids.tool(d.v.key, row), true);
    d.news([row]);
    d.run(300);
    assert.equal(tally() - made, CAPS.diff, 'the lines made for the first drawing');
    // (Each line once to count the diff, and the page's own lines once more.)
    const first = reads() - read;
    assert.ok(first >= lines && first <= lines + 2 * CAPS.diff + 8, `${first} reads of ${lines} lines`);
    // Its head says the counts of all of them.
    assert.equal(describe(row, '/w', null).meta, how === 'one' ? '+25000 −25000' : '+6250 −6250');
    // Drawn again, folded and unfolded: nothing of the patch is read, nothing made.
    const [m2, r2] = [tally(), reads()];
    for (const open of [false, true]) {
      d.v.open.set(ids.tool(d.v.key, row), open);
      d.v.changed();
      d.draw();
      d.run(300);
    }
    assert.equal(tally() - m2, 0, 'lines made by the drawings after');
    assert.equal(reads() - r2, 0, 'reads by the drawings after');
    // A page more: that page, and the lines to it are read, not made.
    d.v.open.set(ids.all(ids.tool(d.v.key, row)), 1);
    d.v.changed();
    d.draw();
    d.run(300);
    assert.ok(tally() - m2 <= CAPS.diff + CAPS.page, `${tally() - m2} lines made for a page more`);
    assert.ok(reads() - r2 <= 2 * (CAPS.diff + CAPS.page) + 16, `${reads() - r2} reads for a page more`);
    // Paged to its end (500 pages on): the last page is made, the lines before it are
    // read by their first character and no more.
    const [m3, r3] = [tally(), reads()];
    d.v.open.set(ids.all(ids.tool(d.v.key, row)), 499);
    d.v.changed();
    d.draw();
    d.run(300);
    assert.ok(tally() - m3 <= 2 * CAPS.page, `${tally() - m3} lines made for the last page`);
    assert.ok(reads() - r3 <= lines + 2 * CAPS.page + 16, `${reads() - r3} reads for the last page`);
    // A find's reading: the words of every line (each read once more), and no line made.
    const [m4, r4] = [tally(), reads()];
    const read2 = rowTexts({ ...row, rev: 2 }, { key: d.v.key, cwd: d.v.cwd, home: d.v.home }).texts.find(t => t.name === 'diff');
    assert.equal(tally() - m4, 0, 'lines made by a find');
    assert.ok(reads() - r4 <= lines, `${reads() - r4} reads by a find`);
    assert.equal(read2.text.split('\n').length, how === 'one' ? LONG : LONG + 6249);
    assert.ok(read2.text.includes(code(LONG / 2)));
  });

test('24P2 (b): a Write of 50,000 lines and an Edit of 50,000 by its own two texts: the lines that show, and a find makes none', () => {
  const content = Array.from({ length: LONG }, (_, i) => code(i)).join('\n');
  const rows = {
    'a Write': [tool('Write', { file_path: '/w/big.ts', content }, { type: 'create', filePath: '/w/big.ts', content, structuredPatch: [] }), `${LONG} lines`],
    'an Edit': [tool('Edit', { file_path: '/w/big.ts', old_string: content, new_string: content.replace(/value7\d\d /g, 'other ') }, undefined), '+100 −100'],
  };
  for (const [what, [row, counts]] of Object.entries(rows)) {
    const d = drive(conversation(3));
    d.draw();
    const made = tally();
    // (fold24: unfolded before it comes, as above.)
    d.v.open.set(ids.tool(d.v.key, row), true);
    d.news([row]);
    d.run(300);
    assert.equal(tally() - made, CAPS.diff, `${what}: the lines made for the first drawing`);
    assert.equal(describe(row, '/w', null).meta, counts, what);
    const then = tally();
    rowTexts({ ...row, rev: 2 }, { key: d.v.key, cwd: d.v.cwd, home: d.v.home });
    assert.equal(tally() - then, 0, `${what}: lines made by a find`);
  }
});

test('24P2: one diff serves the head, the body and a find of a call; a new answer or a new input is another diff', () => {
  const row = tool('Edit', { file_path: '/w/a', old_string: 'a', new_string: 'b' }, { structuredPatch: [hunk(1, ['-a', '+b'])] });
  const first = tools.diffOf(row);
  assert.equal(tools.diffOf(row), first);
  assert.equal(tools.diffOf({ ...row }), first, 'the same call under another row');
  // The store puts a new record in the answer's place, and in the input's.
  row.result = { content: 'ok', structured: { structuredPatch: [hunk(1, ['-a', '+b', '+c'])] } };
  assert.deepEqual(tools.diffOf(row).stats, { added: 2, removed: 1 });
  const asked = tool('Edit', { old_string: 'a', new_string: 'b\nc' }, undefined);
  assert.deepEqual(tools.diffOf(asked).stats, { added: 2, removed: 1 });
  asked.input = { old_string: 'a', new_string: 'b' };
  assert.deepEqual(tools.diffOf(asked).stats, { added: 1, removed: 1 });
  // The same input under another tool's name is another diff (a Write's lines).
  const input = { content: 'x\ny', old_string: 'x', new_string: 'x\ny' };
  assert.equal(tools.diffOf(tool('Edit', input, undefined)).count, 2);
  assert.equal(tools.diffOf(tool('Write', input, undefined)).stats.added, 2);
  assert.equal(asText(tools.diffOf(tool('Write', input, undefined)).lines()[0].text), 'x');
});

test('24P2: a card still gets every line at once (`diffLines`), the lines the plain rule makes', () => {
  const row = tool('Edit', { old_string: 'a\nb', new_string: 'a\nc' }, undefined);
  assert.deepEqual(tools.diffLines(row), plainLines(row));
  assert.deepEqual(tools.diffLines({ name: 'Write', input: { content: 'a\nb' }, result: null }), plainLines({ name: 'Write', input: { content: 'a\nb' }, result: null }));
});
