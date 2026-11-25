// tools/test.sh node test/term26b-walk.test.mjs
// The walk of the hand-over (test/term25-walk.test.mjs, test/stubs/term25.mjs), a third
// time over the suite's 300 seeds: with the reload, the second pane and the dropping
// link of pass 26's first wave as they are drawn, and in a world that is NO KINDER THAN
// THE REAL THING where pass 26's second wave found it kinder (the stub's head, "PASS
// 26, SECOND WAVE"; `planMore`):
//   the link     fails as ssh fails: at once with 255 and its own words for every call
//                alike, or after the call was done there, or by hanging for every
//                call; one stop alone is refused, dropped, or taken by a daemon whose
//                socket closes with no word (mod/send.py's own "no answer")
//   a start      of Claude Code here takes up to fifteen seconds, the daemon says
//                "starting" meanwhile, and refuses at the start's END beside a holder
//   the commands of the program are handed over as read, or answer after two seconds,
//                or hang, or fail
//   a holder     he takes the conversation in a terminal of his own, which the app
//                does not list, once nothing has had it for five seconds; he quits
//                there; half a minute passes
// and with an oracle that holds five more things (the stub's head): untrue, ghost /
// token, twice, nag, slow.
// What these 300 walks raised before the fixes of this wave, in the world as it is now
// (the ledger's "Left by term26b2" has the table): "could not be stopped here (no
// answer)" of a stop that was done (26T1: 25 walks), a reading of the commands that
// hangs holding the way back (26C1: 8), two panes that both tell the daemon to start
// (22), a refusal over a box he typed in that says nothing of his line (found here),
// and a door that went on by memory after the daemon had refused (found by fresh
// seeds, 841 the shortest).
// ONE walk of the 300 raises something still, and is PINNED, not excused: seed 178, a
// line the pane said is kept for ↑, then the mod loaded anew: ↑ is one pane's memory
// (the ledger's "Left by term26": seed 1052 of its 3,000; left).
//   TERM26B_FROM, TERM26B_SEEDS: other seeds (default: 1, 300).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planMore, shrunk, walk } from './stubs/term25.mjs';
import { PLANTS } from './stubs/term26b-plants.mjs';

const FROM = Number(process.env.TERM26B_FROM ?? 1);
const SEEDS = Number(process.env.TERM26B_SEEDS ?? 300);
const PART = 30; // walks a test (a test has thirty seconds; fifty took eight at load 10)
// The walks that raise something, and what: known, left, and held to be exactly that.
const KNOWN = new Map([[178, ['lost']]]);

async function told(seed, flags, plan) {
  const short = await shrunk(plan, flags[0].name);
  return [
    `seed ${seed}: ${flags.map(f => f.name).join(', ')}`,
    ...flags.map(f => `  ${f.name} (act ${f.step}): ${f.what}`),
    `  the walk: ${plan.acts.join(' ')}`,
    `  shortest for ${flags[0].name}: ${short.join(' ')}`,
    `  the world: ${JSON.stringify({ ...plan.world, terms: plan.world.terms.slice(0, 4), stops: plan.world.stops.slice(0, 4) })}`,
  ].join('\n');
}

for (let part = 0; part * PART < SEEDS; part += 1) {
  const first = FROM + part * PART;
  const last = Math.min(FROM + SEEDS, first + PART) - 1;
  test(`walks ${first} to ${last} in the world of the second wave: a person has nothing to say`, async () => {
    for (let seed = first; seed <= last; seed += 1) {
      const plan = planMore(seed);
      const flags = await walk(plan);
      if (KNOWN.has(seed)) {
        assert.deepEqual(
          flags.map(f => f.name),
          KNOWN.get(seed),
          `seed ${seed}, pinned: ${flags.map(f => f.what).join(' | ')}`
        );
        continue;
      }
      if (flags.length) assert.fail(await told(seed, flags, plan));
    }
  });
}

test('the pinned walk is the one that is known and left: his line was kept for ↑, and the mod was loaded anew', async () => {
  if (FROM > 178 || FROM + SEEDS <= 178) return;
  const plan = planMore(178);
  const flags = await walk(plan);
  assert.equal(flags.length, 1);
  assert.match(
    flags[0].what,
    /^his line "\/theme" was not typed in a terminal/
  );
  assert.ok(plan.acts.includes('reload'));
  // Without the reload, ↑ has it, and nobody has anything to say.
  const still = { ...plan, acts: plan.acts.filter(act => act !== 'reload') };
  assert.deepEqual(
    (await walk(still)).map(f => `${f.name}: ${f.what}`),
    []
  );
});

test('the plan draws what this file says it draws: every act of the second wave, every kind of reading, starts of every length', () => {
  const acts = new Set();
  const scans = new Set();
  const takes = new Set();
  for (let seed = 1; seed <= 300; seed += 1) {
    const plan = planMore(seed);
    for (const act of plan.acts) acts.add(act);
    scans.add(plan.world.scan);
    for (const ms of plan.world.takes) takes.add(ms);
  }
  for (const act of [
    'cutrefused',
    'cutdropped',
    'cuthung',
    'refusestop',
    'dropstop',
    'closestop',
    'takes',
    'quits',
    'sec30',
    'reload',
    'second',
    'losestop',
  ])
    assert.ok(acts.has(act), act);
  assert.deepEqual([...scans].sort(), ['answers', 'fails', 'hangs', 'read']);
  assert.deepEqual(
    [...takes].sort((a, b) => a - b),
    [0, 300, 2000, 15000]
  );
});

// -- the plants --------------------------------------------------------------------------
// Each found by the seeds named: the first three of the suite's 300 that find it (the
// ledger says how many of the 300 do: 25, 11, 8, 11, 8, 9, 38). The last is found by
// none of the 300 and by four of 1,200 fresh seeds: planted on two of those.
const FOUND_BY = [
  [5, 10, 19],
  [52, 72, 79],
  [21, 34, 64],
  [23, 30, 44],
  [22, 23, 46],
  [22, 23, 66],
  [3, 6, 7],
  [447, 1053],
];
for (const [at, plant] of PLANTS.entries())
  test(`planted: ${plant.name}: found, as "${plant.flags.join('" or "')}"`, async () => {
    const out = plant.on();
    try {
      let found = 0;
      for (const seed of FOUND_BY[at])
        if (
          (await walk(planMore(seed))).some(f => plant.flags.includes(f.name))
        )
          found += 1;
      assert.equal(
        found,
        FOUND_BY[at].length,
        `${found} of the seeds ${FOUND_BY[at]} raise "${plant.flags.join('" or "')}"`
      );
    } finally {
      out();
    }
  });

test('…and with nothing planted those seeds raise nothing (the plants were taken out again)', async () => {
  for (const seed of new Set(FOUND_BY.flat()))
    assert.deepEqual(
      (await walk(planMore(seed))).map(f => `${f.name}: ${f.what}`),
      [],
      `seed ${seed}`
    );
});
