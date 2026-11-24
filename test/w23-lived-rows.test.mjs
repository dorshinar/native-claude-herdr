// tools/test.sh node test/w23-lived-rows.test.mjs
// 23T6, the two of the six that need the pane's own scrolling and a row's own view
// (test/drive.mjs; the others are in test/w23-lived.test.mjs):
//   M096 main.js `render` (`pos.skip > 0`): paged back to the most rows a pane draws,
//        then ONE new row: neither the row nor "Show later (1 newer)" was drawn;
//   M217 transcript.js `inPages` (`els.slice(from, upTo)`): a block unfolded past its
//        first page drew the first line of each next page twice.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, read, words } from './stubs/heavy.mjs';

const { CAPS, ids } = await import('../mod/rowparts.js');
const { MAX_ROWS } = await import('../mod/scroll.js');

test('23T6 M096: paged back to the most rows a frame draws, then one new row: "Show later (1 newer)" stands for it', () => {
  const d = drive(conversation(300));
  d.run(2000);
  d.scroll(100000);
  d.click('earlier');
  assert.equal(d.v.pos.limit, MAX_ROWS, 'as many rows as a frame draws');
  assert.equal(d.seen.later, 0);
  const said = () => words(d.seen.calls);
  assert.ok(!said().some(word => word.startsWith('Show later')));
  // One row comes: it is not drawn (no row leaves the top under his eyes), and the line
  // says there is one.
  d.news([{ id: 'new-1', kind: 'text', rev: 1, text: 'the one new answer' }]);
  d.run(500);
  assert.equal(d.v.pos.skip, 1);
  assert.equal(d.seen.later, 1);
  assert.deepEqual(
    said().filter(word => word.startsWith('Show later')),
    ['Show later (1 newer)']
  );
  assert.ok(!d.seen.names.includes('new-1'), 'the new row is not among those drawn');
  // A second one: two.
  d.news([{ id: 'new-2', kind: 'text', rev: 1, text: 'another' }]);
  d.run(500);
  assert.deepEqual(
    said().filter(word => word.startsWith('Show later')),
    ['Show later (2 newer)']
  );
  // The line is the way to them.
  d.click('later');
  d.run(500);
  assert.equal(d.seen.later, 0);
  assert.ok(d.seen.names.includes('new-2'));
});

test('23T6 M217: a block unfolded page by page: each of its lines is drawn once, across every page boundary', () => {
  const total = CAPS.code + 3 * CAPS.page + 7;
  // (A file of no language: each line is one piece of the drawing.)
  const all = Array.from({ length: total }, (_, i) => `line ${String(i + 1).padStart(4, '0')} of the notes`);
  const row = read('pages', {}, 1);
  row.input.file_path = '/w/notes/pages.txt';
  Object.assign(row.result.structured.file, {
    filePath: '/w/notes/pages.txt',
    content: all.join('\n'),
    numLines: total,
    totalLines: total,
  });
  assert.equal(all.length, total);
  assert.equal(new Set(all).size, total, 'every line of the file is its own');
  for (const pages of [1, 2, 3, 4]) {
    const d = drive([...conversation(3), row]);
    d.v.open.set(ids.tool(d.v.key, row), true);
    d.v.open.set(ids.all(ids.tool(d.v.key, row)), pages);
    d.draw();
    d.run(500);
    const said = words(callsOf(d, row));
    const counts = new Map();
    for (const word of said) if (all.includes(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
    const twice = [...counts].filter(([, n]) => n !== 1);
    assert.deepEqual(twice, [], `${pages} pages: a line drawn more than once`);
    // What shows: with one page open the lines that show folded and the first page (two
    // boxes: the boundary); with more, the last page alone (the earlier ones fold away).
    const from = pages > 1 ? CAPS.code + (pages - 1) * CAPS.page : 0;
    const to = Math.min(total, CAPS.code + pages * CAPS.page);
    assert.deepEqual(
      said.filter(word => counts.has(word)),
      all.slice(from, to),
      `${pages} pages: lines ${from + 1} to ${to}, each once and in order`
    );
    // …and the boxes they stand in (one for the lines that show folded, one a page):
    // each line's element is in one box, so the boxes hold as many as there are lines.
    // (An element put into two boxes is drawn twice by the kit, and described once: the
    // words above do not see it.)
    const calls = callsOf(d, row);
    const boxes = [];
    calls.forEach(([name, args], i) => {
      if (name !== 'id' || !/:page:\d+$/.test(String(args[0]))) return;
      const held = calls.slice(i + 1, i + 4).find(([n]) => n === 'children');
      boxes.push([String(args[0]).replace(/^.*:page:/, ''), held[1][0]]);
    });
    const inBoxes = boxes.flatMap(([, els]) => els);
    assert.equal(inBoxes.length, to - from, `${pages} pages: ${boxes.map(([n, els]) => `box ${n}: ${els.length}`).join(', ')}`);
    if (pages === 1)
      assert.deepEqual(
        boxes.map(([n, els]) => [n, els.length]),
        [
          ['0', CAPS.code],
          ['1', CAPS.page],
        ]
      );
  }
});
