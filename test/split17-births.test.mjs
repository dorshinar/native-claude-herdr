// tools/test.sh node test/split17-births.test.mjs
// 17H2 to 17H4, 17R2 to 17R4: several panes born of a split key at once (mod/newpane.js).
// A small model of the app, with the real pane in it (mod/main.js): a copy's `init` runs
// when the app makes its pane (a key's at the key, a split's `eps` ms after the mod asked),
// the pane is listed `lat` ms later (plus up to `jit`), never before a pane the app made
// earlier, and has the keyboard from then on; a close lands `closeMs` later and stops the
// copy's clock. Time moves a millisecond at a time.
// What must hold:
//  (a) no pane is closed, split or swapped away but a pane of a copy made with `new` that
//      began nothing;
//  (b) no conversation is shown twice in a tab; N keys are N new conversations, each in a
//      pane of its own, and nothing else changed;
//  (c) nothing is blank for more than two seconds;
//  (d) a held key: ten births 33 ms apart, each listed 65 to 85 ms after its `init`, the
//      panes asked for made 1 ms after the ask: ten panes, ten conversations.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, elsewhere, holdClock } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const held = holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll } = await import('../mod/agent.js');
const { FIND_MS, bornAnew } = await import('../mod/newpane.js');

const LEFT =
  'The new conversation is in the pane beside this one. This pane can be closed.';
const SPARE =
  'This pane has no conversation of its own. Close it, or press the key again.';
const turns = async (n = 20) => {
  for (let turn = 0; turn < n; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
function seeded(seed) {
  let s = seed >>> 0;
  const next = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  next.int = (from, to) => from + Math.floor(next() * (to - from + 1));
  next.pick = list => list[Math.floor(next() * list.length)];
  return next;
}
const kindOf = props =>
  props?.slot ? 'slot' : props?.new ? 'new' : props?.fixture ? 'slot' : 'tab';

// One run of the app. `sc`:
//   keys: [ms…] when a split key is pressed (in the pane that has the keyboard then);
//   eps, lat, jit, closeMs: the app's delays (above); refresh: the app's list of panes
//     changes only every so many ms (several panes are then listed at once);
//   shuffled: the app lists a new pane at any place among the others, not last;
//   pre: panes with a slot of their own that are there; first: a pane without props too;
//   fail: { split | swap | close: 'throw' | 'deaf' };
//   start: { late, loaded }: every pane named in `left` (tabs of leftover `new` panes),
//     `pre` and `first` is made as the app makes them at its start: listed at `init`, or
//     (`late`) `lat` ms after; `loaded`: the module was loaded in that moment;
//   does: [{ at, what: 'closes' | 'switches' | 'reloads' }]: he closes the pane he was in
//     at the first key, goes to the other tab, or the mod's files are saved.
// → { P: every pane of the mod, asks, problems: what broke (a) to (c), … }
async function play(sc) {
  const rand = seeded(sc.seed ?? 1);
  const far = farSide();
  const keeps = appKeeps();
  const eps = sc.eps ?? 1;
  const lat = sc.lat ?? 75;
  const jit = sc.jit ?? 0;
  const refresh = sc.refresh ?? 1;
  const closeMs = sc.closeMs ?? 2;
  bornAnew(sc.start?.loaded ? held.now : undefined);
  const T0 = held.now;
  const P = [];
  const due = [];
  const asks = [];
  const problems = [];
  let running = null;
  let count = 0;
  let listedLast = 0;
  let between = 0; // keys whose copy was made between a split's ask and that pane's copy
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/space',
      tabs: [
        { id: 'A', active: true },
        { id: 'B', active: false },
      ],
    },
  ];
  globalThis.__panes = [
    { pane: 'pT', terminal: 't1', tab: 'A', cwd: '/term', focused: true },
    { pane: 'pU', terminal: 't2', tab: 'B', cwd: '/b', focused: false },
  ];
  globalThis.__terminals = [
    { address: 't1', state: 'live', labels: {} },
    { address: 't2', state: 'live', labels: {} },
  ];
  globalThis.__shared = {};
  const focus = name => {
    const at = globalThis.__panes.find(x => x.pane === name);
    if (!at) return;
    for (const other of globalThis.__panes) other.focused = other.pane === name;
    for (const tab of globalThis.__spaces[0].tabs)
      tab.active = tab.id === at.tab;
    globalThis.__focused = {
      space: 'sp',
      tab: at.tab,
      pane: name,
      terminal: at.terminal ?? null,
    };
  };
  focus('pT');
  const shown = () => globalThis.__spaces[0].tabs.find(tab => tab.active).id;
  const list = p => {
    if (p.gone !== null || p.listed !== null) return;
    p.listed = held.now - T0;
    const row = { pane: p.id, mod: 'my-claude', tab: p.tab, focused: false };
    const at = sc.shuffled
      ? rand.int(0, globalThis.__panes.length)
      : globalThis.__panes.length;
    globalThis.__panes.splice(at, 0, row);
    if (!sc.start || p.how !== 'start') focus(p.id);
  };
  const copyFor = p => {
    const cx = context();
    cx.started = true;
    const v = new MyClaude();
    globalThis.__props = p.props ?? undefined;
    Object.assign(p, { v, cx, copy: keeps.copy(p.props) });
    p.copy.run(() => v.init({}, cx));
  };
  const make = (props, tab, how) => {
    const p = {
      id: `p${(count += 1)}`,
      kind: kindOf(props),
      props,
      tab,
      how,
      made: held.now - T0,
      listed: null,
      gone: null,
      by: null,
      blank: 0,
      began: false,
    };
    P.push(p);
    copyFor(p);
    return p;
  };
  // Listed later, not before a pane made earlier, and when the app's list next changes.
  const lists = p => {
    let at = Math.max(
      held.now + lat + (jit ? rand.int(0, jit) : 0),
      listedLast
    );
    if (refresh > 1) at = T0 + Math.ceil((at - T0) / refresh) * refresh;
    listedLast = at;
    due.push({ at, f: () => list(p) });
  };
  const alive = () => P.filter(p => p.gone === null);
  const close = (name, by) => {
    const row = globalThis.__panes.find(x => x.pane === name);
    if (!row) return;
    globalThis.__panes = globalThis.__panes.filter(x => x.pane !== name);
    const p = P.find(x => x.id === name);
    if (p) {
      Object.assign(p, { gone: held.now - T0, by, began: Boolean(p.v.began) });
      // (a) what the mod closes is a pane of a copy made with `new` that began nothing.
      if (by !== 'him' && (p.kind !== 'new' || p.began))
        problems.push(
          `(a) ${by} closed ${name}, a ${p.kind} pane${p.began ? ' that had begun' : ''}`
        );
      p.v.session?.close();
      p.v.keyboard.close();
    } else if (by !== 'him')
      problems.push(`(a) ${by} closed ${name}, no pane of the mod`);
    if (row.focused)
      focus(globalThis.__panes.findLast(x => x.tab === row.tab)?.pane);
  };
  globalThis.__ran = {
    push([name, args = {}]) {
      const by = running?.id ?? null;
      asks.push({ name, args, by, at: held.now - T0 });
      const of = P.find(p => p.id === args.pane);
      if (!of || of.kind !== 'new' || of.v.began)
        problems.push(
          `(a) ${name} of ${args.pane}, no pane of a copy made with \`new\` that began nothing`
        );
      const how = sc.fail?.[name.slice(5)];
      if (how === 'throw') throw new Error(`${name}: refused`);
      if (how === 'deaf') return;
      if (name === 'pane.split') {
        const tab = globalThis.__panes.find(x => x.pane === args.pane)?.tab;
        if (!tab) return;
        const keysBefore = P.filter(p => p.how === 'key').length;
        due.push({
          at: held.now + eps,
          f: () => {
            between += P.filter(p => p.how === 'key').length - keysBefore;
            lists(
              Object.assign(make(args.props, tab, 'split'), { of: args.pane })
            );
          },
        });
      }
      if (name === 'pane.swap') {
        const target = P.find(p => p.id === args.target);
        if (target?.how !== 'split')
          problems.push(
            `(a) ${args.pane} trades places with ${args.target}, no pane the mod asked for`
          );
      }
      if (name === 'pane.close')
        due.push({ at: held.now + closeMs, f: () => close(args.pane, by) });
    },
  };
  // -- what is there before the keys
  const before = [];
  for (let n = 0; n < (sc.pre ?? 0); n += 1)
    before.push([{ slot: `pre${n}`, cwd: `/pre${n}` }, 'A']);
  if (sc.first) before.push([null, 'A']);
  for (const tab of sc.left ?? []) before.push([{ new: true }, tab]);
  if (sc.start?.order === 'leftovers first') before.reverse();
  for (const [props, tab] of before) {
    if (sc.start?.late) lists(make(props, tab, 'start'));
    else {
      // (The app lists it, then makes its copy.)
      const id = `p${count + 1}`;
      globalThis.__panes.push({
        pane: id,
        mod: 'my-claude',
        tab,
        focused: false,
      });
      Object.assign(make(props, tab, 'start'), { listed: 0 });
    }
  }
  const keys = [...(sc.keys ?? [])];
  const does = [...(sc.does ?? [])];
  let wasIn = null;
  const frame = p =>
    p.copy.run(() => {
      p.drawn = p.v.render(p.cx);
    });
  const happens = () => {
    for (;;) {
      const at = due.findIndex(x => x.at <= held.now);
      if (at < 0) break;
      due.splice(at, 1)[0].f();
    }
  };
  // In each millisecond: what the app has due, the keys, what he does, the copies'
  // clocks, what the app has due by those, the frames.
  for (let t = 0; t <= (sc.until ?? 6000); t += 1) {
    happens();
    while (keys.length && keys[0] <= t) {
      keys.shift();
      const at = globalThis.__panes.find(x => x.focused);
      wasIn ??= at.pane;
      lists(make({ new: true, ...sc.given }, at.tab, 'key'));
    }
    while (does.length && does[0].at <= t) {
      const { what } = does.shift();
      if (what === 'closes' && wasIn) close(wasIn, 'him');
      if (what === 'switches') focus(shown() === 'A' ? 'pU' : 'pT');
      if (what === 'reloads') {
        // The mod's files are saved: every copy is made anew, in a module loaded now.
        for (const p of alive()) {
          p.v.session?.close();
          p.v.keyboard.close();
        }
        forgetAll();
        bornAnew(held.now);
        for (const p of alive()) copyFor(p);
      }
    }
    for (const p of alive()) {
      if (p.kind === 'slot') continue;
      running = p;
      p.copy.run(() => p.cx.elapse(0));
      running = null;
    }
    happens();
    for (const p of alive()) {
      // (Only what is in the tab that is shown is drawn.)
      if (p.kind === 'slot' || p.listed === null || p.tab !== shown()) continue;
      if (t % 16 === 0) frame(p);
      // (c) how long a pane on screen has said and shown nothing.
      if (p.kind === 'new' && p.v.fresh && !p.v.fresh.left)
        p.blank = held.now - T0 - p.made;
    }
    held.now += 1;
    if (t % 50 === 0) await turns(8);
  }
  await turns();
  // -- what he ends with
  const open = alive().filter(p => p.listed !== null);
  for (const p of open) {
    const said =
      p.kind === 'slot' ? [] : texts(p.copy.run(() => p.v.render(p.cx)));
    p.line = said.includes(LEFT)
      ? 'left'
      : said.includes(SPARE)
        ? 'spare'
        : null;
    p.shows = p.kind === 'slot' ? p.props.slot : p.v.began ? p.v.slot : null;
    if (p.kind !== 'slot' && !p.line && !p.v.began && p.tab === shown())
      problems.push(`(c) ${p.id} is blank at the end`);
  }
  for (const p of P)
    if (p.blank > FIND_MS + 40)
      problems.push(`(c) ${p.id} was blank for ${p.blank} ms`);
  for (const tab of ['A', 'B']) {
    const slots = open.filter(p => p.tab === tab && p.shows).map(p => p.shows);
    for (const slot of new Set(slots))
      if (slots.filter(s => s === slot).length > 1)
        problems.push(
          `(b) the conversation ${slot} is shown ${slots.filter(s => s === slot).length} times in tab ${tab}`
        );
  }
  const out = {
    P,
    open,
    asks,
    problems,
    between,
    asked: far.asked,
    // The keys' panes that are still there (no conversation of their own), and the
    // panes with a conversation of their own that the keys got.
    stayed: open.filter(p => p.how === 'key'),
    got: open.filter(p => p.how === 'split'),
    others: asks.filter(a => a.by !== a.args.pane).length,
    listed: globalThis.__panes.map(x => x.pane),
  };
  for (const p of alive()) {
    p.v.session?.close();
    p.v.keyboard.close();
  }
  forgetAll();
  bornAnew();
  elsewhere();
  keeps.restart();
  keeps.end();
  for (const name of [
    '__panes',
    '__spaces',
    '__shared',
    '__props',
    '__terminals',
    '__focused',
    '__ran',
  ])
    globalThis[name] = undefined;
  return out;
}

// N keys are N conversations, each in a pane of its own, and nothing else changed.
function asAsked(out, sc, what) {
  assert.deepEqual(out.problems, [], what);
  const keys = sc.keys.length;
  assert.deepEqual(
    [
      out.got.length,
      out.stayed.length,
      new Set(out.got.map(p => p.shows)).size,
    ],
    [keys, 0, keys],
    `${what}: ${keys} keys, ${out.got.length} panes with a conversation of their own, ${out.stayed.length} of the keys' own panes still there`
  );
  // (Each key's own pane went by the close its own copy asked for, once the pane in its
  // place was listed: split, swap, close for each.)
  assert.equal(out.asks.length, 3 * keys, what);
  const there = out.open.filter(p => p.how === 'start').length;
  assert.equal(
    there,
    (sc.pre ?? 0) + (sc.first ? 1 : 0) + (sc.left?.length ?? 0),
    what
  );
  assert.equal(out.listed.includes('pT'), true, what);
}

const every = (n, ms, from = 300) =>
  Array.from({ length: n }, (_, i) => from + i * ms);

// -- the reviewers' cases ---------------------------------------------------------------------------

test('17H2: a key’s copy is made between the ask for a pane and that pane’s copy (keys 21 ms apart, the pane made 2 ms after the ask; 60 ms apart, made after 60): which of the two the app lists first is not known, so neither is told: no pane of a conversation is split or closed; the key’s pane keeps to its tab, and the old pane still goes', async () => {
  // K1 at 200 is listed at 205 and asks at 220; the pane asked for is made at 222. K2
  // at 221 is in between. (The app of this file lists the key's pane first; the app
  // of the other reviewer's model the pane asked for.)
  for (const [sc, tabs] of [
    [{ keys: [200, 221], eps: 2, lat: 5 }, [null, true]],
    [{ keys: [200, 260], eps: 60, lat: 20 }, [null, true]],
    [{ keys: [200, 260], eps: 60, lat: 20, first: true }, ['spare', false]],
  ]) {
    const out = await play({ ...sc, until: 4000 });
    const what = JSON.stringify(sc);
    assert.deepEqual(out.problems, [], what);
    assert.equal(out.between, 1, what);
    const elder = out.P.find(x => x.how === 'key').id;
    assert.deepEqual(
      out.asks.map(a => [a.name, a.args.pane, a.by]),
      [
        ['pane.split', elder, elder],
        ['pane.close', elder, elder],
      ],
      `${what}: no swap: the pane asked for is there, and which one it is is not said`
    );
    const [kept] = out.stayed;
    assert.deepEqual([out.got.length, out.stayed.length], [1, 1], what);
    assert.deepEqual([kept.line, kept.v.began], tabs, what);
  }
});

test('a key just before the ask for a pane, or just after that pane’s copy was made: each copy takes its own pane, in the order the copies were made', async () => {
  for (const sc of [
    { keys: [200, 220], eps: 2, lat: 5 },
    { keys: [200, 280], eps: 60, lat: 20, first: true },
    { keys: [300, 340], eps: 2, lat: 25 },
  ]) {
    const out = await play({ ...sc, until: 4000 });
    asAsked(out, sc, JSON.stringify(sc));
    assert.equal(
      out.others,
      0,
      'every command by the copy whose pane it names'
    );
  }
});

test('17H3, 17R2: the app’s start, the panes listed after the copies were made: a leftover `new` copy of another tab takes no pane of the tab he is in for its own', async () => {
  for (const order of ['leftovers last', 'leftovers first'])
    for (const [what, sc] of [
      ['one pane with a slot there', { pre: 1, left: ['B'] }],
      ['a pane without props there', { first: true, left: ['B'] }],
      ['two with a slot, the leftover among them', { pre: 2, left: ['A'] }],
    ]) {
      const out = await play({
        ...sc,
        lat: 30,
        start: { late: true, order },
        until: 4000,
      });
      assert.deepEqual(
        out.asks,
        [],
        `${what}, ${order}: the app is asked for nothing`
      );
      assert.deepEqual(out.problems, [], `${what}, ${order}`);
      assert.equal(out.open.length, out.P.length, 'every pane is still there');
    }
});

test('17R2: a copy made with `new` in the first three seconds after the module was loaded is one the app brought back: it takes no pane, alone or not; later it is a key’s', async () => {
  // (Alone, listed late: nothing else says that no key made it.)
  const back = await play({
    left: ['A'],
    lat: 30,
    start: { late: true, loaded: true },
    until: 4000,
  });
  assert.deepEqual(back.asks, []);
  assert.deepEqual(back.problems, []);
  const early = await play({
    keys: [2900],
    start: { loaded: true },
    until: 6000,
  });
  assert.deepEqual(
    early.asks,
    [],
    'a key in those seconds: its pane goes by its tab'
  );
  assert.deepEqual(
    [early.stayed.length, early.stayed[0].shows !== null],
    [1, true]
  );
  const sc = { keys: [3100], start: { loaded: true }, until: 6000 };
  asAsked(await play(sc), sc, 'a key after them');
});

test('17H4, 17R3: three and more births at the rate a held key repeats: as many conversations as keys, none shown twice, no pane left over', async () => {
  for (const sc of [
    { keys: [300, 333, 366], lat: 12, eps: 2 },
    { keys: [300, 333, 366], lat: 12, eps: 2, first: true },
    { keys: every(5, 40), lat: 30, eps: 1, first: true },
    { keys: every(8, 35), lat: 15, eps: 1, first: true },
    { keys: every(10, 47), lat: 12, eps: 3 },
  ]) {
    const out = await play({ ...sc, until: 5000 });
    asAsked(out, sc, JSON.stringify(sc));
    assert.equal(
      out.others,
      0,
      'every command by the copy whose pane it names'
    );
  }
});

test('17H4: a leftover `new` pane that was listed at its `init` holds no key’s birth up: the key’s pane is replaced at once, and the leftover goes on by its tab', async () => {
  for (const keys of [[300], [1900], [300, 600], [300, 800, 1300]]) {
    const sc = { keys, lat: 5, eps: 2, left: ['A'] };
    const out = await play({ ...sc, until: 7000 });
    asAsked(out, sc, JSON.stringify(keys));
    const closes = out.asks.filter(a => a.name === 'pane.close').map(a => a.at);
    assert.equal(
      closes.every((at, n) => at - keys[n] < 100),
      true,
      `each key’s pane went within a tenth of a second: ${closes}`
    );
    const [leftover] = out.open.filter(p => p.how === 'start');
    assert.equal(leftover.v.began, true, 'the leftover is the tab’s pane');
  }
});

test('(d) a held key at the app’s timings as they were seen: ten births 33 ms apart, each listed 65 to 85 ms after its `init`, the panes asked for made 1 ms after the ask: ten panes, ten conversations', async () => {
  // At one latency for every pane no two are listed in the same moment.
  for (const lat of [65, 75, 85])
    for (const first of [false, true])
      for (const ms of [33, 47]) {
        const sc = { keys: every(10, ms), lat, eps: 1, first };
        const out = await play({ ...sc, until: 3000 });
        asAsked(out, sc, JSON.stringify(sc));
        assert.equal(out.others, 0);
      }
  // Each pane at a latency of its own: now and then three are listed in one moment,
  // a key's pane and two panes asked for. Where the last of the three is not the one
  // of another kind than the two before it, the two eldest are not told apart (the
  // app's order of panes it lists at once was not seen): that key's pane keeps to its
  // tab, and nothing else is touched. Twice in these twelve.
  let kept = 0;
  for (let seed = 1; seed <= 12; seed += 1)
    for (const first of [false, true]) {
      const sc = { keys: every(10, 33), lat: 65, jit: 20, eps: 1, first, seed };
      const out = await play({ ...sc, until: 3000 });
      const what = `seed ${seed}${first ? ', a pane without props there' : ''}`;
      assert.deepEqual(out.problems, [], what);
      assert.equal(out.between, 0, what);
      assert.equal(out.got.length + out.stayed.length, 10, what);
      assert.equal(out.stayed.length <= 1, true, what);
      // (Without a pane of the tab before it, it is the tab's: ten conversations.)
      assert.deepEqual(
        out.stayed.map(p => [p.line, p.v.began]),
        out.stayed.map(() => (first ? ['spare', false] : [null, true])),
        what
      );
      kept += out.stayed.length;
      if (!out.stayed.length) asAsked(out, sc, what);
      assert.equal(
        Math.max(...out.P.map(p => p.blank)) < 600,
        true,
        'none blank for long'
      );
    }
  assert.equal(kept, 4, 'two seeds of the twelve, with and without a pane of the tab');
});

test('17R4: a pane that gets no conversation of its own, beside the pane that shows the tab’s: it begins nothing and says so; alone, it is the tab’s pane', async () => {
  // (The split fails: what is left to the copy is its tab.)
  const beside = await play({
    keys: [300],
    first: true,
    fail: { split: 'throw' },
    until: 4000,
  });
  assert.deepEqual(beside.problems, []);
  const [pane] = beside.stayed;
  assert.deepEqual(
    [pane.line, pane.shows, pane.v.began, pane.v.session],
    ['spare', null, false, null]
  );
  const alone = await play({
    keys: [300],
    fail: { split: 'throw' },
    until: 4000,
  });
  assert.deepEqual(alone.problems, []);
  assert.deepEqual(
    [alone.stayed[0].line, alone.stayed[0].v.began],
    [null, true]
  );
  // Two that get none, and no pane of the tab before them: the first is the tab's pane,
  // the second says the line.
  const two = await play({
    keys: [300, 700],
    fail: { split: 'deaf' },
    until: 5000,
  });
  assert.deepEqual(two.problems, []);
  assert.deepEqual(two.stayed.map(p => p.line).sort(), [null, 'spare']);
});

// -- walks ------------------------------------------------------------------------------------------

// The app as it is taken to be, with its delays drawn at random; then what he does.
function drawn(rand, over = {}) {
  const n = rand.int(1, 10);
  const keys = [];
  for (let at = 700, i = 0; i < n; i += 1, at += rand.int(20, 200))
    keys.push(at);
  return {
    keys,
    lat: rand.pick([0, 1, 5, 20, 65, 75, 85, 150, 300, 500]),
    jit: rand.pick([0, 0, 20]),
    eps: rand.pick([0, 1, 1, 2, 10, 60]),
    refresh: rand.pick([1, 1, 16, 50]),
    closeMs: rand.pick([0, 2, 30, 80]),
    pre: rand.int(0, 3),
    first: rand() < 0.4,
    seed: rand.int(1, 1e6),
    ...over,
  };
}
const until = sc => sc.keys.at(-1) + 6500;
// One pane is listed at a time (no two in one moment of the app's list, at one latency
// for all): every key is told but one made between an ask and its pane. Else several
// are listed at once, and a key's pane among three is not always told.
const single = sc => sc.refresh === 1 && !sc.jit;
const tally = {
  single: { runs: 0, keys: 0, between: 0, kept: 0 },
  atOnce: { runs: 0, keys: 0, between: 0, kept: 0 },
  others: 0,
};

for (let part = 0; part < 6; part += 1)
  test(`walk ${part + 1} of 6: 1 to 10 keys 20 to 200 ms apart, listed after 0 to 500 ms, the pane asked for made after 0 to 60 ms, beside 0 to 3 panes with a slot and a pane without props: (a), (b), (c); as many conversations as keys but for the keys made between an ask and its pane`, async () => {
    const rand = seeded(1700 + part);
    for (let run = 0; run < 14; run += 1) {
      const sc = drawn(rand);
      const out = await play({ ...sc, until: until(sc) });
      const what = JSON.stringify(sc);
      assert.deepEqual(out.problems, [], what);
      const of = single(sc) ? tally.single : tally.atOnce;
      of.runs += 1;
      of.keys += sc.keys.length;
      of.between += out.between;
      of.kept += out.stayed.length;
      tally.others += out.others;
      // Every key's pane went, or kept to its tab and said so (`problems`: none is
      // blank): where one pane is listed at a time, never more of those than keys the
      // app made in between.
      if (single(sc))
        assert.equal(
          out.stayed.length <= out.between,
          true,
          `${what}: ${out.stayed.length} key panes left, ${out.between} keys in between`
        );
      assert.equal(out.got.length, sc.keys.length - out.stayed.length, what);
      assert.equal(
        new Set(out.got.map(p => p.shows)).size,
        out.got.length,
        what
      );
      assert.equal(
        out.open.filter(p => p.how === 'start').length,
        sc.pre + (sc.first ? 1 : 0),
        what
      );
      if (single(sc) && !out.between) asAsked(out, sc, what);
    }
  });

test('the walks ran: every command was asked by the copy whose pane it names', () => {
  assert.equal(tally.single.runs + tally.atOnce.runs, 84);
  assert.equal(tally.single.runs > 20, true);
  assert.equal(tally.others, 0);
  console.log(`walks: ${JSON.stringify(tally)}`);
});

for (let part = 0; part < 3; part += 1)
  test(`walk of what goes wrong ${part + 1} of 3: the app’s split, swap or close throws or does nothing; he closes the pane he was in, or changes the tab; the mod’s files are saved in the middle; the app’s order of its list is any: (a), (c), and no conversation twice`, async () => {
    const rand = seeded(2900 + part);
    for (let run = 0; run < 14; run += 1) {
      const kind = rand.pick([
        'fail',
        'fail',
        'closes',
        'switches',
        'reloads',
        'shuffled',
      ]);
      const sc = drawn(rand, { lat: rand.pick([0, 5, 65, 85, 300]) });
      if (kind === 'fail')
        sc.fail = {
          [rand.pick(['split', 'swap', 'close'])]: rand.pick(['throw', 'deaf']),
        };
      else if (kind === 'shuffled') sc.shuffled = true;
      else sc.does = [{ at: rand.int(700, sc.keys.at(-1) + 400), what: kind }];
      const out = await play({ ...sc, until: until(sc) + 3000 });
      const what = JSON.stringify(sc);
      // (After a close that the app does not carry out the old pane stays and says so:
      // not blank. A copy the mod's files being saved made anew is the app's.)
      assert.deepEqual(out.problems, [], what);
      if (kind === 'shuffled' && single(sc) && !out.between)
        asAsked(out, sc, what);
      if (kind === 'fail' && sc.fail.swap && single(sc) && !out.between) {
        assert.deepEqual(
          [out.got.length, out.stayed.length],
          [sc.keys.length, 0],
          what
        );
      }
      if (kind === 'fail' && sc.fail.close)
        assert.deepEqual(
          out.stayed.map(p => p.line),
          out.stayed.map(() => 'left'),
          what
        );
    }
  });

test('walk of the app’s start with leftover `new` panes, listed at `init` or after, the module loaded then or long before, with and without keys behind: nothing is closed but a key’s own pane, nothing is shown twice, nothing stays blank', async () => {
  const rand = seeded(4100);
  for (let run = 0; run < 16; run += 1) {
    const sc = {
      left: Array.from({ length: rand.int(1, 2) }, () => rand.pick(['A', 'B'])),
      pre: rand.int(0, 2),
      first: rand() < 0.5,
      lat: rand.pick([5, 30, 85, 300]),
      eps: rand.pick([1, 2, 10]),
      start: {
        late: rand() < 0.5,
        loaded: rand() < 0.5,
        order: rand.pick(['leftovers last', 'leftovers first']),
      },
      keys:
        rand() < 0.5
          ? []
          : every(rand.int(1, 3), rand.int(40, 400), rand.int(700, 4000)),
      seed: rand.int(1, 1e6),
    };
    const out = await play({ ...sc, until: 9000 });
    const what = JSON.stringify(sc);
    assert.deepEqual(out.problems, [], what);
    // What was there at the start is there at the end, but a leftover that was not
    // listed when its copy was made, alone of its kind and long after the module was
    // loaded: nothing tells it from a key's (it gets a conversation of its own).
    const gone = out.P.filter(p => p.how === 'start' && p.gone !== null);
    assert.equal(
      gone.every(p => p.kind === 'new' && sc.start.late && !sc.start.loaded),
      true,
      what
    );
  }
});
