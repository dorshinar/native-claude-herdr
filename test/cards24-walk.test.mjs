import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/cards24-walk.test.mjs
// The random walk over a card's answers (stubs/cards24-walk.mjs: the cards, the acts,
// the oracle and what it does not hold): pass 24's protocol lens wrote it, and it runs
// here from now on. A CHANGE TO A CARD'S ANSWER RUNS THIS. Every flag is a failure,
// written out with its seed, its acts and what was sent.
//
// More walks than the suite's: CARDS24_SEEDS=6000 tools/test.sh node test/cards24-walk.test.mjs
// (from CARDS24_FROM on, 1000 where none is given: the lens' own 6,000 are 1000 to 6999).
// The fresh seeds are other ones at every run, from the clock (the run says from where;
// CARDS24_FRESH=<seed> walks from that one again).
//
// Red on main at 92811a1, before pass 24's fixes of the cards: the 86 seeds below, of
// the lens' 6,000 (1000 to 6999): 58 a field of several choices answered with a text
// (24Q1), 16 no date and 12 no date and time (24Q2).
import { PLANTS, told, walk } from './stubs/cards24-walk.mjs';

const NAMED = {
  // 24Q1: `{type:"array", items:{enum}}` and `items:{anyOf}` drawn as a bare text field.
  several: [
    1008, 1146, 1175, 1366, 1597, 1705, 1759, 1955, 1978, 2014, 2133, 2137,
    2179, 2242, 2348, 2349, 2544, 2654, 2871, 2948, 3108, 3109, 3132, 3355,
    3478, 3553, 3608, 3733, 3789, 4015, 4077, 4129, 4200, 4226, 4344, 4554,
    4594, 4632, 4680, 4856, 4925, 4974, 5201, 5325, 5485, 5608, 5621, 5704,
    5764, 5802, 6066, 6244, 6356, 6366, 6385, 6793, 6903, 6972,
  ],
  // 24Q2: `format: "date"` and `"date-time"` not checked.
  date: [
    1229, 1288, 2262, 3406, 3908, 4190, 4452, 4616, 4715, 4716, 4836, 5381,
    6299, 6313, 6902, 6971,
  ],
  dateTime: [
    2320, 2441, 3295, 3832, 4005, 4993, 5093, 5569, 6096, 6134, 6743, 6836,
  ],
  // 24T5 (pass 24's tests lens): of the wider cards 1 to 6000, those of a file tool
  // whose path is longer than a card holds (4,096) AND whose walk asks the door for a
  // yes. A card that offers a yes there (askwords.js `choicesOf` without its first
  // line) is flagged in each, before any act, and in 99 of the 6,000; a door that
  // takes the yes (asks.js `answer` without its refusal) in each, and in no other of
  // them. Of the suite's own 600 wider seeds: 9 and 1. (Counted with each fault
  // planted in a copy of the tree: /tmp/mc-t24.)
  unshown: [
    53, 781, 873, 910, 1181, 1466, 1535, 1618, 1934, 2041, 2174, 2243, 2403,
    2514, 2637, 3086, 3197, 3434, 4995, 5494, 5695, 5893,
  ],
};
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const MORE = Number(process.env.CARDS24_SEEDS) || 0;
const FROM = Number(process.env.CARDS24_FROM) || 1000;
// (The suite gives a test 30 s: these have a limit of their own.)
const LIMIT = 120000;

async function walked(seeds, options = {}, until = Infinity) {
  const bad = [];
  let ran = 0;
  for (const seed of seeds) {
    if (performance.now() > until) break;
    const flag = await walk(seed, options);
    ran += 1;
    if (flag) bad.push(flag);
  }
  return { bad, ran };
}
const clean = ({ bad, ran }, what) =>
  assert.equal(
    bad.length,
    0,
    `${bad.length} of ${ran} ${what} have a flag (seeds ${bad.map(b => b.seed).join(' ')}):\n${bad.slice(0, 3).map(told).join('\n')}`
  );

test(
  "the walk: the 86 seeds that failed on the lens' HEAD",
  { timeout: LIMIT },
  async () => {
    clean(
      await walked([...NAMED.several, ...NAMED.date, ...NAMED.dateTime]),
      'named walks'
    );
  }
);

test(
  "the walk: seeds 1000 to 1599 of the lens' cards, 1 to 600 of the wider ones",
  { timeout: LIMIT },
  async () => {
    clean(await walked(range(1000, 600)), 'walks');
    clean(await walked(range(1, 600), { wide: true }), 'wider walks');
  }
);

test(
  'the walk: the 22 wider seeds of a file tool whose path the card does not hold whole, the door asked for a yes in each: no yes is offered, none is taken',
  { timeout: LIMIT },
  async () => {
    clean(await walked(NAMED.unshown, { wide: true }), 'named wider walks');
  }
);

// The oracle is tested by a fault planted in the answer on its way out (`PLANTS`): it
// must flag it, by its name.
test(
  'the oracle: a yes that sends rules the card has no words for, or where none was asked for, is flagged',
  { timeout: LIMIT },
  async () => {
    assert.ok(PLANTS.rules);
    const { bad } = await walked(range(1000, 400), { plant: 'rules' });
    const whys = new Set(bad.map(b => b.why));
    assert.ok(bad.length >= 10, `${bad.length} walks flagged`);
    assert.ok(
      [...whys].every(why =>
        /^an update the card has no words for$|^a standing rule that is not on the card: |^a standing rule where Claude Code asked for none$/.test(why)
      ),
      [...whys].join(' | ')
    );
    assert.ok(whys.has('an update the card has no words for'), [...whys].join(' | '));
  }
);

test(
  'the oracle: a field of several choices answered with a text is flagged',
  { timeout: LIMIT },
  async () => {
    const { bad } = await walked(range(1000, 1200), { plant: 'text' });
    assert.ok(bad.length >= 5, `${bad.length} walks flagged`);
    assert.ok(
      bad.every(b =>
        /an array field answered with string|he chose \[/.test(b.why)
      ),
      [...new Set(bad.map(b => b.why))].join(' | ')
    );
  }
);

(process.env.MC_FRESH_S ? test : test.skip)(
  "the walk: fresh seeds for 15 seconds, the lens' cards and the wider ones in turn",
  { timeout: LIMIT },
  async t => {
    const from =
      Number(process.env.CARDS24_FRESH) ||
      10000 + (Math.floor(performance.timeOrigin) % 2000000000);
    const until = performance.now() + 15000;
    const bad = [];
    let ran = 0;
    for (let seed = from; performance.now() < until; seed += 1) {
      const flag = await walk(seed, { wide: seed % 2 === 1 });
      ran += 1;
      if (flag) bad.push(flag);
    }
    t.diagnostic(
      `${ran} fresh walks from seed ${from} (odd seeds: the wider cards)`
    );
    clean(
      { bad, ran },
      `fresh walks from ${from} (CARDS24_FRESH=${from} walks them again; odd seeds are the wider cards)`
    );
  }
);

if (MORE)
  test(
    `the walk: ${MORE} walks from ${FROM}, and as many of the wider cards`,
    { timeout: 900000 },
    async () => {
      clean(await walked(range(FROM, MORE)), 'walks');
      clean(await walked(range(FROM, MORE), { wide: true }), 'wider walks');
    }
  );
