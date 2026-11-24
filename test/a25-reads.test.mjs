// tools/test.sh node test/a25-reads.test.mjs
// 25A7: the document of a machine's layout, read late. The stand-in app answered every
// read after one fixed time, in the order asked: "an older document acted on after a
// newer one" could be planted anywhere in mod/newpane.js and 344 tests stayed green.
// Now a read can be late (stubs/splits.mjs `slow`): on its way back (the document as
// herdr-core had it when it read: old when it answers) or on its way out (the document
// as it is when the answer comes); over half a second late, the module has asked again
// meanwhile, and the two answers may come in either order with either one the older.
// NOTHING OF THE APP BACKS THE TIMES: a read is a process (`hc connect`), tens of ms
// when it was measured; whether one ever takes a second, on a far machine or under
// load, is to look at (the ledger, "Left by a25").
//
// What the module holds: a document says nothing older than its ASK, and may be as old
// as that however late it answers; a document asked for before the last one taken was
// heard says nothing.
//
// Red before, on 293499f with this stand-in: the first three (two conversations in one
// key's place, twice; a line that says the app made no pane beside the pane it made).
// The fourth is green there (the answer of an earlier read after a later read's was
// left out by the order of the asks): it is the test that this rule cannot be taken
// out again unseen.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { play } = await import('./stubs/splits.mjs');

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
// One conversation in the place of each key's pane, and no pane made with `new` left.
const oneEach = (out, keys, what) => {
  assert.deepEqual(out.problems, [], what);
  assert.deepEqual(out.places, Array(keys).fill(1), `${what}: ${asked(out)}`);
  assert.equal(out.got.length, keys, what);
  assert.equal(out.open.filter(p => p.kind === 'new').length, 0, what);
};

test('answers over a second late on their way back, the document behind the layout by more than a read takes, a second key a second after the first: one conversation for each key, not two in the first one’s place', async () => {
  // The read asked 30 ms after the split was asked reads a document that has no pane in
  // the key's place yet (80 ms behind), and answers 1.1 s later: more than a second
  // after the ask. The second key meanwhile is "tried again since".
  const out = await play({
    ...base,
    held,
    docLag: 80,
    keys: [1500, 2650],
    slow: [1600, 2700, 1100],
    until: 9000,
  });
  oneEach(out, 2, 'two keys');
  assert.deepEqual(
    out.asks.filter(a => a.name === 'pane.split').map(a => a.args.pane),
    ['p1', 'p3'],
    'one pane asked for in the place of each'
  );
});

test('answers two and a half seconds late on their way back: the key’s pane never says that the app made no pane for it while the pane the app made stands beside it', async () => {
  const lines = [];
  const looks = at => ({
    at,
    what: w =>
      lines.push([
        at,
        w
          .alive()
          .filter(p => p.kind === 'new')
          .map(p => p.v.fresh?.line ?? null),
        w.alive().filter(p => p.props?.from).length,
      ]),
  });
  const out = await play({
    ...base,
    held,
    docLag: 80,
    keys: [1500],
    slow: [1600, 6000, 2500],
    until: 12000,
    does: [3550, 4000, 4200, 4400, 4600, 5200, 6000, 6600].map(looks),
  });
  oneEach(out, 1, 'one key');
  // (The pane asked for is there from 1,590 ms on: every look finds it.)
  assert.deepEqual(
    lines.map(([, , made]) => made),
    lines.map(() => 1)
  );
  const said = lines.flatMap(([, texts]) => texts).filter(Boolean);
  assert.ok(said.length >= 5, `the pane said its line: ${said.length} looks`);
  assert.deepEqual(
    said.filter(text => /made no pane/.test(text)),
    [],
    JSON.stringify(lines)
  );
});

test('herdr-core slow for a second and a half: a read late on its way out answers with the pane in the key’s place, and the read asked after it, late on its way back, answers after it with the older document: no second pane is asked for', async () => {
  // Read 1 (asked 1,200) answers 2,330: the split is asked. Read 2 (asked 1,700, read
  // 2,430): the pane in its place is there, the key's pane is to close (80 ms). Read 3
  // (asked 2,200, read 2,230, answers 2,450): the key's pane and no pane in its place.
  const out = await play({
    ...base,
    held,
    closeMs: 80,
    keys: [1200],
    slow: [
      [1190, 1210, 1100, 'out'],
      [1690, 1710, 700, 'out'],
      [2190, 2210, 220],
    ],
    until: 9000,
  });
  oneEach(out, 1, 'out, out, back');
  assert.equal(asked(out), 'split p1, swap p1, close p1');
});

test('a read late on its way back answers after the read asked after it (its document has no pane in the key’s place yet, the later one’s has): the older document says nothing', async () => {
  // Read 3 (asked 1,620, read 1,650: 20 ms before the pane asked for is in the
  // document) answers 2,210; read 4 (asked 2,120) answered 2,150 with the pane in its
  // place, and the key's pane closes at 2,230.
  const out = await play({
    ...base,
    held,
    docLag: 80,
    closeMs: 80,
    keys: [1500],
    slow: [1610, 1630, 560],
    until: 9000,
  });
  assert.ok(out.crossed >= 1, `the test: ${out.crossed} answers crossed`);
  oneEach(out, 1, 'crossed');
  assert.equal(asked(out), 'split p1, swap p1, close p1');
});

test('reads that take 600 ms each, all along (a far machine): every key still gets its conversation, each asked for once', async () => {
  // (Every second read is asked for while the one before it is out, and says nothing:
  // the documents taken are a read apart, not half a second.)
  for (const how of ['out', undefined]) {
    const out = await play({
      ...base,
      held,
      keys: [1500, 1700, 4000],
      slow: [0, 1e9, 570, how],
      until: 14000,
    });
    oneEach(out, 3, `600 ms, late ${how ?? 'back'}`);
    assert.equal(
      out.asks.filter(a => a.name === 'pane.split').length,
      3,
      asked(out)
    );
  }
});
