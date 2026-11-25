// tools/test.sh node test/a24-walk.test.mjs
// Pass 24's agent lens walked the pane's part as one of Herdr's agents with two random
// walks, each with an oracle that knows only what the person did; they run here from
// now on (the third, of a split key's pane, needs another stand-in app:
// test/a24-newwalk.test.mjs). A CHANGE TO mod/agent*.js OR mod/standin.js RUNS THIS.
// - stubs/a24-walk.mjs: a pane's life (tabs, splits, a second pane on a conversation,
//   closes, the mod loaded anew, the app started again, calls held, the app's list
//   late): Herdr names each pane once, says how it stands, and every pane has room;
// - stubs/a24-keywalk.mjs: the keyboard's way from a stand-in to its pane.
// Every flag is a failure: a walk that fails is shrunk and written out in the message.
//
// Red on main at 8403abc, before pass 24's fixes (24A1, 24A2, 24A40, 24A43 and what the
// walks found once those were in: see the ledger, "Left by a24"):
//   the pane's life, seeds 1 to 1200            33 (the lens' run: 22 no room, 10 two
//                                                  stand-ins, 1 a stand-in's block
//                                                  with room)
//   …with the app's list 1,100 ms late, 1 to 500  18; 5,000 ms late: 30
//   …two panes of one conversation, 1 to 600    12 (10 no room, 2 told another state)
//   the keyboard's way, seeds 1001 to 1400      19 of 400 (the lens' run)
//
// The planted faults (each engine's PLANTS) are the tests of the oracles themselves:
// each is walked over seeds on which the oracle must flag it. The lens planted two in
// agent.js and one lived, `letGo` keeping what was told (`told`): its walk drew a
// second pane on a conversation once in fifty acts. The walks of two panes of one
// conversation (`pair`, the "twins" table) kill it on the code it was planted in (at
// 8403abc: seed 29 of them, shrunk to newTab, pair, wait, press, status, close: "pane
// 2 is blocked and Herdr was told idle"). Since then what is told belongs to one
// terminal (agent.js `toldTo`) and `letGo`'s forgetting decides nothing any more: the
// plant cannot die, and is not walked here. What took its place is walked: `alone`.
//
// Pass 26 (the ledger, "Left by a26"): both walks have tables of their own on top of
// these ("p26", "twins26"; the key walk's `away`), so that every seed named before
// walks what it walked: the conversation goes to a terminal and comes back (25A6: one
// agent for a conversation at every rest), the app's list misses a terminal for a
// look, the logs are read in the other order, one conversation's panes are left
// alone, a closing pane's last asks do not land (26A2: `strand`). Six plants, each a
// guard of agent.js made a no-op, are walked on the seeds that find them: `left` (the
// lens' plant, which lived every walk of pass 25's tables), `crowded`, `misplaced`,
// `stays`, `blink`, `unswept`.
//
// Pass 26, second wave (the ledger, "Left by a26b": 26A7, the fourth fresh seed in
// three passes that found a pane or a block left in the wrong place for good). The
// layout's clauses are asked by ONE function, standin.js `breaches` (the rule that
// agent.js has in words, above `astray`), and the walk holds three things more:
// - "place": the block stands at its end of the tab (the rule's second clause);
// - a pane has room whoever's it is: the terminals he has, in a tab where a copy
//   runs, are asked after too (26A8: the terminal his conversation went to);
// - "write": every write of the layout by the mod itself goes through the rule as
//   it is made: one after which a pane has no room, or a stand-in's block has some,
//   where it was not so before, and still is three looks later;
// - one rest more in the middle of a walk (`rest`: after an act drawn by the seed),
//   judged as the last: what some acts leave wrong, the acts after them may hide.
// And a table of its own, "burst": acts on the layout a moment apart, with moments
// in which no copy looks (`beat`: the pane's clock comes once a second, and the
// other tables' waits tick every copy at each step). Two plants more: `first` (the
// first order of its tab a copy sees is not looked into: 26A7's fault; the burst
// table finds it on 15 seeds of a thousand, the twins' on 27, the lens' own on 16)
// and `twice` (a trade asked twice for one document: on about 40 burst seeds of a
// thousand; on seeds 111 and 183 the "write" clause alone flags it, the walk's end
// is clean).
//
// More walks than the suite's: A24_SEEDS=3000 tools/test.sh node test/a24-walk.test.mjs
// (fresh seeds from A24_FROM on; without it the fresh seeds are drawn from the clock,
// and a failure names its seed).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as keys from './stubs/a24-keywalk.mjs';
import { kindOf, once, plan, shrunk } from './stubs/a24-walk.mjs';

// The seeds the lens' walks failed on (/tmp/p24-agent/walk/head-{a,b,c}.out), by what
// they showed then, and what the fixer's own walks found after the first fixes.
const NAMED = {
  // 24A1: a native pane left in a stand-in's place with no room.
  room: [
    8, 59, 91, 114, 227, 381, 458, 551, 628, 717, 797, 836, 847, 857, 869, 876,
    923, 1060, 1151, 1175, 1191, 1196, 1373, 1455, 1545, 1621, 1644, 1648, 1757,
    1807, 1831, 1895, 1898, 1923,
  ],
  // 24A2: a pane that does not run with two or three stand-ins.
  twice: [
    145, 146, 225, 236, 285, 353, 405, 652, 846, 991, 1376, 1854, 2104, 2276,
    2333,
  ],
  // A stand-in's block left in a closed pane's place (standin.js `atItsEnd`).
  stranded: [1095],
  // The walk's own fault, pass 25: a jump to an agent noted its tab as shown and began
  // no pane of it ("every pane closed and a stand-in lives").
  jumped: [5063, 5128],
  // …of 22 acts: no room, two stand-ins; 100228 (a write for the pane's room met
  // another writer's change as the order changed: found after 24A1's first fix);
  // 100620 (a copy went by the name of a pane that had closed: agentkeys.js
  // `standsFor`).
  long: [
    100036, 100050, 100118, 100178, 100213, 100228, 100247, 100266, 100315,
    100349, 100354, 100362, 100406, 100450, 100453, 100487, 100526, 100683,
    100737, 100620,
  ],
  // …with the app's list late for every terminal started (24A2, at 1,100 and 5,000 ms).
  late1100: [131, 146, 214, 225, 236, 242, 283, 285, 353, 398, 408, 454],
  late5000: [
    50, 56, 61, 131, 145, 146, 214, 225, 236, 242, 283, 285, 299, 305, 315, 335,
    353, 360, 387, 398, 405, 408, 449, 454,
  ],
  // …two panes of one conversation, 16 acts: a stand-in told to one that ended (290,
  // 482: agent.js `sweep`), no room (the rest), and the lens' plant's own seed (29).
  // 26900230 (pass 26, a fresh seed's: three panes of the conversation, and a copy
  // that shared a pane for good while another pane was left to nobody: agent.js
  // `crowded`). 26900754 (a fresh seed's again: a stand-in's block left in a pane's
  // place by a swap, a close and the mod loaded anew within a moment: agent.js
  // `attach`). 67103061 (26A7, the suite's own fresh seed in a whole run: a swap and
  // a close between a copy's look for its stand-in and the first order of its tab
  // that it saw: agent.js `astray`, every order is looked into by the document).
  // 82100139 (26A9, a fresh seed's once every order was looked into: calls held, a
  // swap, the mod loaded anew, the calls let go: two copies that had closed with
  // their looks out each asked for the same trade: agent.js `settle`, a copy that
  // is gone does nothing with its answer; the clause "write" found it, the walk's
  // end was clean).
  twins: [
    29, 290, 482, 72, 92, 188, 204, 252, 403, 516, 541, 544, 571, 26900230,
    26900754, 67103061, 82100139,
  ],
  // 26A8, the table "p26" (the layout's rule asked of the terminals he has too): the
  // terminal his conversation went to, traded with the stand-in's block in the
  // second in which the stand-in was retired, left with no room (agent.js `settle`,
  // standin.js `stranded`).
  his: [81100149],
  // 26A10, the table "twins26": he went to the agent of a pane as its conversation's
  // terminal came up, while the two copies of the conversation were trading panes:
  // the keyboard sat in a stand-in that no copy held, for nearly four seconds
  // (agent.js `keepAway`: only the copy that holds a stand-in waits for it).
  front: [82500327],
};
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const MORE = Number(process.env.A24_SEEDS) || 0;
const FROM = Number(process.env.A24_FROM) ||
  1000000 + (Math.floor(performance.timeOrigin) % 100000000);

// The suite gives a test 30 s; these have a limit of their own, and stop drawing
// seeds well before it (the first `must` of them are walked whatever the time).
const LIMIT = 170000;

// `how`: { acts, mode, lag, plant, rest }; the calls of a closed pane never answer on
// even seeds, as in the lens' runs. `rest`: one rest more, after an act the seed draws.
const howOf = (seed, how) => ({
  drop: seed % 2 === 0,
  lag: how.lag ?? null,
  plant: how.plant ?? null,
  late: how.late ?? 0,
  restAt: how.rest ? 1 + (seed % (how.acts ?? 14)) : null,
});
async function walked(
  t,
  seeds,
  how = {},
  budget = 100000,
  must = seeds.length
) {
  const until = performance.now() + budget;
  const bad = [];
  let ran = 0;
  for (const seed of seeds) {
    if (ran >= must && performance.now() > until) break;
    const fails = await once(
      plan(seed, how.acts ?? 14, how.mode),
      howOf(seed, how)
    );
    ran += 1;
    if (fails.length) bad.push({ seed, fails });
  }
  if (ran < seeds.length)
    t.diagnostic(`${ran} of ${seeds.length} walks in ${budget / 1000} s`);
  const told = [];
  for (const { seed, fails } of bad.slice(0, 2)) {
    const less = await shrunk(
      plan(seed, how.acts ?? 14, how.mode),
      howOf(seed, how),
      kindOf(fails[0]),
      performance.now() + 8000
    );
    told.push(
      `seed ${seed} (${JSON.stringify(how)}): ${fails.join(' ;; ')}\n  ${JSON.stringify(less)}`
    );
  }
  assert.equal(
    bad.length,
    0,
    `${bad.length} of ${ran} walks have a flag (seeds ${bad.map(b => b.seed).join(' ')}):\n${told.join('\n')}`
  );
  return ran;
}

test(
  "a pane's life: the seeds the lens named (no room, two stand-ins, a block stranded), 14 and 22 acts",
  { timeout: LIMIT },
  async t => {
    await walked(t, [
      ...NAMED.room,
      ...NAMED.twice,
      ...NAMED.stranded,
      ...NAMED.jumped,
    ]);
    await walked(t, NAMED.long, { acts: 22 });
  }
);

test(
  "a pane's life: the app's list 1,100 and 5,000 ms late for every terminal started, the seeds that failed so",
  { timeout: LIMIT },
  async t => {
    await walked(t, NAMED.late1100, { lag: 1100 });
    await walked(t, NAMED.late5000, { lag: 5000 });
  }
);

test(
  "a pane's life: two panes of one conversation, the seeds that failed",
  { timeout: LIMIT },
  async t => {
    await walked(t, NAMED.twins, { acts: 16, mode: 'twins' });
  }
);

test(
  "a pane's life: 300 walks more, as the lens drew them, at the list's own lag and at 0, 800, 1,100 and 5,000 ms",
  { timeout: LIMIT },
  async t => {
    await walked(t, range(1, 100), {}, 8000, 30);
    for (const lag of [0, 800, 1100, 5000])
      await walked(t, range(2401 + lag, 50), { lag }, 4000, 10);
  }
);

test(
  "a pane's life: the oracle flags the planted faults (none ends where the app lists two stand-ins; the oldest is not told anew once it is alone)",
  { timeout: LIMIT },
  async () => {
    for (const [plant, seeds, how, kind] of [
      ['extras', [85, 134, 171, 225], {}, 'agents'],
      ['alone', [290, 482], { acts: 16, mode: 'twins' }, 'state'],
    ])
      for (const seed of seeds) {
        const fails = await once(
          plan(seed, how.acts ?? 14, how.mode),
          howOf(seed, { ...how, plant })
        );
        assert.ok(
          fails.some(f => kindOf(f) === kind),
          `${plant}, seed ${seed}: ${fails.join(' ;; ') || 'no flag'}`
        );
        // …and nothing without the plant (the walk is clean: the flag is the plant's).
        const clean = await once(
          plan(seed, how.acts ?? 14, how.mode),
          howOf(seed, how)
        );
        assert.deepEqual(clean, [], `seed ${seed} without the plant`);
      }
  }
);

// 25A7: what a copy writes and trades goes by a document it read, and a read may be
// late: it answers with the document as it was. A write by it is one on an older
// version (the core refuses it), a trade by it is held back where another copy
// traded for that document: at rest all is as with reads on time. (Not walked so: two
// panes of one conversation. There a copy learns which pane is its own by two reads,
// and with reads 1,500 ms late a jump to its agent leaves the keyboard in the
// stand-in for more than the three seconds the walk gives it: twins seed 193.)
test(
  "a pane's life: every read of a machine's document 400, 1,500 and 5,000 ms late on its way back; and a planted fault is flagged with late reads too",
  { timeout: LIMIT },
  async t => {
    for (const late of [400, 1500, 5000])
      await walked(t, range(1, 40), { late }, 2500, 6);
    for (const seed of [85, 134]) {
      const fails = await once(
        plan(seed, 14),
        howOf(seed, { plant: 'extras', late: 1500 })
      );
      assert.ok(
        fails.some(f => kindOf(f) === 'agents'),
        `extras, seed ${seed}, late reads: ${fails.join(' ;; ') || 'no flag'}`
      );
    }
  }
);

// -- the keyboard's way -------------------------------------------------------------------

async function keyed(t, seeds, budget = 60000, must = seeds.length, how = {}) {
  const until = performance.now() + budget;
  const bad = [];
  let ran = 0;
  for (const seed of seeds) {
    if (ran >= must && performance.now() > until) break;
    const got = await keys.once(seed, null, null, how);
    if (got.skip) continue;
    ran += 1;
    if (got.fails.length) bad.push({ seed, ...got });
  }
  if (ran < seeds.length)
    t.diagnostic(`${ran} of ${seeds.length} key walks in ${budget / 1000} s`);
  const told = [];
  for (const { seed, fails, acts } of bad.slice(0, 2)) {
    const less = await keys.shrunk(
      seed,
      acts,
      null,
      performance.now() + 5000,
      how
    );
    told.push(`seed ${seed}: ${fails.join(' ;; ')}\n  ${JSON.stringify(less)}`);
  }
  assert.equal(
    bad.length,
    0,
    `${bad.length} of ${ran} key walks have a flag (seeds ${bad.map(b => b.seed).join(' ')}):\n${told.join('\n')}`
  );
  return ran;
}

test(
  "the keyboard's way: the seeds the lens named (24A40: 1062; 24A43: 1026, 1075, 1210) and its two runs",
  { timeout: LIMIT },
  async t => {
    // (10719647, a fresh seed's: he pressed in the pane and went to the agent again
    // before any frame saw the first command land.)
    // (25400870, a fresh seed's, the walk's own fault: he pressed his next key before
    // the app had carried out what the key before it asked.)
    await keyed(t, [1026, 1062, 1075, 1210, 10719647, 25400870]);
    await keyed(t, [...range(1, 150), ...range(1001, 400)], 15000, 150);
  }
);

test(
  "the keyboard's way: the oracle flags the planted faults (a press not looked at, asked again at every frame, nothing taken when the app names the pane)",
  { timeout: LIMIT },
  async () => {
    for (const [plant, seeds, words] of [
      ['press', [36, 150, 207], /took the keyboard … time\(s\) after he went/],
      ['again', [4, 13, 23], /^asked again while on its way/],
      ['again', [1, 6], /^more than five pane\.focus/],
      ['late', [1, 5, 6], /never took the keyboard into its box/],
    ])
      for (const seed of seeds) {
        const got = await keys.once(seed, null, plant);
        assert.ok(
          got.fails.some(f => words.test(keys.kindOf(f))),
          `${plant}, seed ${seed}: ${got.fails.join(' ;; ') || 'no flag'}`
        );
        assert.deepEqual((await keys.once(seed)).fails, [], `seed ${seed}`);
      }
  }
);

// -- pass 26's tables ---------------------------------------------------------------------

const P26 = { acts: 16, mode: 'p26' };
const TWINS26 = { acts: 18, mode: 'twins26' };
// What the walks of these tables failed on while 25A6 was built, shrunk (each was red
// then; the tables have other acts since, so the lists stand here, not their seeds).
const BUILT = [
  // A copy that begins while the app's list misses the terminal at one look: no
  // stand-in is started beside the terminal's agent (agent.js `attach`, `goingAt`).
  [
    ['newTab', 0],
    ['newTab', 2136013284],
    ['toTerminal', 844447292],
    ['wait', 910749298],
    ['restart', 1943378264],
    ['blink', 1100811467],
  ],
  // A copy that begins while its conversation is away, its pane in a stand-in's
  // place: the pane gets its room (agent.js `place`).
  [
    ['newTab', 0],
    ['wait', 1063184699],
    ['swap', 525425039],
    ['reload', 571515569],
    ['toTerminal', 1643873429],
  ],
  [
    ['newTab', 0],
    ['pair', 792336036],
    ['pair', 1421252599],
    ['wait', 1027420561],
    ['toTerminal', 68752738],
    ['press', 1777849642],
    ['wait', 2038254137],
    ['swap', 183566641],
    ['reloadLate', 1843754704],
  ],
  // A jump to the agent of the pane that is left, a moment after the other pane of
  // its conversation closed: its copy lets go of the closed pane at its next look,
  // not at its next sweep (agent.js `missing`).
  [
    ['newTab', 0],
    ['pair', 199120407],
    ['closeLost', 1773909385],
    ['pair', 1521890273],
    ['strand', 1802711311],
    ['jump', 1591966515],
  ],
];

test(
  "pass 26's tables: the conversation goes to a terminal and comes back, the list misses a terminal, the logs are read in the other order, a closing pane's asks do not land: what failed while it was built, and the first seeds of each table",
  { timeout: LIMIT },
  async t => {
    for (const list of BUILT)
      assert.deepEqual(
        await once(list, { drop: true, lag: null }),
        [],
        JSON.stringify(list.map(a => a[0]))
      );
    await walked(t, range(1, 120), P26, 5000, 25);
    await walked(t, range(1, 120), TWINS26, 5000, 25);
    await keyed(t, range(1, 400), 3000, 60, { away: true });
  }
);

test(
  "pass 26's plants, each a guard of agent.js made a no-op: a pane that is gone is left alone, a shared pane is never looked for again, a pane taken is never found another's, the stand-in is never retired, a list that misses the terminal is its end, an away copy sweeps nothing",
  { timeout: LIMIT },
  async () => {
    for (const [plant, seeds, how, kind] of [
      ['left', [11, 31, 85, 149], TWINS26, 'left'],
      ['crowded', [26900230], { acts: 16, mode: 'twins' }, 'state'],
      ['misplaced', [115, 182], { acts: 16, mode: 'twins' }, 'jump'],
      ['stays', [3, 8, 9], TWINS26, 'away'],
      ['blink', [152, 290], P26, 'away'],
      ['unswept', [186, 396], P26, 'left'],
    ])
      for (const seed of seeds) {
        const fails = await once(
          plan(seed, how.acts, how.mode),
          howOf(seed, { ...how, plant })
        );
        assert.ok(
          fails.some(f => kindOf(f) === kind),
          `${plant}, seed ${seed}: ${fails.join(' ;; ') || 'no flag'}`
        );
        const clean = await once(
          plan(seed, how.acts, how.mode),
          howOf(seed, how)
        );
        assert.deepEqual(clean, [], `seed ${seed} without the plant`);
      }
    for (const seed of [2, 3, 4]) {
      const got = await keys.once(seed, null, 'stays', { away: true });
      assert.ok(
        got.fails.some(f => f.startsWith('one agent:')),
        `stays, key seed ${seed}: ${got.fails.join(' ;; ') || 'no flag'}`
      );
      assert.deepEqual(
        (await keys.once(seed, null, null, { away: true })).fails,
        [],
        `key seed ${seed}`
      );
    }
  }
);

// -- the layout's rule: the table "burst", one rest more, two plants ------------------------

const BURST = { acts: 8, mode: 'burst' };
// 26A7's walk with one act more, a pane opened beside: the copy looks into the order
// that makes, and puts the block right. With the plant `first` the walk's end is
// clean, and the rest after the close (act 7) is not.
const HIDDEN = [
  ['newTab', 0],
  ['pair', 1146492645],
  ['wait', 133102393],
  ['wait', 1390384580],
  ['press', 1174036316],
  ['press', 521264958],
  ['swap', 467527553],
  ['close', 559946345],
  ['split', 12345],
];

test(
  'the layout’s rule: the first seeds of the table "burst" (acts on the layout a moment apart, moments in which no copy looks), and of every table with one rest more in the middle of the walk',
  { timeout: LIMIT },
  async t => {
    await walked(t, NAMED.his, P26);
    await walked(t, NAMED.front, TWINS26);
    await walked(t, range(1, 400), BURST, 6000, 40);
    await walked(t, range(1, 200), { ...BURST, acts: 14 }, 3000, 10);
    for (const how of [
      { acts: 14 },
      { acts: 16, mode: 'twins' },
      P26,
      TWINS26,
      BURST,
    ])
      await walked(t, range(401, 100), { ...how, rest: true }, 2500, 6);
  }
);

test(
  'the layout’s rule, its plants: the first order a copy sees is not looked into (26A7’s fault: flagged at the walk’s end, and at a rest in its middle where the acts after it hide it); a trade asked twice for one document (flagged as the write is made, also where the walk’s end is clean)',
  { timeout: LIMIT },
  async () => {
    for (const [plant, seeds, how, kind] of [
      // (Not twins seed 72, which flagged it too: the pane it left without room gets
      // its room from another copy of the tab since 26A8.)
      ['first', [92, 111, 153], { acts: 16, mode: 'twins' }, 'layout'],
      ['first', [19, 169, 178], BURST, 'layout'],
      ['twice', [9, 30, 45], { acts: 16, mode: 'twins' }, 'write'],
      ['twice', [111, 136, 157], BURST, 'write'],
    ])
      for (const seed of seeds) {
        const fails = await once(
          plan(seed, how.acts, how.mode),
          howOf(seed, { ...how, plant })
        );
        assert.ok(
          fails.some(f => kindOf(f) === kind),
          `${plant}, seed ${seed}: ${fails.join(' ;; ') || 'no flag'}`
        );
        const clean = await once(
          plan(seed, how.acts, how.mode),
          howOf(seed, how)
        );
        assert.deepEqual(clean, [], `seed ${seed} without the plant`);
      }
    // What the clause "write" alone finds: the walk's end is clean.
    for (const seed of [111, 183]) {
      const fails = await once(
        plan(seed, BURST.acts, BURST.mode),
        howOf(seed, { ...BURST, plant: 'twice' })
      );
      assert.deepEqual([...new Set(fails.map(kindOf))], ['write'], `seed ${seed}`);
    }
    // What the rest in the middle alone finds.
    const how = { drop: false, lag: null, plant: 'first' };
    assert.deepEqual(await once(HIDDEN, how), [], 'hidden at the walk’s end');
    const rested = await once(HIDDEN, { ...how, restAt: 7 });
    assert.ok(
      rested.some(f => kindOf(f) === 'layout' && f.includes('act 7, close')),
      rested.join(' ;; ') || 'no flag'
    );
    assert.deepEqual(
      await once(HIDDEN, { drop: false, lag: null, restAt: 7 }),
      [],
      'without the plant'
    );
  }
);

// -- fresh seeds ----------------------------------------------------------------------------

(process.env.MC_FRESH_S ? test : test.skip)(
  `fresh seeds for some seconds, from ${FROM}: a pane's life (as the lens drew them, late lists, two panes of one conversation) and the keyboard's way`,
  { timeout: LIMIT },
  async t => {
    let ran = 0;
    ran += await walked(t, range(FROM, 400), {}, 3500, 5);
    ran += await walked(
      t,
      range(FROM + 1000, 400),
      { acts: 16, mode: 'twins' },
      3500,
      5
    );
    for (const lag of [800, 5000])
      ran += await walked(t, range(FROM + 2000 + lag, 200), { lag }, 1500, 3);
    ran += await keyed(t, range(FROM, 400), 3000, 10);
    ran += await walked(t, range(FROM + 5000, 400), P26, 2000, 5);
    ran += await walked(t, range(FROM + 6000, 400), TWINS26, 2000, 5);
    ran += await keyed(t, range(FROM + 7000, 400), 1500, 10, { away: true });
    ran += await walked(t, range(FROM + 8000, 400), BURST, 3000, 10);
    ran += await walked(
      t,
      range(FROM + 9000, 400),
      { acts: 16, mode: 'twins', rest: true },
      1500,
      3
    );
    ran += await walked(
      t,
      range(FROM + 10000, 400),
      { ...BURST, rest: true },
      1500,
      3
    );
    t.diagnostic(`${ran} fresh walks from ${FROM}`);
  }
);

if (MORE)
  test(
    `${MORE} fresh walks of each kind from ${FROM}`,
    { timeout: 1600000 },
    async t => {
      await walked(t, range(FROM, MORE), {}, 250000, 0);
      await walked(
        t,
        range(FROM, MORE),
        { acts: 16, mode: 'twins' },
        250000,
        0
      );
      await walked(t, range(FROM, MORE), { lag: 1100 }, 150000, 0);
      await keyed(t, range(FROM, MORE), 150000, 0);
      await walked(t, range(FROM, MORE), P26, 150000, 0);
      await walked(t, range(FROM, MORE), TWINS26, 150000, 0);
      await keyed(t, range(FROM, MORE), 100000, 0, { away: true });
      await walked(t, range(FROM, MORE), BURST, 150000, 0);
      await walked(t, range(FROM, MORE), { ...BURST, rest: true }, 100000, 0);
    }
  );
