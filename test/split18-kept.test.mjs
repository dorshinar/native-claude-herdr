// tools/test.sh node test/split18-kept.test.mjs
// 18H1 (= 18R1), 18R4: a pane made with `new` that could not be replaced stays as it is:
// it goes on by its tab and begins the tab's conversation, or says that it has none, or
// that it can be closed. The machine's document has it as any pane made with `new`, so
// what it is must outlive the module: the mod's files are saved, or the app starts
// again, and the pane is the one it was, at once (mod/newpane.js `taken`, `certain`;
// mod/kept.js `stays`). The app is test/stubs/splits.mjs. What must hold across that:
//  - what each pane shows is what it showed, and no pane is asked for, traded or closed;
//  - a pane that showed something is not blank for two seconds again;
//  - a key pressed afterwards is a conversation of its own as ever;
//  - what is kept goes when its pane does, and nothing is told twice.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { LEFT, SPARE, play } = await import('./stubs/splits.mjs');
const { tabRecord } = await import('../mod/kept.js');

const TABS = 'my-claude.tabs';
// What a pane shows: its conversation, or the line it says of itself.
const shows = p =>
  p.kind === 'slot'
    ? p.props.slot
    : p.v.began
      ? p.v.slot
      : p.v.fresh?.left === LEFT
        ? 'left'
        : p.v.fresh?.left === SPARE
          ? 'spare'
          : null;
const picture = w => Object.fromEntries(w.alive().map(p => [p.id, shows(p)]));
const said = a => `${a.name.slice(5)} ${a.args.pane}`;

// One scenario in which the mod's files are saved, or the app starts again, at `at`,
// the app whole from then on: what every pane showed just before, what it shows in the
// end, what the mod asked of the app after it, and what the tabs' records had.
async function across(
  sc,
  how,
  { at = 7000, until = 11000, heals = true, does = [] } = {}
) {
  const seen = {};
  const run = {
    ...sc,
    held,
    until,
    does: [
      {
        at,
        what: w => {
          seen.before = picture(w);
          seen.record = tabRecord('A')?.slot ?? null;
          seen.stay = structuredClone(globalThis.__shared[TABS] ?? {});
          if (heals) run.fail = undefined;
        },
      },
      { at: at + 1, what: how },
      ...does.map(({ at, what }) => ({
        at,
        what: typeof what === 'function' ? w => what(w, run) : what,
      })),
      {
        at: until,
        what: w => {
          seen.after = picture(w);
          seen.kept = structuredClone(globalThis.__shared[TABS] ?? {});
        },
      },
    ].sort((a, b) => a.at - b.at),
  };
  const out = await play(run);
  return { ...seen, out, later: out.asks.filter(a => a.at > at).map(said) };
}

const DOORS = {
  'the document unread for 2.6 s at the key (herdr-core says no)': {
    keys: [1500],
    unread: [1400, 4100, 'throw'],
  },
  'the document unread for 2.6 s at the key (no answer)': {
    keys: [1500],
    unread: [1400, 4100, 'deaf'],
  },
  'the split refused': { keys: [1500], fail: { split: 'throw' } },
  'the split making no pane': { keys: [1500], fail: { split: 'deaf' } },
};

for (const how of ['reloads', 'restarts'])
  for (const [door, sc] of Object.entries(DOORS))
    test(`18H1: ${door}, the pane went on by its tab and began the tab’s conversation; ${how === 'reloads' ? 'the mod’s files are saved' : 'the app starts again'}: it is that pane still, with that conversation, at once; nothing is asked of the app`, async () => {
      const seen = await across(sc, how);
      const { out } = seen;
      assert.deepEqual(out.problems, []);
      assert.match(seen.before.p1 ?? '', /^p[0-9a-f]{12}$/, 'it had begun');
      assert.equal(seen.before.p1, seen.record, 'by the tab’s record');
      assert.deepEqual(seen.after, seen.before);
      assert.deepEqual(seen.later, []);
      const [pane] = out.stayed;
      assert.deepEqual(
        [pane.id, pane.gone, pane.shows],
        ['p1', null, seen.record]
      );
      assert.equal(
        pane.again < 150,
        true,
        `blank for ${pane.again} ms afterwards`
      );
      assert.deepEqual(
        seen.stay.A.stay,
        { p1: 'tab' },
        'kept by the pane’s id'
      );
      assert.equal(seen.kept.A.slot, seen.record);
    });

test('18H1: the app starts again and lists none of the mod’s panes for a while: the pane that had begun waits for the list, and is the tab’s pane then', async () => {
  const seen = await across(
    { ...DOORS['the split refused'], dark: 400 },
    'restarts'
  );
  assert.deepEqual(seen.out.problems, []);
  assert.deepEqual([seen.after, seen.later], [seen.before, []]);
  const [pane] = seen.out.stayed;
  assert.equal(
    pane.again >= 400 && pane.again < 600,
    true,
    `blank for ${pane.again} ms`
  );
});

test('18H1: the document cannot be read from the key until after the mod’s files were saved: which pane went on by its tab the first document says, and it stays', async () => {
  for (const [how, to] of [
    ['throw', 7600],
    ['deaf', 7600],
    // (Two seconds unread after the save too: it goes on by its tab once more.)
    ['throw', 9800],
  ]) {
    const sc = { keys: [1500], unread: [1400, to, how] };
    const seen = await across(sc, 'reloads', { until: 13000 });
    const what = `${how} until ${to}`;
    assert.deepEqual(seen.out.problems, [], what);
    assert.match(seen.before.p1 ?? '', /^p[0-9a-f]{12}$/, what);
    assert.deepEqual([seen.stay.A.stay, seen.stay.A.unknown], [undefined, 1], what);
    assert.deepEqual(
      [seen.after, seen.later, seen.out.asks],
      [seen.before, [], []],
      what
    );
    assert.deepEqual(
      [seen.kept.A.stay, seen.kept.A.unknown],
      [{ p1: 'tab' }, undefined],
      what
    );
  }
});

test('the core is away for over two seconds once the split is asked: two panes for one key, the key’s own went on by its tab beside the pane asked for; afterwards both are as they were, and neither is closed', async () => {
  let runs = 0;
  for (const how of ['throw', 'deaf'])
    for (const from of [1505, 1535, 1560])
      for (const first of [false, true])
        for (const again of ['reloads', 'restarts']) {
          const sc = { keys: [1500], first, unread: [from, from + 2100, how] };
          const seen = await across(sc, again, {
            at: from + 4000,
            until: from + 8000,
          });
          const what = JSON.stringify([sc, again]);
          assert.deepEqual(seen.out.problems, [], what);
          assert.deepEqual(seen.after, seen.before, what);
          assert.deepEqual(seen.later, [], what);
          const [key] = seen.out.P.filter(p => p.how === 'key');
          assert.equal(
            seen.before[key.id],
            first ? 'spare' : seen.record,
            what
          );
          assert.equal(
            key.again < 300,
            true,
            `${what}: blank for ${key.again} ms`
          );
          const [place] = seen.out.got;
          assert.equal(place.props.from, key.id, what);
          assert.match(seen.after[place.id], /^p[0-9a-f]{12}$/, what);
          runs += 1;
        }
  assert.equal(runs, 24);
});

test('18R4: the pane said that it has no conversation of its own: it says so again at once, and is not replaced behind his back', async () => {
  for (const how of ['reloads', 'restarts']) {
    const sc = { keys: [1500], first: true, fail: { split: 'throw' } };
    const seen = await across(sc, how);
    assert.deepEqual(seen.out.problems, [], how);
    assert.equal(seen.before.p2, 'spare', how);
    assert.deepEqual([seen.after, seen.later], [seen.before, []], how);
    const [pane] = seen.out.stayed;
    assert.deepEqual([pane.line, pane.v.began], ['spare', false], how);
    assert.equal(pane.again < 400, true, `${how}: blank for ${pane.again} ms`);
  }
});

test('18R4: the app did not close the pane whose place is taken: it says again at once that it can be closed, and the app is asked again; where the app closes it then, it goes; beside the tab’s own pane too, and a key after it is a conversation of its own', async () => {
  for (const how of ['reloads', 'restarts'])
    for (const first of [false, true]) {
      const what = `${how}${first ? ', beside the tab’s pane' : ''}`;
      const [key, place] = first ? ['p2', 'p3'] : ['p1', 'p2'];
      const sc = { keys: [1500], first, fail: { close: 'deaf' } };
      const still = await across(sc, how, { heals: false, until: 12000 });
      assert.deepEqual(still.out.problems, [], what);
      assert.equal(still.before[key], 'left', what);
      assert.deepEqual(still.stay.A.stay, { [key]: 'left' }, what);
      assert.deepEqual(still.after, still.before, what);
      // (No second trade: the pane stands behind the one in its place.)
      assert.deepEqual(still.later, Array(3).fill(`close ${key}`), what);
      const [pane] = still.out.stayed;
      assert.deepEqual([pane.line, pane.v.began, pane.v.session], ['left', false, null], what);
      assert.equal(pane.again < 150, true, `${what}: blank for ${pane.again} ms`);
      const healed = await across(sc, how);
      assert.deepEqual(healed.out.problems, [], what);
      assert.deepEqual(healed.later, [`close ${key}`], what);
      assert.deepEqual(healed.out.stayed, [], what);
      assert.equal(healed.after[place], healed.before[place], what);
      assert.equal(key in healed.after, false, what);
    }
  // A key in that tab afterwards: the pane that was left is as it was.
  const sc = { keys: [1500, 9000], fail: { close: 'deaf' } };
  const seen = await across(sc, 'reloads', { until: 13000 });
  assert.deepEqual(seen.out.problems, []);
  assert.deepEqual(seen.later, ['close p1', 'split p3', 'swap p3', 'close p3']);
});

test('a pane that had begun in one tab, a pane that says it can be closed in the tab he is in when the mod’s files are saved: the line is said by the copy that is drawn in that tab, and the other is its own tab’s pane again when he comes back to it', async () => {
  // In tab A the split fails; then he goes to tab B, where the close fails.
  const sc = { keys: [1500, 6000], fail: { split: 'throw' } };
  const seen = await across(sc, 'reloads', {
    at: 10000,
    until: 15000,
    heals: false,
    does: [
      { at: 5000, what: (w, run) => (run.fail = { close: 'deaf' }) },
      { at: 5001, what: 'switches' },
      { at: 12000, what: 'switches' },
    ],
  });
  assert.deepEqual(seen.out.problems, []);
  assert.deepEqual(
    [seen.before.p1, seen.before.p2],
    [seen.record, 'left'],
    'as it was before'
  );
  assert.deepEqual(seen.after, seen.before);
  assert.deepEqual(seen.later, Array(3).fill('close p2'));
});

test('a tab with a pane that was left and a pane that went on by the tab: no copy knows which of the two its pane is, so afterwards both go by the tab: one shows the tab’s conversation, the other says that it has none, and the app is not asked to close either', async () => {
  for (const [first, then] of [
    [{ close: 'deaf' }, { split: 'throw' }],
    [{ split: 'throw' }, { close: 'deaf' }],
  ])
    for (const how of ['reloads', 'restarts']) {
      const sc = { keys: [1500, 6000], fail: first };
      const seen = await across(sc, how, {
        at: 10000,
        until: 15000,
        heals: false,
        does: [{ at: 5000, what: (w, run) => (run.fail = then) }],
      });
      const what = JSON.stringify([first, then, how]);
      assert.deepEqual(seen.out.problems, [], what);
      assert.deepEqual(seen.later, [], what);
      assert.deepEqual(Object.keys(seen.after), Object.keys(seen.before), what);
      const [place] = seen.out.got;
      assert.equal(seen.after[place.id], seen.before[place.id], what);
      assert.deepEqual(
        seen.out.stayed.map(p => seen.after[p.id]).sort(),
        [seen.record, 'spare'].sort(),
        what
      );
      assert.deepEqual(
        Object.values(seen.kept.A.stay),
        ['tab', 'tab'],
        'kept as two that go by the tab'
      );
    }
});

test('the two at once, in one module: the app does not close the first key’s pane while the second key’s split is refused: no line that the pane can be closed is said by a copy that cannot know it, and the app is asked no more to close it', async () => {
  const sc = {
    keys: [1500, 1900],
    fail: { close: 'deaf' },
    held,
    until: 8000,
    does: [{ at: 1700, what: () => (sc.fail = { close: 'deaf', split: 'throw' }) }],
  };
  const out = await play(sc);
  assert.deepEqual(out.problems, []);
  assert.deepEqual(out.asks.map(said), [
    'split p1',
    'swap p1',
    'close p1',
    'split p3',
    // (Once more, a second after the first: then the tab has a pane that goes by it.)
    'close p1',
  ]);
  assert.deepEqual(out.stayed.map(p => p.line ?? 'conversation').sort(), ['conversation', 'spare']);
});

test('a key after the mod’s files were saved, beside the pane that stays: a conversation of its own, the pane asked for once; the pane that stays is not among the panes to replace, whenever the key comes and however far behind the document is', async () => {
  let runs = 0;
  for (const [docLag, readMs] of [
    [14, 30],
    [80, 5],
    [0, 60],
  ])
    for (const after of [1, 2, 9, 17, 33, 58, 90, 140, 400, 2500]) {
      const sc = {
        keys: [1500, 7001 + after],
        docLag,
        readMs,
        fail: { split: 'throw' },
      };
      const seen = await across(sc, 'reloads', { until: 13000 });
      const what = JSON.stringify(sc);
      const { out } = seen;
      assert.deepEqual(out.problems, [], what);
      assert.equal(seen.after.p1, seen.before.p1, what);
      assert.equal(seen.after.p1, seen.record, what);
      assert.deepEqual(out.places, [0, 1], what);
      assert.deepEqual(seen.later, ['split p2', 'swap p2', 'close p2'], what);
      assert.deepEqual(
        out.open.map(p => p.how),
        ['key', 'split'],
        what
      );
      runs += 1;
    }
  assert.equal(runs, 30);
});

test('he closes the pane that stayed: what was kept of it goes with the next document, and a tab’s record that said nothing else goes whole', async () => {
  const kept = [];
  const note = () =>
    kept.push(structuredClone(globalThis.__shared[TABS]?.A ?? null));
  // The tab's pane: its record stays, without the pane.
  const sc = { keys: [1500, 9000], fail: { split: 'throw' } };
  const seen = await across(sc, 'reloads', {
    until: 12000,
    does: [
      { at: 8000, what: note },
      { at: 8001, what: w => w.closes('p1') },
      { at: 8500, what: note },
      { at: 11000, what: note },
    ],
  });
  assert.deepEqual(seen.out.problems, []);
  assert.deepEqual(
    kept.map(record => record?.stay),
    [{ p1: 'tab' }, { p1: 'tab' }, undefined]
  );
  assert.equal(
    kept[2].slot,
    seen.record,
    'the tab’s conversation is the tab’s still'
  );
  // A pane that says it can be closed, in a tab no pane goes by.
  kept.length = 0;
  const left = await across(
    { keys: [1500, 9000], fail: { close: 'deaf' } },
    'reloads',
    {
      until: 12000,
      does: [
        { at: 8001, what: w => w.closes('p1') },
        { at: 8500, what: note },
        { at: 11000, what: note },
      ],
    }
  );
  assert.deepEqual(left.out.problems, []);
  assert.deepEqual(kept, [{ ...kept[0], stay: { p1: 'left' } }, null]);
});

test('what stays is told once: when the split failed, and nothing more by any frame or clock, before or after the mod’s files were saved', async () => {
  for (const [door, sc] of Object.entries(DOORS)) {
    const told = [];
    const counts = () => {
      const all = globalThis.__shared;
      let tabs = all[TABS];
      Object.defineProperty(all, TABS, {
        configurable: true,
        enumerable: true,
        get: () => tabs,
        set: value => {
          told.push(held.now);
          tabs = value;
        },
      });
    };
    const seen = await across(sc, 'reloads', {
      at: 20000,
      until: 60000,
      does: [{ at: 1, what: counts }],
    });
    assert.deepEqual(seen.out.problems, [], door);
    assert.deepEqual(seen.after, seen.before, door);
    // The pane's id, and what the tab's pane goes by; where the document was unread,
    // that one of the tab's went on, and then which.
    assert.equal(told.length, sc.unread ? 3 : 2, `${door}: told at ${told}`);
  }
});

test('18A4: the document is read all along and comes with nothing in it for over two seconds after the key (no pane of the mod to replace: the pane goes on by its tab): the tab’s record waits for one pane; the first whole document says which, to this module or the one after it, and it stays', async () => {
  for (const how of ['reloads', 'restarts'])
    for (const to of [4100, 7600]) {
      const sc = { keys: [1500], unread: [1400, to, 'empty'] };
      const seen = await across(sc, how);
      const what = `${how}, empty until ${to}`;
      assert.deepEqual(seen.out.problems, [], what);
      assert.match(seen.before.p1 ?? '', /^p[0-9a-f]{12}$/, what);
      assert.deepEqual(
        [seen.stay.A.stay, seen.stay.A.unknown],
        to < 7000 ? [{ p1: 'tab' }, undefined] : [undefined, 1],
        what
      );
      assert.deepEqual([seen.after, seen.out.asks], [seen.before, []], what);
      assert.deepEqual([seen.kept.A.stay, seen.kept.A.unknown], [{ p1: 'tab' }, undefined], what);
    }
});

test('18A4: the document is behind the layout by more than the two seconds a copy waits: the pane went on by its tab and began; the next key’s read of the document makes no job for it, in the same module', async () => {
  // (The lens' probe: behind all along, so the second key's pane goes on by its tab too.)
  for (const sc of [
    { keys: [200, 6000], docLag: 2500 },
    { keys: [200, 6000], docLag: 2500, pre: 1 },
    { keys: [200], docLag: 2500 },
  ]) {
    const out = await play({ ...sc, held, until: 14000 });
    const what = JSON.stringify(sc);
    assert.deepEqual([out.problems, out.asks], [[], []], what);
    const [first, second] = out.stayed;
    assert.match(first.shows ?? '', /^p[0-9a-f]{12}$/, what);
    if (second) assert.deepEqual([second.line, second.v.began], ['spare', false], what);
  }
});

test('18A4: behind by more than the wait once, then as ever: the pane that began stays, and the key after it is a conversation of its own; with the mod’s files saved in between too', async () => {
  for (const lag of [2500, 4000])
    for (const does of [[], [{ at: 5000, what: 'reloads' }]]) {
      const seen = {};
      const sc = { keys: [200, 6000], docLagAt: t => (t < 3000 ? lag : 14) };
      const out = await play({
        ...sc,
        held,
        until: 10000,
        does: [
          ...does,
          { at: 5500, what: w => (seen.before = picture(w)) },
          { at: 10000, what: w => (seen.after = picture(w)) },
        ].sort((a, b) => a.at - b.at),
      });
      const what = JSON.stringify([lag, does]);
      assert.deepEqual(out.problems, [], what);
      assert.match(seen.before.p1 ?? '', /^p[0-9a-f]{12}$/, what);
      assert.equal(seen.after.p1, seen.before.p1, what);
      assert.deepEqual(out.asks.map(said), ['split p2', 'swap p2', 'close p2'], what);
      assert.deepEqual(out.places, [0, 1], what);
    }
  // Still behind when the next key comes: which of the two the record waits for nobody
  // knows, and neither is replaced.
  const sc = { keys: [200, 6000], docLagAt: t => (t < 3000 ? 8000 : 14) };
  const out = await play({ ...sc, held, until: 12000 });
  assert.deepEqual([out.problems, out.asks], [[], []]);
  assert.deepEqual(
    out.stayed.map(p => [p.id, p.line, p.v.began]),
    [
      ['p1', null, true],
      ['p2', 'spare', false],
    ]
  );
});

test('what is kept of a pane can be asked by its id: one that goes by its tab, one whose place is taken, and no other pane', async () => {
  const { staysAs } = await import('../mod/newpane.js');
  const asked = [];
  const ask = w => asked.push(w.alive().map(p => [p.id, staysAs(p.id)]));
  await play({ keys: [1500], fail: { split: 'throw' }, pre: 1, held, until: 5000, does: [{ at: 1520, what: ask }, { at: 4900, what: ask }] });
  await play({ keys: [1500], fail: { close: 'deaf' }, held, until: 5000, does: [{ at: 4900, what: ask }] });
  assert.deepEqual(asked, [
    [
      ['p1', null],
      ['p2', null],
    ],
    [
      ['p1', null],
      ['p2', 'tab'],
    ],
    [
      ['p1', 'left'],
      ['p2', null],
    ],
  ]);
});

test('a document that lacks the tab (one with nothing in it, read first by the module after) says nothing of the tab’s panes: what is kept of them stays', async () => {
  const sc = { ...DOORS['the split refused'], unread: [7450, 7560, 'empty'] };
  const seen = await across(sc, 'reloads', { does: [{ at: 7501, what: 'reloads' }] });
  assert.deepEqual(seen.out.problems, []);
  assert.deepEqual([seen.after, seen.later], [seen.before, []]);
  assert.deepEqual(seen.kept.A.stay, { p1: 'tab' });
});

test('a pane made with `new` and a fixture shows the fixture from the start (main.js `init`): it is no pane to replace, whatever key is pressed beside it', async () => {
  const sc = { keys: [1500], pre: [{ new: true, fixture: '/f.jsonl' }] };
  const out = await play({ ...sc, held, until: 5000 });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(out.asks.map(said), ['split p2', 'swap p2', 'close p2']);
  const [shown] = out.open;
  assert.deepEqual([shown.id, shown.v.began, shown.v.fresh], ['p1', true, null]);
});
