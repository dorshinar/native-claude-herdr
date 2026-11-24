// tools/test.sh node test/fold25b-pager.test.mjs
// 25C1: the pager turned a page by forty ROWS while a frame is counted by its CHILDREN,
// and a folded run of calls is one child however many rows it holds: past a folded run
// of 300 calls six clicks on "Show earlier" in a row changed nothing on screen (a run of
// 1,000: twenty-four), the same coming back by "Show later", and by the keys. A page is
// forty of a frame's children now, whichever way it is turned and by whichever hand
// (mod/scroll.js `turn`, asked by the two lines and by the keys; what the rows are as
// children the frame says: mod/transcript.js `heldFrom`).
// What holds here: every click on one of the pager's two lines changes what is drawn,
// by about a page of it, until the conversation's edge; what the two lines count is rows
// a click brings (none that stand behind a line the page already draws).
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { call, failed, kids, person, words } from './stubs/fold24.mjs';

const calls = (n, from = 1) =>
  Array.from({ length: n }, (_, i) => call(from + i));

// The reviewer's probe (/tmp/mc-p25-c/src/test/p25c-fold.test.mjs P1): 200 rows, a
// folded run of `n` calls, ten rows.
const probe = (n = 300) => [
  ...conversation(200),
  person(1000),
  ...calls(n),
  words(1999),
  ...conversation(10, { tag: 'x' }),
];
// Three runs of 150 calls, each a turn of its own, back to back.
const three = () => [
  ...conversation(120),
  person(1000),
  ...calls(150, 1),
  words(1001),
  person(2000),
  ...calls(150, 1001),
  words(2001),
  person(3000),
  ...calls(150, 2001),
  words(3001),
  ...conversation(10, { tag: 'x' }),
];

// What the page holds of the log, by the rows it draws and by nothing the pane says: the
// rows from the first one drawn to the last, and with them the rows right before and
// right after that stand behind a line the page draws (`behind`: whether a row does).
function held(d, rows, behind) {
  const at = new Map(rows.map((row, i) => [row.id, i]));
  const drawn = kids(d)
    .filter(id => at.has(id))
    .map(id => at.get(id));
  const lines = kids(d).filter(id => id.startsWith('fold:'));
  let low = drawn.length ? drawn[0] : null;
  let high = drawn.length ? drawn[drawn.length - 1] + 1 : null;
  if (low === null) {
    // (A page of nothing but a line: the line's first call, and on from there.)
    low = at.get(lines[0].slice('fold:'.length));
    high = low;
  }
  while (low > 0 && behind(rows[low - 1], lines)) low -= 1;
  while (high < rows.length && behind(rows[high], lines)) high += 1;
  return { low, high };
}

// A call that ended well stands behind its run's line where the line is drawn and the
// run is folded: `open` names the runs that are not, by their lines. (The runs of these
// worlds are told by their calls' numbers: a run for every thousand.)
const lineOf = row =>
  `fold:tool:c${Math.floor((Number(row.toolId.slice(1)) - 1) / 1000) * 1000 + 1}`;
const behindBut =
  (open = []) =>
  (row, lines) =>
    row.kind === 'tool' &&
    row.state === 'done' &&
    lines.includes(lineOf(row)) &&
    !open.includes(lineOf(row));

// The page is turned `way` by its line until the line is gone: each click changes what
// is drawn, the line's count is what the rows the page does not hold on that side are
// as LINES (25W3: it was the rows), and every click but the last brings about a page
// of children that were not there.
function turned(d, rows, way, behind = behindBut()) {
  const came = [];
  // What some rows are as lines, by this test's own count: a row each, but a call
  // that stands behind its run's line where the run is folded; and a line for every
  // run among them whose line the page does not draw already.
  const lines = (from, to) => {
    const runs = new Set();
    let n = 0;
    for (const row of rows.slice(from, to)) {
      if (row.kind !== 'tool') n += 1;
      else {
        if (!kids(d).includes(lineOf(row))) runs.add(lineOf(row));
        if (!behind(row, [lineOf(row)])) n += 1;
      }
    }
    return n + runs.size;
  };
  const counts = () => {
    const { low, high } = held(d, rows, behind);
    assert.deepEqual(
      [d.seen.earlier, d.seen.later],
      [lines(0, low), lines(high, rows.length)],
      `the two lines count what the page does not hold, as lines (${way}, click ${came.length})`
    );
  };
  counts();
  for (let n = 0; d.seen[way] > 0; n += 1) {
    assert.ok(n < 60, `"Show ${way}" never ends`);
    const before = new Set(kids(d));
    d.click(way);
    d.run(300);
    const now = kids(d);
    const fresh = now.filter(id => !before.has(id)).length;
    assert.ok(
      fresh > 0,
      `click ${n + 1} on "Show ${way}" changed nothing on screen (${d.seen[way]} still counted)`
    );
    assert.ok(now.length <= 80, `${now.length} children in a frame`);
    came.push(fresh);
    counts();
  }
  // (Every click but the last, which brings what is left.)
  for (const fresh of came.slice(0, -1))
    assert.ok(
      fresh >= 36 && fresh <= 41,
      `a click brought ${fresh} children: ${came.join(' ')}`
    );
  return came;
}

test('25C1: the reviewer’s probe: "Show earlier" through a folded run of 300 calls, then "Show later" back: every click brings a page', () => {
  const rows = probe(300);
  const d = drive(rows, { rowH: 60 });
  // 213 children in all (200 rows, his message, the line, Claude's words, ten rows):
  // forty are drawn, so five clicks. (It was twelve, six of them dead.)
  const up = turned(d, rows, 'earlier');
  assert.equal(up.length, 5, up.join(' '));
  assert.equal(kids(d)[0], 'u0');
  const down = turned(d, rows, 'later');
  assert.equal(down.length, 4, down.join(' '));
  assert.equal(kids(d).at(-1), 'ax9');
  assert.ok(kids(d).includes('fold:tool:c1'));
});

test('25C1: a folded run of 1,000 calls is one click to pass, either way', () => {
  const rows = probe(1000);
  const d = drive(rows, { rowH: 60 });
  // (It was thirty clicks, twenty-four of them dead.)
  assert.equal(turned(d, rows, 'earlier').length, 5);
  assert.equal(kids(d)[0], 'u0');
  assert.equal(turned(d, rows, 'later').length, 4);
  assert.equal(kids(d).at(-1), 'ax9');
});

test('25C1: three folded runs back to back', () => {
  const rows = three();
  const d = drive(rows, { rowH: 60 });
  // 139 children: 120 rows, three turns of three, ten rows.
  assert.equal(turned(d, rows, 'earlier').length, 3);
  assert.equal(kids(d)[0], 'u0');
  assert.equal(turned(d, rows, 'later').length, 2);
  assert.equal(kids(d).at(-1), 'ax9');
});

test('25C1: a folded run at the conversation’s start: "Show earlier" ends at its line, and counts no call behind it', () => {
  const rows = [...calls(300), words(1999), ...conversation(130, { tag: 'x' })];
  const d = drive(rows, { rowH: 60 });
  const up = turned(d, rows, 'earlier');
  assert.equal(kids(d)[0], 'fold:tool:c1');
  assert.equal(d.seen.earlier, 0);
  assert.equal(up.length, 3, up.join(' '));
  turned(d, rows, 'later');
  assert.equal(kids(d).at(-1), 'ax129');
  // One of its calls failed, late in it: the call has its row under the line, and the
  // 250 calls before it are behind the line that is drawn: nothing earlier to show.
  // (It said "Show earlier (250 more)", and a click brought nothing.)
  const late = [
    ...Array.from({ length: 300 }, (_, i) =>
      i === 250 ? failed(i + 1) : call(i + 1)
    ),
    words(1999),
    ...conversation(36, { tag: 'x' }),
  ];
  const e = drive(late, { rowH: 60 });
  assert.deepEqual(kids(e).slice(0, 3), ['fold:tool:c1', 'tool:c251', 'a1999']);
  assert.equal(e.seen.earlier, 0, 'nothing a click would bring');
});

test('25C1: a folded run at the conversation’s end', () => {
  const rows = [...conversation(200), person(1000), ...calls(300)];
  const d = drive(rows, { rowH: 60 });
  assert.equal(kids(d).at(-1), 'fold:tool:c1');
  // 202 children. (It was twelve clicks, seven of them dead.)
  assert.equal(turned(d, rows, 'earlier').length, 5);
  assert.equal(kids(d)[0], 'u0');
  assert.equal(turned(d, rows, 'later').length, 4);
  assert.equal(kids(d).at(-1), 'fold:tool:c1');
  assert.equal(d.seen.later, 0);
});

test('25C1: an unfolded run among folded ones: its calls are paged forty at a time, the folded runs around it are a child each', () => {
  const rows = three();
  const d = drive(rows, { rowH: 60 });
  // Up to the middle run's line, which he clicks: the run's first calls come under it.
  while (!kids(d).includes('fold:tool:c1001')) {
    d.click('earlier');
    d.run(300);
  }
  d.click('fold:tool:c1001');
  d.run(300);
  const open = behindBut(['fold:tool:c1001']);
  assert.equal(
    kids(d)[kids(d).indexOf('fold:tool:c1001') + 1],
    'tool:c1001',
    'the run’s first call under its line'
  );
  // On to the conversation's start, and back to its end: through 150 rows of calls and
  // the two folded runs around them.
  turned(d, rows, 'earlier', open);
  assert.equal(kids(d)[0], 'u0');
  const down = turned(d, rows, 'later', open);
  assert.equal(kids(d).at(-1), 'ax9');
  // 120 rows + 150 calls + three turns of three + ten rows = 289 children, eighty of
  // them drawn at the start.
  assert.ok(down.length >= 5 && down.length <= 7, down.join(' '));
});

test('25C1: a folded run with calls that failed in it (their rows under the line) is paged by what is drawn of it', () => {
  const rows = [
    ...conversation(200),
    person(1000),
    ...Array.from({ length: 300 }, (_, i) =>
      i % 3 === 0 ? failed(i + 1) : call(i + 1)
    ),
    words(1999),
    ...conversation(10, { tag: 'x' }),
  ];
  const d = drive(rows, { rowH: 60 });
  // 200 + 1 + the line + 100 failed calls + 1 + 10 = 313 children.
  const up = turned(d, rows, 'earlier');
  assert.equal(kids(d)[0], 'u0');
  assert.ok(up.length >= 7 && up.length <= 8, up.join(' '));
  turned(d, rows, 'later');
  assert.equal(kids(d).at(-1), 'ax9');
});

// The keys walk his messages, and turn the page where the messages drawn end.
function walked(d, way, there) {
  const look = () =>
    `${kids(d).join(' ')}|${d.first()}|${Math.round(d.area.top)}`;
  let presses = 0;
  let before = look();
  for (; !there(); presses += 1) {
    assert.ok(presses < 200, `the keys never get there (${way})`);
    d.v.scrollKey(way, d.cx);
    d.draw();
    d.run(400);
    const now = look();
    assert.notEqual(
      now,
      before,
      `press ${presses + 1} of "${way}" changed nothing on screen`
    );
    before = now;
  }
  return presses;
}

test('25C1: by the keys: every press that turns the page past a folded run brings other rows, to the conversation’s start and back', () => {
  for (const n of [300, 1000]) {
    const d = drive(probe(n), { rowH: 60 });
    // Twenty-one messages of his and the run's one, and a page turned every forty
    // children. (It was 77 presses, six of them dead, for the run of 300: 239 and 24 for
    // the run of 1,000.)
    const up = walked(
      d,
      'prev',
      () => d.seen.earlier === 0 && d.area.top === 0
    );
    assert.ok(up <= 40, `${up} presses up, a run of ${n}`);
    const down = walked(d, 'next', () => d.atEnd());
    assert.ok(down <= 40, `${down} presses down, a run of ${n}`);
  }
});

test('25C1: "Show later" counts no row that stands behind a line the page draws: calls that come into a folded run under a view that reads further up', () => {
  const rows = [...conversation(100), person(1000), ...calls(20)];
  const d = drive(rows, { rowH: 60 });
  d.click('earlier');
  d.run(300);
  assert.equal(kids(d).length, 80);
  assert.equal(kids(d).at(-1), 'fold:tool:c1');
  // He reads further up; Claude works on: thirty calls more, each done with.
  d.wheel(400);
  d.run(300);
  for (let n = 21; n <= 50; n += 1) d.news([call(n)]);
  d.run(300);
  // (It said "Show later (30 newer)" under the line that counts them, and a click on it
  // changed nothing but that.)
  assert.equal(kids(d).at(-1), 'fold:tool:c1');
  assert.equal(
    d.seen.later,
    0,
    'every call that came is behind the line drawn'
  );
  // Claude's words after the run are a row, and newer than what a full frame draws.
  d.news([words(1999)]);
  d.run(300);
  assert.equal(d.seen.later, 1);
  assert.equal(kids(d).at(-1), 'fold:tool:c1');
  d.click('later');
  d.run(300);
  assert.equal(kids(d).at(-1), 'a1999');
  assert.equal(d.seen.later, 0);
});

test('25C1: calls that come into a folded run under a view that reads further up take none of the frame’s room: no row is drawn over the page for them', () => {
  const rows = [...conversation(100), person(1000), ...calls(20)];
  const d = drive(rows, { rowH: 60 });
  d.wheel(400);
  d.run(300);
  const page = kids(d);
  assert.equal(page.length, 40);
  assert.equal(d.seen.latest, true, 'he reads further up');
  // Thirty calls more come, each done with as it comes (a line of the log that holds a
  // call and its end; the conversation read back).
  for (let n = 21; n <= 50; n += 1) d.news([call(n)]);
  d.run(300);
  // (Counted as a row each, the thirty grew the window to seventy children: thirty rows
  // came over the page's first. A call that comes RUNNING and ends later still does:
  // while it runs it is a child, and the window that grew for it keeps its size when
  // the call goes behind the line: "Left by fold25b2".)
  assert.deepEqual(kids(d), page);
  assert.equal(d.seen.later, 0);
  // Words after the run are a child more, under the others: no row leaves the top.
  d.news([words(1999)]);
  d.run(300);
  assert.deepEqual(kids(d), [...page, 'a1999']);
});

test('25C1: an answer of no word is no "newer" row: a run unfolded over it leaves no "Show later (1 newer)" whose click brings nothing', () => {
  // (Found by the walk, seed 4159 of its long kind, once a click on the pager's lines
  // was asked to bring something.)
  const blank = { id: 'a50', kind: 'text', rev: 1, text: '\n\n', streaming: false };
  const rows = [person(0), ...calls(44), blank];
  const d = drive(rows, { rowH: 60 });
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
  d.click('fold:tool:c1');
  d.run(300);
  assert.equal(kids(d).length, 46);
  assert.equal(kids(d).at(-1), 'tool:c44');
  // (The window was counted to hold what it held, 46 children, and the row that shows
  // nothing was the 47th: left out, "Show later (1 newer)", the end not followed.)
  assert.equal(d.seen.later, 0);
  // The same under a page that leaves rows out: his words after the answer of no word
  // are newer, the answer is not.
  const more = [person(0), ...calls(100), { ...blank }, words(200)];
  const e = drive(more, { rowH: 60 });
  e.click('fold:tool:c1');
  e.run(300);
  assert.equal(kids(e).at(-1), 'tool:c78');
  // (25W3: 24 as rows: the answer of no word is no line.)
  assert.equal(e.seen.later, 23, 'the 22 calls after the page and his words');
  e.click('later');
  e.run(300);
  assert.equal(kids(e).at(-1), 'a200');
  assert.equal(e.seen.later, 0);
});
