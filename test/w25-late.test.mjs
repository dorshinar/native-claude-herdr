// tools/test.sh node test/w25-late.test.mjs
// What term25b2 left: the pane waited five seconds for the app to list the terminal it
// had asked for, and then acted as if none had come.
//   - seed 2135 of the terminal's walk: the terminal is listed 6.5 s after the ask; his
//     line had come back with "no terminal … appeared in the app's list within 5
//     seconds", he pressed Enter on it, and a second terminal opened beside the first:
//     two Claude Codes on one conversation.
//   - seed 2269: the pane's start here was refused by the daemon (a Claude Code the
//     list did not show had the conversation: bridge.py `holder_of`), the terminal was
//     listed late and ended before a look of the pane's clock found it, and the pane
//     said "in a terminal" for good.
//   - "The pane takes the conversation back." stood over a conversation the daemon had
//     just refused to start here.
// Now (mod/builtins.js LISTED_MS, HandOver `wasOpened`, `unseen`, `kept`, `back`,
// `late`; mod/commands.js `openInTerminal`):
//   - the wait is twenty seconds where a line of his waits to be typed: nothing is
//     lost by it but time where the app made no terminal (what that costs is pinned
//     below). It stays five where waiting loses something: plain /terminal (nobody
//     looks at the list but the clock, once a second: a terminal that opens and
//     ends within the second is not seen, and the pane would say "in a terminal"
//     for twenty seconds over one that flashed and went), and the terminal's PANE,
//     without which the line is typed all the same;
//   - the sentence says "tries to take";
//   - after a terminal that never was in the list, nothing else opens for the
//     conversation until it is here again;
//   - a start the daemon refused is asked again, every ten seconds, six times in all;
//   - a terminal that appears after the pane said none did is said: the conversation
//     is there (the start was refused), or, where the pane has the conversation again
//     (the terminal's program started after the pane's start here: nothing can see
//     that coming), two Claude Codes have it and the pane says which to quit;
//   - a stop that is answered with Claude Code still running here (the daemon goes on
//     ending it, and its log says "terminal"): the pane takes the conversation back
//     ten seconds later, where it said "in a terminal" for good with none opened.
// THE STAND-IN IS A CLAIM ABOUT THE APP: nothing in ref/ or the ledger's live facts
// says how long the app takes to list a terminal, that its program can start seconds
// after the ask, or that this build's daemon answers a stop with `gone: false`.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planOf, walk, world } from './stubs/term25.mjs';

const { builtinsOf } = await import('../mod/builtins.js');

const NONE =
  "no terminal with this conversation appeared in the app's list within 20 seconds. The pane tries to take the conversation back.";
const AFTER_ALL =
  "A terminal with this conversation appeared in the app's list after all: the conversation is there.";
const UNSEEN =
  "Not opened in a terminal: the one asked for before is not in the app's list, and the pane has not got the conversation back.";
const BOTH =
  "A terminal with this conversation appeared in the app's list after the pane took the conversation back. Quit Claude Code there: this pane has the conversation again.";
const ALREADY =
  'Not opened in a terminal: this conversation is in one already, and Claude Code still runs there. Go on there, or quit Claude Code there first.';
const STILL = 'Not opened in a terminal: Claude Code is still running here.';
const AGAIN =
  'this conversation just went to a terminal: send that again to bring it back (quit Claude Code there first)';

async function made(t, how) {
  const w = await world(t, how);
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  return w;
}
const away = w => w.m.v.session.handedOff;
const names = w => w.flags.map(f => f.name);

// -- the two seeds -------------------------------------------------------------------------

// A seed's walk with the terminals that were listed 6.5 s after the ask listed `listMs`
// after it, and every stop answered when Claude Code is gone (as term25b2 walked it).
const walked = (seed, listMs) => {
  const plan = planOf(seed);
  const terms = plan.world.terms.map(term =>
    [6500, 26500].includes(term.listMs) ? { ...term, listMs } : term
  );
  return walk({ ...plan, world: { ...plan.world, refused: null, terms } });
};

for (const [seed, flag] of [
  [2135, 'two'],
  [2269, 'back'],
])
  test(`seed ${seed} of the terminal's walk, as term25b2 left it ("${flag}": a terminal listed 6.5 s after the ask): a person has nothing to say`, async () => {
    assert.deepEqual(await walked(seed, 6500), []);
  });

// (These hold little: the two walks' acts are timed around five seconds, and neither
// fault planted again is found by them at any of these times. The scenarios below
// are what holds the pane where a terminal is later than the wait.)
test('…nor where that terminal is listed as much later than the pane waits now (21.5 s), or much later (26.5 s, 45 s)', async () => {
  for (const seed of [2135, 2269])
    for (const listMs of [21500, 26500, 45000])
      assert.deepEqual(
        await walked(seed, listMs),
        [],
        `seed ${seed}, ${listMs} ms`
      );
});

// -- a terminal the app lists later than the pane waits ---------------------------------------

test('"/terminal /doctor", the terminal listed 24 s after the ask: the line comes back at 20 s, the start here is refused, Enter again opens no second terminal, and the pane says when the terminal appears', async t => {
  const w = await made(t, { plan: () => ({ listMs: 24000, promptMs: 1000 }) });
  await w.line('/terminal /doctor', '/doctor');
  await w.seconds(19.5);
  assert.equal(w.said(), null, 'nothing is concluded before the wait is over');
  assert.equal(w.box(), '');
  await w.seconds(0.7);
  assert.equal(
    w.said(),
    `Not typed in the terminal: ${NONE} Your line: /doctor`
  );
  assert.equal(w.box(), '/terminal /doctor');
  await w.seconds(2);
  // (The terminal's Claude Code is a process: the daemon refuses.)
  assert.equal(w.refused, 1);
  assert.equal(w.starts, 0);
  assert.equal(away(w), true);
  // He presses Enter on the line that came back.
  w.entering(w.box(), '/doctor');
  await w.enter();
  assert.equal(w.terms.length, 1, 'no second terminal');
  assert.equal(w.said(), `${UNSEEN} Press Enter again in a moment.`);
  assert.equal(w.box(), '/terminal /doctor');
  // The terminal appears.
  await w.seconds(2);
  assert.equal(w.lives().length, 1);
  assert.equal(w.said(), `${AFTER_ALL} Your line was not typed there.`);
  w.entering(w.box(), '/doctor');
  await w.enter();
  assert.equal(w.said(), ALREADY);
  assert.equal(w.terms.length, 1);
  assert.deepEqual(
    w.typed.map(k => k.text),
    [],
    'nothing is typed into a terminal the pane gave up on'
  );
  // …and when its Claude Code ends, the pane takes the conversation back as ever.
  w.end();
  await w.seconds(3);
  assert.equal(w.starts, 1);
  assert.equal(away(w), false);
  assert.deepEqual(w.flags, []);
});

test('plain /terminal (its wait is the five seconds it was), the terminal listed 9 s after the ask: the same, with no line to speak of', async t => {
  const w = await made(t, { plan: () => ({ listMs: 9000 }) });
  await w.line('/terminal');
  await w.seconds(4.5);
  assert.equal(w.said(), null);
  await w.seconds(1.5);
  assert.equal(
    w.said(),
    `N${NONE.slice(1).replace('20 seconds', '5 seconds')}`,
    'it began "The terminal did not open, or closed again at once:"'
  );
  await w.seconds(1.5);
  assert.equal(w.refused, 1);
  await w.line('/terminal');
  assert.equal(w.terms.length, 1);
  assert.equal(w.said(), `${UNSEEN} Run /terminal again in a moment.`);
  await w.seconds(2);
  assert.equal(w.said(), AFTER_ALL);
  assert.equal(w.starts, 0);
  assert.equal(away(w), true);
  assert.deepEqual(w.flags, []);
});

test('the terminal is never listed and its Claude Code ends after the start here was refused (seed 2269): the pane asks again ten seconds later, and the conversation is here', async t => {
  const w = await made(t, { plan: () => ({ listMs: 26500, livesMs: 23000 }) });
  await w.line('/terminal /doctor', '/doctor');
  await w.seconds(28);
  assert.equal(w.refused, 1);
  assert.equal(w.starts, 0);
  assert.equal(away(w), true);
  await w.seconds(6);
  assert.equal(w.starts, 1);
  assert.equal(w.here, true);
  assert.equal(away(w), false);
  assert.equal(w.terms.length, 1);
  assert.deepEqual(await w.ends(), []);
});

// The two faults again, each planted in its scenario: the world's person finds it.
// (The walk does not within the suite's seeds: 0 of 300 for either. A terminal later
// than twenty seconds is one in eighteen, and his Enter has to fall behind the wait
// and before the listing.)
// (26R4: the door goes by the fact now, with a record or none: a conversation the
// pane says is in a terminal is not handed over again. `unseen` only words the
// sentence. So the plant is a door that does not ask where the conversation is.)
test('planted: the door is open after a terminal that never was in the list: a second terminal, and the world\'s person says "two"', async t => {
  const w = await made(t, { plan: () => ({ listMs: 24000, promptMs: 1000 }) });
  await w.line('/terminal /doctor', '/doctor');
  await w.seconds(22.2);
  w.entering(w.box(), '/doctor');
  // (Until the door has asked for the stop: what follows goes by the pane's word.)
  const session = w.m.v.session;
  const stops = w.stops;
  Object.defineProperty(session, 'handedOff', {
    configurable: true,
    get: () => w.stops > stops && Boolean(session.state.run.handedOff),
  });
  await w.enter();
  delete session.handedOff;
  assert.equal(w.terms.length, 2);
  assert.deepEqual(names(w), ['two']);
});

test('planted: a start the daemon refused is asked for once: the pane stays "in a terminal", and the world\'s person says "back"', async t => {
  const w = await made(t, { plan: () => ({ listMs: 26500, livesMs: 23000 }) });
  // (26R4: how often the daemon is asked is the watch's now, builtins.js `wait`.)
  builtinsOf(w.m.v).wait = () => Infinity;
  await w.line('/terminal /doctor', '/doctor');
  await w.seconds(28);
  assert.deepEqual(
    (await w.ends()).map(f => f.name),
    ['back']
  );
});

// (26R4: six times in a minute, and then never again: one that outlived the minute
// left the pane "in a terminal" until his word. Now ever more rarely, for as long
// as the pane is looked at: after 10, 20, 40, 80 seconds.)
test('…and a Claude Code the list never shows that lives on is asked for again and again, ever more rarely, in the daemon\'s words; and his word ("Continue here") has it at once when that one quit', async t => {
  const w = await made(t, { plan: () => ({ listMs: 1e9 }) });
  await w.line('/terminal');
  await w.seconds(20);
  assert.equal(w.refused, 2);
  assert.match(
    w.said() ?? '',
    /^Could not start: this conversation is open in a terminal \(claude, pid 4001\): quit Claude Code there/
  );
  await w.seconds(60);
  assert.equal(w.refused, 4);
  await w.seconds(120);
  assert.equal(w.refused, 5, 'no oftener');
  assert.equal(w.starts, 0);
  assert.equal(away(w), true);
  // (Nothing opens beside it meanwhile.)
  await w.line('/terminal');
  assert.equal(w.terms.length, 1);
  assert.equal(w.said(), `${UNSEEN} Run /terminal again in a moment.`);
  // He quits it, and has the conversation here by the button.
  w.end();
  assert.equal(await w.continueHere(), true);
  await w.seconds(1);
  assert.equal(w.starts, 1);
  assert.equal(away(w), false);
  assert.deepEqual(w.flags, []);
});

test("the terminal's program starts 23 s after the ask, when the pane has the conversation again: two Claude Codes have it, and the pane says so for as long as that terminal is listed", async t => {
  const w = await made(t, { plan: () => ({ startMs: 23000 }) });
  await w.line('/terminal /doctor', '/doctor');
  await w.seconds(22.5);
  assert.equal(w.starts, 1, 'no Claude Code had it: the start here is taken');
  assert.equal(away(w), false);
  assert.deepEqual(w.flags, []);
  await w.seconds(1.5);
  assert.equal(w.lives().length, 1);
  assert.equal(w.said(), BOTH);
  // (What the pane cannot keep from happening: it closes no terminal.)
  assert.deepEqual(names(w), ['two']);
  await w.seconds(90);
  assert.equal(w.said(), BOTH, 'for as long as both are there');
  w.end();
  await w.seconds(2);
  assert.equal(w.said(), null);
  assert.equal(away(w), false);
});

// -- the wait, and what it costs --------------------------------------------------------------

test('the app makes no terminal: his line is back after twenty seconds, and the conversation is here two seconds later', async t => {
  const w = await made(t, { plan: () => ({ listMs: null }) });
  await w.line('/terminal /doctor', '/doctor');
  await w.seconds(10);
  assert.equal(w.said(), null);
  assert.equal(w.box(), '');
  // (What the wait costs: a message meanwhile is told to come again.)
  await w.line('hello');
  assert.equal(w.m.c.error, `Not sent: ${AGAIN}`);
  assert.equal(w.starts, 0);
  w.wipe();
  await w.seconds(10.2);
  assert.equal(
    w.said(),
    `Not typed in the terminal: ${NONE} Your line: /doctor`
  );
  assert.equal(w.box(), '/terminal /doctor');
  await w.seconds(2);
  assert.equal(w.starts, 1);
  assert.equal(away(w), false);
  // (Here again, the door is open: his Enter on the line asks for a terminal.)
  w.entering(w.box(), '/doctor');
  await w.enter();
  assert.equal(w.terms.length, 2);
  assert.deepEqual(w.flags, []);
});

test("the terminal's pane has the five seconds it had: a line is typed without the pane, not twenty seconds late", async t => {
  const w = await made(t, {
    plan: () => ({ listMs: 0, paneMs: 9000, promptMs: 1000 }),
  });
  await w.line('/ship high', '/ship high');
  await w.seconds(4.5);
  assert.deepEqual(w.typed, []);
  await w.seconds(1.5);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/ship high']
  );
});

// (A typing that is over at once ends what keeps the door shut, `underWay`, and the
// pane's watch, which the clock keeps once a second, had not looked yet. The
// typing's look tells the watch now: builtins.js `sawThere`. Seed 1122 of the walk
// showed the same of a look that plain /terminal had for a while.)
test("a line the pane cannot type is over at once (\"/ship +bot\"), and the app's list misses the terminal within the second: Enter on a command for the terminal opens no second one", async t => {
  const w = await made(t, { plan: () => ({ promptMs: 60000 }) });
  await w.line('/ship +bot', '/ship +bot');
  assert.match(w.said(), /Type it there yourself/);
  w.unzoom();
  await w.passes(200);
  w.miss(1000);
  await w.line('/theme', '/theme');
  assert.equal(w.terms.length, 1);
  assert.equal(w.said(), ALREADY);
  assert.equal(w.box(), '/theme');
  assert.deepEqual(w.flags, []);
});

test('plain /terminal and a terminal that ends at once ("No conversation found", 300 ms), which no look of the clock found: said after the five seconds it was, and the conversation is here again', async t => {
  const w = await made(t, { plan: () => ({ livesMs: 300 }) });
  await w.line('/terminal');
  await w.seconds(8);
  assert.equal(w.starts, 1);
  assert.equal(away(w), false);
  assert.equal(
    w.said(),
    `N${NONE.slice(1).replace('20 seconds', '5 seconds')}`
  );
  assert.deepEqual(w.flags, []);
});

// -- a stop answered before Claude Code is gone -----------------------------------------------

test('the stop is answered with Claude Code still running here, and it ends four seconds later with "terminal" in the log: no terminal was opened, and the pane takes the conversation back', async t => {
  const w = await made(t, { stopMs: 4000, refuses: () => true });
  await w.line('/ship high', '/ship high');
  assert.equal(w.said(), `${STILL} Press Enter again in a moment.`);
  assert.equal(w.box(), '/ship high');
  assert.equal(w.terms.length, 0);
  await w.seconds(6);
  assert.equal(w.here, false);
  assert.equal(away(w), true, 'the log says "terminal"');
  await w.seconds(7);
  assert.equal(w.starts, 1);
  assert.equal(w.here, true);
  assert.equal(away(w), false);
  assert.equal(w.terms.length, 0);
  assert.equal(w.box(), '/ship high');
  assert.deepEqual(w.flags, []);
});

test('…and where he presses Enter again in a moment, as told: one terminal, his line typed there once, nothing started here', async t => {
  const w = await made(t, {
    stopMs: 4000,
    refuses: n => n === 1,
    plan: () => ({ promptMs: 1000 }),
  });
  await w.line('/ship high', '/ship high');
  assert.equal(w.said(), `${STILL} Press Enter again in a moment.`);
  await w.seconds(1);
  w.entering(w.box(), '/ship high');
  await w.enter();
  await w.seconds(20);
  assert.equal(w.terms.length, 1);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/ship high']
  );
  assert.equal(w.starts, 0);
  assert.equal(away(w), true);
  assert.deepEqual(w.flags, []);
});
