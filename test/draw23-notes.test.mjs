// tools/test.sh node test/draw23-notes.test.mjs
// 23P4: a plain note's lines (rowparts.js `noticeLines`) were made by splitting the whole
// text, each time the row is drawn or read: a note of 100,000 lines was 6 to 7 ms a
// frame. The first lines are cut out of the text and the rest counted where they end.
// Held by counts: what it answers is what the plain rule answers, and no text is split.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, words } from './stubs/heavy.mjs';

await import('../mod/main.js');
const { CAPS, noticeLines, rowTexts } = await import('../mod/rowparts.js');
const { grouped } = await import('../mod/format.js');

// The rule as it was written: the test's own copy, plain.
function plainly(text) {
  const all = String(text).split('\n');
  const more = all.length - CAPS.notice;
  return more > 0
    ? [
        ...all.slice(0, CAPS.notice),
        `… ${grouped(more)} more ${more === 1 ? 'line is' : 'lines are'} not shown`,
      ]
    : all;
}

// What `f` splits and cuts while it runs: [texts split, pieces cut out].
function counted(f) {
  const { split, slice } = String.prototype;
  const count = [0, 0];
  String.prototype.split = function (...args) {
    count[0] += 1;
    return split.apply(this, args);
  };
  String.prototype.slice = function (...args) {
    count[1] += 1;
    return slice.apply(this, args);
  };
  try {
    f();
  } finally {
    String.prototype.split = split;
    String.prototype.slice = slice;
  }
  return count;
}

test('23P4: the lines of a note are what the plain rule says, for every count of lines around the cap and every way a text ends', () => {
  const line = i =>
    i % 7 === 3 ? '' : i % 5 === 2 ? `line ${i}\r` : `line ${i}`;
  for (let n = 0; n <= CAPS.notice * 2 + 3; n += 1)
    for (const tail of ['', '\n', '\n\n', ' ']) {
      const text =
        Array.from({ length: n }, (_, i) => line(i)).join('\n') + tail;
      assert.deepEqual(
        noticeLines({ text }),
        plainly(text),
        `${n} lines, ending ${JSON.stringify(tail)}`
      );
    }
  for (const text of [
    '',
    '\n',
    'a',
    undefined,
    null,
    17,
    '\n'.repeat(CAPS.notice),
    '\n'.repeat(CAPS.notice + 1),
  ])
    assert.deepEqual(
      noticeLines({ text }),
      plainly(text),
      JSON.stringify(text)
    );
  // The cut is said in these words (test/b22-rows.test.mjs).
  const said = n =>
    noticeLines({ text: Array.from({ length: n }, () => 'x').join('\n') }).at(
      -1
    );
  assert.equal(said(CAPS.notice + 1), '… 1 more line is not shown');
  assert.equal(said(CAPS.notice + 20), '… 20 more lines are not shown');
  // (23W7: the number grouped as every other count is, and what it says of the lines.)
  assert.equal(said(100000), '… 99,960 more lines are not shown');
  assert.equal(100000 - CAPS.notice, 99960);
});

test('23P4: a note of 100,000 lines: no text is split, and no more lines are cut out of it than show', () => {
  const text = Array.from({ length: 100000 }, (_, i) => `line ${i}`).join('\n');
  let lines;
  const [splits, cuts] = counted(() => (lines = noticeLines({ text })));
  assert.equal(lines.length, CAPS.notice + 1);
  assert.equal(splits, 0, 'the text is not split');
  assert.equal(cuts, CAPS.notice, 'one piece for each line that shows');
  // A short note: each of its lines, once.
  const short = counted(() => noticeLines({ text: 'a\nb\nc' }));
  assert.deepEqual(short, [0, 3]);
});

test('23P4: the row of such a note shows its first lines and says how many more there are; a find reads the same', () => {
  const text = Array.from({ length: 100000 }, (_, i) => `seen ${i}`).join('\n');
  const row = {
    id: 'n1',
    kind: 'notice',
    subtype: 'task',
    status: 'event',
    rev: 1,
    text,
  };
  const d = drive([...conversation(3), row]);
  d.draw();
  d.run(500);
  const said = words(callsOf(d, row));
  const shown = said.filter(
    word => word.startsWith('seen ') || word.startsWith('… ')
  );
  assert.deepEqual(shown, [
    ...Array.from({ length: CAPS.notice }, (_, i) => `seen ${i}`),
    '… 99,960 more lines are not shown',
  ]);
  assert.equal(rowTexts(row, { key: d.v.key }).texts[0].text, shown.join('\n'));
});
