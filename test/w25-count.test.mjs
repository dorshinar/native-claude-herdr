// tools/test.sh node test/w25-count.test.mjs
// 25W3: "Show earlier (12306 more)", "Show later (30 newer)": the pager's two counts were
// not grouped, and they counted ROWS, which a person cannot see: forty lines on screen
// stood under "Show earlier (1917 more)", and the number fell by 300 at the click that
// brought one line (a folded run) and by 40 at the next.
//
// Now the two lines count LINES: what the rows above the page, or under it, are as a
// frame draws them (a row that shows is one; a run of calls is its one line, and
// whatever of it stands under the line; a row that shows nothing is none): the unit a
// click turns a page by, so the number falls by what the click brought. Grouped, as
// every count on screen. (mod/transcript.js `linesOf`; the lens' probe
// /tmp/mc-p25-w/src/test/p25w-pager.mjs, copied.)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// (First: with FOLD24_PLANT set, this plants a fault in mod/ before the pane is loaded,
// to see these tests find it: `FOLD24_PLANT=stale node --test test/w25-count.test.mjs`.)
// eslint-disable-next-line import/order
import { LOG } from './stubs/fold24-walk.mjs';

import { conversation, drive } from './drive.mjs';
import { call, failed, kids, person, said, words } from './stubs/fold24.mjs';

const pagers = d => said(d).filter(text => /^Show (earlier|later) /.test(text));
const ends = (t, d) => t.after(() => void d.v.close(d.cx));

// 150 turns of his message, twelve calls, Claude's words: three lines each.
const turns = (n = 150) => {
  const rows = [];
  for (let t = 0; t < n; t += 1)
    rows.push(person(t + 1), ...Array.from({ length: 12 }, (_, i) => call(t * 100 + i + 1)), words(t + 1));
  return rows;
};

test('25W3: over a folded conversation the count is the lines above the page, and falls by what a click brings', t => {
  const rows = turns();
  const d = drive(rows);
  ends(t, d);
  assert.equal(rows.length, 2100);
  // 450 lines in all, forty of them drawn.
  assert.equal(kids(d).length, 40);
  assert.deepEqual(pagers(d), ['Show earlier (410 more)']);
  let above = 410;
  for (let click = 0; click < 4; click += 1) {
    const before = kids(d);
    d.click('earlier');
    d.run(300);
    const now = kids(d);
    const brought = now.filter(id => !before.includes(id)).length;
    assert.ok(brought > 0, `click ${click} brought nothing`);
    above -= brought;
    // (A line the page draws already is not counted: the number falls by exactly
    // what came.)
    const [earlier] = pagers(d);
    assert.equal(earlier, `Show earlier (${above} more)`, `click ${click}`);
  }
  // Past what a frame draws the newest lines are left out, and counted the same way.
  const [, later] = pagers(d);
  assert.match(later ?? '', /^Show later \(\d+ newer\)$/);
  const newer = Number(/\d+/.exec(later)[0]);
  assert.equal(above + kids(d).length + newer, 450);
});

test('25W3: the counts are grouped', t => {
  const plain = [];
  for (let n = 0; n < 6173; n += 1) plain.push(person(n + 1), words(n + 1));
  const d = drive(plain);
  ends(t, d);
  assert.deepEqual(pagers(d), ['Show earlier (12,306 more)']);
  // Three pages up, the newer ones too.
  for (let click = 0; click < 3; click += 1) {
    d.click('earlier');
    d.run(300);
  }
  assert.deepEqual(pagers(d), ['Show earlier (12,186 more)', 'Show later (80 newer)']);
});

test('25W3: what stands under a folded run’s line is a line of its own; unfolded, every row of the run is', t => {
  // Sixty turns; in each the seventh call failed: it stands under its run's line.
  const rows = [];
  for (let n = 0; n < 60; n += 1)
    rows.push(
      person(n + 1),
      ...Array.from({ length: 12 }, (_, i) => (i === 6 ? failed(n * 100 + i + 1) : call(n * 100 + i + 1))),
      words(n + 1)
    );
  const d = drive(rows);
  ends(t, d);
  // Four lines a turn: 240, forty drawn.
  assert.deepEqual(pagers(d), ['Show earlier (200 more)']);
  // Ctrl+O: every run is unfolded: a turn is his message, the line, twelve calls, the
  // words: fifteen lines, 900 in all.
  d.v.allOpen = true;
  d.draw();
  d.run(300);
  const [earlier] = pagers(d);
  // (The page begins inside a run: the run's line stands over the page's first row,
  // and the page above draws it too, where the run begins: it is counted once.)
  assert.ok(kids(d)[0].startsWith('fold:') && !kids(d).includes(kids(d)[0].slice(5)), kids(d)[0]);
  assert.equal(Number(/\d+/.exec(earlier)[0]) + kids(d).length, 900);
});

test('25W3: the count follows the log: rows that come, a call above the page that ends late', t => {
  const rows = turns(40);
  // (A call of the first turn still runs: it stands under its run's line.)
  rows[5].state = 'running';
  rows[5].result = null;
  const d = drive(rows);
  ends(t, d);
  // 40 turns of three lines, and the running call: 121, forty drawn.
  assert.deepEqual(pagers(d), ['Show earlier (81 more)']);
  // A turn more comes: three lines more in all, the page is forty still.
  d.news([person(900), ...Array.from({ length: 12 }, (_, i) => call(90000 + i)), words(900)]);
  d.run(300);
  assert.deepEqual(pagers(d), ['Show earlier (84 more)']);
  // The call above ends: it goes behind its line.
  rows[5].state = 'done';
  rows[5].result = { content: 'late' };
  rows[5].rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(300);
  assert.deepEqual(pagers(d), ['Show earlier (83 more)']);
});

test('25W3: a frame that follows no change reads no row above the page for its count', t => {
  const seen = { reads: 0 };
  const telling = row =>
    new Proxy(row, {
      get(target, key) {
        seen.reads += 1;
        return target[key];
      },
    });
  const plain = [];
  for (let n = 0; n < 3000; n += 1) plain.push(telling(person(n + 1)), telling(words(n + 1)));
  const tail = Array.from({ length: 60 }, (_, i) => (i % 2 ? words(9000 + i) : person(9000 + i)));
  const d = drive([...plain, ...tail]);
  ends(t, d);
  d.run(3000);
  assert.deepEqual(pagers(d), ['Show earlier (6,020 more)']);
  d.draw();
  seen.reads = 0;
  d.draw();
  d.draw();
  assert.equal(seen.reads, 0, 'rows above the page were read by a frame with nothing new');
});

test('25W3: through the store: a call that ends at the conversation\'s end is no reason to count the rows above again; a row above that changes is', t => {
  const d = drive([]);
  ends(t, d);
  const s = d.state;
  const drawn = () => {
    d.v.changed();
    d.draw();
    d.run(300);
  };
  for (let n = 0; n < 100; n += 1) {
    LOG.person(s, n);
    LOG.words(s, n, `Answer ${n}.`);
  }
  LOG.person(s, 500);
  LOG.asked(s, ['Bash'], 500);
  drawn();
  drawn();
  const [earlier] = pagers(d);
  const above = Number(/\d+/.exec(earlier)[0]);
  assert.equal(above + kids(d).length, s.items.length);
  // One row far above the page tells when it is read.
  const seen = { reads: 0 };
  const row = s.items[10];
  const kind = row.kind;
  Object.defineProperty(row, 'kind', {
    configurable: true,
    enumerable: true,
    get() {
      seen.reads += 1;
      return kind;
    },
  });
  drawn();
  seen.reads = 0;
  // The call ends: the log's line names the row it changed, the last one.
  LOG.answered(s, 'c500', false);
  drawn();
  assert.equal(seen.reads, 0, 'a row above the page was read for a change under it');
  assert.deepEqual(pagers(d), [earlier]);
  // A row comes: the page moves on by one, and only the row it left is counted, to
  // what the others came to.
  LOG.words(s, 500, 'Done.');
  drawn();
  assert.equal(seen.reads, 0, 'a row far above the page was read because the page moved on');
  assert.equal(Number(/\d+/.exec(pagers(d)[0])[0]), above + 1);
});

test('25W3: a line the page draws already is no line a click brings: a call left out under a full frame is "1 newer", not two', t => {
  const rows = [...conversation(100), person(1000), ...Array.from({ length: 20 }, (_, i) => call(i + 1))];
  const d = drive(rows, { rowH: 60 });
  ends(t, d);
  d.click('earlier');
  d.run(300);
  d.wheel(400);
  d.run(300);
  assert.equal(kids(d).length, 80);
  assert.equal(kids(d).at(-1), 'fold:tool:c1');
  assert.deepEqual(pagers(d), ['Show earlier (22 more)']);
  // A call of the run comes running: a row under the line, which the full frame has no
  // room for. (The run's line is on this page: the next page draws it again.)
  const row = call(21, 'Bash', { state: 'running', result: null });
  d.news([row]);
  d.run(50);
  assert.deepEqual(pagers(d), ['Show earlier (22 more)', 'Show later (1 newer)']);
  // It ends, behind the line the page draws: nothing a click would bring.
  row.state = 'done';
  row.result = { content: 'printed' };
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(50);
  assert.deepEqual(pagers(d), ['Show earlier (22 more)']);
});

// -- what the kept count must not outlive (each a plant of the fold's walk: `stale`,
// `unturned`, `edgeless`, found by these and seldom by the walk) ----------------------------

test('25W3: the kept count: a call that ends on the page makes a run of the rows above it, the page beginning where it began', t => {
  const d = drive([]);
  ends(t, d);
  const s = d.state;
  const drawn = () => {
    d.v.changed();
    d.draw();
    d.run(300);
  };
  for (let n = 0; n < 30; n += 1) {
    LOG.person(s, n);
    LOG.words(s, n, `Answer ${n}.`);
  }
  LOG.person(s, 400);
  // Two calls done, one that failed, one that runs: no run yet (two rows done with).
  for (const n of [401, 402]) {
    LOG.asked(s, ['Read'], n);
    LOG.answered(s, `c${n}`, false);
  }
  LOG.asked(s, ['Bash'], 403);
  LOG.answered(s, 'c403', true);
  LOG.asked(s, ['Bash'], 404);
  LOG.words(s, 500, 'Now this.');
  for (let n = 0; n < 19; n += 1) {
    LOG.person(s, 600 + n);
    LOG.words(s, 600 + n, `Answer ${600 + n}.`);
  }
  drawn();
  drawn();
  // The page begins at the call that runs: sixty rows, his message and three calls above.
  assert.equal(kids(d).length, 40);
  assert.equal(kids(d)[0], 'tool:c404');
  assert.deepEqual(pagers(d), ['Show earlier (64 more)']);
  const before = d.v.pos.before;
  // It ends: three rows done with, a run, its line over the page's first row. The two
  // calls above that went well are behind that line; the one that failed has its row.
  LOG.answered(s, 'c404', false);
  drawn();
  assert.equal(kids(d)[0], 'fold:tool:c401');
  assert.equal(d.v.pos.before, before, 'the page begins at the row it began at');
  assert.deepEqual(pagers(d), ['Show earlier (62 more)']);
});

test('25W3: the kept count: a run unfolded by its line on the page: its calls above the page are lines again', t => {
  const rows = [
    ...conversation(60),
    person(1000),
    ...Array.from({ length: 80 }, (_, i) => (i === 30 ? failed(i + 1) : call(i + 1))),
    words(1999),
    ...conversation(38, { tag: 'x' }),
  ];
  const d = drive(rows, { rowH: 60 });
  ends(t, d);
  // The page: the run's line over its first row, and the 39 rows after the run. Above:
  // sixty rows, his message, the call that failed (the thirty before it behind the line).
  assert.equal(kids(d).length, 40);
  assert.equal(kids(d)[0], 'fold:tool:c1');
  assert.equal(kids(d)[1], 'a1999');
  assert.deepEqual(pagers(d), ['Show earlier (62 more)']);
  const before = d.v.pos.before;
  d.click('fold:tool:c1');
  d.run(300);
  assert.equal(d.v.pos.before, before, 'the page begins at the row it began at');
  assert.equal(kids(d)[1], 'tool:c32');
  // Unfolded: the thirty calls above are lines too.
  assert.equal(pagers(d)[0], 'Show earlier (92 more)');
  // Folded again from a later page of the run: the window begins at the run, its line
  // the first child, the call that failed under it: his message and sixty rows above.
  d.click('fold:tool:c1');
  d.run(300);
  assert.deepEqual(kids(d).slice(0, 3), ['fold:tool:c1', 'tool:c31', 'a1999']);
  assert.equal(pagers(d)[0], 'Show earlier (61 more)');
});

test('25W3: the kept count: the page moves on inside an unfolded run (a call comes under a view that follows): a line more above, the run\'s own line counted once', t => {
  const d = drive([]);
  ends(t, d);
  const s = d.state;
  const drawn = () => {
    d.v.changed();
    d.draw();
    d.run(300);
  };
  for (let n = 0; n < 30; n += 1) {
    LOG.person(s, n);
    LOG.words(s, n, `Answer ${n}.`);
  }
  LOG.person(s, 400);
  for (let n = 0; n < 60; n += 1) {
    LOG.asked(s, ['Read'], 1000 + n);
    LOG.answered(s, `c${1000 + n}`, false);
  }
  // Everything unfolded (Ctrl+O): the run is its line and sixty calls.
  d.v.allOpen = true;
  drawn();
  drawn();
  assert.equal(kids(d).length, 40);
  assert.deepEqual(kids(d).slice(0, 2), ['fold:tool:c1000', 'tool:c1021']);
  // Above: sixty rows, his message, 21 calls (the run's line is on the page).
  assert.deepEqual(pagers(d), ['Show earlier (82 more)']);
  // A call comes: the page moves on by one row of the run.
  LOG.asked(s, ['Read'], 2000);
  drawn();
  assert.deepEqual(kids(d).slice(0, 2), ['fold:tool:c1000', 'tool:c1022']);
  assert.deepEqual(pagers(d), ['Show earlier (83 more)']);
  LOG.answered(s, 'c2000', false);
  drawn();
  assert.deepEqual(pagers(d), ['Show earlier (83 more)']);
});

// Each fault planted in mod/ (the walk's PLANTS), this file run under it in a process of
// its own: which of its tests fail. (Not under a plant: the file would run itself.)
if (!process.env.FOLD24_PLANT)
  for (const [plant, what, found] of [
    ['rowcount', 'the two lines count rows', 5],
    ['stale', 'the count is kept whatever the log changed above the page', 1],
    ['unturned', 'the count is kept whatever he unfolded', 2],
    ['edgeless', 'the count is kept though a call that ended on the page made a run of the rows above', 1],
    ['twice', 'where the page moved on inside a run, the run\'s line is counted again', 1],
  ])
    test(`a planted fault is found by a test of this file: ${what} (${found} of its tests)`, () => {
      // (A run of its own, not a part of this one: node tells a test file by this name
      // that it runs under a runner, and it then reports to that runner alone.)
      const env = { ...process.env, FOLD24_PLANT: plant };
      delete env.NODE_TEST_CONTEXT;
      const out = spawnSync(process.execPath, ['--test', '--test-reporter=spec', fileURLToPath(import.meta.url)], {
        env,
        encoding: 'utf8',
        timeout: 25_000,
      });
      const failed = Number(/^ℹ fail (\d+)$/m.exec(out.stdout)?.[1] ?? -1);
      assert.equal(failed, found, out.stdout.slice(-600));
    });
