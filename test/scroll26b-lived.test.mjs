// tools/test.sh node test/scroll26b-lived.test.mjs
// 26T2: the lines of the window that the tests lens changed and no test saw (its
// mutants that LIVED both the walk's 80 seeds and the directed files), each held here
// where the walk does not reach it. The table of all of them, with what became of each
// (the walk, a test of this file, or why a person never meets it), is in "Left by
// scroll26b" of tools/reviews/findings.md.
//   R4   scroll.js `keep`: the row he reads is drawn no longer as the log goes on (a
//        run formed over it): what stands where it did comes to the top edge
//   S5   scroll.js `first`: the window that stays begins `limit` CHILDREN before the
//        end where the last frame was cut short (by rows: inside a folded run)
//   TR3  transcript.js `Children.step`: a frame draws its newest row whatever its room
//   FB1  findbar.js: the first frame of a find's window holds its row and five under it
//   FB2  findbar.js: a find whose row is drawn in the window of the find before gets a
//        window of its own
//   FB3  findbar.js: while Claude works a find's row gets a window of its own, though
//        it is among the rows drawn
//   FB7  findbar.js: rows under a find's row that take the frame's calls: the window
//        goes back to the small one
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { call, change, failed, kids, person } from './stubs/fold24.mjs';

const { MAX_ROWS, Scroll, WINDOW } = await import('../mod/scroll.js');
const { recentRows } = await import('../mod/transcript.js');

test('26T2 (S5): the view leaves the end while the frames are still cut short: the window that stays is forty of a frame’s children, not forty rows', () => {
  const s = new Scroll();
  s.window(300);
  // What the rows are as children: three rows a child (runs of calls folded).
  const held = (top, most, upTo) => {
    const n = Math.max(0, Math.min(most, Math.ceil((upTo - top) / 3)));
    return { n, until: Math.min(upTo, top + 3 * n) };
  };
  const back = (until, most) => {
    const n = Math.max(0, Math.min(most, Math.ceil(until / 3)));
    return { n, from: Math.max(0, until - 3 * n) };
  };
  // A frame its time cut short: it drew the newest four children and no more.
  s.keyRow({
    users: [],
    ids: ['r288', 'r291', 'r294', 'r297'],
    from: 288,
    held,
    back,
    cut: true,
  });
  s.leave();
  assert.equal(s.start, 300 - 3 * WINDOW, 'forty children before the end');
  assert.equal(s.limit, MAX_ROWS);
  assert.equal(s.window(300).skip, 0);
});

test('26T2 (TR3): a frame with room for one child draws its newest row all the same, with its run’s line', () => {
  // The conversation ends with a run whose last call failed: that row is in sight
  // under the run's line, two children.
  const rows = [person(0), call(1), call(2), call(3), failed(4)];
  const d = drive([person(0)]);
  const view = recentRows(d.v, rows, { limit: 1, budget: Infinity });
  globalThis.__kit.calls.length = 0;
  assert.deepEqual(view.ids.filter(Boolean), ['tool:c4']);
  assert.equal(view.from <= 4, true);
  // And the count the window is moved by says the same, both ways.
  const pos = drive(rows).v.pos;
  assert.equal(pos.back(5, 1).n >= 1, true, 'back');
  assert.equal(pos.held(4, 1, 5).n >= 1, true, 'held');
  void d.v.close(d.cx);
});

const NEEDLES = {
  100: 'a needle',
  103: 'another needle',
  195: 'a needle near the end',
};

test('26T2 (FB1): the first frame of a find’s window is its row and five under it: few enough to be drawn for sure; then fifteen', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  // Every frame from here on: the rows it draws.
  const frames = [];
  const pos = d.v.pos;
  const keyRow = pos.keyRow.bind(pos);
  pos.keyRow = view => {
    frames.push(view.ids.filter(Boolean));
    return keyRow(view);
  };
  await d.command('find:prev'); // row 103: not among the rows drawn
  d.run(500);
  const first = frames.find(ids => ids[0] === 'a103');
  assert.ok(first, 'a frame begins at the row found');
  // (Its row, the five under it, and room for the line of a run it may stand in.)
  assert.equal(first.length, 7, first.join(' '));
  assert.equal(kids(d)[0], 'a103');
  assert.equal(kids(d).length, 17, 'then fifteen under it, and that room');
  void d.v.close(d.cx);
});

test('26T2 (FB2): a find whose row stands in the window of the find before gets a window of its own: the page begins at it', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  await d.command('find:prev');
  d.run(500);
  await d.command('find:prev'); // row 100
  d.run(500);
  assert.equal(kids(d)[0], 'u100');
  assert.ok(kids(d).includes('a103'), 'row 103 is drawn in that window');
  await d.command('find:next'); // row 103
  d.run(500);
  assert.equal(kids(d)[0], 'a103', 'the page begins at the row found');
  assert.equal(d.seen.earlier, 103);
  assert.equal(kids(d).length, 17, 'and holds fifteen rows under it (and one for a run’s line)');
  assert.equal(d.first(), 'a103');
  void d.v.close(d.cx);
});

test('26T2 (FB3): while Claude works a find’s row gets a window of its own, though it is among the rows drawn: nothing but "Show earlier" is above it', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.state.run.state = 'running';
  d.run(2000);
  assert.ok(kids(d).includes('a195'), 'row 195 is among the rows drawn');
  await d.command('find:needle');
  d.run(500);
  assert.equal(kids(d)[0], 'a195', 'the page begins at the row found');
  assert.equal(d.seen.earlier, 195);
  assert.equal(d.first(), 'a195');
  // Rows that come while he looks at it are drawn under it, and it stays.
  d.news(conversation(3, { tag: 'n', every: 99 }).slice(1));
  d.run(500);
  assert.equal(d.first(), 'a195');
  void d.v.close(d.cx);
});

test('26T2 (the keys, rule by rule): which message each key goes to, by the view alone', () => {
  // Four of his messages drawn, 100 px apart, the view 500 px; `at`: the row of each.
  const frame = (s, top) => {
    s.window(40);
    s.keyRow({
      users: [0, 10, 20, 30],
      ids: Array.from({ length: 40 }, (_, i) => `r${i}`),
      at: Array.from({ length: 40 }, (_, i) => i),
      from: 0,
    });
    s.children(
      42,
      [null, ...Array.from({ length: 40 }, (_, i) => `r${i}`), null],
      ['top', ...Array.from({ length: 40 }, (_, i) => `row-r${i}`), 'end']
    );
    s.view(500);
    for (let i = 0; i < 42; i += 1)
      s.sized(i, i === 0 ? 16 : i === 41 ? 20 : 100);
    s.laid(0);
    s.look({ top, total: 4036, viewH: 500 });
  };
  const goes = (top, what, before = null) => {
    const s = new Scroll();
    frame(s, top);
    s.leave();
    if (before) before(s);
    s.key(what);
    return s.following ? 'end' : (s.keyId ?? 'top');
  };
  // He reads at row 15 (the view's top edge is in it): his messages are r0, r10 above,
  // r20, r30 below.
  assert.equal(goes(1560, 'prev'), 'r10');
  assert.equal(goes(1560, 'next'), 'r20');
  // One of his at the top edge: the one before it, the one after it.
  assert.equal(goes(1016, 'prev'), 'r0');
  assert.equal(goes(1016, 'next'), 'r20');
  // A px or two off the edge is not at it: that message itself, from above or below.
  assert.equal(goes(1019, 'prev'), 'r10');
  assert.equal(goes(1013, 'next'), 'r10');
  // The keys were on a message and he turned the wheel since: by where he reads.
  const keysOn = id => s => {
    s.keyId = id;
  };
  assert.equal(goes(1560, 'prev', keysOn('r30')), 'r10');
  assert.equal(goes(1560, 'next', keysOn('r0')), 'r20');
  // Above his first message: the top; under his last one: the end.
  assert.equal(goes(0, 'prev'), 'top');
  assert.equal(goes(3200, 'next'), 'end');
  // At the end (nothing of his at the edge): his last one; and no next.
  assert.equal(goes(3536, 'prev'), 'r30');
  assert.equal(goes(3536, 'next'), 'end');
});

// px from the view's top edge down to a child of that name; null when it is not drawn.
const yOf = (d, name) => {
  const child = d.v.pos.keys.indexOf(`row-${name}`);
  return child < 0 ? null : d.area.topOf(child) - d.area.top;
};

// `n` calls that run, each a row, between twenty rows and sixty; he reads the one
// `read` from the last. Then they all end: one line stands for them, and the page is
// that many rows shorter above what follows. `apart`: ms between one call's end and
// the next (each a frame); none: they end in one read of the log, one frame. Returns
// where the line stands in the end.
function folds(n, read, apart) {
  const running = Array.from({ length: n }, (_, i) =>
    call(100 + i, 'Bash', { state: 'running', result: null })
  );
  const d = drive(
    [...conversation(20), person(900), ...running, ...conversation(60, { tag: 't' })],
    { rowH: 60 }
  );
  d.heights.set(null, 30);
  d.run(2000);
  const his = `tool:c${100 + n - read}`;
  // Up to the page that holds them, and to that call at the top edge.
  while (yOf(d, his) === null) {
    d.scroll(100000);
    d.run(500);
    d.click('earlier');
    d.run(500);
  }
  d.scroll(yOf(d, his) * -1);
  d.run(500);
  assert.equal(yOf(d, his), 0, 'he reads that call');
  assert.ok(kids(d).indexOf('ut0') > 0, 'the rows after the calls are on the page');
  const ended = { state: 'done', result: { content: 'ok' } };
  if (apart) {
    for (const row of running) {
      change(d, row, ended);
      d.run(apart);
    }
  } else {
    for (const row of running.slice(0, -1)) {
      Object.assign(row, ended);
      row.rev += 1;
    }
    change(d, running.at(-1), ended);
  }
  d.run(1000);
  d.draw();
  d.run(500);
  assert.equal(yOf(d, his), null, 'it is behind the run’s line');
  const line = yOf(d, 'fold:tool:c100');
  assert.notEqual(line, null, 'the line is drawn');
  void d.v.close(d.cx);
  return line;
}

// (The view kept its offset: so many rows of 60 px further down the conversation, and
// where the page ended sooner, in the empty room under the end.)
for (const [what, n, read, apart] of [
  ['twelve calls end in one read of the log', 12, 4, 0],
  ['forty calls end in one read of the log (the page begins inside them)', 40, 11, 0],
  ['twelve calls end one after the other', 12, 4, 300],
])
  test(`26T2 (R4): the row he reads goes behind its run’s line as the log goes on, and the line comes to the top edge, where the row stood: ${what}`, () => {
    const line = folds(n, read, apart);
    assert.ok(
      line <= 1 && line + 30 > 1,
      `the run’s line reaches under the top edge: it stands ${line} px from it`
    );
  });
