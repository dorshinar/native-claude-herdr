// tools/test.sh node test/t25-reads.test.mjs
// 25T5, the lines of mod/newpane.js whose mutants lived every test (pass 25's tests
// lens: a03, a05, a08), each held by a directed test with late reads (stubs/splits.mjs
// `slow`, a25's stand-in: NOTHING OF THE APP BACKS THE TIMES, test/a25-reads.test.mjs
// says what is assumed). What a person would meet of each fault is said in the ledger
// ("Left by t25"):
//   :182  an OLDER read's answer ended the wait for the latest one: the document was
//         asked for again within half a second of a read that had not answered. Nothing
//         on screen: more reads of a herdr-core that is already slow.
//   :189  an older read's REFUSAL counted after a later read had answered: "the app's
//         layout could not be read" was said of a layout just read, and nothing was
//         read from then on until the pane's next try, seconds later: the new
//         conversation stood beside the key's pane for those seconds.
//   :343  "the app did not close it" was judged by when a document ANSWERED, not by
//         when it was asked for (a25's first rule, at the close): the pane said "This
//         pane can be closed" by a document read before the app's second was over.
//         Nothing is asked twice by it, and no pane is closed that should not be.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { LEFT, play } = await import('./stubs/splits.mjs');

const base = {
  lat: 75,
  jit: 0,
  eps: 1,
  refresh: 1,
  docLag: 14,
  readMs: 30,
  closeMs: 2,
  pre: 0,
  first: false,
  seed: 1,
};
const asked = out =>
  out.asks.map(a => `${a.name.slice(5)} ${a.args.pane}`).join(', ');
const reads = out =>
  out.readLog.map(r => `${r.asked}>${r.heard}${r.ok ? '' : '!'}`).join(' ');
// What the key's pane says at a moment, and how many panes stand in its place.
const looks = (at, into) => ({
  at,
  what: w =>
    into.push({
      at,
      lines: w
        .alive()
        .filter(p => p.kind === 'new')
        .map(p => p.v.fresh?.line ?? null),
      made: w.alive().filter(p => p.props?.from).length,
    }),
});

test(':182, an older read answers while the latest is still out: the document is not asked for again within half a second of a read that has not answered', async () => {
  // Every read answers 700 ms after it was asked: the one before the latest answers
  // while the latest (asked half a second after it) is out. (The app makes no pane, so
  // the key's pane tries again, and reads again, four seconds on.)
  const out = await play({
    ...base,
    held,
    keys: [1500],
    fail: { split: 'deaf' },
    slow: [0, 1e9, 670],
    until: 9000,
  });
  assert.deepEqual(out.problems, []);
  const log = out.readLog;
  assert.ok(log.length >= 8, `the test: ${log.length} reads: ${reads(out)}`);
  const early = [];
  let over = 0; // reads asked while the one before them was out
  for (let i = 1; i < log.length; i += 1) {
    const [before, read] = [log[i - 1], log[i]];
    if (before.heard !== null && before.heard <= read.asked) continue;
    over += 1;
    if (read.asked - before.asked < 500)
      early.push(
        `asked at ${read.asked}, ${read.asked - before.asked} ms after the read of ${before.asked}, which answered at ${before.heard}`
      );
  }
  assert.ok(over >= 5, `the test: ${over} reads asked over one that was out`);
  assert.deepEqual(
    early,
    [],
    `a read asked within half a second of one still out: ${reads(out)}`
  );
});

test(':189, a read that herdr-core refuses answers late, after a later read was answered with the layout: the layout was read, the pane goes on reading, and the key’s pane is gone a moment after the pane in its place came', async () => {
  // The app makes no pane for the first ask (deaf): the key's pane waits, and tries
  // again four seconds after the key (5,500). The read of that try is refused, 700 ms
  // late (6,230); the read asked half a second after it (6,000) answers at 6,030 with
  // the layout, and the pane is asked for and made (6,031; in the document 300 ms
  // later). Nothing may stop the reading at 6,230: the document of 6,331 has the pane.
  const seen = [];
  const out = await play({
    ...base,
    held,
    docLag: 300,
    keys: [1500],
    fail: { split: 'deaf' },
    unread: [5490, 5510, 'throw'],
    slow: [5490, 5510, 700],
    until: 13000,
    does: [
      { at: 5450, what: w => (w.sc.fail = {}) },
      ...[6100, 6600, 7000, 7500, 8500].map(at => looks(at, seen)),
    ],
  });
  // (The test's own ground: one read was refused, and it answered after a read asked
  // later had answered with the layout.)
  const refused = out.readLog.filter(r => !r.ok);
  assert.equal(refused.length, 1, `the test: one read refused: ${reads(out)}`);
  assert.ok(
    out.readLog.some(
      r => r.ok && r.asked > refused[0].asked && r.heard < refused[0].heard
    ),
    `the test: the refusal came after a later read's answer: ${reads(out)}`
  );
  assert.deepEqual(out.problems, []);
  assert.equal(asked(out), 'split p1, split p1, swap p1, close p1');
  assert.deepEqual(out.places, [1], 'one pane in the place of the key’s');
  const said = seen.flatMap(look => look.lines).filter(Boolean);
  assert.deepEqual(
    said.filter(line => /could not be read/.test(line)),
    [],
    `"the app's layout could not be read" of a layout that was read: ${JSON.stringify(seen)}`
  );
  // The key's pane is gone within a second of the pane in its place.
  for (const look of seen.filter(l => l.at >= 7000))
    assert.deepEqual(
      [look.lines.length, look.made],
      [0, 1],
      `at ${look.at} ms the key's pane still stands beside the pane in its place: ${JSON.stringify(look)}`
    );
});

test(':343, the app does not close the key’s pane, and the documents answer over a second late: the pane says that it can be closed by a document ASKED for a second after the close, not by one that answered then', async () => {
  // Reads answer 1,230 ms after they are asked. The pane in the key's place is in the
  // document heard at 4,230 (asked 3,000): the key's pane is asked to close then, and
  // the app does not close it. The next document taken was asked at 4,240, ten ms
  // after the close, and is heard at 5,470: the app still had its second when it was
  // read, whatever the clock says when it answers. The first document asked a second
  // after the close (5,480) is heard at 6,710: from then on the pane says that it can
  // be closed.
  const seen = [];
  const out = await play({
    ...base,
    held,
    keys: [1500],
    fail: { close: 'deaf' },
    slow: [0, 1e9, 1200],
    until: 9000,
    does: [5000, 6000, 6500, 7000, 8000].map(at => looks(at, seen)),
  });
  assert.deepEqual(out.problems, []);
  assert.equal(asked(out), 'split p1, swap p1, close p1');
  // (The test's own ground: the documents named above.)
  const heard = Object.fromEntries(out.readLog.map(r => [r.asked, r.heard]));
  assert.deepEqual(
    [heard[3000], heard[4240], heard[5480]],
    [4230, 5470, 6710],
    `the test: ${reads(out)}`
  );
  assert.deepEqual(
    Object.fromEntries(seen.map(look => [look.at, look.lines.includes(LEFT)])),
    { 5000: false, 6000: false, 6500: false, 7000: true, 8000: true },
    `when the key's pane says that it can be closed: ${JSON.stringify(seen)}`
  );
});
