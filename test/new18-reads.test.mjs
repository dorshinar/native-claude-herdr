// tools/test.sh node test/new18-reads.test.mjs
// What is read, and for how long, for a pane made with `new` that is still there
// (mod/newpane.js `look`, `AGAIN_AT`), in the app of test/stubs/splits.mjs:
//  - 18C1: nothing is kept of such a pane, so nothing waits for one that he closed: a
//    later key in that tab always asks for a pane, in the same module, after the mod's
//    files were saved and after the app's start (the thermo lens' five variants);
//  - 18A4: a document that is behind the layout, or comes with nothing in it, for longer
//    than a copy waits: the pane begins nothing and is replaced once the document has it;
//  - the reads END: a copy reads for its first two seconds and while something is under
//    way, then five more times in its first minute, then never again, in every case in
//    which its pane stays (counted).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { MADE_UP, play } = await import('./stubs/splits.mjs');
const TABS = 'my-claude.tabs';
const said = a => `${a.name.slice(5)} ${a.args.pane}`;

// -- 18C1 ------------------------------------------------------------------------------------------

for (const [name, extra, mid] of [
  ['in the same module, in a terminal’s tab', {}, []],
  ['the mod’s files saved in between, in a terminal’s tab', {}, [{ at: 12000, what: 'reloads' }]],
  ['the app started again in between, in a terminal’s tab', {}, [{ at: 12000, what: 'restarts' }]],
  ['in the same module, beside a pane with a slot of its own', { pre: 1 }, []],
  ['in the same module, beside the tab’s own pane', { first: true }, []],
])
  test(`18C1: a key whose pane no whole document had, closed by him before one came; a key in that tab later, ${name}: a pane is asked for, once, and it is a conversation of its own`, async () => {
    const seen = { reads: [] };
    const count = w => seen.reads.push(w.reads());
    const out = await play({
      keys: [1500, 20000],
      unread: [1400, 6000, 'empty'],
      ...extra,
      held,
      until: 26000,
      does: [
        {
          at: 4400,
          what: w => {
            const p = w.P.find(x => x.kind === 'new');
            seen.first = [p.v.fresh.line?.split('\n')[1], p.v.began, p.v.session];
            seen.own = extra.first ? w.P[0].v.slot : null;
          },
        },
        { at: 4500, what: w => w.closes(w.P.find(x => x.kind === 'new').id) },
        ...mid,
        { at: 15000, what: count },
        { at: 19900, what: w => (count(w), (seen.kept = structuredClone(globalThis.__shared[TABS] ?? {}))) },
        { at: 22000, what: count },
        { at: 26000, what: w => (count(w), (seen.end = structuredClone(globalThis.__shared[TABS] ?? {}))) },
      ].sort((a, b) => a.at - b.at),
    });
    assert.deepEqual(out.problems, []);
    assert.deepEqual(seen.first, ['Trying again.', false, null]);
    const [, second] = out.P.filter(p => p.how === 'key');
    assert.deepEqual(out.asks.map(said), [`split ${second.id}`, `swap ${second.id}`, `close ${second.id}`]);
    assert.equal(
      out.asks.every(a => a.at >= 20000 && a.at < 20400),
      true
    );
    const [place] = out.got;
    assert.match(place.shows, MADE_UP);
    assert.equal(place.props.from, second.id);
    // What the tab's own pane goes by is as it was, and a tab without one has none still.
    if (extra.first) assert.match(seen.own, MADE_UP, 'the test: the tab’s own pane had begun');
    assert.deepEqual([seen.kept.A?.slot ?? null, seen.end.A?.slot ?? null], [seen.own, seen.own]);
    assert.notEqual(place.shows, seen.own);
    assert.deepEqual(
      Object.values(seen.end).filter(record => record.stay || record.unknown),
      [],
      'nothing waits for a pane'
    );
    // (Nothing is read once he closed it, and nothing once the second was replaced.)
    assert.deepEqual([seen.reads[1] - seen.reads[0], seen.reads[3] - seen.reads[2]], [0, 0]);
  });

// -- 18A4 ------------------------------------------------------------------------------------------

test('18A4: the document is behind the layout by more than the two seconds a copy waits, once, then as ever: the pane begins nothing, and is replaced once when the document has it; the key after it is a conversation of its own; with the mod’s files saved in between too', async () => {
  for (const lag of [2500, 4000, 8000])
    for (const does of [[], [{ at: 5000, what: 'reloads' }]]) {
      const sc = { keys: [200, 6000], docLagAt: t => (t < 3000 ? lag : 14) };
      const lines = [];
      const out = await play({
        ...sc,
        held,
        until: 12000,
        does: [
          ...does,
          { at: 2400, what: w => lines.push([w.P[0].v.fresh.line?.split('\n')[0], w.P[0].v.began]) },
        ].sort((a, b) => a.at - b.at),
      });
      const what = JSON.stringify([lag, does]);
      assert.deepEqual(out.problems, [], what);
      assert.deepEqual(lines, [['The new conversation could not be opened yet.', false]], what);
      const keys = out.P.filter(p => p.how === 'key').map(p => p.id);
      assert.deepEqual(
        out.asks.map(said).sort(),
        ['close', 'split', 'swap'].flatMap(name => keys.map(id => `${name} ${id}`)),
        what
      );
      assert.deepEqual(out.places, [1, 1], what);
      assert.deepEqual([out.stayed.length, out.got.length, new Set(out.got.map(p => p.shows)).size], [0, 2, 2], what);
    }
});

test('18A4: the document is read all along and comes with nothing in it for over two seconds after the key: the pane begins nothing; the first whole document has it, and it is replaced once, by this module or the one after it', async () => {
  for (const then of [null, 'reloads', 'restarts'])
    for (const to of [4100, 7600]) {
      const sc = { keys: [1500], unread: [1400, to, 'empty'] };
      const lines = [];
      const out = await play({
        ...sc,
        held,
        until: 13000,
        does: [
          { at: 3600, what: w => lines.push([w.P[0].v.fresh.line?.split('\n')[0], w.P[0].v.began]) },
          ...(then ? [{ at: 7001, what: then }] : []),
        ],
      });
      const what = `${then}, empty until ${to}`;
      assert.deepEqual(out.problems, [], what);
      assert.deepEqual(lines, [['The new conversation could not be opened yet.', false]], what);
      assert.deepEqual(out.asks.map(said), ['split p1', 'swap p1', 'close p1'], what);
      assert.deepEqual([out.places, out.stayed.length, out.got.length], [[1], 0, 1], what);
    }
});

test('18A4: the document is two and a half seconds behind all along: the pane begins nothing, and is replaced once; a key pressed while the document is still behind is replaced too, and no pane with a conversation is touched', async () => {
  const alone = await play({ keys: [200], docLag: 2500, held, until: 12000 });
  assert.deepEqual([alone.problems, alone.places], [[], [1]]);
  assert.deepEqual(alone.asks.map(said), ['split p1', 'swap p1', 'close p1']);
  // (The pane asked for is in the document 2.5 s later, and for a second it is waited
  // for: a key in that time has the first pane asked for once more. A document so far
  // behind was never seen: 14 ms. The pane too many is an empty conversation of its
  // own, so only what (a) to (d) say is held here.)
  for (const pre of [0, 1]) {
    const out = await play({ keys: [200, 6000], docLag: 2500, pre, held, until: 16000 });
    assert.deepEqual(out.problems, [], `beside ${pre}`);
    assert.equal(out.open.filter(p => p.kind === 'new').length, 0);
    assert.equal(
      out.places.every(n => n >= 1),
      true
    );
    assert.equal(new Set(out.got.map(p => p.shows)).size, out.got.length);
  }
});

// -- the reads end ---------------------------------------------------------------------------------

// The cases in which a pane made with `new` stays: `most` reads from one copy's start
// to its last (in its first two seconds every 60 ms where the core answers, every half
// second where it does not; at each later try once, and every 60 ms for the second in
// which a pane asked for is awaited).
// (Counted for one copy: 39, 9, 39, 129, 39, 39. The fourth was 124: the second in
// which a pane asked for is awaited ends by a document that was ASKED for after it,
// 25A7, which is one read more for each of the six asks.)
// (25A7: "the split refused" was a door of its own, 39 reads: `run` threw, which no
// app does. A split the app refuses is one that makes no pane, and nothing says so.)
const STAYS = {
  'the document unread (herdr-core says no)': [{ unread: [0, 1e9, 'throw'] }, 40],
  'the document unread (no answer)': [{ unread: [0, 1e9, 'deaf'] }, 10],
  'the document with nothing in it': [{ unread: [0, 1e9, 'empty'] }, 40],
  'the split making no pane': [{ fail: { split: 'deaf' } }, 131],
  'the close doing nothing': [{ fail: { close: 'deaf' } }, 40],
  // (A pane was asked for, and is awaited for as long as no document says more.)
  'the core away once the split is asked': [{ unread: [1535, 1e9, 'throw'] }, 40],
};
// What follows the key at 1500, with when the last copy is made.
const AFTER = {
  'nothing more': [{}, 1500],
  'the mod’s files saved ten seconds on': [{ does: [{ at: 11500, what: 'reloads' }] }, 11500],
  'the app started again ten seconds on': [{ does: [{ at: 11500, what: 'restarts' }] }, 11500],
  'a key ten seconds on, which stays too': [{ keys: [1500, 11500] }, 11500],
};

for (const [door, [sc, most]] of Object.entries(STAYS))
  test(`the reads end: ${door}, and so it stays: the document is read for a minute after the last copy was made, a bounded number of times, and never again`, async () => {
    for (const [next, [more, last]] of Object.entries(AFTER)) {
      const what = `${door}, ${next}`;
      const reads = [];
      const count = w => reads.push(w.reads());
      const out = await play({
        keys: [1500],
        ...sc,
        ...more,
        held,
        until: last + 80000,
        does: [
          ...(more.does ?? []),
          { at: last - 1, what: count },
          { at: last + 62500, what: count },
          { at: last + 80000, what: count },
        ].sort((a, b) => a.at - b.at),
      });
      assert.deepEqual(out.problems, [], what);
      const [before, minute, end] = reads;
      assert.equal(end, minute, `${what}: ${end - minute} reads after the first minute`);
      const copies = more.keys ? 2 : 1;
      assert.equal(minute - before > 5, true, `${what}: ${minute - before} reads`);
      assert.equal(minute - before <= most * copies, true, `${what}: ${minute - before} reads in the last copy’s minute`);
      assert.equal(out.open.filter(p => p.kind === 'new').length, copies, what);
      assert.equal(
        out.open.filter(p => p.kind === 'new').every(p => !p.v.began && !p.v.session && p.v.fresh.over),
        true,
        what
      );
      // Its clock has stopped. (The one a copy that does not run keeps, for the
      // stand-ins of panes that do not run, goes on: main.js `init`.)
      assert.deepEqual(
        out.open.filter(p => p.kind === 'new').map(p => p.cx.every()),
        Array(copies).fill([1000]),
        what
      );
    }
  });
