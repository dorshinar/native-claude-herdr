// tools/test.sh node test/a24b-twice.test.mjs
// 24A44: what the stand-in app of test/stubs/splits.mjs holds against the mod where it
// names a pane that is gone (its (a)), and what the walk of test/stubs/a24-newwalk.mjs
// excuses of it.
//
// The fresh-seed walk failed at seed 16021470: one split key; the pane in its place is
// in the document, the mod asks the app to close the key's pane; 2 ms later the mod's
// files are saved (every copy is made anew, the module holds nothing); the app closes
// the pane 30 ms after the ask; the new module's first document was read 2 ms after
// that, and the document is 14 ms behind the layout: it still has the key's pane with
// the pane in its place, and the module asks for the close once more. The stand-in app
// said "no pane of the mod that is there".
// The mod is right: the document is all a module has (mod/newpane.js: nothing is kept
// across a reload), the pane named is its own (made with `new`, began nothing, closed
// at the mod's ask), and the app knows no such pane any more: a pane's id is a `p` and
// 32 hex digits and is not used again, and a command that names its pane takes no
// other (ref/AGENTS.md "Commands": a current target stands in only for an argument left
// out). Nothing is closed. The same after the app's start had been excused by the walk
// for ANY close or swap in ANY scenario with a start in it; now the stand-in app says
// which asks these are, by the time since the pane went, and the walk excuses none.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { runOne, scenario } = await import('./stubs/a24-newwalk.mjs');
const { play } = await import('./stubs/splits.mjs');

// Seed 16021470 at its shortest.
const base = {
  keys: [1676],
  lat: 75,
  jit: 0,
  eps: 1,
  refresh: 1,
  docLag: 14,
  readMs: 30,
  closeMs: 30,
  pre: 0,
  first: false,
  seed: 167307,
};
// How far behind the layout a document the mod goes by can be: the document's own lag
// and the time a read of it takes.
const BEHIND = base.docLag + base.readMs;
const NOT_THERE = '(a) pane.close of p1: no pane of the mod that is there';
const closesOf = (out, pane) =>
  out.asks.filter(a => a.name === 'pane.close' && a.args.pane === pane);
const gone = out => out.P.filter(p => p.gone !== null).map(p => p.id);
// The app is asked to close `pane`, `after` ms after the key's pane (p1) went (which
// is looked for in the 600 ms from `from` on).
const asked = (after, pane = 'p1', from = 1700) =>
  Array.from({ length: 600 }, (_, i) => ({
    at: from + i,
    what: w => {
      const p = w.P.find(x => x.id === 'p1');
      if (p && p.gone !== null && from + i - p.gone === after)
        globalThis.__ran.push(['pane.close', { pane }]);
    },
  }));

for (const what of ['reloads', 'restarts'])
  test(`${what} 2 ms after the mod asked the app to close a key’s pane: the next module asks once more, by a document that still has the pane, and nothing is held against it`, async () => {
    const out = await play({ ...base, held, does: [{ at: 1768, what }] });
    const [p1] = out.P;
    const closes = closesOf(out, 'p1');
    assert.equal(closes.length, 2, 'asked twice, once by each module');
    assert.ok(
      closes[1].at > p1.gone && closes[1].at - p1.gone <= BEHIND,
      `the second ask came ${closes[1].at - p1.gone} ms after the pane went`
    );
    assert.deepEqual(out.problems, []);
    // Nothing else went, and the pane in its place has the room.
    assert.deepEqual(gone(out), ['p1']);
    assert.deepEqual(out.layout.A, ['pT', 'p2']);
    assert.equal(out.room.p2, 0.5);
  });

test('the walk’s oracle on the same: no fault (seed 16021470’s shortest)', async () => {
  const acts = [
    { at: 1768, what: 'reloads', n: 10, how: 'throw', which: 'swap', ms: 600 },
  ];
  const { faults } = await runOne({ ...base, acts }, held);
  assert.deepEqual(faults, []);
});

test('the seed itself, and the lens’ four of the same kind after the app’s start: no fault, and in each the app was asked for a pane that had just gone', async () => {
  for (const seed of [16021470, 1241, 1318, 2308, 20070]) {
    const { faults, out } = await runOne(scenario(seed), held);
    assert.deepEqual(faults, [], `seed ${seed}`);
    const late = out.asks.filter(a =>
      out.P.some(p => p.id === a.args.pane && p.gone !== null && p.gone < a.at)
    );
    assert.ok(late.length > 0, `seed ${seed}: no such ask`);
  }
});

// -- the oracle's teeth: what is still held against the mod --------------------------------

test(`a close asked for ${BEHIND} ms after the pane went (as far behind as a document can be) is not held against the mod; 1 ms later it is`, async () => {
  const within = await play({ ...base, held, does: asked(BEHIND) });
  assert.equal(closesOf(within, 'p1').length, 2);
  assert.deepEqual(within.problems, []);
  const later = await play({ ...base, held, does: asked(BEHIND + 1) });
  assert.equal(closesOf(later, 'p1').length, 2);
  assert.deepEqual(later.problems, [NOT_THERE]);
});

test('a close of a pane that was never there, of the terminal, of the pane in its place: held against the mod, however soon', async () => {
  const never = await play({ ...base, held, does: asked(1, 'p9') });
  assert.deepEqual(never.problems, [
    '(a) pane.close of p9: no pane of the mod that is there',
  ]);
  const terminal = await play({ ...base, held, does: asked(1, 'pT') });
  assert.deepEqual(terminal.problems, [
    '(a) pane.close of pT: no pane of the mod that is there',
  ]);
  const placed = await play({ ...base, held, does: asked(1, 'p2') });
  assert.deepEqual(placed.problems, [
    '(a) pane.close of p2: a slot pane that has begun',
    '(a) the mod closed p2, a slot pane that had begun',
  ]);
});

test('the walk excuses no such ask because the app started again somewhere in the scenario', async () => {
  // (It excused every close and swap the stand-in app held against the mod, in every
  // scenario with a start of the app in it: this one's is a second and more before.)
  const acts = [
    { at: 200, what: 'restarts', n: 0, how: 'throw', which: 'swap', ms: 600 },
    ...asked(1000, 'p1', 2700),
  ];
  const { faults, out } = await runOne({ ...base, acts }, held);
  assert.equal(closesOf(out, 'p1').length, 2);
  assert.deepEqual(faults, [`P1 ${NOT_THERE}`]);
});
