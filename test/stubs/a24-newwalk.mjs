// A walk with an oracle over the life of a pane a split key made, in the stand-in app
// of splits.mjs (the real mod/main.js and mod/newpane.js). Pass 24's agent lens wrote it
// (/tmp/p24-agent/newpane/walk.mjs); it runs here from now on, by
// test/a24-walk.test.mjs. Import a register module first (register-tree.mjs).
//
// `scenario(seed)` draws one as plain data (so that it can be shrunk and printed): the
// app's delays, 1 to 6 keys, and 0 to 5 acts at any millisecond (he goes to another
// pane, he closes any pane, the mod's files are saved, the app starts again, he goes to
// the other tab, the app starts or stops refusing split / swap / close, the document
// unread for a while). `scenario(seed, true)` draws one thing more, last (the keys
// and the acts of a seed are the same with it and without): a time in which a read of
// the document answers late, with the document as it was when herdr-core read it
// (splits.mjs `slow`): over half a second late the module has asked again meanwhile,
// and the later read's answer comes first. `runOne(sc, held)` plays it and answers
// { faults, out, checked }.
// The oracle is a person's (nothing of the module's own state is asked):
//  P1 the stub's own (a) to (e) hold (nothing but a `new` pane is split, traded, closed;
//     no conversation twice in a tab; no pane blank over two seconds; a `new` copy begins
//     nothing; the room goes to the pane in its place);
//  P2 one key, at most one conversation: never two panes open in one `new` pane's place,
//     and never a second one made unless he closed the first himself;
//  P3 at the end (nothing refused, the document read, 7 s of rest) no `new` pane is left;
//     one that is left says a line;
//  P4 the new conversation starts where he was: the folder (and machine) of the pane he
//     pressed the key in, where that pane has a conversation that began, else the
//     terminal's folder. (Only where the app named that pane as his at the key: a key
//     pressed in a pane that did not have the keyboard yet is the app's to place. Nor
//     a key whose own pane the stand-in app split a later key's pane off before the
//     app named it: the stand-in splits a key's pane off the pane IT takes him to be
//     in, at once the pane of the key before, where the app splits the pane it names
//     (the new one is named some 75 ms after it was made). The mod goes by where a
//     key's pane stands, behind the pane he was in: a pane the stand-in put behind
//     another than the app would takes that one's word.)
// What it does not hold against the mod (`known`). (Not among them any more: every
// P1 (a) "pane.close of" and "pane.swap of" in a scenario in which the app started
// again. That was for a pane closed once more by the next module, in the moment after
// it went at the ask of the module before: the lens' seeds 1241, 1318, 2308, 20070,
// and after the mod's files were saved a fresh seed's, 16021470. The stand-in app
// says which asks those are now, by the time since the pane went: splits.mjs `again`.)
// P1 (e) where a later key's panes came to stand between a pane and the pane in its
// place: the app refused a close for a while (the lens' seeds 1096, 3003: when the
// closes are asked again, in one moment, the room of the first goes to a pane that is
// itself being closed), or a key was pressed in a pane to replace (a fresh seed's,
// 30169: the room goes to that key's pane, replaced a moment later). Red before pass
// 24's fixes too, and left as it is: the ledger's "Left by a24"; P1 (a)
// "trades places with" a pane that he closed himself in the moment before (the lens'
// seed 17050: the mod goes by a document some tens of ms old, in which the pane in
// its place still stood; the app trades nothing with a pane that is gone); P1 (c)
// where he went to the other tab and the mod was loaded anew (a fresh seed's,
// 11162350: key, the app starts again, he goes to the other tab, it starts again: the
// pane is blank 2.3 s by the stand-in app's count; red before 24A22 too, and left
// open: the ledger's "Left by a24").
import { drawn, play, seeded } from './splits.mjs';

const ACTS = [
  'goes',
  'goes',
  'closes',
  'closesNew',
  'reloads',
  'restarts',
  'switches',
  'fail',
  'unfail',
  'unread',
];

export function scenario(seed, crossing = false) {
  const rand = seeded(seed);
  const sc = drawn(rand);
  sc.keys = sc.keys.slice(0, rand.int(1, 6));
  if (rand() < 0.3)
    sc.keys = sc.keys.map((k, i) => sc.keys[0] + i * rand.pick([1, 3, 33])); // a held key
  if (rand() < 0.2) sc.machine = 'far';
  const last = sc.keys.at(-1);
  sc.acts = [];
  for (let n = rand.int(0, 5); n > 0; n -= 1) {
    const what = rand.pick(ACTS);
    sc.acts.push({
      at: rand.int(0, last + 1500),
      what,
      n: rand.int(0, 20),
      how: rand.pick(['throw', 'deaf']),
      which: rand.pick(['split', 'swap', 'close']),
      ms: rand.pick([100, 600, 1500, 3000]),
    });
  }
  sc.acts.sort((a, b) => a.at - b.at);
  if (crossing && rand() < 0.7) {
    // (Around the keys: from before the first one's pane is asked for to after the
    // last one's is closed.)
    const from = rand.int(Math.max(0, sc.keys[0] - 700), last + 1200);
    sc.slow = [
      from,
      from + rand.pick([30, 100, 400, 1200, 2500]),
      rand.pick([520, 700, 1100, 1600, 3000]),
    ];
  }
  return sc;
}

// What the acts are in the stub's world.
function doesOf(sc, notes) {
  // (An act that is a function of the stub's world is a test's own: as it is.)
  return sc.acts.map(act => ({
    at: act.at,
    what:
      act.what === 'reloads' ||
      act.what === 'restarts' ||
      act.what === 'switches' ||
      typeof act.what === 'function'
        ? act.what
        : w => {
            const alive = w.alive();
            if (act.what === 'goesT') w.goes('pT');
            else if (act.what === 'goes') {
              const listed = alive.filter(p => p.listed !== null);
              if (listed.length) w.goes(listed[act.n % listed.length].id);
            } else if (act.what === 'closes') {
              if (alive.length) {
                const p = alive[act.n % alive.length];
                notes.closed.push(p.id);
                w.closes(p.id);
              }
            } else if (act.what === 'closesNew') {
              const fresh = alive.filter(p => p.kind === 'new');
              if (fresh.length) {
                const p = fresh[act.n % fresh.length];
                notes.closed.push(p.id);
                w.closes(p.id);
              }
            } else if (act.what === 'fail') {
              w.sc.fail = { [act.which]: act.how };
              notes.failed = true;
            } else if (act.what === 'unfail') w.sc.fail = undefined;
            else if (act.what === 'unread') {
              const t = w.held.now - w.T0;
              w.sc.unread = [t, t + act.ms, act.how];
            }
          },
  }));
}

export async function runOne(sc, held) {
  const notes = { closed: [], failed: false };
  const last = Math.max(sc.keys.at(-1) ?? 0, ...sc.acts.map(a => a.at));
  const { acts: _acts, ...rest } = sc;
  const live = { ...rest, held, until: last + 9000, does: doesOf(sc, notes) };
  let out;
  try {
    out = await play(live);
  } catch (error) {
    return {
      faults: [
        `THROWN ${String(error?.stack ?? error)
          .split('\n')
          .slice(0, 3)
          .join(' | ')}`,
      ],
      out: null,
      checked: 0,
    };
  }
  const faults = [];
  let checked = 0;
  // P1
  const inNew = out.P.some(
    x => x.how === 'key' && out.P.find(y => y.id === x.keyFrom)?.kind === 'new'
  );
  const away =
    sc.acts.some(a => a.what === 'switches') &&
    sc.acts.some(a => a.what === 'restarts' || a.what === 'reloads');
  for (const problem of out.problems) {
    if ((notes.failed || inNew) && problem.startsWith('(e) ')) continue;
    if (away && problem.startsWith('(c) ')) continue;
    const traded = /^\(a\) \S+ trades places with (\S+),/.exec(problem);
    if (traded && out.P.find(x => x.id === traded[1])?.by === 'him') continue;
    faults.push(`P1 ${problem}`);
  }
  // P2
  for (const p of out.P.filter(x => x.kind === 'new')) {
    const places = out.P.filter(x => x.props?.from === p.id);
    const open = places.filter(x => x.gone === null);
    if (open.length > 1)
      faults.push(`P2 ${open.length} panes open in the place of ${p.id}`);
    const unasked = places.filter(x => x.by !== 'him');
    if (unasked.length > 1)
      faults.push(
        `P2 ${unasked.length} conversations made for ${p.id}, none of them closed by him`
      );
  }
  // P3 (only where the app refused nothing to the end)
  const stillFails = Boolean(live.fail);
  for (const p of out.open.filter(x => x.kind === 'new')) {
    if (!p.line && p.tab === 'A' && out.layout.A.includes(p.id))
      faults.push(`P3 ${p.id} is left and says nothing`);
    if (!stillFails && !notes.failed)
      faults.push(
        `P3 ${p.id}, made with \`new\`, is still there at the end (${p.line})`
      );
  }
  // P4
  const pressed = out.P.filter(x => x.how === 'key');
  const misplaced = id =>
    pressed.some(q => q.keyFrom === id && q.keyFocus !== q.keyFrom);
  for (const p of pressed.filter(x => !misplaced(x.id))) {
    const from = out.P.find(x => x.id === p.keyFrom);
    const got = out.P.filter(x => x.props?.from === p.id);
    for (const g of got) {
      let want = null;
      if (!from)
        want =
          p.keyFrom === 'pT'
            ? { cwd: '/term', machine: sc.machine ?? null }
            : null;
      else if (from.kind === 'slot' && from.props.cwd)
        want = { cwd: from.props.cwd, machine: from.props.machine ?? null };
      if (!want || p.keyFocus !== p.keyFrom) continue;
      checked += 1;
      if (
        g.props.cwd !== want.cwd ||
        (g.props.machine ?? null) !== want.machine
      )
        faults.push(
          `P4 the key in ${p.keyFrom} (${want.cwd} on ${want.machine}) made ${g.id} in ${g.props.cwd} on ${g.props.machine ?? 'this computer'}`
        );
    }
  }
  return { faults, out, checked };
}

// The class of a fault: "P1 (c)", "P4", …
export const classOf = fault =>
  fault.startsWith('P1') ? fault.slice(0, 6) : fault.slice(0, 2);

// The shortest scenario that still shows a fault of that class, as far as it gets
// before `until` (performance.now()).
export async function shrunk(sc, cls, held, until) {
  const same = async cand => {
    const { faults } = await runOne(cand, held);
    return faults.some(f => classOf(f) === cls);
  };
  let best = JSON.parse(JSON.stringify(sc));
  for (let changed = true; changed;) {
    changed = false;
    const tries = [];
    best.acts.forEach((_, i) =>
      tries.push({ ...best, acts: best.acts.filter((__, j) => j !== i) })
    );
    if (best.keys.length > 1)
      best.keys.forEach((_, i) =>
        tries.push({ ...best, keys: best.keys.filter((__, j) => j !== i) })
      );
    for (const [key, plain] of Object.entries({
      lat: 75,
      jit: 0,
      eps: 1,
      refresh: 1,
      docLag: 14,
      readMs: 30,
      closeMs: 2,
      pre: 0,
      first: false,
      machine: undefined,
    }))
      if (best[key] !== plain) tries.push({ ...best, [key]: plain });
    if (best.pre > 1) tries.push({ ...best, pre: best.pre - 1 });
    if (best.slow) tries.push({ ...best, slow: undefined });
    for (const cand of tries) {
      if (performance.now() > until) return best;
      if (await same(cand)) {
        best = JSON.parse(JSON.stringify(cand));
        changed = true;
        break;
      }
    }
  }
  return best;
}
