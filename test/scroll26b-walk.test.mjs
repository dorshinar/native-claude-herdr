// tools/test.sh node test/scroll26b-walk.test.mjs
// 26T2, 26T6: the window's walk (test/stubs/scroll26-walk.mjs) asks where a message key
// LANDS (KN) and where the view stands when the row he reads goes behind its run's line
// as the log goes on (ML); it walks a second mix of acts, "keys", in which the message
// keys, the walk by them to the conversation's start and the find bar come four times
// as often; and in "/tools open" the page is held to the list as in the look that folds
// every call (A1, A2, P5, T, the clicks on lines and heads).
// Here: the keys mix on the suite's seeds; the seeds that found two fixes of pass 26's
// first wave, by name, each with its fix taken back; the faults of the keys planted;
// the four sentences of the oracle that pass 26 loosened, each with the fault its
// strict form caught.
// (test/scroll26-walk.test.mjs walks the first mix, seeds 1 to 80, and its plants.)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { told, walks } from './stubs/scroll26-walk.mjs';

for (const at of [1, 17, 33])
  test(`the window's walk, the keys mix, seeds ${at} to ${at + 15}: a message key lands on the nearest of his messages that way, and all the first mix holds`, async () => {
    const result = await walks(at, 16, { mix: 'keys' });
    assert.equal(result.failures.length, 0, told(result));
  });

// The walk in a process of its own, a fault planted (the stand-in's PLANTS) or none:
// each walk to its end; { flagged, kinds, seeds: the walks flagged }.
function walked(plant, args) {
  const out = spawnSync(
    process.execPath,
    [
      '--max-old-space-size=768',
      fileURLToPath(new URL('./stubs/scroll26-walk.mjs', import.meta.url)),
      'firsts=0',
      'through=1',
      'whole=1',
      ...args,
    ],
    {
      env: { ...process.env, SCROLL26_PLANT: plant },
      encoding: 'utf8',
      timeout: 90_000,
    }
  );
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

// -- the seeds that found two fixes -------------------------------------------------------------
//
// Fresh seeds of pass 26's first wave, on the tree as it stood then (the first mix):
//   9ad80cf (Ctrl+O in a find's window keeps the row he reads): seeds 1414, 1763, 1794,
//     2240, each by Mlook. With that fix taken back on the tree as it is, 1794 and 2240
//     find it still; the other two walks go another way since the keys' rule changed.
//   2417520 (the previous-message key is never dead and reaches the conversation's
//     start): seed 4542 by KR, seed 4833 by KD. Both find it still.
const NAMED = {
  findlook: { seeds: [1794, 2240], by: ['Mlook', 'Mlook'] },
  keysback: { seeds: [4542, 4833], by: ['KR', 'KD'] },
};

test('the seeds that found 9ad80cf and 2417520 walk clean: 1414, 1763, 1794, 2240, 4542, 4833', async () => {
  const result = await walks(0, 0, {
    these: [1414, 1763, 1794, 2240, 4542, 4833],
  });
  assert.equal(result.ran, 6);
  assert.equal(result.failures.length, 0, told(result));
});

for (const [plant, { seeds, by }] of Object.entries(NAMED))
  test(`…and with the fix taken back (${plant}) seeds ${seeds.join(' and ')} find it again, by ${by.join(' and ')}`, () => {
    for (const [n, seed] of seeds.entries()) {
      const found = walked(plant, [`these=${seed}`]);
      assert.ok(
        found.flagged === 1 && found.kinds[by[n]] === 1,
        `seed ${seed}: ${JSON.stringify(found.kinds)}`
      );
    }
  });

// -- the keys' faults, planted ------------------------------------------------------------------

const FAULTS = [
  // [the plant, what it is, the mix, flagged of 16 at the least, the sentence that names it]
  [
    'prevlast',
    'the tests lens’ K1: away from the end the previous message is his last one drawn',
    'keys',
    11,
    'KN',
  ],
  [
    'keyon',
    '26T2: the keys go by the message they were last on, wherever the view went since',
    'keys',
    4,
    'KN',
  ],
  [
    'nextend',
    '26T2: with the keys on no message the next one is past the last: the conversation’s end',
    'keys',
    12,
    'KN',
  ],
];

for (const [plant, what, mix, least, by] of FAULTS)
  test(`a planted fault is found: ${what} (${least} of 16 walks at the least, by ${by})`, () => {
    const found = walked(plant, ['from=1', 'seeds=16', `mix=${mix}`]);
    assert.ok(
      found.flagged >= least && found.kinds[by] > 0,
      `${found.flagged} of 16: ${JSON.stringify(found.kinds)}`
    );
  });

// -- the four sentences of the oracle that pass 26 loosened (26T6) -------------------------------
//
// Each with the fault its STRICT form caught, planted, by the walks of the suite (seeds 1
// to 80 of the first mix and 1 to 48 of the keys mix, each to its end): as the sentence
// stood loosened, and as it stands now.
//   1. ca0f229, "after a key that put none of his messages at the edge he cannot say
//      whether the view is held" (also after every key with the end in view). STRICT
//      AGAIN: he can say, but with the find bar open or a run's line keeping the page.
//      The fault: the next-message key past his last message goes to the end and lets
//      go of nothing (`endkeeps`). Loosened: 9 of 128 walks, each by the press itself
//      (KD, KN, L); strict: 10, seed 75 of the first mix by E alone: he was at the end,
//      the log went on, and the end left the view.
//   2. ca0f229, "the last line of a full page went behind 'Show later'" told by the
//      line being there. STRICT AGAIN: told by the list: the line he read is AFTER the
//      page. The fault: rows that come move the window's first row (`slide`).
//      Loosened: Mfull in 64 of 128 walks; strict: in 75.
//   3. e53d622, "after the previous-message key to the start, with the find bar open,
//      he cannot say". LEFT loosened: with the bar open a find's room under the end may
//      hold the view, and nothing on screen tells. The fault its strict form caught (the
//      keys' message is held still at the conversation's start) is found by neither
//      form in the suite's walks; by hand: test/scroll26b-keys.test.mjs, "the top key
//      lets go".
//   4. e53d622, "a row that went behind its run's line has that line beside it".
//      STRICT AGAIN, as ML (26T2): the line stands at the top edge. The fault: the view
//      keeps its offset (`gone`, the tests lens' R4). Loosened: 0 of 128; strict: seed
//      40 of the first mix, and three tests by hand (test/scroll26b-lived.test.mjs).
test('26T6, the first sentence, strict again: the next-message key that lets go of nothing is found by E (seed 75 of the first mix)', () => {
  const found = walked('endkeeps', ['these=75']);
  assert.ok(found.flagged === 1 && found.kinds.E === 1, JSON.stringify(found.kinds));
});

test('26T6, the second sentence, strict again: rows that move the window’s first row are found in 16 of 16 walks, 13 of them by Mfull (15 and 10 as it stood)', () => {
  const found = walked('slide', ['from=1', 'seeds=16']);
  assert.ok(
    found.flagged === 16 && found.kinds.Mfull >= 13,
    `${found.flagged} of 16: ${JSON.stringify(found.kinds)}`
  );
});

test('26T6, the fourth sentence, strict again (ML): the view that keeps its offset when the row he reads goes behind a line is found by seed 40 of the first mix', () => {
  const found = walked('gone', ['these=40']);
  assert.ok(found.flagged === 1 && found.kinds.ML === 1, JSON.stringify(found.kinds));
});

// -- "/tools open" ------------------------------------------------------------------------------
//
// 26T6: in the look before, A1, A2, P5 and T rested, and so did the clicks on lines and
// heads. The list is kept there too now (the walk's `runsOpen`), and in the keys mix
// he clicks there. That the clauses HOLD there: the walks above (0 flagged). That they
// would FIND something there: a fault planted in what the look before folds.
test('26T6: in "/tools open" the page is held to the list: Bash calls that fold there as quiet steps are found by A1 or A2', () => {
  const found = walked('openbash', ['from=1', 'seeds=16', 'mix=keys']);
  assert.ok(
    found.flagged >= 3 && (found.kinds.A1 ?? 0) + (found.kinds.A2 ?? 0) > 0,
    `${found.flagged} of 16: ${JSON.stringify(found.kinds)}`
  );
});
