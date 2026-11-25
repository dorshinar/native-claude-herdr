// tools/test.sh node test/fold25b-walk.test.mjs
// 25T1: the fold's walk (test/stubs/fold24-walk.mjs) took the pane's own "Show earlier
// (N more)" and "Show later (N newer)" as what is within reach, asked nothing of what a
// click on either brings, and held a run's line to its first words: three faults the
// tests lens planted lived 1,650 walks ("Bash ×4" over three calls; "Show later" brings
// nothing; a run folded from a later page of it leaves the window inside the run), and
// 25C1 itself (six dead clicks past a folded run) was in the tree all the while.
// The oracle's new sentences: P1 (a click on either line brings rows that were not
// drawn, from that side), P2 (what the two lines count is rows a click brings: held to
// the log), O6 (what stands under a line after its click), O2 (the line's kinds, each
// with its number, against a count of the log's calls). Here: more of the long walks,
// clean; and the plants, sixty walks each from the kind's first seed, the counts pinned.
// (test/fold24-walk.test.mjs has the walk's other kinds and the plants before these.)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { told, walks } from './stubs/fold24-walk.mjs';

for (const at of [4100, 4125, 4150, 4175])
  test(`the folding's walk, seeds ${at} to ${at + 24}: long turns, the pager's two lines held to the log and to what each click brings`, () => {
    const result = walks(at, 25, { long: true });
    assert.equal(result.failures.length, 0, told(result));
  });

// A fault planted in mod/ (the stand-in's PLANTS), in a process of its own: how many of
// sixty walks flag it, and how many by each of the oracle's sentences.
function planted(plant, from, how) {
  const out = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./stubs/fold24-walk.mjs', import.meta.url)),
      `from=${from}`,
      'seeds=60',
      ...how,
    ],
    {
      env: { ...process.env, FOLD24_PLANT: plant },
      encoding: 'utf8',
      timeout: 27_000,
    }
  );
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

const FAULTS = [
  // [the plant, what it is, the first seed, the walk, flagged of 60, by which sentence]
  // The tests lens' three (each was 0 of the suite's walks):
  [
    'kinds',
    'a kind’s number on a run’s line is one too many ("Bash ×4" over three calls)',
    1,
    [],
    59,
    { O2: 59 },
  ],
  // (26C5: 53 on the stream this walk had of its own.)
  [
    'kinds',
    'the same in a streamed log read with no act of his',
    6000,
    ['stream=1', 'quiet=1'],
    54,
    { O2: 54 },
  ],
  [
    'later',
    'a click on "Show later" turns no page',
    4000,
    ['long=1'],
    41,
    { P1: 41 },
  ],
  [
    'inside',
    'a run folded from a later page of it: nothing keeps the window at its line, and the end’s rows come over the line he clicked',
    4000,
    ['long=1'],
    1,
    { O6: 1 },
  ],
  // (25W3: the plant `newer`, "Show later (N newer)" counts calls that stand behind the
  // line the page draws, was 5 of 60 by P2 and is none: the two lines count lines now,
  // and rows behind a line the page draws are none whatever the window says of them.
  // What it pinned is held by hand: test/fold25b-pager.test.mjs, "Show later" counts no
  // row that stands behind a line the page draws; test/w25-count.test.mjs. For the same
  // reason P2 no longer sees a window that is counted by rows as a wrong number
  // (`byrows`: 23 of 60 by P2 before, now by the click alone, P1.)
  // 25W3 as it was: the two lines count rows, which nobody sees (P2 holds the two
  // numbers to the log as lines). The other three plants of that count (`stale`,
  // `unturned`, `edgeless`: a count kept too long) the walk finds seldom or never:
  // test/w25-count.test.mjs finds each by hand.
  [
    'rowcount',
    '25W3 as it was: the pager’s two lines count rows',
    4000,
    ['long=1'],
    26,
    { P2: 26 },
  ],
  // (scroll26: the plants are written in the window as it is now, `start` and a
  // count of children: the same faults, other walks. `later` 43 to 41, `rowcount` 29
  // to 26, `byrows` 1 to 35 and, by the click alone, 1 to 23.)
  // 25C1 as it was (the window counted by rows): by every sentence, and by the click's
  // alone ("after `page later` the rows drawn end later": the clause that would have
  // found 25C1. On the tree before the fix, 8 of the suite's hundred long walks: the
  // five here, 4077, 4081, 4098).
  [
    'byrows',
    '25C1 as it was: the window is counted by rows',
    4000,
    ['long=1'],
    35,
    { O6: 22, P1: 13 },
  ],
  [
    'byrows',
    '25C1 as it was, by what a click on the pager’s line brings alone',
    4000,
    ['long=1', 'only=P1'],
    23,
    { P1: 23 },
  ],
];

for (const [plant, what, from, how, flagged, kinds] of FAULTS)
  test(`a planted fault is found: ${what} (${flagged} of 60 walks from seed ${from})`, () => {
    const found = planted(plant, from, how);
    assert.deepEqual(
      { flagged: found.flagged, kinds: found.kinds },
      { flagged, kinds }
    );
  });
