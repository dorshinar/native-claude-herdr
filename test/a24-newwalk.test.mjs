// tools/test.sh node test/a24-newwalk.test.mjs
// The third of pass 24's agent lens' walks: the life of a pane a split key made
// (stubs/a24-newwalk.mjs, in the stand-in app of stubs/splits.mjs: the real mod/main.js
// and mod/newpane.js). The oracle is a person's: one key, one conversation, where he
// was; no pane blank over two seconds; nothing left at the end. A CHANGE TO
// mod/newpane.js RUNS THIS. Every fault is a failure: a scenario that fails is shrunk
// and written out in the message. (The other two walks: test/a24-walk.test.mjs.)
//
// Red on main at 8403abc, before 24A20, 24A21 and 24A22: 28 of seeds 1 to 450 (24 a
// pane blank over two seconds after the mod was loaded anew, 6 a conversation started
// in another folder than the key's); of the lens' 10,235: its P1 (c) and P4 lists.
// The oracle's teeth are those seeds: this module's parts are not planted from
// outside (its state is the module's own).
//
// Since pass 25 (25A7) a scenario can have a time in which the document's reads answer
// late, with the document as herdr-core had it when it read: answers then cross, and
// an old document comes after a newer one (`scenario(seed, true)`; the stand-in app
// answered every read after one fixed time before, and "an older document acted on
// after a newer one" lived everywhere). The fresh seeds are drawn so, and the seeds
// of `late`. With that rule taken out of mod/newpane.js (`read`: a document asked for
// before the last one taken was heard says nothing) 47 of 484 fresh scenarios have a
// fault, the first seven of `late` among them (/tmp/mc-a25/plant.py R1: the module's
// state is its own, so the plant is not made from here; test/a25-reads.test.mjs holds
// the rule by hand).
//
// More: A24_SEEDS=2000 tools/test.sh node test/a24-newwalk.test.mjs (from A24_FROM on).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { classOf, runOne, scenario, shrunk } =
  await import('./stubs/a24-newwalk.mjs');

const NAMED = {
  // 24A22: blank for more than two seconds (the mod loaded anew under a pane that waits).
  blank: [
    1, 5, 55, 98, 109, 125, 126, 139, 176, 243, 271, 275, 280, 285, 307, 328,
    384, 387, 405, 406, 430, 443,
  ],
  // 24A21, 24A20: started in another folder than the key's (311 to 361: a reload
  // between the key and the ask; the 14,000s to 17,000s: two keys seen by one
  // document, the lens' fourth oracle).
  // 73660281 (26A11, a fresh seed's, met in a run of these tests: a key in a
  // conversation, that conversation closed 47 ms later, and two keys more, each in
  // the pane the key before it made: the first key's pane took the third key's word,
  // "the nearest behind it", and the words went round by one. A pane's own word is
  // older than every key pressed in it: newpane.js `wantFor`.)
  where: [
    311, 315, 318, 351, 357, 361, 14107, 14312, 14238, 15130, 15176, 16033,
    16063, 16312, 16330, 17068, 17106, 17162, 17238, 17328, 17412, 73660281,
  ],
  // What the fixer's first tries of 24A20 broke, each a rule that was too simple (a
  // word of a key pressed in a pane to replace is a word; the pane before a key's pane
  // comes first, however near the one behind it is).
  tried: [236, 359, 440],
  // 25A4: a copy that had not learned its tab spoke for a pane of another tab (a fresh
  // seed's, met in a whole run of the suite: a key in a pane 33 ms old, right after he
  // came to its tab, started in the folder of the conversation he had left).
  untold: [24069240],
  // 24A44: a module loaded anew asks the app once more to close a pane that went a
  // moment before, at the ask of the module before it: the document it goes by is
  // behind and still has the pane. The stand-in app held it against the mod (16021470,
  // a fresh seed's in a whole run: the mod's files saved), where the walk did not
  // excuse it wholesale (the lens' four: the app's start). The mod is right, and the
  // stand-in app says so by the time since the pane went: test/a24b-twice.test.mjs.
  twice: [16021470, 1241, 1318, 2308, 20070],
  // 24A45: a pane still there at the end, "Trying again." (a fresh seed's: he closed
  // the pane in its place while the document could not be read, and the try that
  // learned of it asked for nothing: test/a24b-tries.test.mjs).
  spent: [52110591],
  // 25A7, with late reads: several conversations in one key's place, or a pane named to
  // the app that had gone, where an old document is taken after a newer one (the
  // first seven); 24A47 as a person reaches it (25700004: a key in a conversation
  // that he then closed, the mod's files saved before the pane was asked for, which
  // is seconds with herdr-core's answers late: test/a25-anew.test.mjs).
  late: [
    25700068, 25700079, 25700152, 25700352, 25700357, 25700019, 25700024,
    25700004,
  ],
  // Not held against the mod (the engine's `known`), and nothing else is wrong in them.
  // (10719554, a fresh seed's: a key's pane the stand-in app put behind the pane of
  // the key before, which the app had not named yet.)
  known: [1096, 3003, 17050, 10719554, 11162350, 30169],
};
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const MORE = Number(process.env.A24_SEEDS) || 0;
const FROM =
  Number(process.env.A24_FROM) ||
  1000000 + (Math.floor(performance.timeOrigin) % 100000000);
const LIMIT = 170000;

// `late`: the scenarios are drawn with a time of late reads (`scenario(seed, true)`).
async function walked(
  t,
  seeds,
  budget = 100000,
  must = seeds.length,
  late = false
) {
  const until = performance.now() + budget;
  const bad = [];
  let ran = 0;
  let checked = 0;
  let crossed = 0;
  for (const seed of seeds) {
    if (ran >= must && performance.now() > until) break;
    const got = await runOne(scenario(seed, late), held);
    ran += 1;
    checked += got.checked;
    if (got.out?.crossed) crossed += 1;
    if (got.faults.length) bad.push({ seed, faults: got.faults });
  }
  if (ran < seeds.length)
    t.diagnostic(`${ran} of ${seeds.length} scenarios in ${budget / 1000} s`);
  const told = [];
  for (const { seed, faults } of bad.slice(0, 2)) {
    const less = await shrunk(
      scenario(seed, late),
      classOf(faults[0]),
      held,
      performance.now() + 8000
    );
    told.push(
      `seed ${seed}: ${faults.join(' ;; ')}\n  ${JSON.stringify(less)}`
    );
  }
  assert.equal(
    bad.length,
    0,
    `${bad.length} of ${ran} scenarios have a fault (seeds ${bad.map(b => b.seed).join(' ')}):\n${told.join('\n')}`
  );
  return { ran, checked, crossed };
}

test(
  'a split key’s pane: the seeds that were blank for more than two seconds (24A22)',
  { timeout: LIMIT },
  async t => {
    await walked(t, NAMED.blank);
  }
);

test(
  'a split key’s pane: the seeds that started in another folder than the key’s (24A20, 24A21), and what the first tries broke',
  { timeout: LIMIT },
  async t => {
    const { checked } = await walked(t, [
      ...NAMED.where,
      ...NAMED.tried,
      ...NAMED.untold,
    ]);
    assert.ok(checked >= 15, `the oracle looked at ${checked} keys’ folders`);
  }
);

test(
  'a split key’s pane: the seeds in which a pane that had just gone was named to the app once more (24A44), and in which a try was spent on learning of an ask that failed (24A45)',
  { timeout: LIMIT },
  async t => {
    await walked(t, [...NAMED.twice, ...NAMED.spent]);
  }
);

test(
  'a split key’s pane: herdr-core’s answers late for a while, the seeds in which an old document came after a newer one (25A7), and a key whose conversation he closed before the mod’s files were saved (24A47)',
  { timeout: LIMIT },
  async t => {
    const { crossed } = await walked(t, NAMED.late, 100000, undefined, true);
    assert.ok(crossed >= 5, `answers crossed in ${crossed} of the scenarios`);
  }
);

test(
  'a split key’s pane: the seeds whose flag is not held against the mod have no other fault',
  { timeout: LIMIT },
  async t => {
    await walked(t, NAMED.known);
  }
);

(process.env.MC_FRESH_S ? test : test.skip)(
  `a split key’s pane: fresh seeds for some seconds, from ${FROM}`,
  { timeout: LIMIT },
  async t => {
    const { ran, crossed } = await walked(t, range(FROM, 300), 5000, 5, true);
    t.diagnostic(
      `${ran} fresh scenarios from ${FROM}, answers crossed in ${crossed}`
    );
  }
);

if (MORE)
  test(`${MORE} fresh scenarios from ${FROM}`, { timeout: 900000 }, async t => {
    await walked(t, range(FROM, MORE), 800000, 0, true);
  });
