// A walk with an oracle over a pane's life as one of Herdr's agents (pass 24's agent lens
// wrote it: /tmp/p24-agent/walk/walk.mjs; it runs here from now on, by
// test/a24-walk.test.mjs). The real mod/agent.js (with agentabsent, agentkeys,
// agentlists, standin) against the fake core and app of core.mjs. The oracle knows only
// what the person did: what he opened, split, closed, showed and swapped, and how each
// conversation stands.
//
// A walk is a list of acts, [name, seed]: `plan(seed)` draws one, `once(list, how)`
// walks it and answers what the oracle holds against the mod, in words (none: clean).
// `how`: { drop: the calls of a pane that closed never answer (the app drops them);
// lag: how long after `hc run` answered the app lists the terminal, in ms (null: as the
// walk's own `listLag` acts say); late: how late every read of a machine's document is on
// its way back, in ms: it answers with the document as it was (25A7: what is written
// or traded by it is by an old document); plant: a fault put into the real class for
// this walk (PLANTS), for the tests of the oracle itself }.
//
// The oracle, once everything is at rest (every backoff has had its time):
// - Herdr's list names each pane he has ONCE: one stand-in that lives, with one block,
//   in the pane's own tab, carrying its conversation's name (so no stand-in without a
//   block lives on beside it);
// - the state it was last told is the conversation's (a pane whose copy runs);
// - nothing stands for a pane he closed;
// - every pane is in the layout once, with room; a stand-in's block has none;
// - no call at rest; with every pane closed no stand-in, no call, no timer.
// What it does not hold against the mod: a pane with no copy while none runs at all
// (nobody is there to stand for it); what a stand-in of a pane with no copy says (the
// daemon's word: not modelled here); the place of a pane that does not run, and of
// its stand-in (`judge`: looked into when its tab is shown).
//
// Not reached by any walk: far machines, the switch (`/agent off`), `Caretaker`, two
// windows, keyboard.js `pressed` on the real class (its rule is written out in `press`).
import './register-core.mjs';

import { ids, world } from './core.mjs';

const { Agent, forgetAll, whichPanes } = await import('../../mod/agent.js');
const { byAge, standIns } = await import('../../mod/agentlists.js');
const { keepTabRecord } = await import('../../mod/kept.js');
const { LABEL } = await import('../../mod/standin.js');
const SLOT = 'my-claude.slot';

// Faults for the tests of the oracle: each is the real method with one thing left out.
// `extras`: where the app lists two stand-ins for a pane, none ends. `told`: a copy
// that lets go of a pane keeps what it last told (the lens' plant, which lived in its
// walk: see test/a24-walk.test.mjs for what became of it).
export const PLANTS = {
  extras: () => {
    const real = Agent.prototype.keepOldest;
    Agent.prototype.keepOldest = function () {
      const { machine, pane } = this.at;
      return standIns({ machine, pane }).sort(byAge);
    };
    return () => {
      Agent.prototype.keepOldest = real;
    };
  },
  told: () => {
    const real = Agent.prototype.letGo;
    Agent.prototype.letGo = function () {
      const { told, toldStatus } = this;
      real.call(this);
      this.told = told;
      this.toldStatus = toldStatus;
    };
    return () => {
      Agent.prototype.letGo = real;
    };
  },
  // `other`: a copy that finds another terminal in its stand-in's place keeps what it
  // told the one before (the real code of before 24A's fixes, and what `told` leaves
  // of it: what is told belongs to one terminal, agent.js `toldTo`).
  other: () => {
    const real = Agent.prototype.attach;
    Agent.prototype.attach = async function () {
      const { told, toldStatus, toldTo } = this;
      const done = await real.call(this);
      if (this.told === null && told !== null && this.toldTo === toldTo) {
        this.told = told;
        this.toldStatus = toldStatus;
      }
      return done;
    };
    return () => {
      Agent.prototype.attach = real;
    };
  },
  // `alone`: the oldest of several stand-ins is not told anew once it is alone.
  alone: () => {
    const real = Agent.prototype.sweep;
    Agent.prototype.sweep = function (all) {
      const { told, toldStatus, shared, address } = this;
      const left = real.call(this, all);
      if (shared && !this.shared && this.address === address) {
        this.told = told;
        this.toldStatus = toldStatus;
      }
      return left;
    };
    return () => {
      Agent.prototype.sweep = real;
    };
  },
};

const rng = seed => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const bare = id => String(id).slice(String(id).lastIndexOf('/') + 1);
const stateOf = s => (s === 'working' || s === 'blocked' ? s : 'idle');

// ---- the person's world: what he opened, and nothing else ----
function scene(drop, lag) {
  forgetAll();
  world.reset();
  globalThis.__shared = {};
  const S = {
    n: 0,
    tabs: [], // { n, tab, panes: [p] }
    convs: new Map(), // slot → { status }
    open: [], // p: { n, pane, tab, kind, slot, copy }
    closed: [], // pane ids he closed
    shown: null,
    fails: [],
    jumps: 0,
    held: [],
    listLag: lag ?? 0,
  };
  world.onRun = t => {
    const lag = S.listLag;
    if (!lag) return;
    t.listed = false;
    world.timers.push({
      at: world.now + lag,
      cx: null,
      fn: () => (t.listed = true),
    });
  };
  const conv = slot => {
    if (!S.convs.has(slot)) S.convs.set(slot, { status: 'idle' });
    return S.convs.get(slot);
  };
  const keyboards = () =>
    S.open.filter(p => p.copy).map(p => p.copy.view.keyboard);

  function startCopy(p) {
    if (p.copy) return;
    world.paneProps = p.kind === 'slot' ? { slot: p.slot } : null;
    const view = world.view({
      tab: p.kind === 'tab' ? p.tab : undefined,
      slot: p.slot,
      machine: null,
    });
    world.paneProps = null;
    const c = conv(p.slot);
    view.report = () => ({
      status: c.status,
      kind: null,
      title: null,
      cwd: view.cwd,
    });
    const calls = new Set();
    view.calls = calls;
    view.session.guard = (promise, ms = 24000, what = '') =>
      new Promise((resolve, reject) => {
        const call = { due: world.now + ms, reject, what, lost: false };
        calls.add(call);
        const settle = fn => value => {
          if (call.lost || (drop && view.dead)) return;
          calls.delete(call);
          fn(value);
        };
        promise.then(settle(resolve), settle(reject));
      });
    const kb = {
      v: view,
      paneId: null,
      sure: false,
      unsure() {
        kb.paneId = null;
        kb.sure = false;
      },
    };
    view.keyboard = kb;
    view.session.snapshotAt = 0;
    const readAt = world.now + 150 + ((p.n * 7919) % 1400);
    const cx = world.cx();
    const agent = new Agent(view, cx);
    view.agent = agent;
    const ask = { out: false, over: false };
    const whoAmI = () => {
      if (ask.over || ask.out || view.dead) return;
      ask.out = true;
      whichPanes(view).then(
        mine => {
          ask.out = false;
          if (mine.length) ask.over = true;
          if (mine.length === 1 && !view.dead) {
            kb.paneId = mine[0];
            kb.sure = true;
          }
        },
        () => {
          ask.out = false;
        }
      );
    };
    const clock = {
      tick() {
        if (view.dead) return;
        if (world.now >= readAt) view.session.snapshotAt = 1;
        for (const call of [...calls]) {
          if (world.now < call.due) continue;
          calls.delete(call);
          call.reject(
            Object.assign(new Error(`no answer (${call.what})`), {
              unanswered: true,
            })
          );
        }
        whoAmI();
        agent.keys.frame(cx);
        // (main.js learnTab: a pane with a slot of its own takes the shown tab once drawn.)
        if (p.kind === 'slot' && !view.p.tab && S.shown === p.tab)
          view.p.tab = p.tab;
      },
    };
    p.copy = { view, agent, cx, clock };
    world.agents.push(agent, clock);
    whoAmI();
  }
  function endCopy(p) {
    if (!p.copy) return;
    const { agent, cx, clock, view } = p.copy;
    world.agents.splice(world.agents.indexOf(agent), 1);
    world.agents.splice(world.agents.indexOf(clock), 1);
    view.dead = true;
    if (drop)
      for (const other of S.open)
        if (other.copy)
          for (const call of other.copy.view.calls) call.lost = true;
    void agent.close(cx);
    p.copy = null;
  }
  const m = () => world.machine(null);
  const show = t => {
    S.shown = t.tab;
    world.shown = t.tab;
    for (const p of t.panes) startCopy(p);
  };

  const acts = {
    newTab() {
      const n = (S.n += 1);
      const at = world.open(null, n, { props: {} });
      const p = {
        n,
        pane: at.pane,
        tab: at.tab,
        kind: 'tab',
        slot: `c${n}`,
        copy: null,
      };
      keepTabRecord(at.tab, { slot: p.slot, cwd: null, machine: null });
      const t = { n, tab: at.tab, panes: [p] };
      S.tabs.push(t);
      S.open.push(p);
      show(t);
    },
    // A split key: the pane in its place has a slot of its own (newpane.js). Its copy
    // starts before its block is in the document (14 ms) and before the app lists it (80 ms).
    split(r, twin = false) {
      const t = S.tabs[Math.floor(r() * S.tabs.length)];
      if (!t || !t.panes.length || t.panes.length > 3) return;
      const beside = t.panes[Math.floor(r() * t.panes.length)];
      const n = (S.n += 1);
      if (twin && (beside.kind !== 'slot' || !world.block(beside.pane))) return;
      const slot = twin ? beside.slot : `c${n}`;
      const p = {
        n,
        pane: ids.pane(n),
        tab: t.tab,
        kind: 'slot',
        slot,
        copy: null,
      };
      t.panes.push(p);
      S.open.push(p);
      const lateDoc = Math.floor(r() * 30);
      const listed = 60 + Math.floor(r() * 30);
      show(t);
      startCopy(p);
      world.timers.push({
        at: world.now + lateDoc,
        cx: null,
        fn: () => {
          if (!S.open.includes(p)) return;
          const kids = world.children(t.tab);
          const at = kids.findIndex(b => b.id === bare(beside.pane));
          kids.splice(at < 0 ? kids.length : at + 1, 0, {
            type: 'block',
            id: p.pane,
            content: {
              mod: 'my-claude',
              props: { slot, cwd: '/w', machine: null },
            },
          });
          const lag = world.appLag;
          world.appLag = listed - lateDoc;
          world.changed(m(), false);
          world.appLag = lag;
        },
      });
    },
    twin(r) {
      acts.split(r, true);
    },
    // A second pane on a conversation he has open, whatever the walk drew before: a
    // pane with a slot of its own is split off first where no tab has one whose block
    // is in the document, and then a pane with that slot beside it. (The lens' walk
    // drew `twin` once in fifty acts, and only where such a pane happened to be
    // there: a fault that shows with two panes of one conversation lived.)
    async pair(r) {
      const ready = () =>
        S.open.some(p => p.kind === 'slot' && world.block(p.pane));
      if (!ready()) {
        acts.split(r);
        await world.advance(200, 20);
      }
      const t = S.tabs.find(x =>
        x.panes.some(p => p.kind === 'slot' && world.block(p.pane))
      );
      if (!t || t.panes.length > 3) return;
      const beside = t.panes.find(p => p.kind === 'slot' && world.block(p.pane));
      // (As `split` draws them: this tab, that pane.)
      const at = [S.tabs.indexOf(t), t.panes.indexOf(beside)];
      const sizes = [S.tabs.length, t.panes.length];
      let turn = 0;
      const drawn = () => {
        const value = turn < 2 ? (at[turn] + 0.5) / sizes[turn] : r();
        turn += 1;
        return value;
      };
      acts.split(drawn, true);
    },
    async close(r) {
      const p = S.open[Math.floor(r() * S.open.length)];
      if (!p) return;
      if (r() < 0.8 && S.shown !== p.tab) {
        show(S.tabs.find(x => x.tab === p.tab));
        await world.advance(2000, 250);
      }
      world.closePane(p.pane);
      endCopy(p);
      S.open.splice(S.open.indexOf(p), 1);
      const t = S.tabs.find(x => x.tab === p.tab);
      t.panes.splice(t.panes.indexOf(p), 1);
      S.closed.push(p.pane);
      if (!t.panes.length) {
        // (The tab goes with its last pane.)
        const doc = m().doc.value;
        for (const s of doc.spaces)
          s.tabs = s.tabs.filter(x => x.id !== bare(t.tab));
        world.changed(m(), true);
        S.tabs.splice(S.tabs.indexOf(t), 1);
        if (S.shown === t.tab) {
          S.shown = null;
          world.shown = null;
          if (S.tabs[0]) show(S.tabs[0]);
        }
      }
    },
    status(r) {
      const all = [...S.convs.values()];
      const c = all[Math.floor(r() * all.length)];
      if (c)
        c.status = ['idle', 'working', 'blocked', 'done'][Math.floor(r() * 4)];
    },
    showTab(r) {
      const t = S.tabs[Math.floor(r() * S.tabs.length)];
      if (t) show(t);
    },
    // The mod's files saved: every copy made anew, the module's state new; every pane
    // is listed; a pane known by its tab runs once its tab is shown.
    reload() {
      for (const p of S.open) endCopy(p);
      forgetAll();
      for (const p of S.open)
        if (p.kind === 'slot' || p.tab === S.shown) startCopy(p);
    },
    // The app's restart: the copies of the shown tab alone start.
    restart() {
      for (const p of S.open) endCopy(p);
      forgetAll();
      for (const p of S.open) if (p.tab === S.shown) startCopy(p);
    },
    swap(r) {
      const t = S.tabs[Math.floor(r() * S.tabs.length)];
      if (!t) return;
      const kids = world.children(t.tab);
      if (kids.length < 2) return;
      show(t);
      const a = kids[Math.floor(r() * kids.length)];
      const b = kids[Math.floor(r() * kids.length)];
      if (a !== b) world.swap(a.id, b.id);
    },
    kill(r) {
      const live = world.live(null).filter(t => t.labels[LABEL]);
      const t = live[Math.floor(r() * live.length)];
      if (t) t.state = 'gone';
    },
    listLag(r) {
      const drawn = [0, 50, 400, 2500][Math.floor(r() * 4)];
      if (lag === null) S.listLag = drawn;
    },
    touch() {
      world.changed(m(), true);
    },
    hold(r) {
      const what = ['hc run', 'doc.get', 'doc.set', 'hc kill'][
        Math.floor(r() * 4)
      ];
      if (world.held.has(what)) return;
      S.held.push(world.hold(what));
    },
    release() {
      for (const free of S.held.splice(0)) free();
    },
    // He goes to a pane's agent: the app gives the keyboard to its stand-in.
    async jump(r) {
      const p = S.open[Math.floor(r() * S.open.length)];
      if (!p || !p.copy || world.held.size) return;
      const term = world.live(null).find(t => t.labels[LABEL] === bare(p.pane));
      const block =
        term && world.panes().find(x => x.terminal === term.address);
      if (!block || !world.panes().some(x => x.pane === p.pane)) return;
      world.focus = { pane: block.pane, terminal: term.address };
      // (The app shows that tab, and a pane known by its tab begins, as at any showing.
      // The walk only noted the tab as shown: a pane of it that waited for its tab
      // never began, was closed at the walk's end with no copy and "its tab shown",
      // and what another copy had started for it outlived every pane: a state no app
      // has. Seeds 5063 and 5128, two of 2,400 fresh ones: the suite's own fresh-seed
      // test met them by itself.)
      show(S.tabs.find(x => x.tab === p.tab));
      await world.advance(3000, 250);
      S.jumps += 1;
      // (Still the same pane's stand-in, and its copy runs: the keyboard is in that pane.)
      if (!S.open.includes(p) || !p.copy || term.state !== 'live') return;
      if (world.focus?.pane !== p.pane)
        S.fails.push(
          `jump: he went to the agent of ${p.n} and the keyboard is in ${world.focus?.pane === block.pane ? 'its stand-in' : world.focus?.pane}`
        );
    },
    // He clicks in a pane (keyboard.js `pressed`, its rule as written there).
    async press(r) {
      const p = S.open[Math.floor(r() * S.open.length)];
      if (!p || !p.copy || !world.panes().some(x => x.pane === p.pane)) return;
      world.focus = { pane: p.pane, terminal: null };
      const kb = p.copy.view.keyboard;
      S.pressedIn = kb;
      await world.advance(120, 60);
      const at = world.focus;
      if (S.pressedIn === kb && at?.pane && !kb.sure) {
        const twin = keyboards().find(
          o => o !== kb && o.paneId === at.pane && o.v.slot === kb.v.slot
        );
        if (!twin) kb.paneId = at.pane;
        else if (!twin.sure) twin.paneId = null;
      }
    },
    async wait(r) {
      const ms = [20, 100, 400, 1000, 3000, 9000, 25000, 70000][
        Math.floor(r() * 8)
      ];
      await world.advance(ms, ms < 500 ? 20 : ms < 5000 ? 250 : 1000);
    },
  };
  return { S, acts, conv };
}

const WEIGHTS = [
  ['newTab', 3],
  ['split', 6],
  ['twin', 1],
  ['close', 4],
  ['status', 6],
  ['showTab', 3],
  ['reload', 3],
  ['restart', 1],
  ['swap', 2],
  ['kill', 1],
  ['touch', 2],
  ['listLag', 1],
  ['hold', 1],
  ['release', 2],
  ['jump', 3],
  ['press', 2],
  ['wait', 12],
];
// The walks of two panes of one conversation (`mode` "twins"): a pair first, then
// what tells two such panes apart and what keeps one of their copies from speaking.
const TWINS = [
  ['pair', 3],
  ['status', 9],
  ['press', 7],
  ['hold', 3],
  ['release', 4],
  ['reload', 4],
  ['restart', 1],
  ['close', 2],
  ['kill', 2],
  ['jump', 2],
  ['showTab', 1],
  ['swap', 1],
  ['touch', 1],
  ['split', 1],
  ['wait', 12],
];
const total = weights => weights.reduce((s, [, w]) => s + w, 0);
// A walk drawn from a seed: `length` acts after the first tab. (`mode` undefined: the
// lens' own table, so that its seeds are its walks.)
export function plan(seed, length = 14, mode = undefined) {
  const weights = mode === 'twins' ? TWINS : WEIGHTS;
  const r = rng(seed);
  const list = [['newTab', 0]];
  if (mode === 'twins') list.push(['pair', Math.floor(r() * 2 ** 31)]);
  for (let i = 0; i < length; i += 1) {
    let x = r() * total(weights);
    const name = weights.find(([, w]) => (x -= w) < 0)[0];
    list.push([name, Math.floor(r() * 2 ** 31)]);
  }
  return list;
}

// ---- the oracle: what a person expects once all is at rest ----
function judge(S) {
  const fails = [...S.fails];
  const live = world.live(null).filter(t => t.labels[LABEL]);
  const doc = world.machine(null).doc.value;
  const blocks = [];
  for (const s of doc.spaces)
    for (const t of s.tabs) {
      const walk = node => {
        if (node.type === 'block') blocks.push({ tab: t.id, block: node });
        for (const c of node.children ?? []) walk(c);
      };
      walk(t.root);
    }
  for (const p of S.open) {
    const mine = live.filter(t => t.labels[LABEL] === bare(p.pane));
    // A pane with no copy (its tab was never shown since the reload) is stood for by
    // another pane that runs, if any runs at all.
    const anyRuns = S.open.some(x => x.copy);
    if (!p.copy && !anyRuns) continue;
    if (mine.length !== 1) {
      fails.push(
        `agents: pane ${p.n} (${p.kind}${p.copy ? '' : ', no copy'}) has ${mine.length} stand-ins`
      );
      continue;
    }
    const [t] = mine;
    const placed = blocks.filter(
      b => b.block.content?.terminal === bare(t.address)
    );
    if (placed.length !== 1 || placed[0].tab !== bare(p.tab))
      fails.push(
        `agents: pane ${p.n}'s stand-in has ${placed.length} blocks${placed[0] ? ` in tab ${placed[0].tab === bare(p.tab) ? 'its own' : 'ANOTHER'}` : ''}`
      );
    if (t.labels[SLOT] !== p.slot)
      fails.push(
        `agents: pane ${p.n}'s stand-in carries the conversation ${t.labels[SLOT]}, not ${p.slot}`
      );
    if (!p.copy) continue; // (what it says is the daemon's word: not modelled here)
    const said = t.heard
      .findLast(l => l.startsWith('s state='))
      ?.match(/state=(\w+)/)?.[1];
    const truth = stateOf(S.convs.get(p.slot).status);
    if (said !== truth)
      fails.push(`state: pane ${p.n} is ${truth} and Herdr was told ${said}`);
  }
  for (const t of live) {
    if (S.open.some(p => p.copy) && !S.open.some(p => bare(p.pane) === t.labels[LABEL]))
      fails.push(
        `left: a stand-in lives for pane ${t.labels[LABEL].slice(-3)}, which he ${S.closed.includes(t.labels[LABEL]) ? 'closed' : 'never had'}`
      );
  }
  // The layout: every pane he has is there once, as he made it; a stand-in's block has no room.
  // (A pane's place and its stand-in's are looked into by the pane's own copy: for a
  // pane that does not run (its tab was not shown since the mod was loaded) a swap
  // made before that waits until the tab is shown, and nobody sees it meanwhile.
  // test/a24-room.test.mjs: the copies that begin after the swap trade the two back.)
  const runs = new Set(S.open.filter(p => p.copy).map(p => bare(p.pane)));
  for (const p of S.open) {
    const there = blocks.filter(b => b.block.id === bare(p.pane));
    if (there.length !== 1 || there[0].block.content?.mod !== 'my-claude')
      fails.push(
        `layout: pane ${p.n} is in the document ${there.length} times`
      );
    else if (
      p.copy &&
      (there[0].block.size?.px === 0 || there[0].block.max === 0)
    )
      fails.push(
        `layout: pane ${p.n} has no room (it sits in a stand-in's place)`
      );
  }
  for (const b of blocks) {
    if (!b.block.content?.terminal) continue;
    const stands = live.find(t => bare(t.address) === b.block.content.terminal);
    if (!runs.has(stands?.labels[LABEL])) continue;
    if (b.block.size?.px !== 0 || b.block.max !== 0)
      fails.push(
        `layout: a stand-in's block has room (${JSON.stringify(b.block.size)}, max ${b.block.max})`
      );
  }
  return fails;
}

// What a walk ended with, for whoever reads a failure: the terminals that stand for
// panes, the panes he has with what their copies hold, and each tab's blocks in order.
function ended(S) {
  const short = id => String(id ?? '').slice(-3);
  const terms = [...world.terms.values()]
    .filter(t => t.labels?.[LABEL])
    .map(
      t =>
        `${t.address} ${t.state} for ${short(t.labels[LABEL])} (${t.labels[SLOT]}) ${t.heard?.findLast(l => l.startsWith('s ')) ?? ''}`
    );
  const panes = S.open.map(p => {
    const a = p.copy?.agent;
    return `pane ${p.n} ${p.kind} ${p.slot} tab ${short(p.tab)} ${a ? `at ${short(a.at?.pane)} address ${a.address} seen ${a.seen} error ${a.error} own ${short(a.own)} cramped ${a.cramped}` : 'no copy'}`;
  });
  const tabs = world
    .machine(null)
    .doc.value.spaces.flatMap(space =>
      space.tabs.map(
        t =>
          `tab ${short(t.id)}: ${t.root.children.map(b => `${short(b.id)}:${b.content.terminal ?? 'pane'}${b.size ? JSON.stringify(b.size) : ''}${b.max === 0 ? ' max0' : ''}`).join('  ')}`
      )
    );
  return [...terms, ...panes, ...tabs].join('\n');
}

// `tell`: given what the walk ended with (`ended`), in words, before it is judged.
export async function once(list, { drop = false, lag = null, plant = null, tell = null, late = 0 } = {}) {
  // (Several at once, "told+other": each undone after the walk, the last first.)
  const undo = (plant ? plant.split('+') : []).map(name => PLANTS[name]());
  const unplant = () => undo.reverse().forEach(back => back());
  const { S, acts } = scene(drop, lag);
  world.readLate = late;
  try {
    for (const [name, seed] of list) {
      await acts[name](rng(seed));
    }
    acts.release();
    // At rest: every backoff has had its time (five minutes at most, twice).
    await world.advance(700000, 1000);
    const before = world.log.length;
    await world.advance(180000, 1000);
    tell?.(ended(S));
    const fails = judge(S);
    const orphaned = new Set(world.live(null).filter(t => t.labels[LABEL] && !S.open.some(p => bare(p.pane) === t.labels[LABEL])).map(t => t.address));
    const calls = world.log.slice(before);
    if (calls.length)
      fails.push(
        `rest: ${calls.length} calls in three minutes at rest (${[...new Set(calls.map(c => c.what))].join(', ')})`
      );
    // Then he closes everything: nothing lives on, nothing is asked any more.
    while (S.open.length) {
      await acts.close(() => 0);
      await world.advance(3000, 250);
    }
    await world.advance(120000, 1000);
    const after = world.log.length;
    await world.advance(120000, 1000);
    for (const t of world.live(null).filter(t => t.labels[LABEL] && !orphaned.has(t.address)))
      fails.push(`end: every pane closed and a stand-in lives (${t.address})`);
    if (world.log.length !== after)
      fails.push(
        `end: every pane closed and ${world.log.length - after} calls after two minutes`
      );
    const pending = world.timers.filter(t => t.at > world.now + 1000);
    if (pending.length) fails.push(`end: ${pending.length} timers still set`);
    return fails;
  } catch (error) {
    return [
      `threw: ${String(error?.stack ?? error)
        .split('\n')
        .slice(0, 3)
        .join(' | ')}`,
    ];
  } finally {
    unplant();
  }
}

// The kind of a failure: its first word.
export const kindOf = fail => fail.split(':')[0];

// The shortest list that still fails the same way (by the failure's kind), as far as
// it gets before `until` (performance.now()).
export async function shrunk(list, how, kind, until) {
  let best = list;
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = best.length - 1; i >= 1; i -= 1) {
      if (performance.now() > until) return best;
      const next = [...best.slice(0, i), ...best.slice(i + 1)];
      const fails = await once(next, how);
      if (fails.some(f => kindOf(f) === kind)) {
        best = next;
        changed = true;
      }
    }
  }
  return best;
}
