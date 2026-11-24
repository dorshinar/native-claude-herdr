// An app small enough to read in one go, with the real pane in it (mod/main.js), for the
// tests of panes born of a split key (mod/newpane.js). Import a register module first.
// One model holds what the mod can see of the app:
// - the layout: what each tab holds, in order. A key's pane and a pane the mod asks for
//   are in it at once, behind the pane they were split off; a swap trades two places; a
//   close lands `closeMs` later and stops the copy's clock;
// - the room each pane has, as a part of its tab's width: a pane split off another has
//   half of that one's, and leaves it the other half; a swap trades two places, and the
//   room stays with the place (as core.mjs has the size); the room of a pane that
//   closes goes to the pane BEFORE it (seen live: a pane asked for behind the key's
//   pane, which then closed, was left a quarter of the tab wide). The app carries out
//   what it is asked in the order it was asked: a pane it was asked to close is traded
//   with nothing;
// - the machine's document of that layout (`doc.get` of "herdr-app" through `hc
//   connect`): every block with its id and the props it was made with. It is behind the
//   layout by `docLag` ms, and a read of it answers `readMs` later; a read asked in
//   `slow`'s time answers that much later still, with the document as herdr-core had it
//   when it read (`readMs` after the ask): a read asked after it may answer before it,
//   with a newer document (a read is a process, `hc connect`, and nothing says in what
//   order two of them come back);
// - the app's list of panes (`panes()`): a pane is in it `lat` ms after its copy was
//   made (plus up to `jit`; with `refresh`, only when the list next changes), and has
//   the keyboard there from then on;
// - the copies: a key's is made at the key, the copy of a pane the mod asked for `eps`
//   ms after the ask.
// Time moves a millisecond at a time. `play(sc)` runs one scenario and says what broke:
//  (a) no pane is split, swapped away or closed by the mod but a pane made with `new`
//      whose copy began nothing, nor any copy of it before that one (the mod's files
//      saved, the app's start: `hadBegun`); such a pane may be named once more for as
//      long after it went as a document can still have it (`again`);
//  (b) no conversation is shown twice in a tab;
//  (c) no pane on screen is blank for more than two seconds;
//  (d) no copy of a pane made with `new` ever begins a conversation, has a session or
//      shows a box;
//  (e) the room of a pane the mod asks to be closed goes to a pane asked for in its
//      place, as the layout stands at the ask (where the app does the trades it is
//      asked for).
import { farSide } from './far.mjs';
import { appKeeps } from './keeps.mjs';
import { context, elsewhere } from './pane.mjs';
import { texts } from './tree.mjs';

const { default: MyClaude } = await import('../../mod/main.js');
const { forgetAll } = await import('../../mod/agent.js');
// (Both are the document's side of newpane.js: a module without them is one that never
// reads it, and its tests are to fail by what he ends with, not here.)
const { WAIT_MS = 2000, bornAnew = () => {} } =
  await import('../../mod/newpane.js');

export const LEFT =
  'The new conversation is in the pane beside this one. This pane can be closed.';
export const SPARE =
  'This pane has no conversation of its own. Close it, or press the key again.';
// (Its first line, while it is tried again; with what stood in the way after "yet".)
export const WAITS = /^The new conversation could not be opened yet(: [^.]+)?\.$/;
// What a pane says of itself in a frame's texts: 'left', 'spare' (it is tried no more),
// 'waits' (it is tried again), or null.
export const lineOf = said =>
  said.includes(LEFT)
    ? 'left'
    : said.includes(SPARE)
      ? 'spare'
      : said.some(text => WAITS.test(text))
        ? 'waits'
        : null;
export const MADE_UP = /^p[0-9a-f]{12}$/;

export const turns = async (n = 20) => {
  for (let turn = 0; turn < n; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
export function seeded(seed) {
  let s = seed >>> 0;
  const next = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  next.int = (from, to) => from + Math.floor(next() * (to - from + 1));
  next.pick = list => list[Math.floor(next() * list.length)];
  return next;
}
const kindOf = props => (props?.slot ? 'slot' : props?.new ? 'new' : 'tab');
const copied = value => JSON.parse(JSON.stringify(value));

// `sc`:
//   keys: [ms…] when a split key is pressed, in the pane he is in then; given: the
//     props the key's panes are made with (default { new: true });
//   eps, lat, jit, refresh, docLag, readMs, closeMs: the app's delays (above);
//   docLagAt: how far behind the document is for what changes at that ms, where that
//     is not the same all along;
//   machine: the space's machine;
//   second: a second space of the same machine that is not the one in front, with one
//     tab, 'C', and a terminal with no folder in it: { folder, machine };
//   pre: panes with a slot of their own that are there (a number, or their props);
//   first: a pane without props too; left: the tabs of `new` panes that are there (the
//     app brought them back: their copies are made at the start, as every copy is);
//   fail: { split | swap | close: 'deaf' }: the app does not carry that command out, and
//     says nothing: a mod's `run` answers nothing whatever becomes of the command (seen
//     live, pass 24: the ledger's "Live looks after term24"), so what the app refused is
//     known by its lists alone. ('throw', a refusal said at once by `run` itself, was
//     this stand-in's own: no app was seen to do it. The word is still taken, for the
//     seeds that drew it, and is 'deaf'.)
//   slow: [from, to, ms, how]: a read of the document asked in those ms answers `ms`
//     later than `readMs`: late on its way back, with the document as it was `readMs`
//     after the ask; with 'out', late on its way to herdr-core, with the document as it
//     is when the answer comes. Or a list of such times;
//   slack: how much longer than two seconds a pane may be blank (150 ms: the frames in
//     which it looks at its tab, and waits for a pane beside it to begin);
//   unread: [from, to, how]: in those ms the document cannot be read ('throw': herdr-core
//     says no; 'deaf': it never answers), or comes with nothing in it ('empty');
//   does: [{ at, what }]: 'closes' (he closes the pane he was in at the first key),
//     'switches' (he goes to the other tab), 'reloads' (the mod's files are saved: every
//     copy is made anew, and the module holds nothing), 'restarts' (the app ends and
//     starts: the same, and its panes come back with the ids they had; with `dark`, it
//     lists none of the mod's panes for that many ms; a read of the document that the
//     module before asked and that has not answered yet never answers: here one module
//     stands for the one before and the one after (`bornAnew`), and an answer to the
//     old one would be taken by the new; the app's own word at a reload is "a reload
//     stranded script tasks that will never settle"), or a function of the world
//     (`world.closes(id)`: he closes that pane);
//   held: the test's clock (stubs/pane.mjs `holdClock`).
// → { P: every pane of the mod, open: the ones still there, asks: what the mod asked the
//     app, problems, reads: how often the document was read, got: the panes asked for
//     that are there, stayed: the keys' own panes that are, room: how wide each pane
//     that is there is, crossed: how many reads answered after a read asked later,
//     readLog: every read of the document, in the order asked: { asked, heard: when it
//     answered (null: never), ok: with a document }, in ms of the scenario, … }
// The world a function of `does` is given: { P, asks, alive(), closes(id), goes(id), reads(), sc
//   (the scenario, which it may change from then on: `fail`, `unread`), … }.
export async function play(sc) {
  const { held } = sc;
  const rand = seeded(sc.seed ?? 1);
  const far = farSide();
  const keeps = appKeeps();
  const eps = sc.eps ?? 1;
  const lat = sc.lat ?? 75;
  const jit = sc.jit ?? 0;
  const refresh = sc.refresh ?? 1;
  const closeMs = sc.closeMs ?? 2;
  const docLag = sc.docLag ?? 14;
  const readMs = sc.readMs ?? 30;
  bornAnew();
  const T0 = held.now;
  const P = [];
  const due = [];
  const asks = [];
  const problems = [];
  const layout = { A: ['pT'], B: ['pU'], ...(sc.second ? { C: ['pV'] } : {}) };
  const blocks = new Map([
    ['pT', { terminal: 't1' }],
    ['pU', { terminal: 't2' }],
    ...(sc.second ? [['pV', { terminal: 't3' }]] : []),
  ]);
  const room = new Map([
    ['pT', 1],
    ['pU', 1],
    ...(sc.second ? [['pV', 1]] : []),
  ]);
  // Which space has each tab.
  const spaceOf = tab => (tab === 'C' ? 'sp2' : 'sp');
  const closing = new Set(); // the panes the app was asked to close
  let document = null;
  let reads = 0;
  let module = 0; // which module asks: one more at every reload and start of the app
  let answered = 0; // the latest read that answered, by the order they were asked in
  let crossed = 0; // reads that answered after one asked later
  const readLog = []; // every read: { asked, heard, ok }
  let count = 0;
  let listedLast = 0;
  let at = 'pT'; // the pane he is in
  const written = () => {
    document = copied({
      spaces: (sc.second ? ['sp', 'sp2'] : ['sp']).map(space => ({
        id: space,
        tabs: Object.entries(layout)
          .filter(([id]) => spaceOf(id) === space)
          .map(([id, ids]) => ({
            id,
            root: {
              type: 'row',
              id,
              children: ids.map(pane => ({
                type: 'block',
                id: pane,
                content: blocks.get(pane),
              })),
            },
          })),
      })),
    });
  };
  const changed = () =>
    due.push({
      at: held.now + (sc.docLagAt ? sc.docLagAt(held.now - T0) : docLag),
      f: written,
    });
  written();
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/space',
      ...(sc.machine ? { machine: sc.machine } : {}),
      tabs: [
        { id: 'A', active: true },
        { id: 'B', active: false },
      ],
    },
    ...(sc.second
      ? [
          {
            id: 'sp2',
            active: false,
            folder: sc.second.folder,
            ...(sc.second.machine ? { machine: sc.second.machine } : {}),
            tabs: [{ id: 'C', active: true }],
          },
        ]
      : []),
  ];
  globalThis.__panes = [
    { pane: 'pT', terminal: 't1', tab: 'A', cwd: '/term', focused: true },
    { pane: 'pU', terminal: 't2', tab: 'B', cwd: '/b', focused: false },
    ...(sc.second ? [{ pane: 'pV', terminal: 't3', tab: 'C', focused: false }] : []),
  ];
  globalThis.__terminals = [
    { address: 't1', state: 'live', labels: {} },
    { address: 't2', state: 'live', labels: {} },
    ...(sc.second ? [{ address: 't3', state: 'live', labels: {} }] : []),
  ];
  globalThis.__shared = {};
  // The app's word on where the keyboard is (its list is behind the layout).
  const focus = name => {
    const row = globalThis.__panes.find(x => x.pane === name);
    if (!row) return;
    for (const other of globalThis.__panes) other.focused = other.pane === name;
    // (The space of that tab is the one in front, and the tab the one it shows.)
    for (const space of globalThis.__spaces) {
      space.active = space.id === spaceOf(row.tab);
      if (space.active)
        for (const tab of space.tabs) tab.active = tab.id === row.tab;
    }
    globalThis.__focused = {
      space: spaceOf(row.tab),
      tab: row.tab,
      pane: name,
      terminal: row.terminal ?? null,
    };
  };
  focus('pT');
  const shown = () =>
    globalThis.__spaces.find(space => space.active).tabs.find(tab => tab.active).id;
  let stir = 1; // what happened since turns were last given (see `stirred`)
  const tabOf = name =>
    Object.keys(layout).find(tab => layout[tab].includes(name));
  // herdr-core's API as `hc connect` speaks it: the layout document, and nothing else.
  const farExec = globalThis.__exec;
  globalThis.__exec = (program, args, options) => {
    stir += 1;
    if (program !== 'sh' || !String(args[1]).includes('hc connect'))
      return farExec(program, args, options);
    const { method, params } = JSON.parse(args[3]);
    if (method !== 'doc.get' || params.name !== 'herdr-app' || params.on)
      throw new Error(`no such call in this app: ${args[3]}`);
    reads += 1;
    const mine = reads;
    const asker = module;
    const t = held.now - T0;
    const how =
      sc.unread && t >= sc.unread[0] && t < sc.unread[1] ? sc.unread[2] : null;
    const slow = (Array.isArray(sc.slow?.[0]) ? sc.slow : [sc.slow ?? []]).find(
      s => t >= s[0] && t < s[1]
    );
    const late = slow?.[2] ?? 0;
    const noted = { asked: t, heard: null, ok: how !== 'throw' };
    readLog.push(noted);
    const said = reply => ({
      code: 0,
      stdout: `${JSON.stringify(reply)}\n`,
      stderr: '',
    });
    return new Promise(resolve => {
      if (how === 'deaf') return;
      // (What herdr-core read, where the answer is slow on its way back.)
      let read = null;
      if (late && slow[3] !== 'out')
        due.push({
          at: held.now + readMs,
          f: () => {
            read = copied(document);
          },
        });
      due.push({
        at: held.now + readMs + late,
        f: () => {
          if (asker !== module) return;
          noted.heard = held.now - T0;
          if (mine < answered) crossed += 1;
          answered = Math.max(answered, mine);
          resolve(
            said(
              how === 'throw'
                ? {
                    error: {
                      message: 'the core is away',
                      data: { kind: 'unavailable' },
                    },
                  }
                : {
                    result: {
                      value:
                        how === 'empty'
                          ? { spaces: [] }
                          : (read ?? copied(document)),
                      version: 1,
                    },
                  }
            )
          );
        },
      });
    });
  };
  const list = p => {
    if (p.gone !== null || p.listed !== null) return;
    p.listed = held.now - T0;
    globalThis.__panes.push({
      pane: p.id,
      mod: 'my-claude',
      tab: p.tab,
      focused: false,
    });
    if (p.how !== 'start') focus(p.id);
  };
  const copyFor = (p, restored = false) => {
    const cx = context();
    cx.started = true;
    const v = new MyClaude();
    globalThis.__props = p.props ?? undefined;
    Object.assign(p, { v, cx, copy: keeps.copy(p.props, { restored }) });
    p.copy.run(() => v.init({}, cx));
  };
  // A pane is in the layout, behind `beside` (or last in its tab).
  const make = (props, tab, how, beside = null) => {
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
      since: null, // from when it has shown nothing
      remade: null, // its copy was just made anew: { showed: the one before it showed something }
      anew: null, // when it was first on screen with that copy
      again: 0, // …and how long it was blank from then
      hadBegun: false, // a copy of it before this one began
      began: false,
      v: null,
    };
    P.push(p);
    blocks.set(p.id, { mod: 'my-claude', ...(props ? { props } : {}) });
    const row = layout[tab];
    const off = beside ?? row.at(-1);
    row.splice(beside ? row.indexOf(beside) + 1 : row.length, 0, p.id);
    room.set(p.id, room.get(off) / 2);
    room.set(off, room.get(off) / 2);
    changed();
    return p;
  };
  // Listed later, not before a pane made earlier, and when the app's list next changes.
  const lists = p => {
    let when = Math.max(
      held.now + lat + (jit ? rand.int(0, jit) : 0),
      listedLast
    );
    if (refresh > 1) when = T0 + Math.ceil((when - T0) / refresh) * refresh;
    listedLast = when;
    due.push({ at: when, f: () => list(p) });
  };
  const alive = () => P.filter(p => p.gone === null);
  const close = (name, by) => {
    const tab = tabOf(name);
    if (!tab) return;
    const row = layout[tab];
    const heir = row[row.indexOf(name) - 1] ?? row[row.indexOf(name) + 1];
    if (at === name) at = heir;
    row.splice(row.indexOf(name), 1);
    if (heir) room.set(heir, room.get(heir) + room.get(name));
    room.delete(name);
    changed();
    const listed = globalThis.__panes.find(x => x.pane === name);
    globalThis.__panes = globalThis.__panes.filter(x => x.pane !== name);
    if (listed?.focused)
      focus(globalThis.__panes.findLast(x => x.tab === tab)?.pane);
    const p = P.find(x => x.id === name);
    if (!p) return;
    Object.assign(p, {
      gone: held.now - T0,
      by,
      began: Boolean(p.v?.began || p.hadBegun),
    });
    p.v?.session?.close();
    p.v?.keyboard.close();
  };
  // (a) what the mod names to the app is a pane made with `new` whose copy began nothing.
  const itsOwn = (name, pane) => {
    const p = P.find(x => x.id === pane && x.gone === null);
    const began = p?.v?.began || p?.hadBegun;
    if (p && p.kind === 'new' && !began) return true;
    problems.push(
      `(a) ${name} of ${pane}: ${p ? `a ${p.kind} pane${began ? ' that has begun' : ''}` : 'no pane of the mod that is there'}`
    );
    return false;
  };
  // A pane made with `new` that began nothing and went at the mod's own ask, named to
  // the app once more: the document the mod goes by still had it, with the pane in its
  // place, and the module that asked before is gone (the mod's files saved, the app's
  // start, between the ask and the pane's going: nothing of an ask is kept). A document
  // is behind the layout by its lag and by the time a read of it takes: no longer than
  // that after the pane went. The app knows no such pane then, and a pane's id is not
  // used again: nothing is closed. Later than that no document has the pane: (a).
  // (Seeds 1241, 1318, 2308, 20070 of stubs/a24-newwalk.mjs after the app's start,
  // 16021470 after the mod's files were saved: 2 to 28 ms after the pane went.)
  const again = p =>
    p.by === 'the mod' &&
    p.kind === 'new' &&
    !p.began &&
    held.now - T0 - p.gone <=
      (sc.docLagAt ? sc.docLagAt(p.gone) : docLag) + readMs;
  globalThis.__ran = {
    push([name, args = {}]) {
      stir += 1;
      asks.push({ name, args, at: held.now - T0 });
      const how = sc.fail?.[name.slice(5)];
      // (He may have closed the pane meanwhile: the app then knows no such pane. Or
      // the mod's own ask of a moment ago did.)
      const gone = P.some(
        p => p.id === args.pane && (p.by === 'him' || again(p))
      );
      if (!gone) itsOwn(name, args.pane);
      // (Refused as the app refuses: not carried out, and nothing said.)
      if (how === 'throw' || how === 'deaf' || !tabOf(args.pane)) return;
      if (name === 'pane.split') {
        const p = make(args.props, tabOf(args.pane), 'split', args.pane);
        at = p.id;
        due.push({
          at: held.now + eps,
          f: () => {
            if (p.gone !== null) return;
            copyFor(p);
            lists(p);
          },
        });
      }
      if (name === 'pane.swap') {
        const target = P.find(p => p.id === args.target);
        if (
          target?.props?.from !== args.pane ||
          tabOf(args.target) !== tabOf(args.pane)
        )
          problems.push(
            `(a) ${args.pane} trades places with ${args.target}, not the pane in its place`
          );
        else if (!closing.has(args.pane) && !closing.has(args.target)) {
          const row = layout[tabOf(args.pane)];
          const [one, other] = [
            row.indexOf(args.pane),
            row.indexOf(args.target),
          ];
          [row[one], row[other]] = [row[other], row[one]];
          const [mine, theirs] = [room.get(args.pane), room.get(args.target)];
          room.set(args.pane, theirs);
          room.set(args.target, mine);
          changed();
        }
      }
      if (name === 'pane.close') {
        // (e) as the layout stands when the mod asks. (A key pressed before the close
        // lands puts its pane in between: that is his doing, and the app's.)
        const row = layout[tabOf(args.pane)];
        const heir = row[row.indexOf(args.pane) - 1] ?? row[row.indexOf(args.pane) + 1];
        const places = P.filter(x => x.props?.from === args.pane && x.gone === null);
        if (!sc.fail?.swap && !closing.has(args.pane) && places.length && !places.some(x => x.id === heir))
          problems.push(
            `(e) the room of ${args.pane} would go to ${heir}, not to ${places[0].id}, the pane in its place`
          );
        closing.add(args.pane);
        due.push({
          at: held.now + closeMs,
          f: () => close(args.pane, 'the mod'),
        });
      }
    },
  };
  // -- what is there before the keys: in the layout, the document and the app's list,
  // and then their copies are made.
  const there = [];
  const pre = Array.isArray(sc.pre)
    ? sc.pre
    : Array.from({ length: sc.pre ?? 0 }, (_, n) => ({
        slot: `pre${n}`,
        cwd: `/pre${n}`,
      }));
  for (const props of pre) there.push(make(props, 'A', 'start'));
  if (sc.first) there.push(make(null, 'A', 'start'));
  for (const tab of sc.left ?? [])
    there.push(make({ new: true }, tab, 'start'));
  written();
  for (const p of there) {
    p.listed = 0;
    globalThis.__panes.push({
      pane: p.id,
      mod: 'my-claude',
      tab: p.tab,
      focused: false,
    });
  }
  for (const p of there) copyFor(p);
  const keys = [...(sc.keys ?? [])];
  const does = [...(sc.does ?? [])];
  let wasIn = null;
  const world = {
    P,
    asks,
    focus,
    held,
    T0,
    layout,
    alive,
    closes: name => close(name, 'him'),
    // He goes to that pane: the next key's pane is split off it.
    goes: name => {
      at = name;
      focus(name);
    },
    reads: () => reads,
    sc,
  };
  const happens = () => {
    for (;;) {
      const next = due.findIndex(x => x.at <= held.now);
      if (next < 0) break;
      stir += 1;
      due.splice(next, 1)[0].f();
    }
  };
  // What waits for an answer goes on in turns of the thread. They are given in the
  // milliseconds in which something happened that can leave such a thing waiting (a
  // call to the far side or to the app, something of the app's falling due, a key, a
  // frame, a pane asking to be drawn), and in the few after them: a millisecond in
  // which nothing happened has nothing to wait for.
  let awake = 0;
  let noted = 0;
  const stirred = () => {
    const notes = alive().reduce((n, p) => n + (p.cx?.notified ?? 0), 0);
    if (stir || notes !== noted) awake = 4;
    stir = 0;
    noted = notes;
    if (!awake) return false;
    awake -= 1;
    return true;
  };
  // In each millisecond: what the app has due, the keys, what he does, the copies'
  // clocks, what was waiting for an answer, what the app has due by those, the frames.
  for (let t = 0; t <= (sc.until ?? 6000); t += 1) {
    happens();
    while (keys.length && keys[0] <= t) {
      stir += 1;
      keys.shift();
      wasIn ??= at;
      const p = make({ new: true, ...sc.given }, tabOf(at), 'key', at);
      // (For an oracle that asks where he was: the pane he pressed the key in, and
      // the pane the app named as his then. stubs/a24-newwalk.mjs.)
      p.keyFrom = at;
      p.keyFocus = globalThis.__focused?.pane ?? null;
      at = p.id;
      copyFor(p);
      lists(p);
    }
    while (does.length && does[0].at <= t) {
      const { what } = does.shift();
      stir += 1;
      if (typeof what === 'function') what(world);
      if (what === 'closes' && wasIn) close(wasIn, 'him');
      if (what === 'switches') {
        focus(shown() === 'A' ? 'pU' : 'pT');
        at = shown() === 'A' ? layout.A.at(-1) : layout.B.at(-1);
      }
      if (what === 'reloads' || what === 'restarts') {
        const made = alive().filter(p => p.v);
        for (const p of made) {
          p.hadBegun ||= p.v.began;
          p.v.session?.close();
          p.v.keyboard.close();
        }
        forgetAll();
        bornAnew();
        module += 1;
        if (what === 'restarts') keeps.restart();
        if (what === 'restarts' && sc.dark) {
          const rows = globalThis.__panes.filter(x => x.mod);
          globalThis.__panes = globalThis.__panes.filter(x => !x.mod);
          due.push({
            at: held.now + sc.dark,
            f: () => globalThis.__panes.push(...rows.filter(x => tabOf(x.pane))),
          });
        }
        for (const p of made) {
          p.remade = { showed: Boolean(p.v.began || p.v.fresh?.line) };
          copyFor(p, what === 'restarts');
        }
      }
    }
    for (const p of alive()) {
      if (p.how === 'split' || !p.v) continue;
      p.copy.run(() => p.cx.elapse(0));
      // (d)
      const { v } = p;
      if (p.kind !== 'new' || p.props.fixture || p.holds) continue;
      if (v.began || v.ready || v.session || v.composer || v.fresh === null) {
        p.holds = true;
        problems.push(`(d) ${p.id}, made with \`new\`, began a conversation`);
      }
    }
    const turn = stirred();
    for (let n = 0; turn && n < 12; n += 1) await null;
    happens();
    for (let n = 0; (turn || stir) && n < 12; n += 1) await null;
    for (const p of alive()) {
      // (Only what is in the tab that is shown is drawn.)
      if (p.how === 'split' || !p.v || p.listed === null || p.tab !== shown())
        continue;
      if (t % 16 === 0) {
        stir += 1;
        p.copy.run(() => {
          p.drawn = p.v.render(p.cx);
        });
      }
      // (c) how long a pane on screen has said and shown nothing.
      // (A pane that showed something is blank from when it is on screen again; one
      // that did not, still.)
      if (p.remade) {
        Object.assign(p, { anew: held.now - T0, again: 0 });
        if (p.remade.showed) p.since = p.anew;
        p.remade = null;
      }
      if (p.kind === 'new' && p.v.fresh && !p.v.fresh.line) {
        p.since ??= p.how === 'start' ? 0 : p.made;
        p.blank = Math.max(p.blank, held.now - T0 - p.since);
        if (p.anew !== null) p.again = held.now - T0 - p.anew;
      }
    }
    held.now += 1;
    if (t % 50 === 0) await turns(8);
  }
  await turns();
  // -- what he ends with
  const open = alive();
  for (const p of open) {
    if (!p.v) continue;
    const said =
      p.how === 'split' ? [] : texts(p.copy.run(() => p.v.render(p.cx)));
    p.said = said;
    p.line = lineOf(said);
    p.shows = p.kind === 'slot' ? p.props.slot : p.v.began ? p.v.slot : null;
    if (p.kind !== 'slot' && !p.line && !p.v.began && p.tab === shown())
      problems.push(`(c) ${p.id} is blank at the end`);
  }
  for (const p of P)
    if (p.blank > WAIT_MS + (sc.slack ?? 150))
      problems.push(`(c) ${p.id} was blank for ${p.blank} ms`);
  for (const p of P)
    if (p.by === 'the mod' && (p.kind !== 'new' || p.began))
      problems.push(
        `(a) the mod closed ${p.id}, a ${p.kind} pane${p.began ? ' that had begun' : ''}`
      );
  for (const tab of Object.keys(layout)) {
    const slots = open.filter(p => p.tab === tab && p.shows).map(p => p.shows);
    for (const slot of new Set(slots)) {
      const times = slots.filter(s => s === slot).length;
      if (times > 1)
        problems.push(
          `(b) the conversation ${slot} is shown ${times} times in tab ${tab}`
        );
    }
  }
  const out = {
    P,
    open,
    asks,
    problems,
    reads,
    crossed,
    readLog,
    layout,
    // How wide each pane that is there is, as a part of its tab.
    room: Object.fromEntries(room),
    asked: far.asked,
    // The keys' panes that are still there (no conversation of their own), the panes
    // asked for that are, and for each pane made with `new` how many were asked for in
    // its place.
    stayed: open.filter(p => p.how === 'key'),
    got: open.filter(p => p.how === 'split'),
    places: P.filter(p => p.kind === 'new').map(
      p => P.filter(other => other.props?.from === p.id).length
    ),
    listed: globalThis.__panes.map(x => x.pane),
  };
  for (const p of alive()) {
    p.v?.session?.close();
    p.v?.keyboard.close();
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
  globalThis.__exec = farExec;
  return out;
}

// N keys are N conversations, each in a pane of its own that was asked for once, in the
// place of the key's own pane, and nothing else changed.
export function asAsked(assert, out, sc, what) {
  assert.deepEqual(out.problems, [], what);
  const keys = sc.keys.length + (sc.left?.length ?? 0);
  assert.deepEqual(
    [
      out.got.length,
      out.stayed.length,
      new Set(out.got.map(p => p.shows)).size,
    ],
    [keys, 0, keys],
    `${what}: ${keys} panes made with \`new\`, ${out.got.length} panes with a conversation of their own, ${out.stayed.length} of the keys' own panes still there`
  );
  assert.deepEqual(
    out.places,
    out.places.map(() => 1),
    `${what}: one pane asked for in the place of each`
  );
  assert.equal(out.open.filter(p => p.kind === 'new').length, 0, what);
  // (For each: split, swap, close.)
  assert.equal(out.asks.length, 3 * keys, what);
  const pre = Array.isArray(sc.pre) ? sc.pre.length : (sc.pre ?? 0);
  assert.equal(
    out.open.filter(p => p.how === 'start' && p.kind !== 'new').length,
    pre + (sc.first ? 1 : 0),
    what
  );
  assert.equal(out.layout.A.includes('pT'), true, what);
}

// One pane asked for in the place of every pane made with `new`, which is gone; however
// often the app was asked (where the mod's files were saved in the middle it is asked
// again for what was not done).
export function oncePerKey(assert, out, sc, what) {
  assert.deepEqual(out.problems, [], what);
  const keys = sc.keys.length + (sc.left?.length ?? 0);
  assert.deepEqual(
    out.places,
    Array(keys).fill(1),
    `${what}: one pane in the place of each`
  );
  assert.deepEqual(
    [out.got.length, out.open.filter(p => p.kind === 'new').length],
    [keys, 0],
    what
  );
  assert.equal(new Set(out.got.map(p => p.shows)).size, keys, what);
}

// The app's delays drawn at random, and the keys: 1 to 10 of them, 20 to 200 ms apart.
export function drawn(rand, over = {}) {
  const n = rand.int(1, 10);
  const keys = [];
  for (
    let at = rand.pick([200, 1500]), i = 0;
    i < n;
    i += 1, at += rand.int(20, 200)
  )
    keys.push(at);
  return {
    keys,
    lat: rand.pick([0, 1, 5, 20, 65, 75, 85, 150, 300, 500]),
    jit: rand.pick([0, 0, 20]),
    eps: rand.pick([0, 1, 1, 2, 10, 60]),
    refresh: rand.pick([1, 1, 16, 50]),
    docLag: rand.pick([0, 5, 14, 14, 40, 80]),
    readMs: rand.pick([5, 15, 30, 30, 50, 80]),
    closeMs: rand.pick([0, 2, 30, 80]),
    pre: rand.int(0, 3),
    first: rand() < 0.4,
    seed: rand.int(1, 1e6),
    ...over,
  };
}
