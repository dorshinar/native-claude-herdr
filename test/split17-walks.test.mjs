// tools/test.sh node test/split17-walks.test.mjs
// The walks of split17-births.test.mjs (see there for what must hold): the app's delays
// and what goes wrong drawn at random, by a seed, in the app of test/stubs/splits.mjs.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { asAsked, drawn, oncePerKey, play, seeded } = await import('./stubs/splits.mjs');

const run = sc => play({ held, until: (sc.keys?.at(-1) ?? 0) + 4000, ...sc });
const tally = { runs: 0, keys: 0, got: 0, kept: 0, lines: 0 };
const count = (sc, out) => {
  tally.runs += 1;
  tally.keys += sc.keys.length;
  tally.got += out.got.length;
  tally.kept += out.stayed.length;
  tally.lines += out.open.filter(p => p.line).length;
};

for (let part = 0; part < 6; part += 1)
  test(`walk ${part + 1} of 6: 1 to 10 keys 20 to 200 ms apart, listed after 0 to 500 ms in steps of 1 to 50, the pane asked for made after 0 to 60 ms, the document 0 to 80 ms behind and read in 5 to 80 ms, beside 0 to 3 panes with a slot and a pane without props: every key is a conversation of its own`, async () => {
    const rand = seeded(1700 + part);
    for (let n = 0; n < 14; n += 1) {
      const sc = drawn(rand);
      const out = await run(sc);
      asAsked(assert, out, sc, JSON.stringify(sc));
      count(sc, out);
    }
  });

// (d) over the ranges in which a rule that told panes apart by time and order kept some
// of the ten to their tab: a pane listed 0 to 500 ms after its copy, the app's list
// changing every 1 to 50 ms.
const heldKey = { runs: 0, keys: 0, got: 0, kept: 0, lines: 0 };
for (let part = 0; part < 8; part += 1)
  test(`walk of the held key ${part + 1} of 8: ten births 33 ms apart, listed after 0 to 500 ms in steps of 1 to 50, up to 30 ms unevenly: ten panes, ten conversations, none kept to its tab, none says a line`, async () => {
    const rand = seeded(3300 + part);
    for (let n = 0; n < 25; n += 1) {
      const from = rand.pick([150, 1100]);
      const sc = {
        keys: Array.from({ length: 10 }, (_, i) => from + i * 33),
        lat: rand.int(0, 500),
        jit: rand.int(0, 30),
        refresh: rand.int(1, 50),
        eps: rand.pick([0, 1, 2, 10, 60]),
        docLag: rand.pick([0, 5, 14, 14, 40, 80]),
        readMs: rand.pick([5, 15, 30, 30, 50, 80]),
        closeMs: rand.pick([0, 2, 30]),
        pre: rand.int(0, 2),
        first: rand() < 0.5,
        seed: rand.int(1, 1e6),
      };
      const out = await run({ ...sc, until: sc.keys.at(-1) + 2500 });
      asAsked(assert, out, sc, JSON.stringify(sc));
      heldKey.runs += 1;
      heldKey.keys += 10;
      heldKey.got += out.got.length;
      heldKey.kept += out.stayed.length;
      heldKey.lines += out.open.filter(p => p.line).length;
    }
  });

test('the walks ran: no key’s pane kept to its tab, none says a line', () => {
  assert.deepEqual(
    [tally.runs, tally.got, tally.kept, tally.lines],
    [84, tally.keys, 0, 0]
  );
  assert.deepEqual(heldKey, { runs: 200, keys: 2000, got: 2000, kept: 0, lines: 0 });
  console.log(`walks: ${JSON.stringify(tally)}; of the held key: ${JSON.stringify(heldKey)}`);
});

for (let part = 0; part < 6; part += 1)
  test(`walk of what goes wrong ${part + 1} of 6: the app’s split, swap or close throws or does nothing; he closes the pane he was in, or changes the tab; the mod’s files are saved in the middle; the document is not read for a while: (a), (b), (c) hold`, async () => {
    const rand = seeded(2900 + part);
    for (let n = 0; n < 7; n += 1) {
      const kind = rand.pick(['fail', 'fail', 'closes', 'switches', 'reloads', 'reloads', 'unread']);
      const sc = drawn(rand);
      const last = sc.keys.at(-1);
      if (kind === 'fail')
        sc.fail = { [rand.pick(['split', 'swap', 'close'])]: rand.pick(['throw', 'deaf']) };
      else if (kind === 'unread')
        sc.unread = [rand.int(0, last), last + rand.pick([100, 800, 3000]), rand.pick(['throw', 'deaf'])];
      else sc.does = [{ at: rand.int(sc.keys[0], last + 400), what: kind }];
      const out = await run({ ...sc, until: last + 7000 });
      const what = JSON.stringify(sc);
      assert.deepEqual(out.problems, [], what);
      // (Unread for three seconds at most: read at the copies' next try, 4 s after each was made.)
      if (kind === 'reloads' || kind === 'switches' || kind === 'unread') oncePerKey(assert, out, sc, what);
      if (kind === 'fail' && sc.fail.swap) oncePerKey(assert, out, sc, what);
      if (kind === 'fail' && sc.fail.close) {
        // (The first to be two seconds old says so; the others when they are.)
        assert.equal(out.stayed.length, sc.keys.length, what);
        assert.deepEqual(out.stayed.map(p => p.line), out.stayed.map(() => 'left'), what);
        assert.deepEqual(out.places, out.places.map(() => 1), what);
      }
      if (kind === 'fail' && sc.fail.split) assert.deepEqual(out.got, [], what);
    }
  });

test('walk of the app’s start with one to three leftover `new` panes in either tab, beside other panes, with and without keys behind: every one is replaced once, and nothing else is touched', async () => {
  const rand = seeded(4100);
  for (let n = 0; n < 16; n += 1) {
    const sc = drawn(rand, {
      left: Array.from({ length: rand.int(1, 3) }, () => rand.pick(['A', 'B'])),
    });
    if (rand() < 0.5) sc.keys = [];
    asAsked(assert, await run({ ...sc, until: (sc.keys.at(-1) ?? 0) + 5000 }), sc, JSON.stringify(sc));
  }
});
