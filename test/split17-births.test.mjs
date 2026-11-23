// tools/test.sh node test/split17-births.test.mjs
// 17H2 to 17H4, 17R2 to 17R4: several panes born of a split key at once, the app's start
// and the mod's files saved in the middle (mod/newpane.js). Which panes were made with
// `new` the machine's layout document says, so nothing here depends on when or in which
// order the app lists a pane: the app's delays are varied to show that.
// The app is test/stubs/splits.mjs. What must hold:
//  (a) no pane is split, swapped away or closed but one made with `new` whose copy began
//      nothing;
//  (b) no conversation is shown twice in a tab; N keys are N new conversations, each in a
//      pane of its own that was asked for once, and nothing else changed;
//  (c) nothing is blank for more than two seconds;
//  (d) a held key, ten births 33 ms apart: ten panes, ten conversations, at every delay.
// The walks are in split17-walks.test.mjs.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { asAsked, oncePerKey, play } = await import('./stubs/splits.mjs');

const run = sc => play({ held, until: (sc.keys?.at(-1) ?? 0) + 4000, ...sc });
const every = (n, ms, from = 1500) => Array.from({ length: n }, (_, i) => from + i * ms);
// -- the reviewers' cases ---------------------------------------------------------------------------

test('17H2: a key lands around the ask for the pane in the first copy’s place, before it, between it and that pane’s copy, after: each key’s pane is replaced once, and no pane asked for is ever taken for a key’s', async () => {
  for (const sc of [
    { keys: [1500, 1520], eps: 2, lat: 5 },
    { keys: [1500, 1531], eps: 2, lat: 5 },
    { keys: [1500, 1560], eps: 60, lat: 20, first: true },
    { keys: [1500, 1580], eps: 60, lat: 20, first: true },
    { keys: [1500, 1540], eps: 2, lat: 25 },
  ])
    asAsked(assert, await run(sc), sc, JSON.stringify(sc));
});

test('17H3, 17R2: the app’s start with a leftover `new` pane in another tab than the one he is in: no pane of his tab is taken for it (its one native pane, with a record or a slot, is as it was); the leftover is replaced where it is, once', async () => {
  for (const sc of [
    { left: ['B'], pre: 1, keys: [] },
    { left: ['B'], first: true, keys: [] },
    { left: ['A'], pre: 2, keys: [] },
    { left: ['A'], first: true, keys: [] },
  ]) {
    const out = await run(sc);
    const what = JSON.stringify(sc);
    asAsked(assert, out, sc, what);
    const [place] = out.got;
    assert.equal(place.tab, sc.left[0], what);
    // …and at the next start nothing is left to do.
    assert.equal(place.props.from, 'p' + String(out.P.findIndex(p => p.kind === 'new') + 1), what);
  }
});

test('the app’s start with three leftover `new` panes, and keys behind it: every one is replaced once', async () => {
  for (const sc of [
    { left: ['A', 'A', 'B'], keys: [] },
    { left: ['A', 'B', 'B'], first: true, pre: 1, keys: [300, 340, 2000] },
  ]) {
    const out = await run({ ...sc, until: 7000 });
    asAsked(assert, out, sc, JSON.stringify(sc));
  }
});

test('twenty-five leftover `new` panes: twenty are replaced at a time, the others when those are done; every one once', async () => {
  const sc = { left: Array(25).fill('A'), keys: [] };
  const out = await run({ ...sc, closeMs: 80, until: 7000 });
  asAsked(assert, out, sc, 'twenty-five');
  const names = out.asks.map(ask => ask.name);
  const splits = names.flatMap((name, n) => (name === 'pane.split' ? [n] : []));
  assert.equal(splits[19] < names.indexOf('pane.close'), true, 'twenty at once');
  assert.equal(splits[20] > names.indexOf('pane.close'), true, 'the twenty-first waits');
});

test('17H4, 17R3: three and more births at the rate a held key repeats: as many conversations as keys, none shown twice, no pane left over', async () => {
  for (const sc of [
    { keys: every(3, 33), lat: 12, eps: 2 },
    { keys: every(3, 33), lat: 12, eps: 2, first: true },
    { keys: every(5, 40), lat: 30, first: true },
    { keys: every(8, 35), lat: 15, first: true },
    { keys: every(10, 47), lat: 12, eps: 3 },
    // (In the module's first second too.)
    { keys: every(5, 40, 100), lat: 30, first: true },
  ])
    asAsked(assert, await run(sc), sc, JSON.stringify(sc));
});

for (const refresh of [1, 16, 50])
  for (const jit of [0, 20])
    test(`(d) a held key, ten births 33 ms apart, the app’s list changing every ${refresh} ms${jit ? ', a pane listed up to 20 ms later than the one before' : ''}: ten panes, ten conversations, whenever the app lists a pane and however far behind its document is`, async () => {
      let runs = 0;
      for (const lat of [0, 65, 75, 85, 300, 500])
        for (const [docLag, readMs, first] of [
          [14, 30, false],
          [0, 5, true],
          [80, 60, true],
        ]) {
          const sc = { keys: every(10, 33), lat, jit, refresh, docLag, readMs, first, seed: runs };
          const out = await run({ ...sc, until: 4500 });
          asAsked(assert, out, sc, JSON.stringify(sc));
          assert.equal(Math.max(...out.P.map(p => p.blank)) < 700, true, 'none blank for long');
          runs += 1;
        }
      assert.equal(runs, 18);
    });

test('17R4: a pane that gets no conversation of its own, beside the pane that shows the tab’s: it begins nothing and says so; alone, it is the tab’s pane', async () => {
  // (The split fails: what is left to the copy is its tab.)
  const beside = await run({ keys: [1500], first: true, fail: { split: 'throw' } });
  assert.deepEqual(beside.problems, []);
  const [pane] = beside.stayed;
  assert.deepEqual([pane.line, pane.shows, pane.v.began, pane.v.session], ['spare', null, false, null]);
  const alone = await run({ keys: [1500], fail: { split: 'throw' } });
  assert.deepEqual(alone.problems, []);
  assert.deepEqual([alone.stayed[0].line, alone.stayed[0].v.began], [null, true]);
  // Two that get none, and no pane of the tab before them: the first is the tab's pane,
  // the second says the line.
  const two = await run({ keys: [1500, 1900], fail: { split: 'deaf' }, until: 6000 });
  assert.deepEqual(two.problems, []);
  assert.deepEqual(two.stayed.map(p => p.line).sort(), [null, 'spare']);
});

for (const [docLag, readMs, eps] of [
  [14, 30, 1],
  [80, 10, 1],
  [0, 60, 20],
])
  test(`the mod’s files are saved at every step of a replacement (the module holds nothing any more), the document ${docLag} ms behind and read in ${readMs} ms: one pane asked for in the key’s pane’s place in the end, and that pane gone`, async () => {
    let runs = 0;
    for (let after = 0; after <= 240; after += 4) {
      const sc = {
        keys: [1500],
        docLag,
        readMs,
        eps,
        does: [{ at: 1500 + after, what: 'reloads' }],
      };
      oncePerKey(assert, await run({ ...sc, until: 3900 }), sc, JSON.stringify(sc));
      runs += 1;
    }
    assert.equal(runs, 61);
  });

test('the mod’s files are saved twice in the middle of a held key: one pane in the place of each key’s pane in the end', async () => {
  for (let after = 0; after <= 400; after += 25) {
    const sc = {
      keys: every(5, 40),
      first: true,
      does: [
        { at: 1500 + after, what: 'reloads' },
        { at: 1500 + after + 55, what: 'reloads' },
      ],
    };
    oncePerKey(assert, await run({ ...sc, until: 4500 }), sc, JSON.stringify(sc));
  }
});

test('the document cannot be read for a while, then is: the panes are replaced then; not read for two seconds: the copies went on by their tab, and what the document says afterwards closes none of them, while a key after that is replaced', async () => {
  for (const how of ['throw', 'deaf']) {
    const sc = { keys: [1500, 1540], first: true, unread: [1400, 2600, how] };
    const out = await run({ ...sc, until: 6000 });
    asAsked(assert, out, sc, `${how}, for 1.2 s`);
    const late = { keys: [1500, 1540, 6000], first: true, unread: [1400, 4200, how] };
    const kept = await run({ ...late, until: 9000 });
    assert.deepEqual(kept.problems, [], how);
    // The two that waited in vain say that they have none (the tab's pane is there);
    // the third has its own.
    assert.deepEqual(
      kept.stayed.map(p => [p.made, p.line, p.v.began]),
      [
        [1500, 'spare', false],
        [1540, 'spare', false],
      ],
      how
    );
    assert.deepEqual(kept.places, [0, 0, 1], how);
    assert.equal(kept.asks.length, 3, how);
  }
});
