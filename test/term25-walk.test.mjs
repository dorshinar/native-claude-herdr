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
//   over       nothing but his own act changes words that stand in the box; a message
//              of his that the daemon did not take may come back ABOVE them, and then
//              the pane says that it was not sent
//   paste      a pasted text he pressed Enter on went out or is behind its token still
//   list       no "/" list over the pane's line about a line it put back
//   silent     an Enter on words did something, or the pane says why not
//   lost       every line he entered for a terminal, by either door, came to an end he
//              can see: typed there once, or in the box again, or named in a sentence
//              of the pane's (25T4: his line was judged at the Enter alone)
//   hidden     where the pane says "Type it there yourself", it is not behind a
//              terminal that fills the tab (25T4: the zoom was judged of a typed line
//              alone); beside, also: a terminal that has his line stays shown alone
//   back       every terminal ended, the pane looked at for thirty seconds: the
//              conversation is here, and the pane does not say "terminal"
// The daemon of this world answers as bridge.py does (25T3: a message while Claude Code
// is being ended here is told to come again; a start beside a terminal's Claude Code is
// refused; that Claude Code is a process only some time after the app was asked): what
// the kinder one hid is planted below (25R4, the note that took a sentence's place).
// Since w25 it also answers a stop before Claude Code is gone, one stop in five of
// those that take time, and lists one terminal in eighteen later than the pane
// waits for one (26.5 s): 9 of the suite's 300 seeds raised "back" for it, 8 of
// them by the stop (planted below). What a terminal later than the wait hid before
// (seeds 2135, 2269) is not found by the suite's seeds when planted again (0 of
// 300): test/w25-late.test.mjs plants both in their scenarios.
// The two walks of pass 25's lenses (/tmp/mc-p25-r `p25r-walk.mjs`, 13 acts; /tmp/mc-p25-s
// `p25s-walk.mjs`, worlds of terminals) are this one: their acts, their oracles' rules,
// and a world that can do what theirs could not.
// And the oracle is held to find what it is for: thirteen faults a person would notice,
// planted one at a time, each found within the first seeds of this suite (one by the
// seed that found it in the product).
//   TERM25_FROM, TERM25_SEEDS: other seeds (default: 1, 300).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planOf, shrunk, walk } from './stubs/term25.mjs';

const { HandOver } = await import('../mod/builtins.js');
const { Composer } = await import('../mod/composer.js');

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
  {
    name: 'a start here while the terminal is coming up is not refused (25R4)',
    flag: 'two',
    all() {
      const was = HandOver.prototype.coming;
      HandOver.prototype.coming = () => false;
      return () => (HandOver.prototype.coming = was);
    },
  },
  {
    name: 'a line that did not get into a terminal is not put back, and nothing says it (25T4)',
    flag: 'lost',
    each: w => {
      w.m.c.lineBack = () => {};
    },
  },
  {
    name: '/terminal with words hands the line on without the box, as any command of the pane (25C2)',
    flag: 'lost',
    each: w => {
      const { c, v } = w.m;
      const by = c.toTerminal.bind(c);
      c.toTerminal = (line, typed, said, own, cx) => {
        if (!own) return by(line, typed, said, own, cx);
        c.clear(cx);
        return v.runLocal('terminal', line, cx, { person: true });
      };
    },
  },
  {
    // (Found by 7 of the suite's 300 seeds, the first of them 45 and 50.)
    name: 'both panes are not shown again where the line is not typed (25T4)',
    flag: 'hidden',
    seeds: Array.from({ length: 20 }, (_, i) => 41 + i),
    each: () => {
      const app = globalThis.__runs;
      const asked = new Set();
      globalThis.__runs = (name, args) => {
        if (name !== 'pane.zoom') return app(name, args);
        if (asked.has(args?.pane)) return null;
        asked.add(args?.pane);
        return app(name, args);
      };
    },
  },
  {
    name: 'the terminal is zoomed twice: his line is typed into one that is not shown alone (25T4)',
    flag: 'beside',
    each: () => {
      const app = globalThis.__runs;
      globalThis.__runs = (name, args) => {
        if (name === 'pane.zoom') app(name, args);
        return app(name, args);
      };
    },
  },
  {
    // (Seed 123 found it in the product: "/ship +bot" not typed, two messages that
    // Claude Code's end had refused back in the box in the same moment. As it
    // walked then, `asWas`: since w25 its first stop is one that is answered
    // early, and no seed of the suite's 300 finds this plant in the world as it
    // is drawn now.)
    name: "a note about the box's words takes the place of the sentence that says where his line is",
    flag: 'lost',
    seeds: [123],
    plan: seed => asWas(seed),
    all() {
      const was = Composer.prototype.sayNotes;
      Composer.prototype.sayNotes = function (notes) {
        if (notes.length === 1) this.v.errorWhile(...notes[0]);
        else if (notes.length) this.v.errorOf(notes);
      };
      return () => (Composer.prototype.sayNotes = was);
    },
  },
  {
    // (Found by 8 of the suite's 300 seeds, the first of them 50 and 78.)
    name: 'a stop that is answered before Claude Code is gone leaves nothing for the way back',
    flag: 'back',
    seeds: Array.from({ length: 40 }, (_, i) => 41 + i),
    all() {
      const was = HandOver.prototype.stillEnding;
      HandOver.prototype.stillEnding = () => {};
      return () => (HandOver.prototype.stillEnding = was);
    },
  },
];
const LOOKED = 40; // seeds looked through for a plant
// A seed's walk with every stop answered when Claude Code is gone, as before w25.
function asWas(seed) {
  const plan = planOf(seed);
  return { ...plan, world: { ...plan.world, refused: null } };
}

for (const plant of PLANTS)
  test(`planted: ${plant.name}: found, as "${plant.flag}"`, async () => {
    const out = plant.all?.();
    try {
      let found = 0;
      let firstSeed = null;
      const seeds =
        plant.seeds ?? Array.from({ length: LOOKED }, (_, i) => FROM + i);
      for (const seed of seeds) {
        const flags = await walk(
          plant.plan?.(seed) ?? planOf(seed),
          plant.each ?? null
        );
        if (!flags.some(f => f.name === plant.flag)) continue;
        found += 1;
        firstSeed ??= seed;
      }
      assert.ok(
        found >= 1,
        `${found} of the ${seeds.length} seeds looked through raise "${plant.flag}" (first: ${firstSeed})`
      );
    } finally {
      out?.();
    }
  });

test('…and with nothing planted those seeds raise nothing (the plants were taken out again)', async () => {
  for (let seed = FROM; seed < FROM + 20; seed += 1)
    assert.deepEqual(await walk(planOf(seed)), [], `seed ${seed}`);
  assert.equal(Object.hasOwn(HandOver.prototype, 'from'), false);
  assert.deepEqual(await walk(planOf(123)), [], 'seed 123');
  assert.deepEqual(await walk(asWas(123)), [], 'seed 123, as it was');
});
