// tools/test.sh node test/a24b-tries.test.mjs
// 24A45 (found by the fresh-seed walk of test/a24-newwalk.test.mjs, seed 52110591): a
// try that was spent on learning that the ask before it had come to nothing.
//
// A pane a split key made is asked a pane in its place; the app makes none (herdr-core
// went away in that moment: a structural command fails while the layout is unavailable,
// and a mod's `run` answers nothing), or he closes it at once; and the document cannot
// be read from then on for some seconds. The module learns that the ask failed from
// the first document it can read again, which is the one of a later try (4, 8, 16, 32,
// 60 s after the copy was made): that try asked for nothing, and the pane waited for
// the next one with its line "The new conversation could not be opened yet: the app
// made no pane for it. Trying again.": 4 to 28 s more, and for good where the try was
// the last. Now a document read for a try that came after the ask's second was over is
// that try's: the pane is asked for by it.
//
// 24A46 (found by the test of the last try, below): the copy's clock stopped 20 ms
// into its last try (60 s) where the document before it could not be read: the read
// of the try was still out, and `unread` was the word of the read before. The try's
// document asked for the pane, the pane came, and nobody read a document again: the
// key's pane stayed for good beside the new conversation and said "This pane has no
// conversation of its own. Close it, or press the key again."
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { runOne, scenario } = await import('./stubs/a24-newwalk.mjs');
const { play } = await import('./stubs/splits.mjs');

const base = {
  keys: [1500],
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
const splits = out =>
  out.asks.filter(a => a.name === 'pane.split').map(a => a.at);
// The app makes no pane for a split until `until` ms (it takes the command and does
// nothing, or with 'throw' refuses it at once); for good with none.
const noPane = (until, how = 'deaf') => ({
  fail: { split: how },
  does:
    until === undefined
      ? []
      : [
          {
            at: until,
            what: w => {
              w.sc.fail = undefined;
            },
          },
        ],
});
// Near a time: the copy's clock goes every 20 ms and a read takes 30.
const near = (got, want) =>
  got.length === want.length &&
  got.every((at, i) => Math.abs(at - want[i]) <= 60);

test('the app made no pane and the document could not be read until after the first try: the second try (8 s) asks, where it only learned that the first ask had failed', async () => {
  const out = await play({
    ...base,
    held,
    ...noPane(3000),
    unread: [1540, 5600, 'throw'],
    until: 12000,
  });
  const got = splits(out);
  assert.ok(near(got, [1530, 9530]), `asked at ${got.join(', ')} ms`);
  assert.deepEqual(out.problems, []);
  const [p1] = out.P;
  assert.ok(
    p1.gone !== null && p1.gone < 9700,
    `the key’s pane went at ${p1.gone} ms`
  );
  assert.equal(out.got.length, 1);
});

test('the same until after the fourth try: the last try (60 s) asks, and the key’s pane is replaced; it was left for good, saying what he can do', async () => {
  const out = await play({
    ...base,
    held,
    ...noPane(3000),
    unread: [1540, 33600, 'throw'],
    until: 64000,
  });
  const got = splits(out);
  assert.ok(near(got, [1530, 61530]), `asked at ${got.join(', ')} ms`);
  assert.deepEqual(out.problems, []);
  assert.deepEqual(
    out.open.map(p => p.kind),
    ['slot'],
    'one pane, with the conversation'
  );
});

test('he closed the pane in its place while the document could not be read: the first try that can read it asks for another (seed 52110591’s shortest)', async () => {
  const acts = [
    { at: 500, what: 'reloads', n: 8, how: 'deaf', which: 'close', ms: 3000 },
    { at: 1531, what: 'unread', n: 15, how: 'throw', which: 'split', ms: 3000 },
    { at: 1561, what: 'closes', n: 9, how: 'deaf', which: 'close', ms: 1500 },
  ];
  const sc = { ...base, keys: [203, 202, 299, 212, 215], seed: 718117, acts };
  const { faults, out } = await runOne(sc, held);
  assert.deepEqual(faults, []);
  // (The fifth key's pane: the pane in its place was closed by him 11 ms after it was
  // made; another was asked for at the try 8 s after the mod's files were saved.)
  const places = out.P.filter(p => p.props?.from === 'p5');
  assert.deepEqual(
    places.map(p => p.by),
    ['him', null]
  );
  assert.ok(
    Math.abs(places[1].made - 8530) <= 60,
    `made at ${places[1].made} ms`
  );
});

test('the seed itself: no fault', async () => {
  const { faults } = await runOne(scenario(52110591), held);
  assert.deepEqual(faults, []);
});

// -- 24A46 ----------------------------------------------------------------------------------

test('the app refused the split and the document could not be read until after the fourth try: the pane the last try (60 s) asks for is waited for, and the key’s pane goes', async () => {
  const out = await play({
    ...base,
    held,
    ...noPane(3000, 'throw'),
    unread: [1540, 33600, 'throw'],
    until: 64000,
  });
  const got = splits(out);
  assert.ok(near(got, [1530, 61530]), `asked at ${got.join(', ')} ms`);
  assert.deepEqual(out.problems, []);
  assert.deepEqual(
    out.open.map(p => `${p.kind} ${p.line}`),
    ['slot null'],
    'one pane, with the conversation'
  );
});

test('a last try whose document never answers: it is asked for once more half a second later, the clock stops after another, and nothing is read from then on', async () => {
  const sc = {
    ...base,
    held,
    ...noPane(undefined, 'throw'),
    unread: [61400, 90000, 'deaf'],
  };
  const soon = await play({ ...sc, until: 62700 });
  const [p1] = soon.open;
  assert.deepEqual([p1.v.fresh.over, p1.line], [true, 'spare']);
  const later = await play({ ...sc, until: 66000 });
  assert.equal(later.reads, soon.reads, 'documents asked for');
});

// -- what stays as it was -------------------------------------------------------------------

test('the app makes no pane for good and the document can be read all along: one ask at the key and one at each of the five tries, as before', async () => {
  const out = await play({ ...base, held, ...noPane(), until: 64000 });
  const got = splits(out);
  assert.ok(
    near(got, [1530, 5530, 9530, 17530, 33530, 61530]),
    `asked at ${got.join(', ')} ms`
  );
  assert.equal(out.open.find(p => p.id === 'p1')?.line, 'spare');
});

test('the app makes no pane for good and the document cannot be read until after the first try: one ask at each try that could read it, none of them twice', async () => {
  const out = await play({
    ...base,
    held,
    ...noPane(),
    unread: [1540, 5600, 'throw'],
    until: 64000,
  });
  const got = splits(out);
  assert.ok(
    near(got, [1530, 9530, 17530, 33530, 61530]),
    `asked at ${got.join(', ')} ms`
  );
});

test('a later key while an ask is not a second old tries nothing again for the first key’s pane: its next ask is at its first try', async () => {
  const out = await play({
    ...base,
    held,
    keys: [1500, 1700],
    ...noPane(),
    until: 5400,
  });
  const first = out.asks.filter(
    a => a.name === 'pane.split' && a.args.pane === 'p1'
  );
  assert.equal(
    first.length,
    1,
    `asked at ${first.map(a => a.at).join(', ')} ms`
  );
});
