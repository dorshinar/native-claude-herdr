// tools/test.sh node test/fold25-click.test.mjs
// 25B1: a run's line was drawn only by the frame that reached the run's first row, and a
// frame draws forty children from the conversation's end. He clicked the line of a run
// of a hundred calls: the line he clicked was gone, the top row was call 64 under "Show
// earlier (64 more)", and nothing in sight folded the run again.
// What holds now:
// - the line stays where he clicked it, the rows over it as they were, and the run's
//   FIRST calls come under it (a click that opens a list shows the list from its first
//   item, under the thing that was clicked); what a frame has no room for is left out
//   with the newest rows, behind "Show later";
// - one more click on it folds the run, and the conversation is as it was;
// - on every later page of the run its line stands over the page's first row, by the
//   same name, and a click there folds the run with the line still where it was.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  failed,
  kids,
  lineSays,
  person,
  words,
} from './stubs/fold24.mjs';

const { Scroll, MAX_ROWS } = await import('../mod/scroll.js');

const LINE = 'fold:tool:c1';
const calls = (n, from = 1) =>
  Array.from({ length: n }, (_, i) =>
    call(from + i, (from + i) % 3 ? 'Bash' : 'Read')
  );
const said = size =>
  `${size.toLocaleString('en-US')} tool calls: Bash ×${(size - Math.floor(size / 3)).toLocaleString('en-US')}, Read ×${Math.floor(size / 3).toLocaleString('en-US')}`;
// Turns before the one at hand: `n` questions, an answer to each.
const talk = n =>
  Array.from({ length: n }, (_, i) => [
    person(9000 + i),
    words(9500 + i),
  ]).flat();
// px from the view's top edge down to a child's, by the child's name.
const yOf = (d, name) =>
  d.area.topOf(d.v.pos.keys.indexOf(`row-${name}`)) - d.area.top;
const settle = d => {
  d.run(300);
  d.draw();
};

for (const size of [45, 100, 1000])
  test(`25B1: a click on the line of a run of ${size}: the line stays where it is, the run's first calls under it; one more click and all is as it was`, () => {
    const rows = [
      person(0),
      ...calls(size),
      words(5000),
      person(5001),
      words(5002),
    ];
    const d = drive(rows);
    const before = kids(d);
    assert.deepEqual(before, ['u0', LINE, 'a5000', 'u5001', 'a5002']);
    const y = yOf(d, LINE);
    const place = d.place();
    d.click(LINE);
    settle(d);
    const seen = kids(d);
    // (It was: 40 children, the first tool:c64 under "Show earlier (64 more)", no line.)
    assert.deepEqual(seen.slice(0, 5), [
      'u0',
      LINE,
      'tool:c1',
      'tool:c2',
      'tool:c3',
    ]);
    assert.equal(d.seen.earlier, 0);
    assert.equal(yOf(d, LINE), y, 'the line is where he clicked it');
    assert.deepEqual(d.place(), place, 'and the view where it was');
    assert.ok(seen.length <= MAX_ROWS, `${seen.length} children`);
    // The rows a frame has no room for are the newest, a page away (a line each: the
    // run's own line, which that page draws again, is on this page already).
    assert.equal(d.seen.later, Math.max(0, rows.length - (MAX_ROWS - 1)));
    assert.equal(lineSays(d, LINE), said(size), 'the line says its whole run');
    d.click(LINE);
    settle(d);
    assert.deepEqual(kids(d), before);
    assert.equal(yOf(d, LINE), y);
    assert.equal(d.seen.later, 0);
    assert.equal(d.atEnd(), true, 'the end is in view');
    assert.equal(d.seen.latest, false, 'and followed again');
  });

test('25B1: the same in a long conversation, the frame full before the click: every row over the line stays', () => {
  const rows = [
    ...talk(30),
    person(0),
    ...calls(100),
    words(5000),
    person(5001),
    words(5002),
  ];
  const d = drive(rows);
  const before = kids(d);
  assert.equal(before.length, 40);
  const at = before.indexOf(LINE);
  assert.equal(at, 36);
  const y = yOf(d, LINE);
  const earlier = d.seen.earlier;
  d.click(LINE);
  settle(d);
  const seen = kids(d);
  assert.deepEqual(seen.slice(0, at + 1), before.slice(0, at + 1));
  assert.deepEqual(seen.slice(at + 1, at + 4), [
    'tool:c1',
    'tool:c2',
    'tool:c3',
  ]);
  assert.equal(seen.length, MAX_ROWS);
  assert.equal(d.seen.earlier, earlier);
  assert.equal(yOf(d, LINE), y);
  d.click(LINE);
  settle(d);
  assert.deepEqual(kids(d), before);
  assert.equal(yOf(d, LINE), y);
  assert.equal(d.atEnd(), true);
});

test('25B1: on every later page of an unfolded run its line stands over the first row, by one name, and says the whole run', () => {
  const rows = [
    person(0),
    ...calls(200),
    words(5000),
    person(5001),
    words(5002),
  ];
  const d = drive(rows);
  d.click(LINE);
  settle(d);
  let pages = 0;
  while (d.seen.later > 0) {
    d.click('later');
    settle(d);
    pages += 1;
    const seen = kids(d);
    assert.ok(
      seen.length <= MAX_ROWS,
      `page ${pages}: ${seen.length} children`
    );
    const first = seen.find(id => id.startsWith('tool:'));
    assert.ok(first, `page ${pages} draws calls of the run`);
    assert.equal(
      seen.filter(id => id.startsWith('fold:')).join(' '),
      LINE,
      `page ${pages}`
    );
    assert.equal(
      seen[seen.indexOf(first) - 1],
      LINE,
      `page ${pages}: the line over ${first}`
    );
    assert.equal(lineSays(d, LINE), said(200), `page ${pages}`);
    assert.ok(pages < 20);
  }
  assert.ok(pages >= 3, `${pages} pages`);
  assert.equal(kids(d).at(-1), 'a5002');
});

test('25B1: one click folds the run from a later page of it: the line is where it was, the conversation goes on under it', () => {
  const rows = [
    person(0),
    ...calls(200),
    words(5000),
    person(5001),
    words(5002),
  ];
  const d = drive(rows);
  d.click(LINE);
  settle(d);
  d.click('later');
  settle(d);
  d.click('later');
  settle(d);
  assert.equal(kids(d)[0], LINE);
  assert.notEqual(kids(d)[1], 'tool:c1');
  // He goes up to the line at the page's top.
  d.scroll(100_000);
  settle(d);
  const y = yOf(d, LINE);
  assert.ok(y >= 0 && y < 200, `the line is in view (${y})`);
  d.click(LINE);
  settle(d);
  // (The window begins at the run: its line the first child still, "Show earlier" for
  // the rows before it.)
  assert.deepEqual(kids(d), [LINE, 'a5000', 'u5001', 'a5002']);
  assert.equal(yOf(d, LINE), y, 'the line is where he clicked it');
  assert.equal(d.seen.earlier, 1);
  assert.equal(d.seen.later, 0);
  // Unfolded again from there: the run's first calls under the line.
  d.click(LINE);
  settle(d);
  assert.deepEqual(kids(d).slice(0, 3), [LINE, 'tool:c1', 'tool:c2']);
  assert.equal(yOf(d, LINE), y);
  // "Show earlier" lets go of it: the row before the run is drawn.
  d.click('earlier');
  settle(d);
  assert.deepEqual(kids(d).slice(0, 3), ['u0', LINE, 'tool:c1']);
  assert.equal(d.seen.earlier, 0);
});

test('25B1: Ctrl+O over a long run: its line stands over the oldest call drawn, and one click folds the run', () => {
  const rows = [
    person(0),
    ...calls(100),
    words(5000),
    person(5001),
    words(5002),
  ];
  const d = drive(rows);
  d.v.toggleDetails(d.cx);
  settle(d);
  // (scroll26, 26H2: his message, which he read at the top edge, is on the page still,
  // with the run's line and its first calls under it, as F41 has it for "/tools
  // open". The page was the last forty children: the end's page, which is where
  // "Latest" takes him.)
  assert.deepEqual(kids(d).slice(0, 3), ['u0', LINE, 'tool:c1']);
  d.click('latest');
  settle(d);
  const seen = kids(d);
  // (It was: forty children, the first tool:c64, no line.)
  assert.equal(seen.length, 40);
  assert.equal(seen[0], LINE);
  assert.equal(seen[1], 'tool:c65');
  // (His message and 64 calls: the run's line is on this page.)
  assert.equal(d.seen.earlier, 65);
  d.scroll(100_000);
  settle(d);
  d.click(LINE);
  settle(d);
  assert.deepEqual(kids(d), [LINE, 'a5000', 'u5001', 'a5002']);
  assert.equal(lineSays(d, LINE), said(100));
});

test('25B1: a folded run with more rows in sight than a frame draws has its line over the oldest one drawn', () => {
  const rows = [
    person(0),
    ...calls(3),
    ...Array.from({ length: 60 }, (_, i) => failed(10 + i)),
    words(5000),
  ];
  const d = drive(rows);
  const seen = kids(d);
  // (It was "Show earlier" over forty failed calls and no line: the line came with the
  // page that reached the run's first row.)
  assert.equal(seen.length, 40);
  assert.deepEqual(seen.slice(0, 2), [LINE, 'tool:c32']);
  assert.equal(lineSays(d, LINE), '63 tool calls, 60 failed: Bash ×62, Read');
});

test('25B1: calls that come while he reads the first page of the run he unfolded leave the line and the page as they are', () => {
  const rows = [person(0), ...calls(100)];
  const d = drive(rows);
  assert.deepEqual(kids(d), ['u0', LINE]);
  d.click(LINE);
  settle(d);
  const page = kids(d);
  assert.deepEqual(page.slice(0, 3), ['u0', LINE, 'tool:c1']);
  const later = d.seen.later;
  assert.ok(later > 0);
  for (let n = 101; n <= 110; n += 1) {
    d.news([call(n)]);
    settle(d);
    assert.deepEqual(kids(d), page, `at call ${n}`);
  }
  assert.equal(d.seen.later, later + 10);
  assert.equal(lineSays(d, LINE), '110 tool calls: Bash ×77, Read ×33');
});

test('25B1: a short run unfolded in a full frame while the end is followed: the rows over the line stay, and nothing is paged away', () => {
  const rows = [
    ...talk(30),
    person(0),
    ...calls(5),
    ...talk(15).map(row => ({ ...row, id: `x${row.id}` })),
  ];
  const d = drive(rows);
  const before = kids(d);
  assert.equal(before.length, 40);
  const at = before.indexOf(LINE);
  assert.ok(at > 0);
  // He goes up to where the line is.
  d.scroll(-yOf(d, LINE) + 150);
  settle(d);
  assert.deepEqual(kids(d), before);
  const y = yOf(d, LINE);
  assert.ok(y > 0 && y < 400, `the line is in view (${y})`);
  d.click(LINE);
  settle(d);
  const seen = kids(d);
  assert.deepEqual(seen.slice(0, at + 1), before.slice(0, at + 1));
  assert.deepEqual(seen.slice(at + 1, at + 6), [
    'tool:c1',
    'tool:c2',
    'tool:c3',
    'tool:c4',
    'tool:c5',
  ]);
  assert.deepEqual(seen.slice(at + 6), before.slice(at + 1));
  assert.equal(d.seen.later, 0);
  assert.equal(yOf(d, LINE), y);
});

test('25B1: in the look before, the line of a long run of quiet steps of an earlier turn stays at its click as well', () => {
  const rows = [
    person(0),
    ...Array.from({ length: 100 }, (_, i) => call(1 + i, 'Read')),
    words(5000),
    person(5001),
    words(5002),
  ];
  const d = drive(rows);
  d.v.showTools(true, d.cx);
  settle(d);
  assert.deepEqual(kids(d), ['u0', LINE, 'a5000', 'u5001', 'a5002']);
  const y = yOf(d, LINE);
  d.click(LINE);
  settle(d);
  assert.deepEqual(kids(d).slice(0, 3), ['u0', LINE, 'tool:c1']);
  assert.equal(yOf(d, LINE), y);
  assert.equal(lineSays(d, LINE), '100 steps Read ×100');
});

test('25B1: a run unfolded where the frame has no room under its line (the line is the last of all a frame draws): the line stays, twenty of its calls under it, and rows leave at the window’s top', () => {
  const second = Array.from({ length: 30 }, (_, i) => call(200 + i));
  const rows = [
    person(0),
    ...calls(76),
    words(100),
    ...second,
    words(300),
    person(301),
  ];
  const d = drive(rows);
  assert.deepEqual(kids(d), [
    'u0',
    LINE,
    'a100',
    'fold:tool:c200',
    'a300',
    'u301',
  ]);
  d.click(LINE);
  settle(d);
  // The first run unfolded: the second run's line is the eightieth child.
  const before = kids(d);
  assert.equal(before.length, MAX_ROWS);
  assert.equal(before.at(-1), 'fold:tool:c200');
  assert.equal(d.seen.later, 2);
  // He goes down to it and clicks it.
  d.scroll(-100_000);
  settle(d);
  const y = yOf(d, 'fold:tool:c200');
  d.click('fold:tool:c200');
  settle(d);
  const seen = kids(d);
  const at = seen.indexOf('fold:tool:c200');
  // (It was: the line he clicked gone behind "Show later (32 newer)".)
  assert.ok(at > 0, 'the line he clicked is there');
  assert.deepEqual(
    seen.slice(at + 1),
    second.slice(0, 20).map(row => row.id),
    'and the run’s first twenty calls under it'
  );
  assert.equal(seen.length, MAX_ROWS);
  // (Ten calls of the run and two rows.)
  assert.equal(d.seen.later, 12);
  // The rows over it, the last forty and more: the ones that were.
  assert.deepEqual(seen.slice(at - 50, at), before.slice(-51, -1));
  assert.equal(seen[0], LINE, 'the first run’s line over its oldest call drawn');
  assert.ok(d.seen.earlier > 0);
  assert.equal(yOf(d, 'fold:tool:c200'), y, 'the line is where he clicked it');
});

test('25B1: the window after a run folds or unfolds (scroll.js `put`): it begins where it did and holds what a frame can draw; with rows left out, what it held', () => {
  // `rows`: how many children each row is.
  const asDrawn = rows => ({
    held: (top, most, upTo = rows.length) => {
      let n = 0;
      let until = top;
      while (until < upTo && n + rows[until] <= most) {
        n += rows[until];
        until += 1;
      }
      return { n, until };
    },
  });
  const fresh = (count, rows) => {
    const pos = new Scroll();
    pos.window(count);
    pos.asDrawn = asDrawn(rows);
    return pos;
  };
  // The end followed; a run unfolds to a hundred under the window's first row.
  const big = fresh(104, Array.from({ length: 104 }, () => 1));
  big.put(0);
  assert.deepEqual([big.limit, big.skip, big.following], [MAX_ROWS, 24, false]);
  // Folded again: everything from the window's first row on is five children.
  big.asDrawn = asDrawn([1, 1, ...Array.from({ length: 99 }, () => 0), 1, 1, 1]);
  big.put(0);
  assert.deepEqual([big.limit, big.skip], [big.tail, 0]);
  // A find's row: the window is the find's until something lets go of it.
  const kept = fresh(300, Array.from({ length: 300 }, () => 1));
  kept.holdAt(120, 8);
  kept.put(120);
  assert.deepEqual([kept.floor, kept.kept], [120, true]);
});
