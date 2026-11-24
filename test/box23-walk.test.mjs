import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-walk.test.mjs
// The random walk over the whole box (stubs/box23-walk.mjs: the acts, the oracle, and
// what the oracle does not hold against the box, each with its reason): pass 23's
// bugs-pane lens wrote it, and it runs here from now on. A CHANGE TO THE BOX RUNS THIS.
// Every flag is a failure: a walk that fails is shrunk and written out in the message,
// and `walkOf` reads that line back for a test of its own (test/box23-h*.test.mjs).
//
// More walks than the suite's: BOX23_SEEDS=5000 tools/test.sh node test/box23-walk.test.mjs
// (fresh seeds from BOX23_FROM on, 1000000 where none is given; a quarter as many twins,
// and as many with the two further acts). Clean walks do not say the box is right:
// the module's head lists what no walk draws, each held by a test written by hand.
//
// Red on main at 2487a1d, before pass 23's fixes of the box (23H1 a bare cursor's place,
// 23H2 a landing read from the two texts, 23H3 a held Enter's repeat and the line, and
// 23H4 to 23H9, which this walk found once those were in):
//   the named seeds   31 of 73 race walks, 1 of 4 twins, 1 of 5 of 60 acts
//   race 1 to 600     6 (178, 181, 242, 511, 521, 586)
//   twin 1 to 200     3 (156, 178, 181)
//   60 acts, 1 to 100 1 (12)
// (At the first three alone, of the lens' own 49 and 4 seeds: 21 and 1; the kinds:
// landing-fold, token-without-paste, sent-not-shown, landing, ran-not-shown,
// answer-not-shown, command-args-not-shown, silent, dead-token-unsaid.)
import { once, plan, show, shrunk } from './stubs/box23-walk.mjs';

// The seeds the lens named in the ledger (23H) and its brief, then the shortest walk of
// each kind its 24,000 race walks and 1,700 twins found (`/tmp/p23-pane/race-*.txt`,
// `twin-1.txt`): faults then, or flags of its oracle that this one judges otherwise.
const NAMED = {
  race: [
    402132, 405704, 100633, 300136, 74,
    // …by the lens' run, in its order:
    100498, 100042, 104027, 101144, 101833, 101955, 102022, 102336, 105407,
    200463, 201643, 200239, 200572, 200645, 203335, 202039, 203142, 203224,
    204004, 300033, 304191, 300183, 301414, 300943, 301495, 301984, 302382,
    302736, 304448, 304627, 305158, 400045, 400912, 401293, 401323, 403748,
    403945, 404186, 404605,
    // …and what the fixer's own walks found (the ledger, "Left by box23"). Flags of
    // the oracle, judged there:
    7, 99, 154, 195, 353, 764, 835, 876, 886, 1491, 1931, 2001731, 2003592, 2007632,
    2015505, 2018317, 5000092, 5003520, 5004467, 5012438, 5014927,
    // …and faults (23H4: what the marks remember of a text; 23H5: `unbroken` and ↑
    // say their change; 23H6: Enter over a selected line break; 23H7: a place inside
    // what an edit took):
    2001620, 2003377, 2006780, 2010657, 2014907, 2014877, 5005783, 7014849,
  ],
  twin: [1227, 81, 1109, 1223],
  // …of 60 acts each (23H8: what an undo brings back is no paste; 23H9: the places
  // before a line break of his; the oracle: the text before a read went in is
  // remembered as one before an edit is, and a later read's text is held against a
  // key by what went):
  race60: [9600617, 9602260, 9611857, 9630380, 17000338],
};
// (23H10, a paste written in front of his command, has no seed: no walk drew it. Its
// walk is written by hand in test/box23-h10.test.mjs, and the oracle has its flag.)
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const MORE = Number(process.env.BOX23_SEEDS) || 0;
const FROM = Number(process.env.BOX23_FROM) || 1000000;

// The suite gives a test 30 s; these have a limit of their own, and stop drawing seeds
// well before it (the first `must` of them are walked whatever the time).
const LIMIT = 150000;
const BUDGET = 90000;

async function walked(t, mode, seeds, must = 0, acts = 30, wide = false) {
  const until = performance.now() + BUDGET;
  const bad = [];
  let ran = 0;
  for (const seed of seeds) {
    if (ran >= must && performance.now() > until) break;
    const flags = await once(plan(seed, acts, wide), mode);
    ran += 1;
    if (flags.length)
      bad.push({ seed, kinds: [...new Set(flags.map(f => f.kind))] });
  }
  if (ran < seeds.length)
    t.diagnostic(
      `${ran} of ${seeds.length} ${mode} walks in ${BUDGET / 1000} s`
    );
  // The first three that failed, each shrunk to its shortest walk.
  const told = [];
  for (const { seed, kinds } of bad.slice(0, 3)) {
    const less = await shrunk(
      plan(seed, acts, wide),
      kinds[0],
      mode,
      performance.now() + 8000
    );
    told.push(
      `${mode} seed ${seed}: ${kinds.join(', ')}\n  ${less ? show(less.acts) : '(not again)'}\n  ${JSON.stringify(less?.flag.more)}`
    );
  }
  assert.equal(
    bad.length,
    0,
    `${bad.length} of ${ran} ${mode} walks have a flag (seeds ${bad.map(b => b.seed).join(' ')}):\n${told.join('\n')}`
  );
}

test(
  'the walk: the seeds the lens named, race and twin',
  { timeout: LIMIT },
  async t => {
    await walked(t, 'race', NAMED.race, NAMED.race.length);
    await walked(t, 'twin', NAMED.twin, NAMED.twin.length);
    await walked(t, 'race', NAMED.race60, NAMED.race60.length, 60);
  }
);

test(
  'the walk: 600 race walks (each read answers 0 to 3 acts after its key)',
  { timeout: LIMIT },
  async t => {
    await walked(t, 'race', range(1, 600), 100);
  }
);

test(
  'the walk: 200 twin walks (each read answers at once)',
  { timeout: LIMIT },
  async t => {
    await walked(t, 'twin', range(1, 200), 50);
  }
);

test(
  'the walk: 100 race walks of 60 acts',
  { timeout: LIMIT },
  async t => {
    await walked(t, 'race', range(1, 100), 20, 60);
  }
);

// (Seeds of their own: a walk from the wider bag is another walk than the same seed's
// from the 44 kinds.)
test(
  'the walk: 300 race walks and 100 twins with the two further acts (a key over the same letter, two undos in one act)',
  { timeout: LIMIT },
  async t => {
    await walked(t, 'race', range(1, 300), 60, 30, true);
    await walked(t, 'twin', range(1, 100), 20, 30, true);
  }
);

// (The widest bag, pass 24: a digit or Enter on a card, a Stop that gives a message
// back with pastes under way. Seeds of its own again.)
test(
  'the walk: 300 race walks and 100 twins of 40 acts with the widest bag (keys on a card, a Stop giving a message back)',
  { timeout: LIMIT },
  async t => {
    await walked(t, 'race', range(1, 300), 60, 40, 2);
    await walked(t, 'twin', range(1, 100), 20, 40, 2);
  }
);

if (MORE)
  test(
    `the walk: ${MORE} fresh race walks from ${FROM}, ${Math.ceil(MORE / 4)} twins, as many with the two further acts, as many of the widest bag`,
    { timeout: 600000 },
    async t => {
      await walked(t, 'race', range(FROM, MORE));
      await walked(t, 'twin', range(FROM, Math.ceil(MORE / 4)));
      await walked(t, 'race', range(FROM, Math.ceil(MORE / 4)), 0, 30, true);
      await walked(t, 'race', range(FROM, Math.ceil(MORE / 4)), 0, 40, 2);
    }
  );
