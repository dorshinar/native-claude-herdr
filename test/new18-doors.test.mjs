// tools/test.sh node test/new18-doors.test.mjs
// 18H1 (= 18R1), by the rule that a pane made with `new` never holds a conversation
// (mod/newpane.js). The four doors by which such a pane could not be replaced (the
// document unread, herdr-core saying no or nothing; the split refused, or making no
// pane), each followed by what comes next: the mod's files are saved, the app starts
// again, a later key, nothing but the copy's own next try, or he closes the pane.
// What must hold, in the app of test/stubs/splits.mjs:
//  - the pane never begins a conversation and never shows a box (the stub's (d));
//  - once the app is whole again the pane is replaced exactly once, when the document
//    is next read, and nothing is asked for it twice;
//  - no pane that holds a conversation is ever split, traded or closed by the mod (the
//    stub's (a), across the copies of a pane too), and each still shows what it showed;
//  - nothing of it is kept in the tab's record: the module after it reads the document.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';
import { ids } from './stubs/tree.mjs';

const held = holdClock();
const { lineOf, play } = await import('./stubs/splits.mjs');
const { texts } = await import('./stubs/tree.mjs');

const TABS = 'my-claude.tabs';
const HEALS = 7000;
const said = a => `${a.name.slice(5)} ${a.args.pane}`;
// What a pane shows: its conversation, or the line it says of itself.
const frame = p => p.copy.run(() => p.v.render(p.cx));
const shows = p =>
  p.kind === 'slot' ? p.props.slot : p.v.began ? p.v.slot : lineOf(texts(frame(p)));
const picture = w => Object.fromEntries(w.alive().map(p => [p.id, shows(p)]));

// The door, as a scenario with one key at 1500; `heal(sc)`: the app is whole from then on.
const DOORS = {
  'the document unread (herdr-core says no)': {
    sc: () => ({ unread: [1400, 1e9, 'throw'] }),
    heal: sc => (sc.unread = undefined),
    asks: 0,
  },
  'the document unread (no answer)': {
    sc: () => ({ unread: [1400, 1e9, 'deaf'] }),
    heal: sc => (sc.unread = undefined),
    asks: 0,
  },
  'the split refused': {
    sc: () => ({ fail: { split: 'throw' } }),
    heal: sc => (sc.fail = undefined),
    // (At the key, and at the copy's try four seconds after it.)
    asks: 2,
  },
  'the split making no pane': {
    sc: () => ({ fail: { split: 'deaf' } }),
    heal: sc => (sc.fail = undefined),
    asks: 2,
  },
};
// What comes next, at 7001 or later; `key`: a later key at that ms.
const THEN = {
  'the mod’s files are saved': { does: 'reloads' },
  'the app starts again': { does: 'restarts' },
  'a later key': { key: 9000 },
  'nothing but the copy’s next try, eight seconds after the key': {},
};

// One run: the door, what the tab's panes showed just before the app was whole again
// (`before`), what they show in the end (`after`), what was asked of the app before and
// after that moment, and what was seen of the key's pane at every 250 ms.
async function through(door, then, { first = false, heals = true, until = 13000, more = [] } = {}) {
  const seen = { looks: [] };
  const sc = {
    keys: [1500, ...(then.key ? [then.key] : [])],
    first,
    pre: 1,
    ...DOORS[door].sc(),
    held,
    until,
    does: [
      {
        at: HEALS,
        what: w => {
          seen.before = picture(w);
          seen.kept = structuredClone(globalThis.__shared[TABS] ?? {});
          if (heals) DOORS[door].heal(w.sc);
        },
      },
      ...(then.does ? [{ at: HEALS + 1, what: then.does }] : []),
      ...more,
      { at: until, what: w => (seen.after = picture(w)) },
    ].sort((a, b) => a.at - b.at),
  };
  for (let at = 1750; at < until; at += 250)
    sc.does.push({
      at,
      what: w => {
        const p = w.P.find(x => x.how === 'key');
        if (p.gone !== null) return;
        const root = frame(p);
        seen.looks.push([at, ids(root).join(' '), lineOf(texts(root)), p.v.began, p.v.session, p.v.composer]);
      },
    });
  sc.does.sort((a, b) => a.at - b.at);
  const out = await play(sc);
  return {
    ...seen,
    out,
    key: out.P.find(p => p.how === 'key').id,
    early: out.asks.filter(a => a.at <= HEALS).map(said),
    later: out.asks.filter(a => a.at > HEALS).map(said),
  };
}

// The key's pane, for as long as it was there: one empty pane with at most a line in
// it, nothing begun, no session, no box.
function neverBegan(seen, what) {
  assert.equal(seen.looks.length > 0, true, what);
  assert.deepEqual(
    seen.looks.filter(([, drawn, , ...held_]) => drawn !== 'mc-new' || held_.some(Boolean)),
    [],
    what
  );
  const lines = seen.looks.map(([at, , line]) => [at, line]);
  assert.deepEqual(
    lines.filter(([at, line]) => (at < 3500 ? line !== null : at < HEALS && line !== 'waits')),
    [],
    `${what}: blank for two seconds, then that it waits`
  );
}
// The panes with a conversation that were there before the key: untouched.
function othersAsTheyWere(seen, what) {
  const { out } = seen;
  const fresh = new Set(out.P.filter(p => p.kind === 'new').map(p => p.id));
  assert.deepEqual(out.asks.filter(a => !fresh.has(a.args.pane)).map(said), [], what);
  for (const p of out.P.filter(x => x.how === 'start')) {
    assert.equal(p.gone, null, what);
    assert.equal(seen.after[p.id], seen.before[p.id], what);
    assert.notEqual(seen.after[p.id] ?? null, null, what);
  }
}

for (const [door, { asks }] of Object.entries(DOORS))
  for (const [next, then] of Object.entries(THEN))
    test(`18H1: ${door}; then the app is whole again, and ${next}: the key’s pane never began anything, and is replaced exactly once by the first document read; no pane with a conversation is touched`, async () => {
      for (const first of [false, true]) {
        const what = `${door}, ${next}${first ? ', beside the tab’s own pane' : ''}`;
        const seen = await through(door, then, { first });
        const { out, key } = seen;
        assert.deepEqual(out.problems, [], what);
        neverBegan(seen, what);
        assert.equal(seen.before[key], 'waits', what);
        assert.deepEqual(seen.early, Array(asks).fill(`split ${key}`), what);
        const mine = seen.later.filter(a => a.endsWith(` ${key}`));
        assert.deepEqual(mine, [`split ${key}`, `swap ${key}`, `close ${key}`], what);
        assert.equal(seen.later.length, then.key ? 6 : 3, what);
        assert.deepEqual(out.places, then.key ? [1, 1] : [1], what);
        assert.deepEqual(
          [out.stayed.length, out.got.length, new Set(out.got.map(p => p.shows)).size],
          then.key ? [0, 2, 2] : [0, 1, 1],
          what
        );
        // (At once where a key comes; a second after every copy was made anew: the
        // module before it may have asked for the pane, 19H2; else at the copy's try.)
        const at = out.asks.find(a => a.at > HEALS).at;
        const due = then.does ? HEALS + 1000 : (then.key ?? 9500);
        assert.equal(at >= due && at < due + 250, true, `${what}: asked at ${at}`);
        assert.equal(
          out.asks.every(a => a.at <= HEALS || a.at < due + 400),
          true,
          `${what}: all of it then`
        );
        othersAsTheyWere(seen, what);
        assert.deepEqual(
          Object.values(seen.kept).filter(record => record.stay || record.unknown),
          [],
          what
        );
        assert.equal(Object.values(seen.kept).length, first ? 1 : 0, what);
      }
    });

for (const door of Object.keys(DOORS))
  test(`18H1: ${door}, and it stays so when the mod’s files are saved and when the app starts again: the pane begins nothing, says two seconds later that it waits, and nothing but a split of it is ever asked`, async () => {
    for (const how of ['reloads', 'restarts'])
      for (const first of [false, true]) {
        const what = `${door}, ${how}${first ? ', beside the tab’s own pane' : ''}`;
        const seen = await through(door, { does: how }, { first, heals: false });
        const { out, key } = seen;
        assert.deepEqual(out.problems, [], what);
        neverBegan(seen, what);
        assert.deepEqual([...new Set(out.asks.map(said))], DOORS[door].asks ? [`split ${key}`] : [], what);
        assert.deepEqual(seen.after, seen.before, what);
        // (Its line at once after its copy was made anew: the pane has waited since its
        // key. 24A22 turned this: it was blank for two seconds more, then its line.)
        assert.deepEqual(
          seen.looks.filter(([at]) => at > HEALS).map(([, , line]) => line === 'waits').includes(false),
          false,
          what
        );
        assert.ok(seen.looks.some(([at]) => at > HEALS && at <= HEALS + 2000), `${what}: the test looks in those two seconds`);
        othersAsTheyWere(seen, what);
        assert.equal(out.stayed.length, 1, what);
      }
  });

for (const door of Object.keys(DOORS))
  test(`18H1: ${door}; he closes the pane: nothing is asked for it any more; a key afterwards, the app whole again, is a conversation of its own, asked for once`, async () => {
    for (const first of [false, true])
      for (const again of [null, 'reloads', 'restarts']) {
        const what = `${door}, ${again}${first ? ', beside the tab’s own pane' : ''}`;
        const seen = await through(
          door,
          { key: 9000, ...(again ? { does: again } : {}) },
          { first, more: [{ at: 5000, what: w => w.closes(w.P.find(p => p.how === 'key').id) }] }
        );
        const { out, key } = seen;
        assert.deepEqual(out.problems, [], what);
        neverBegan(seen, what);
        const [, second] = out.P.filter(p => p.how === 'key');
        assert.deepEqual(
          out.asks.filter(a => a.at > 5000).map(said),
          [`split ${second.id}`, `swap ${second.id}`, `close ${second.id}`],
          what
        );
        assert.equal(out.P.find(p => p.id === key).by, 'him', what);
        assert.deepEqual([out.stayed.length, out.got.length], [0, 1], what);
        othersAsTheyWere(seen, what);
      }
  });

// The fifth door: the pane in its place was asked for and made, and then the core is
// away. Two panes for one key until the document can be read; the key's own begins
// nothing meanwhile, so nothing is lost when it goes.
for (const how of ['throw', 'deaf'])
  test(`18H1: the core is away once the split is asked (${how === 'throw' ? 'it says no' : 'no answer'}): the key’s pane begins nothing beside the pane asked for; the core back, it is only closed, by the first document read; no second pane is asked for`, async () => {
    let runs = 0;
    for (const from of [1535, 1560])
      for (const [next, then] of Object.entries(THEN))
        for (const first of [false, true]) {
          const what = `${how} from ${from}, ${next}${first ? ', beside the tab’s own pane' : ''}`;
          DOORS.away = { sc: () => ({ unread: [from, 1e9, how] }), heal: sc => (sc.unread = undefined) };
          const seen = await through('away', then, { first });
          const { out, key } = seen;
          assert.deepEqual(out.problems, [], what);
          neverBegan(seen, what);
          assert.deepEqual(seen.early, [`split ${key}`], what);
          assert.deepEqual(
            seen.later.filter(a => a.endsWith(` ${key}`)),
            [`swap ${key}`, `close ${key}`],
            what
          );
          assert.deepEqual(out.places, then.key ? [1, 1] : [1], what);
          const [place] = out.got;
          assert.equal(place.props.from, key, what);
          // (The pane asked for showed its conversation all along.)
          assert.equal(seen.after[place.id], seen.before[place.id], what);
          assert.equal(seen.after[place.id], place.props.slot, what);
          othersAsTheyWere(seen, what);
          assert.equal(out.stayed.length, 0, what);
          runs += 1;
        }
    assert.equal(runs, 16);
    delete DOORS.away;
  });
