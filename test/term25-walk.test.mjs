// tools/test.sh node test/term25-walk.test.mjs
// The walk of the hand-over: a conversation goes to a terminal and comes back, in a
// world where the app and the daemon take their time (test/stubs/term25.mjs: a terminal
// listed late or never, a stop answered slowly, a terminal that ends at any moment, a
// start beside a terminal's Claude Code refused), with what a person does meanwhile
// (Enter again, /terminal, ↑ Enter, a pasted log, words typed, "Continue here", another
// tab, a terminal block, the pane zoomed, both panes shown again).
// The oracle is a person's, by the world alone (the stub's `check`, `enter`, `ends`):
//   two        never two Claude Codes with the conversation
//   typed      his line typed once for an Enter, whole, only into a live terminal at
//              its prompt that was opened for it; submitted: no key that sends it
//   late       nothing typed with the conversation here again
//   wrong      never into a terminal listed before his Enter, or of another conversation
//   clip       his clipboard written only where a terminal is there for the line
//   elsewhere  the terminal opens beside this pane; beside: typed into, it fills the tab
//   over       nothing but his own act changes words that stand in the box
//   paste      a pasted text he pressed Enter on went out or is behind its token still
//   list       no "/" list over the pane's line about a line it put back
//   silent     an Enter on words did something, or the pane says why not
//   back       every terminal ended, the pane looked at for twenty seconds: the
//              conversation is here, and the pane does not say "terminal"
// The two walks of pass 25's lenses (/tmp/mc-p25-r `p25r-walk.mjs`, 13 acts; /tmp/mc-p25-s
// `p25s-walk.mjs`, worlds of terminals) are this one: their acts, their oracles' rules,
// and a world that can do what theirs could not.
// And the oracle is held to find what it is for: six faults a person would notice,
// planted one at a time, each found within the first seeds of this suite.
//   TERM25_FROM, TERM25_SEEDS: other seeds (default: 1, 300).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planOf, shrunk, walk } from './stubs/term25.mjs';

const { HandOver } = await import('../mod/builtins.js');

const FROM = Number(process.env.TERM25_FROM ?? 1);
const SEEDS = Number(process.env.TERM25_SEEDS ?? 300);
const PART = 50; // walks a test (a test has thirty seconds; a hundred took twenty at load 35)

// What a walk raised, to read: each flag, and the shortest walk of that plan that
// still raises the first.
async function told(seed, flags, plant = null) {
  const plan = planOf(seed);
  const short = await shrunk(plan, flags[0].name, plant);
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
  test(`walks ${first} to ${last}: a person has nothing to say`, async () => {
    for (let seed = first; seed <= last; seed += 1) {
      const flags = await walk(planOf(seed));
      if (flags.length) assert.fail(await told(seed, flags));
    }
  });
}

// -- the plants ------------------------------------------------------------------------
// Each: a fault put into the pane (`on`, which answers how to take it out again, or
// nothing where it is the walk's own pane's), the flag a person raises for it, and the
// seeds of this suite looked through for it. `tools/reviews/findings.md` ("Left by
// term25") says how many of the suite's 300 seeds find each.
const PLANTS = [
  {
    name: 'a second Enter during the hand-over is not refused (25R1)',
    flag: 'two',
    all() {
      const was = HandOver.prototype.underWay;
      HandOver.prototype.underWay = () => false;
      return () => (HandOver.prototype.underWay = was);
    },
  },
  {
    name: '`back` does not hear of a terminal its own look never found (25R2)',
    flag: 'back',
    all() {
      const was = HandOver.prototype.wasOpened;
      HandOver.prototype.wasOpened = () => false;
      return () => (HandOver.prototype.wasOpened = was);
    },
  },
  {
    name: 'the pane does not say which pane it is: the terminal opens where the keyboard is (25A1)',
    flag: 'elsewhere',
    all() {
      Object.defineProperty(HandOver.prototype, 'from', {
        configurable: true,
        get: () => null,
        set() {},
      });
      return () => delete HandOver.prototype.from;
    },
  },
  {
    name: 'the line is put back as a text, without its pastes (25H1)',
    flag: 'paste',
    each: w => {
      w.m.c.giveBack = ({ text }, cx) => w.m.c.setText(text, cx);
    },
  },
  {
    name: 'the line is put back over what he typed meanwhile',
    flag: 'over',
    each: w => {
      w.m.c.free = () => true;
    },
  },
  {
    name: 'the line put back opens the "/" list over the sentence (24H5)',
    flag: 'list',
    each: w => {
      Object.defineProperty(w.m.c.picks, 'closed', {
        configurable: true,
        get: () => null,
        set() {},
      });
    },
  },
];
const LOOKED = 40; // seeds looked through for a plant

for (const plant of PLANTS)
  test(`planted: ${plant.name}: found, as "${plant.flag}"`, async () => {
    const out = plant.all?.();
    try {
      let found = 0;
      let firstSeed = null;
      for (let seed = FROM; seed < FROM + LOOKED; seed += 1) {
        const flags = await walk(planOf(seed), plant.each ?? null);
        if (!flags.some(f => f.name === plant.flag)) continue;
        found += 1;
        firstSeed ??= seed;
      }
      assert.ok(
        found >= 1,
        `${found} of the first ${LOOKED} seeds raise "${plant.flag}" (first: ${firstSeed})`
      );
    } finally {
      out?.();
    }
  });

test('…and with nothing planted those seeds raise nothing (the plants were taken out again)', async () => {
  for (let seed = FROM; seed < FROM + 20; seed += 1)
    assert.deepEqual(await walk(planOf(seed)), [], `seed ${seed}`);
  assert.equal(Object.hasOwn(HandOver.prototype, 'from'), false);
});
