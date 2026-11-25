// tools/test.sh node test/fold25b-click.test.mjs
// What pass 25's second wave left open around a click on a run's line (25T1, the tests
// lens' mutants f17 and f18, and what 25C1's pages laid bare):
// - a run folded from a later page of it and unfolded again: the view jumped to the call
//   that had been at the top edge before the fold (mod/scroll.js kept it as "where he
//   reads" though the fold had taken it from the frame), and the line he clicked was
//   gone from under the pointer. Seen at one "Show later"; fold25's own test stood two
//   pages down, where that call was not among the ones the unfolding draws;
// - f18 (transcript.js `turnRun`: `top <= now.end`): a run folded from the page that
//   begins at its LAST call;
// - f17 (scroll.js `span`: `count - this.skip`): a click on a run's line where rows are
//   left out under a page that is not full holds what the page held, and brings no row
//   from behind "Show later" for being clicked;
// - 25C5: the count the window is moved by (`Scroll.held`, transcript.js `heldFrom`) says
//   what the frame draws, page by page, in worlds with every kind of child.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { call, failed, kids, person, thought, words } from './stubs/fold24.mjs';

const { Scroll, MAX_ROWS } = await import('../mod/scroll.js');
const { recentRows } = await import('../mod/transcript.js');

const LINE = 'fold:tool:c1';
const calls = (n, from = 1) =>
  Array.from({ length: n }, (_, i) => call(from + i));
const talk = (n, from = 9000) =>
  Array.from({ length: n }, (_, i) => [
    person(from + i),
    words(from + 500 + i),
  ]).flat();
// px from the view's top edge down to a child's, by the child's name.
const yOf = (d, name) =>
  d.area.topOf(d.v.pos.keys.indexOf(`row-${name}`)) - d.area.top;
const settle = d => {
  d.run(300);
  d.draw();
};

for (const pages of [1, 2, 3])
  test(`a run folded from its page ${pages + 1} and unfolded again: the line stays where he clicked it, both times`, () => {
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
    for (let n = 0; n < pages; n += 1) {
      d.click('later');
      settle(d);
    }
    assert.equal(kids(d)[0], LINE);
    assert.notEqual(kids(d)[1], 'tool:c1', 'a later page of the run');
    // He goes up to the line at the page's top, and folds the run.
    d.scroll(100_000);
    settle(d);
    const y = yOf(d, LINE);
    assert.ok(y >= 0 && y < 200, `the line is in view (${y})`);
    d.click(LINE);
    settle(d);
    assert.deepEqual(kids(d), [LINE, 'a5000', 'u5001', 'a5002']);
    assert.equal(yOf(d, LINE), y);
    // And unfolds it: the run's first calls under the line, the line under his pointer.
    // (It was 4,000 px up, out of the view: the view had gone to the call that was at
    // the top edge before the fold.)
    d.click(LINE);
    settle(d);
    assert.deepEqual(kids(d).slice(0, 3), [LINE, 'tool:c1', 'tool:c2']);
    assert.equal(yOf(d, LINE), y, 'the line is where he clicked it');
    assert.equal(d.first(), 'tool:c1', 'and the view on the run’s first call');
  });

test('f18: a run folded from the page that begins at its last call: the line is the page’s first child still, nothing comes over it', () => {
  // With everything unfolded (Ctrl+O) the frame is the conversation's last forty
  // children: the run's last call, its line over it, and the 38 rows after the run.
  const rows = [
    person(0),
    ...calls(100),
    words(5000),
    ...talk(18),
    words(5999),
  ];
  const d = drive(rows);
  d.v.toggleDetails(d.cx);
  settle(d);
  assert.equal(kids(d).length, 40);
  assert.deepEqual(kids(d).slice(0, 3), [LINE, 'tool:c100', 'a5000']);
  d.scroll(100_000);
  settle(d);
  const y = yOf(d, LINE);
  d.click(LINE);
  settle(d);
  // (With `top < now.end` the window did not begin at the run: his message before the
  // run was drawn over the line he had clicked.)
  assert.deepEqual(kids(d).slice(0, 2), [LINE, 'a5000']);
  assert.equal(kids(d).length, 39);
  assert.equal(yOf(d, LINE), y, 'the line is where he clicked it');
  assert.equal(d.seen.earlier, 1, 'his message before the run is a page away');
});

test('f17: the window after a click on a run’s line holds what it held, or what it is when following: not all a frame can draw', () => {
  // Sixty rows a window; a find left the window at rows 100 to 149, and 150 newer ones
  // out. The click changes no row's shape here (`held`: a row each): the window grows
  // to the sixty it is when following, and no further.
  const s = new Scroll();
  s.rows(60);
  s.window(300);
  s.holdAt(100, 49);
  // (scroll26: the find's window is counted in children, its row, the 49 under it and
  // one for the line of a run it may stand in; `span` is `put`.)
  assert.deepEqual(s.window(300), {
    limit: 51,
    skip: 149,
    floor: 100,
    until: 151,
  });
  s.put(100);
  // (With `held(MAX_ROWS, count)` for what it held: [80, 120], thirty rows from behind
  // "Show later" for a click that unfolded nothing.)
  assert.deepEqual([s.limit, s.skip, s.floor], [60, 140, 100]);
  // What it held is more than a window when following: it holds that, to the row.
  const t = new Scroll();
  t.window(300);
  t.holdAt(100, 69);
  assert.equal(t.window(300).until, 171);
  t.put(100);
  assert.deepEqual([t.limit, t.skip], [71, 129]);
  assert.ok(t.limit <= MAX_ROWS);
});

test('f17: in the page a find left, a click on a run’s line brings the run’s calls and no row from behind "Show later"', async () => {
  const rows = [
    ...conversation(60),
    words(6000, 'The needle is here.'),
    person(7000),
    ...calls(50),
    words(7001),
    ...conversation(140, { tag: 'x' }),
  ];
  const d = drive(rows, { rowH: 60 });
  await d.command('find:needle is here');
  d.run(2000);
  d.draw();
  const before = kids(d);
  assert.equal(before[0], 'a6000', 'the window begins at the row found');
  // (scroll26: a find's window is counted in children, 17 of them: the run's line is
  // one, and fourteen rows stand after it. It was counted in rows, and ended inside
  // the run.)
  assert.equal(before[2], LINE);
  assert.equal(before.at(-1), 'ax12');
  const later = d.seen.later;
  assert.ok(later > 100, `${later} newer rows left out`);
  d.click(LINE);
  settle(d);
  const now = kids(d);
  assert.deepEqual(now.slice(0, 5), [
    'a6000',
    'u7000',
    LINE,
    'tool:c1',
    'tool:c2',
  ]);
  assert.equal(now.length, before.length + 50, 'the run’s fifty calls came');
  // (With all a frame can draw for what the window held: fourteen rows more under it.)
  assert.equal(now.at(-1), 'ax12', 'the page ends where it ended');
  assert.equal(d.seen.later, later);
});

// -- 25C5: one walk of what a frame draws ----------------------------------------------------------

// Every kind of child and of no child: rows, a folded run with calls that failed in it,
// an unfolded run, an answer of no word in a run and outside one, a thought with no
// word, runs back to back, a turn's end that shows nothing (a slash command's) and one
// that shows how long the turn took.
const turn = (n, more) => ({ id: `turn:${n}`, kind: 'turn', rev: 1, ...more });
const blank = n => ({
  id: `a${n}`,
  kind: 'text',
  rev: 1,
  text: '\n\n',
  streaming: false,
});
function mixed() {
  return [
    ...conversation(50),
    person(1000),
    ...Array.from({ length: 90 }, (_, i) =>
      i % 7 === 3 ? failed(i + 1) : call(i + 1)
    ),
    words(1001),
    blank(1002),
    turn(1003, { local: true }),
    person(2000),
    ...calls(30, 1001),
    blank(2001),
    ...calls(30, 1031),
    thought(2002, { text: '' }),
    words(2003),
    blank(2004),
    turn(2005, { ms: 4200, cost: 0.02 }),
    person(3000),
    ...calls(120, 2001),
    words(3001),
    ...conversation(30, { tag: 'x' }),
  ];
}

test('25C5: the count the window is moved by says what the frame draws: on every page, both ways, with a run unfolded on the way', () => {
  const rows = mixed();
  const d = drive(rows, { rowH: 60 });
  let pages = 0;
  const agree = where => {
    pages += 1;
    const pos = d.v.pos;
    const drawn = kids(d);
    const until = rows.length - pos.skip;
    // The rows from the frame's first on, as children: all of them, and no more.
    const { n, until: end } = pos.held(pos.before, MAX_ROWS + 5, until);
    assert.deepEqual(
      [n, end],
      [drawn.length, until],
      `${where}: ${drawn.length} children drawn from row ${pos.before} to ${until}`
    );
    // And one child less ends before the last row drawn.
    const short = pos.held(pos.before, drawn.length - 1, until);
    assert.ok(
      short.until < until && short.n < drawn.length,
      `${where}: one less`
    );
  };
  agree('at the end');
  const turn = way => {
    while (d.seen[way] > 0) {
      d.click(way);
      settle(d);
      agree(`"Show ${way}", page ${pages}`);
      assert.ok(pages < 80);
    }
  };
  turn('earlier');
  turn('later');
  // The last run unfolded by its line, and the pages of it.
  d.click('fold:tool:c2001');
  settle(d);
  agree('the run unfolded');
  turn('later');
  turn('earlier');
  // Everything unfolded (Ctrl+O).
  d.v.toggleDetails(d.cx);
  settle(d);
  agree('Ctrl+O');
  turn('later');
  turn('earlier');
  // (scroll26: 25, where the same clicks were a page or two more: "Show later" ends
  // the page 40 children further down and keeps what a frame can still draw of it.)
  assert.ok(pages >= 25, `${pages} pages`);
});

// One frame of rows that all lost their view (as test/fold24-behind.test.mjs has it):
// which rows the drawing asked a view for, and how often each was asked whether its
// view was lost: once by the drawing, once more by the count for each row it takes as
// drawn.
function frame(v, rows, limit) {
  const mounted = [];
  const asked = new Map();
  const views = {
    mount(row) {
      mounted.push(row.id);
      return null;
    },
    plain(row) {
      asked.set(row.id, (asked.get(row.id) ?? 0) + 1);
      return true;
    },
    want: () => false,
  };
  recentRows(v, rows, { limit, budget: Infinity, calls: 200_000, views });
  globalThis.__kit.calls.length = 0;
  return { mounted, asked };
}

test('25C5: the count of the rows whose view was lost takes as drawn the rows the frame draws, where the frame’s newest row is a row of a run', () => {
  // The run ends the conversation, its last call failed: the frame's first step comes
  // into the run there, and the run's line is a child with it.
  const rows = [
    person(0),
    words(1),
    words(2),
    call(3),
    failed(4),
    call(5),
    failed(6),
    call(7),
    failed(8),
  ];
  const d = drive([person(0)]);
  for (const limit of [400, 6, 5, 4, 3, 2, 1]) {
    const { mounted, asked } = frame(d.v, rows, limit);
    for (const row of rows) {
      const drawn = mounted.includes(row.id);
      assert.equal(
        asked.get(row.id) ?? 0,
        drawn ? 2 : 0,
        `room for ${limit}: ${row.id} ${drawn ? 'is drawn' : 'is not drawn'}`
      );
    }
    // (The line is one of the frame's children: a frame of `limit` draws one row less.)
    if (limit > 1 && limit < 7)
      assert.equal(mounted.length, limit - 1, `room for ${limit}`);
  }
});

test('25C5: a row that shows nothing is no child and is held whatever the room: by the count the window is moved by, and by the frame that ends before it', () => {
  const rows = [person(0), words(1), words(2), blank(3), blank(4)];
  const d = drive(rows);
  assert.deepEqual(kids(d), ['u0', 'a1', 'a2']);
  // Three children hold all five rows; two hold the first two and no more.
  assert.deepEqual(d.v.pos.held(0, 3, rows.length), { n: 3, until: 5 });
  assert.deepEqual(d.v.pos.held(0, 2, rows.length), { n: 2, until: 2 });
  // A frame that is told to end before the two: it holds them, nothing "newer" is left.
  const view = recentRows(d.v, rows, { limit: 40, budget: Infinity, until: 3 });
  globalThis.__kit.calls.length = 0;
  assert.equal(view.until, 5);
  // Before a row that shows something, it ends where it was told.
  const more = [...rows, words(5)];
  const other = recentRows(d.v, more, { limit: 40, budget: Infinity, until: 2 });
  globalThis.__kit.calls.length = 0;
  assert.equal(other.until, 2);
  assert.equal(recentRows(d.v, more, { limit: 40, budget: Infinity, until: 3 }).until, 5);
  globalThis.__kit.calls.length = 0;
});
