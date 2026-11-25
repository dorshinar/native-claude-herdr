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
// - every pane is in the layout once, with room; a stand-in's block has none, and
//   stands at its end of the tab: THE LAYOUT'S RULE (agent.js has it in words, above
//   `astray`), asked by the one function that asks it of a document, standin.js
//   `breaches`, for the panes whose copies run. And every write of the layout by the
//   mod itself goes through that rule as it is made (`scene`: "write"); with
//   `restAt` the world rests, and is judged, once more in the middle of a walk (`once`);
// - no call at rest; with every pane closed no stand-in, no call, no timer;
// - (pass 26, the tables "p26" and "twins26") ONE agent for a conversation: while a
//   terminal's Claude Code has it and Herdr lists that terminal (it reports a state
//   and has a pane), nothing stands for a pane of it, and none is started for one
//   (`away`); when it is here again, or went nowhere, each pane has its one stand-in
//   again, which says "idle" while the pane says "in a terminal";
// - (pass 26) nothing stands for a pane he closed also where the only copy that runs
//   took that pane for its own (two panes of one conversation, taken in the order
//   their copies looked: `reloadLate`, `alone`), and what the closing pane's copy
//   asked in its last quarter second did not land (`closeLost`): the three in one
//   act, `strand`.
// What it does not hold against the mod: a pane with no copy while none runs at all
// (nobody is there to stand for it); what a stand-in of a pane with no copy says (the
// daemon's word: not modelled here); the place of a pane that does not run, and of
// its stand-in (`judge`: looked into when its tab is shown); a pane with no copy while
// every copy that runs has its conversation in a terminal (only a copy whose own block
// the app shows makes a stand-in for another: agent.js `keepAway`); what stood before
// for a pane with no copy whose conversation is in a terminal while no pane of that
// conversation runs (nobody asks a daemon about a stand-in that says "idle").
//
// Not reached by any walk: far machines, the switch (`/agent off`), `Caretaker`, two
// windows, keyboard.js `pressed` on the real class (its rule is written out in `press`).
import './register-core.mjs';

import { ids, world } from './core.mjs';

const { Agent, forgetAll, whichPanes } = await import('../../mod/agent.js');
const { awayIn, byAge, standIns } = await import('../../mod/agentlists.js');
const { keepTabRecord } = await import('../../mod/kept.js');
const { LABEL, breaches } = await import('../../mod/standin.js');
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
  // `left` (pass 26, the lens' plant that lived every walk): a copy whose pane is gone
  // from the app's list and from the document does nothing about it.
  left: () => {
    const real = Agent.prototype.left;
    Agent.prototype.left = async function () {};
    return () => {
      Agent.prototype.left = real;
    };
  },
  // `crowded`: a copy that came to share a pane never looks again (26A1).
  crowded: () => {
    const real = Agent.prototype.crowded;
    Agent.prototype.crowded = () => false;
    return () => {
      Agent.prototype.crowded = real;
    };
  },
  // `misplaced`: a copy never finds that the pane it took is not its own.
  misplaced: () => {
    const real = Agent.prototype.misplaced;
    Agent.prototype.misplaced = () => false;
    return () => {
      Agent.prototype.misplaced = real;
    };
  },
  // `stays`: the stand-in is never retired while a terminal has the conversation (25A6).
  stays: () => {
    const real = Agent.prototype.elsewhere;
    Agent.prototype.elsewhere = () => false;
    return () => {
      Agent.prototype.elsewhere = real;
    };
  },
  // `blink`: a list that misses the terminal at one look is taken for its end (25A6).
  blink: () => {
    const real = Agent.prototype.elsewhere;
    Agent.prototype.elsewhere = function (where, now) {
      this.goingAt &&= 1;
      return real.call(this, where, now);
    };
    return () => {
      Agent.prototype.elsewhere = real;
    };
  },
  // `unswept`: a copy whose conversation is in a terminal sweeps nothing (25A6).
  unswept: () => {
    const real = Agent.prototype.sweep;
    Agent.prototype.sweep = function (all) {
      if (!this.away) return real.call(this, all);
      this.sweepAt = Date.now() + 20000;
      return false;
    };
    return () => {
      Agent.prototype.sweep = real;
    };
  },
  // `first` (26A7): the first order of its tab that a copy sees is not looked into by
  // the document (as it was: an order was looked into where the app's list showed
  // that something had moved since the order before, and a copy that begins has
  // seen none).
  first: () => {
    const real = Agent.prototype.astray;
    Agent.prototype.astray = function (...given) {
      const begins = this.order === null;
      const asked = real.apply(this, given);
      return begins ? false : asked;
    };
    return () => {
      Agent.prototype.astray = real;
    };
  },
  // `twice`: a trade is asked of the app twice for one document (agent.js `trades`:
  // "one swap, and a second would trade them the wrong way again").
  twice: () => {
    const real = Agent.prototype.settle;
    Agent.prototype.settle = async function () {
      const before = world.ran.length;
      await real.call(this);
      for (const [name, args] of world.ran.slice(before))
        if (name === 'pane.swap') world.run(name, args);
    };
    return () => {
      Agent.prototype.settle = real;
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
  // 25A6: no stand-in is started for a pane while a terminal's Claude Code has its
  // conversation, and has had it for some seconds. Judged when the start is ASKED
  // (a call that was held lands whenever it is let go).
  const hc = world.hc;
  world.hc = function (args) {
    const label = args[0] === 'run' && args.find(a => a.startsWith(`${LABEL}=`));
    const whose = label
      ? S.open.find(p => bare(p.pane) === label.slice(LABEL.length + 1))
      : null;
    const c = whose ? S.convs.get(whose.slot) : null;
    if (c && there(whose.slot) && world.now - c.thereAt > 3000)
      S.fails.push(
        `away: a stand-in was started for pane ${whose.n} while a terminal's Claude Code has its conversation`
      );
    return hc.call(this, args);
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
  // A conversation: how it stands; its id; `handed`: its slot says that it went to a
  // terminal (the log's word for every pane of it, the daemon's for who asks that);
  // `terminal`: the one the app opened for it, while that lives.
  const conv = slot => {
    if (!S.convs.has(slot))
      S.convs.set(slot, {
        status: 'idle',
        id: `S-${slot}`,
        handed: false,
        terminal: null,
      });
    return S.convs.get(slot);
  };
  // What `bridge.py status <slot>` answers: for a conversation that went to a terminal
  // no daemon, and the slot's state file with the note of it and the conversation's id
  // (bridge.py `meta()`, `cmd_handed`); the note goes when Claude Code runs here again
  // (then, as for every conversation of this walk, nothing is modelled: no daemon, no
  // file).
  const slotSays = (slot, c) => {
    if (c.handed)
      world.daemons.set(`|${slot}`, {
        alive: false,
        log: true,
        meta: {
          session_id: c.id,
          handed_off: 'terminal',
          state: 'stopped',
          title: null,
        },
      });
    else world.daemons.delete(`|${slot}`);
  };
  // True while a terminal's Claude Code has that conversation and Herdr lists it as an
  // agent: the terminal lives, has reported a state, and has a block in a tab (by the
  // world itself, whatever the app's list says at this moment).
  const there = slot => {
    const c = S.convs.get(slot);
    const t = c?.handed && c.terminal ? world.terms.get(c.terminal) : null;
    return (
      t?.state === 'live' &&
      t.heard.some(line => line.startsWith('s state=')) &&
      Boolean(
        world
          .machine(null)
          .doc.value.spaces.some(s =>
            s.tabs.some(tab =>
              tab.root.children.some(b => b.content?.terminal === c.terminal)
            )
          )
      )
    );
  };
  S.there = there;
  // What the layout's rule is asked of (standin.js `breaches`, the one function that
  // asks it of a document; agent.js has the rule in words): the stand-ins that live
  // for a pane whose copy runs, and those panes. (A pane's place and its stand-in's
  // are looked into by the pane's own copy: for a pane that does not run, a swap made
  // before that waits until its tab is shown, and nobody sees it meanwhile.
  // test/a24-room.test.mjs: the copies that begin after the swap trade the two back.)
  // And the panes of the terminals he has (the one his conversation went to) in a
  // tab where a copy runs: no pane of his is left in a stand-in's place, whoever's
  // it is (the copies of its tab look into every order of it).
  S.asked = () => {
    const runs = new Set(S.open.filter(p => p.copy).map(p => bare(p.pane)));
    const tabs = new Set(S.open.filter(p => p.copy).map(p => bare(p.tab)));
    const his = [];
    for (const space of world.machine(null).doc.value.spaces)
      for (const tab of space.tabs)
        for (const block of tab.root.children) {
          const terminal = world.terms.get(block.content?.terminal);
          if (tabs.has(tab.id) && terminal?.state === 'live' && !terminal.labels[LABEL])
            his.push(block.id);
        }
    return {
      standIns: world
        .live(null)
        .filter(t => runs.has(t.labels[LABEL]))
        .map(t => ({ terminal: bare(t.address), pane: t.labels[LABEL] })),
      panes: [...runs, ...his],
    };
  };
  // (The rule's clauses of ROOM, 1 and 3: which end of the tab is a block's, 2, may
  // change by a trade back that gives the tab another first pane, and the block
  // follows once a minute at most, agent.js MOVE_EVERY: held at the rests.)
  const amiss = () =>
    breaches(world.machine(null).doc.value, 'my-claude', S.asked())
      .filter(b => b.rule !== 2)
      .map(b => `${b.words} [block ${b.block.slice(-3)}]`);
  // EVERY WRITE OF THE LAYOUT BY THE MOD ITSELF goes through the rule (the stand-in
  // app refuses nothing): a write of the document (`doc.set`) or a trade asked of
  // the app (`pane.swap`) after which a pane has no room or a stand-in's block has
  // some, where it was not so before, and still is WRITE_LOOKS looks of the clock
  // later, is flagged ("write"): the mod's own write made it worse, and the mod
  // left it so. (Not at once: the app carries a trade out on the layout as it is by
  // then, which he may have changed since the mod read it; that is the mod's to
  // mend at its next looks. Nor while calls are held: it cannot look.)
  S.owed = [];
  const through = (what, write) => {
    const before = new Set(amiss());
    const got = write();
    const added = amiss().filter(words => !before.has(words));
    if (added.length) S.owed.push({ what, added, looks: 0 });
    return got;
  };
  const rpc = world.rpc;
  world.rpc = function (asked) {
    return asked.method === 'doc.set' && asked.params?.name === 'herdr-app'
      ? through('doc.set', () => rpc.call(this, asked))
      : rpc.call(this, asked);
  };
  const run = world.run;
  world.run = function (name, args) {
    return name === 'pane.swap'
      ? through('pane.swap', () => run.call(this, name, args))
      : run.call(this, name, args);
  };
  world.agents.push({
    tick() {
      // (A step of the clock in which no copy looks, `beat`, is no look.)
      if (S.still) return;
      S.unlooked = 0;
      if (!S.owed.length) return;
      const now = new Set(amiss());
      for (const owed of S.owed.splice(0)) {
        owed.added = owed.added.filter(words => now.has(words));
        owed.looks += 1;
        if (!owed.added.length) continue;
        if (owed.looks <= WRITE_LOOKS || world.held.size) S.owed.push(owed);
        else
          S.fails.push(
            `write: the mod's own ${owed.what} left the layout breaking its rule, ${owed.looks} looks on: ${owed.added.join('; ')}`
          );
      }
    },
  });
  const keyboards = () =>
    S.open.filter(p => p.copy).map(p => p.copy.view.keyboard);

  function startCopy(p, readIn = null) {
    if (p.copy) return;
    world.paneProps = p.kind === 'slot' ? { slot: p.slot } : null;
    const view = world.view({
      tab: p.kind === 'tab' ? p.tab : undefined,
      slot: p.slot,
      machine: null,
    });
    world.paneProps = null;
    const c = conv(p.slot);
    // (main.js `report`: a conversation in a terminal says "idle" here, states.js
    // `terminal`; and where it is, by the pane's own line there.)
    view.report = () => ({
      status: c.handed ? 'idle' : c.status,
      kind: null,
      title: null,
      cwd: view.cwd,
      away: awayIn(c.handed, c.id),
    });
    Object.defineProperty(view.session, 'handedOff', { get: () => c.handed });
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
    // (When its log is read to its end: `readIn` ms from now, where an act says so.)
    const readAt = world.now + (readIn ?? 150 + ((p.n * 7919) % 1400));
    const cx = world.cx();
    const agent = new Agent(view, cx);
    // (Its clock is held for the time of a `beat`.)
    const tick = agent.tick.bind(agent);
    agent.tick = clock => (S.still ? undefined : tick(clock));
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
    // The same, and the logs are read in the other order: the pane opened last reads
    // its own first. (Two panes of one conversation are taken in the order their
    // copies look, agent.js `findIn`: here the later pane's copy takes the earlier
    // pane. `reload` reads them by the panes' numbers, which never crosses the first
    // two panes of a conversation.)
    reloadLate() {
      for (const p of S.open) endCopy(p);
      forgetAll();
      const begun = S.open.filter(p => p.kind === 'slot' || p.tab === S.shown);
      [...begun].reverse().forEach((p, i) => startCopy(p, 60 + 250 * i));
    },
    // He closes every pane but those of one conversation that has two or more open
    // (as `close` closes one, a moment apart): what a copy does about a pane that is
    // gone, with no other conversation's copy on that machine to end what stood for it
    // (agent.js `left`: any other copy's sweep ends an orphan within twenty seconds).
    async alone(r) {
      const slots = [...new Set(S.open.map(p => p.slot))].filter(
        slot => S.open.filter(p => p.slot === slot).length > 1
      );
      const keep = slots[Math.floor(r() * slots.length)];
      if (!keep) return;
      for (const p of S.open.filter(x => x.slot !== keep)) {
        const at = S.open.indexOf(p);
        await acts.close(() => (at + 0.5) / S.open.length);
        await world.advance(300, 100);
      }
    },
    // He closes a pane, and what its copy asks in its last quarter second does not
    // land (agent.js `close`: "One look 200 ms in came at 230, and what it asked for
    // did not land: the stand-in outlived its pane"): what stood for it is left to
    // whoever looks next.
    async closeLost(r) {
      const p = S.open[Math.floor(r() * S.open.length)];
      if (!p) return;
      if (p.copy) p.copy.agent.end = () => Promise.resolve(null);
      const at = S.open.indexOf(p);
      await acts.close(() => (at + 0.5) / S.open.length);
    },
    // 26A2's clause, in one act: two (or more) panes of one conversation alone in the
    // app, taken by their copies in the other order; he closes one, and its copy's
    // last asks do not land. A copy that is left holds a pane that is gone from the
    // list and from the document: it ends what stood for it and takes the pane that
    // is left (agent.js `left`), within its sweep's twenty seconds; the oracle holds
    // both at the walk's rest ("left", "state").
    async strand(r) {
      await acts.alone(r);
      const kin = new Set(S.open.map(p => p.slot));
      if (kin.size !== 1 || S.open.length < 2) return;
      acts.reloadLate();
      await world.advance(6000, 250);
      await acts.closeLost(r);
    },
    // 25A6. The conversation of a pane he is at goes to a terminal (/terminal, or Enter
    // on a command only the terminal's Claude Code has): Claude Code ends here, the
    // slot says where the conversation went, and the app opens a terminal beside the
    // pane, with the keyboard. The terminal is in the app's lists at once with what it
    // runs, and reports nothing until its Claude Code's prompt is up (seen live: it is
    // no agent until then), which is a moment, some seconds, or never (its trust
    // question stands); or no terminal comes at all.
    toTerminal(r) {
      const able = S.open.filter(
        p =>
          p.copy && p.tab === S.shown && world.block(p.pane) && !conv(p.slot).handed
      );
      const p = able[Math.floor(r() * able.length)];
      const how = r();
      if (!p) return;
      const c = conv(p.slot);
      c.handed = true;
      c.terminal = null;
      slotSays(p.slot, c);
      if (how < 0.12) return;
      const machine = m();
      const address = `t${machine.count++}`;
      const n = (S.n += 1);
      const terminal = {
        address,
        machine: null,
        state: 'live',
        labels: {},
        heard: [],
        argv: ['claude', '--resume', c.id],
        created_ms: world.now,
      };
      world.terms.set(address, terminal);
      const kids = world.children(p.tab);
      const at = kids.findIndex(b => b.id === bare(p.pane));
      kids.splice(at < 0 ? kids.length : at + 1, 0, {
        type: 'block',
        id: ids.pane(n),
        content: { terminal: address },
      });
      world.changed(machine, true);
      world.focus = { pane: ids.pane(n), terminal: address };
      c.terminal = address;
      const up = [200, 900, 2500, 6000, null][Math.floor(how * 5)];
      if (up !== null)
        world.timers.push({
          at: world.now + up,
          cx: null,
          fn: () => {
            if (terminal.state !== 'live') return;
            terminal.heard.push('s state=idle:app=claude-code');
            c.thereAt = world.now;
          },
        });
    },
    // The terminal's Claude Code ends (/exit there, or he quits at its trust question):
    // the app unlists the terminal and closes its pane (seen live). A pane of the
    // conversation that runs in the tab being shown takes the conversation back two
    // looks later (builtins.js `back`: once it is looked at); with none the slot goes
    // on saying "handed off", and only the app's list says that it is over.
    fromTerminal(r) {
      const held = [...S.convs].filter(
        ([, c]) => c.terminal && world.terms.get(c.terminal)?.state === 'live'
      );
      const [slot, c] = held[Math.floor(r() * held.length)] ?? [];
      if (!c) return;
      world.terms.get(c.terminal).state = 'gone';
      c.terminal = null;
      world.timers.push({
        at: world.now + 2000,
        cx: null,
        fn: () => {
          if (c.terminal || !c.handed) return;
          if (!S.open.some(p => p.slot === slot && p.copy && p.tab === S.shown))
            return;
          c.handed = false;
          slotSays(slot, c);
        },
      });
    },
    // The conversation is here again where no terminal has it: his "Continue here", a
    // message, or the pane's own taking back once he looks at it.
    takeBack(r) {
      const loose = [...S.convs].filter(
        ([slot, c]) =>
          c.handed && !c.terminal && S.open.some(p => p.slot === slot && p.copy)
      );
      const [slot, c] = loose[Math.floor(r() * loose.length)] ?? [];
      if (!c) return;
      c.handed = false;
      slotSays(slot, c);
    },
    // The app's list misses a terminal that has a conversation for the time of one
    // look (builtins.js `endedBy`: "a list that misses one for a moment is no end").
    // Nothing backs how often the app's list does that: the pane's own watch is built
    // for it, and so is the stand-in's return.
    async blink(r) {
      const held = [...S.convs.values()].filter(
        c => c.terminal && world.terms.get(c.terminal)?.state === 'live'
      );
      const c = held[Math.floor(r() * held.length)];
      if (!c) return;
      const terminal = world.terms.get(c.terminal);
      terminal.listed = false;
      await world.advance(400 + Math.floor(r() * 500), 100);
      terminal.listed = true;
      // (One look's time, and no more: the list has it again for the next look,
      // whatever he does next. Two of these on end were one miss of over a second.)
      await world.advance(1200, 100);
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
    // A moment in which no copy looks. The pane's clock comes once a second (main.js
    // `everySecond`: the one caller of `agent.tick(true)`), and this walk's waits
    // tick every copy at each step of the clock, 20 ms apart at the shortest: nothing
    // ever happened BETWEEN two looks of a copy but what two acts on end did. Here
    // the app does what it does by itself for under a second (it reads a write of the
    // layout, takes a dead terminal's block out, lists a terminal), the frames go on
    // (the keyboard's way), and no copy's clock comes. Never a second without a look:
    // several of these on end have one look between them.
    async beat(r) {
      const ms = [40, 120, 300, 500, 700, 900][Math.floor(r() * 6)];
      if ((S.unlooked ?? 0) + ms > 950) await world.advance(20, 20);
      S.unlooked = (S.unlooked ?? 0) + ms;
      S.still = true;
      try {
        await world.advance(ms, 50);
      } finally {
        S.still = false;
      }
    },
  };
  return { S, acts, conv };
}

// How many looks of the clock the mod has to mend what a write of its own made worse
// (see `scene`: every write of the layout by the mod goes through the rule).
const WRITE_LOOKS = Number(process.env.A24_WRITE_LOOKS ?? 3);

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
// Pass 26's acts, on top of each table (tables of their own: the two above stay as
// they are, so that every seed named so far walks what it walked): the conversation
// goes to a terminal and comes back (25A6), the logs are read in the other order and
// one conversation's panes are left alone (26A2), the app's list misses a terminal.
const PASS26 = [
  ['toTerminal', 6],
  ['fromTerminal', 4],
  ['takeBack', 1],
  ['blink', 2],
  ['reloadLate', 3],
  ['alone', 2],
  ['closeLost', 2],
  ['strand', 2],
];
// "burst" (pass 26, the ledger's "Left by a26b"): what the fresh walks of three
// passes found in the layout were all two or three acts within a moment (a swap and
// a close; those and the mod loaded anew; two swaps on end; a swap in the second
// after a move; a swap and a close between a copy's look for its stand-in and the
// first order it saw), and the tables above draw such a moment once in thousands of
// walks: a third of their acts are waits of up to 70 s, a fifth changes of a state.
// Here: acts on the layout, with moments between them in which no copy looks
// (`beat`) or one does (the short waits).
const BURST = [
  ['swap', 9],
  ['close', 4],
  ['split', 4],
  ['pair', 2],
  ['reload', 3],
  ['reloadLate', 1],
  ['restart', 1],
  ['press', 4],
  ['jump', 2],
  ['kill', 2],
  ['showTab', 1],
  ['newTab', 1],
  ['touch', 1],
  ['hold', 1],
  ['release', 2],
  ['status', 1],
  ['toTerminal', 2],
  ['fromTerminal', 2],
  ['takeBack', 1],
  ['closeLost', 1],
  ['beat', 10],
  ['wait', 4],
];
const TABLES = {
  twins: TWINS,
  p26: [...WEIGHTS, ...PASS26],
  twins26: [...TWINS, ...PASS26],
  burst: BURST,
};
const total = weights => weights.reduce((s, [, w]) => s + w, 0);
// A walk drawn from a seed: `length` acts after the first tab. (`mode` undefined: the
// lens' own table, so that its seeds are its walks; "twins" and "twins26" begin with
// a second pane on a conversation.)
export function plan(seed, length = 14, mode = undefined) {
  const weights = TABLES[mode] ?? WEIGHTS;
  const r = rng(seed);
  const list = [['newTab', 0]];
  if (mode === 'twins' || mode === 'twins26')
    list.push(['pair', Math.floor(r() * 2 ** 31)]);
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
    // 25A6: a terminal's Claude Code has its conversation, and Herdr lists it: one
    // agent for the conversation. Nothing stands for the pane where its copy runs or a
    // copy of its conversation does (that copy ends what stands for the conversation's
    // panes that nobody holds); with neither, what stood before stays (see the head),
    // and nothing more.
    if (S.there(p.slot)) {
      const known = p.copy || S.open.some(x => x.copy && x.slot === p.slot);
      if (mine.length > (known ? 0 : 1))
        fails.push(
          `away: the conversation of pane ${p.n} (${p.kind}${p.copy ? '' : ', no copy'}) is in a terminal that Herdr lists, and ${mine.length} stand-in(s) live for the pane`
        );
      continue;
    }
    // A pane with no copy (its tab was never shown since the reload) is stood for by
    // another pane that runs, if any runs at all (one whose own conversation is here:
    // see the head).
    const anyRuns = S.open.some(x => x.copy && !S.there(x.slot));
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
    const c = S.convs.get(p.slot);
    const truth = stateOf(c.handed ? 'idle' : c.status);
    if (said !== truth)
      fails.push(`state: pane ${p.n} is ${truth} and Herdr was told ${said}`);
  }
  for (const t of live) {
    if (S.open.some(p => p.copy) && !S.open.some(p => bare(p.pane) === t.labels[LABEL]))
      fails.push(
        `left: a stand-in lives for pane ${t.labels[LABEL].slice(-3)}, which he ${S.closed.includes(t.labels[LABEL]) ? 'closed' : 'never had'}`
      );
  }
  // The layout: every pane he has is there once, as he made it.
  for (const p of S.open) {
    const there = blocks.filter(b => b.block.id === bare(p.pane));
    if (there.length !== 1 || there[0].block.content?.mod !== 'my-claude')
      fails.push(
        `layout: pane ${p.n} is in the document ${there.length} times`
      );
  }
  // And the layout's rule, by the one function that asks it of a document
  // (standin.js `breaches`), for the panes whose copies run (`asked`): a stand-in's
  // block has no room, a pane has room ("layout"), and the block stands at its end
  // of the tab ("place").
  for (const b of breaches(doc, 'my-claude', S.asked())) {
    const p = S.open.find(x => bare(x.pane) === b.pane);
    if (b.rule === 3)
      fails.push(
        `layout: ${p ? `pane ${p.n}` : "a terminal's pane"} has no room (it sits in a stand-in's place)`
      );
    else if (b.rule === 1) fails.push(`layout: ${b.words}`);
    // (Its end of the tab is not held while its conversation is on its way to a
    // terminal: the terminal's pane beside it is what made the block belong at the
    // other end, and the move is left until the conversation is here again, on
    // purpose: agent.js `heldMove`, a write of the layout saved per hand-over.)
    else if (!S.convs.get(p.slot)?.handed)
      fails.push(`place: pane ${p.n}: ${b.words}`);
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
// `restAt`: the world rests once more, after the act of that index (0: the first
// tab), as it does at the walk's end (every backoff has had its time), and is judged
// there: a flag ends the walk. The rule holds at every rest, not at the last alone:
// what some acts leave wrong for good, the acts after them may hide (he closes the
// pane, opens another). One rest in a walk: with one after every act, every act
// began at rest, and nothing was left of "within a moment". While calls are held
// nothing rests: then after the first act that finds none held.
export async function once(list, { drop = false, lag = null, plant = null, tell = null, late = 0, restAt = null } = {}) {
  // (Several at once, "told+other": each undone after the walk, the last first.)
  const undo = (plant ? plant.split('+') : []).map(name => PLANTS[name]());
  const unplant = () => undo.reverse().forEach(back => back());
  const { S, acts } = scene(drop, lag);
  world.readLate = late;
  try {
    let rested = restAt === null;
    for (const [i, [name, seed]] of list.entries()) {
      await acts[name](rng(seed));
      if (rested || i < restAt || S.held.length || i === list.length - 1)
        continue;
      rested = true;
      await world.advance(700000, 1000);
      const before = world.log.length;
      await world.advance(180000, 1000);
      const fails = judge(S);
      const calls = world.log.slice(before);
      if (calls.length)
        fails.push(
          `rest: ${calls.length} calls in three minutes at rest (${[...new Set(calls.map(c => c.what))].join(', ')})`
        );
      if (fails.length) {
        tell?.(ended(S));
        return fails.map(f => `${f} [at the rest after act ${i}, ${name}]`);
      }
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
    delete world.hc; // (the scene's own, see `scene`)
    delete world.rpc;
    delete world.run;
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
