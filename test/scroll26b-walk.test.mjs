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
