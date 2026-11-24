// A herdr-core and a Herdr app small enough to read in one go, for tests that drive
// mod/agent.js. It is the `herdr` module of those tests (register-core.mjs puts it there);
// what it does not define itself is herdr.mjs's. A test sets the scene on `world`, moves
// the clock by hand (`await world.advance(ms)`: timers fire, the app does what it does by
// itself, every pane's clock ticks) and reads what happened from `world.log`, the documents
// and the terminals.
//
// What it does is what the real app and core were seen to do (LOG.md, the stand-in):
// - each machine keeps its tabs in a document with a version; a write on an older version
//   is a conflict; the app reads a document a moment after it changed, whole or not at all
//   (`world.cannotRead`): then that machine's layout is "unavailable" and what the app
//   shows stays as it last read it;
// - a machine that is away reads "unavailable" too, and nothing reaches it;
// - a block whose terminal is gone is taken out by the app;
// - pane.swap trades two blocks' places: the size stays with the place, the rest goes
//   with the block;
// - the app carries commands out in the order they were asked (herdr.d.ts `run`: "Most
//   commands apply right after the call returns"; seen live for a swap and a close of
//   one moment, LOG.md "the two trade places first"; splits.mjs has the same): a
//   `pane.focus` lands no earlier than the one asked before it, however much shorter
//   the app's time for it (`focusLag`) has become meanwhile.
import * as fs from 'node:fs';

export * from './herdr.mjs';

const LABEL = 'my-claude.agent';
const copy = value => JSON.parse(JSON.stringify(value));
const bare = id => String(id).slice(String(id).lastIndexOf('/') + 1);
const named = (machine, id) => `${machine ? `${machine}/` : ''}${bare(id)}`;
const machineOf = id => {
  const text = String(id);
  return text.includes('/') ? text.slice(0, text.lastIndexOf('/')) : null;
};
const hex = n => Number(n).toString(16).padStart(32, '0');
export const ids = {
  pane: n => `p${hex(n)}`,
  tab: n => `tb${hex(n)}`,
  space: n => `sp${hex(n)}`,
};

function* blocksOf(node) {
  if (node?.type === 'block') yield node;
  for (const child of node?.children ?? []) yield* blocksOf(child);
}
function* tabsOf(doc) {
  for (const space of doc?.spaces ?? [])
    for (const tab of space.tabs ?? []) yield { space, tab };
}
const parentOf = (node, id) => {
  for (const child of node.children ?? []) {
    if (child.id === id) return node;
    const deeper = parentOf(child, id);
    if (deeper) return deeper;
  }
  return null;
};

const realNow = Date.now;
const STILL = 200; // timers run at one moment before `advance` gives up (the suite's most: 5)

class World {
  constructor() {
    this.reset();
  }

  reset() {
    this.now = 1_800_000_000_000;
    Date.now = () => this.now;
    this.machineList = new Map(); // name (null: this one) → { doc, model, layout, away, readAt, count }
    this.terms = new Map(); // address as the app names it → the terminal
    this.sharedState = new Map();
    this.focus = null; // { pane, terminal }
    this.focusLag = 0; // ms from pane.focus to the focus being there (0: at once; the app: a moment later)
    this.focusLands = 0; // when the last pane.focus that was asked lands (or landed)
    this.zoomed = null; // the pane that fills its tab, as the app names it
    this.shown = null; // the tab the app shows, as it names it (null: whichever is asked about)
    this.active = true; // the app's window is the one in front
    this.ran = []; // app commands: [name, args]
    this.log = []; // what reached the core: { what, machine, ... }
    this.timers = [];
    this.agents = []; // whatever has a tick(): called on every step of the clock
    this.notified = 0;
    this.bound = [];
    this.held = new Map(); // what → promises a call of that kind waits for
    this.cannotRead = () => false;
    this.onRun = null; // (terminal) => void, as it starts
    this.before = null; // (method, params) => void, ahead of every call of the core's API
    this.ignores = new Set(); // commands the app does not carry out
    this.daemons = new Map(); // "<machine>|<slot>" → what `bridge.py status <slot>` answers there
    this.feedFails = false; // a stand-in's machine is there and its shell cannot write the lines
    this.appLag = 1000; // from a change of a document (or a link coming back) to the app's reading
    this.readLate = 0; // ms a read of a document is late on its way back: it answers with the document as it was
    this.version = '0.0.0-test';
    this.keyList = [];
    this.paneProps = null; // what `props()` answers a copy as it is made (a pane made without props: null)
    this.isChecking = false;
    this.machine(null);
    return this;
  }

  restore() {
    Date.now = realNow;
  }

  machine(name) {
    if (!this.machineList.has(name))
      this.machineList.set(name, {
        name,
        doc: { value: { spaces: [] }, version: 1 },
        model: { spaces: [] },
        others: {}, // documents of other names
        layout: 'ready',
        away: false,
        readAt: null,
        count: 1,
      });
    return this.machineList.get(name);
  }

  // The app opens a tab holding what `blocks` says (default: one native pane, id from
  // `n`). Answers the ids as the app names them.
  open(name, n, { blocks, folder = '/work', props = {} } = {}) {
    const m = this.machine(name);
    const doc = m.doc.value;
    if (!doc.spaces.length)
      doc.spaces.push({ id: ids.space(1), name: 'work', folder, tabs: [] });
    const tab = ids.tab(n);
    const pane = ids.pane(n);
    doc.spaces[0].tabs.push({
      id: tab,
      name: `tab ${n}`,
      root: {
        type: 'row',
        id: tab,
        children: blocks ?? [
          { type: 'block', id: pane, content: { mod: 'my-claude', props } },
        ],
      },
    });
    this.changed(m, true);
    return { tab: named(name, tab), pane: named(name, pane) };
  }

  // A document changed: by the app itself (it has it at once) or by someone else (the
  // app reads it after its lag).
  changed(m, byApp = false) {
    m.doc.version += 1;
    if (byApp && m.layout === 'ready') m.model = copy(m.doc.value);
    else m.readAt = this.now + this.appLag;
  }

  away(name, isAway) {
    const m = this.machine(name);
    m.away = isAway;
    if (isAway) m.layout = 'unavailable';
    else m.readAt = this.now + this.appLag;
  }

  // The person closes a pane: its block goes out of the document.
  closePane(pane) {
    const m = this.machine(machineOf(pane));
    for (const { tab } of tabsOf(m.doc.value)) {
      const parent = parentOf(tab.root, bare(pane));
      if (!parent) continue;
      parent.children = parent.children.filter(c => c.id !== bare(pane));
      this.changed(m, true);
    }
  }

  // pane.swap: the two blocks trade places; each place keeps its size.
  swap(a, b) {
    const m = this.machine(machineOf(a));
    const blocks = [...tabsOf(m.doc.value)].flatMap(at => [
      ...blocksOf(at.tab.root),
    ]);
    const one = blocks.find(x => x.id === bare(a));
    const other = blocks.find(x => x.id === bare(b));
    if (!one || !other) return false;
    const { size: sizeOne, ...restOne } = copy(one);
    const { size: sizeOther, ...restOther } = copy(other);
    for (const key of Object.keys(one)) delete one[key];
    for (const key of Object.keys(other)) delete other[key];
    Object.assign(
      one,
      restOther,
      sizeOne === undefined ? {} : { size: sizeOne }
    );
    Object.assign(
      other,
      restOne,
      sizeOther === undefined ? {} : { size: sizeOther }
    );
    this.changed(m, true);
    return true;
  }

  block(pane) {
    const m = this.machine(machineOf(pane));
    for (const at of tabsOf(m.doc.value))
      for (const block of blocksOf(at.tab.root))
        if (block.id === bare(pane)) return { tab: at.tab, block };
    return null;
  }

  // The blocks of a tab's root, as the document has them now.
  children(tab) {
    const m = this.machine(machineOf(tab));
    return (
      [...tabsOf(m.doc.value)].find(at => at.tab.id === bare(tab))?.tab.root
        .children ?? []
    );
  }

  live(name = undefined) {
    return [...this.terms.values()].filter(
      t => t.state === 'live' && (name === undefined || t.machine === name)
    );
  }

  count(what, more = () => true) {
    return this.log.filter(entry => entry.what === what && more(entry)).length;
  }

  // Calls of one kind ('hc run', 'hc get', 'hc kill', 'doc.get', 'doc.set') wait until the
  // function this answers is called.
  hold(what) {
    let release;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    this.held.set(what, gate);
    return () => {
      this.held.delete(what);
      release();
    };
  }

  cx() {
    const cx = {
      timer: {
        after: (ms, fn) => {
          this.timers.push({ at: this.now + ms, fn, cx });
        },
        every: () => {},
      },
      notify: () => {
        this.notified += 1;
      },
      bind_keys: keys => this.bound.push(...keys),
    };
    return cx;
  }

  // A pane's view, as far as agent.js reads one.
  view({ tab, slot, machine = null, cwd = '/work/repo', agent } = {}) {
    const view = {
      p: { tab, machine, cwd, agent },
      // Whether it was opened with a slot of its own: as the app said when it was made.
      ownSlot: Boolean(this.paneProps?.slot),
      slot,
      cwd,
      status: 'idle',
      title: null,
      took: 0,
      box: '', // what its text box holds
      boxLength: () => view.box.length,
      typeAt(at, text) {
        const here = Math.min(at, view.box.length);
        view.box = view.box.slice(0, here) + text + view.box.slice(here);
      },
      aloneOrFocused: () => view.alone ?? true,
      tabIs: tab => {
        view.p.tab = tab;
      },
      session: { snapshotAt: 1, guard: promise => promise },
      report: () => ({
        status: view.status,
        kind: null,
        title: view.title,
        cwd: view.cwd,
      }),
      takeKeyboard: () => {
        view.took += 1;
      },
      // Its stand-in was found saying that a turn runs or waits (main.js `stoodBusy`).
      stood: 0,
      stoodBusy: () => {
        view.stood += 1;
      },
    };
    // Drawn all the time, unless a test says when it last was.
    Object.defineProperty(view, 'lastRender', {
      get: () => view.drawnAt ?? this.now,
    });
    // The pane's own word on whether the person sees it (main.js `looking`).
    view.looking = () => this.now - view.lastRender < 1500;
    // And the app's: its window is in front and shows that tab (main.js `inFront`).
    view.inFront = tab => this.active && (this.shown ?? tab) === tab;
    return view;
  }

  drain() {
    return new Promise(resolve => {
      let rounds = 12;
      const next = () => (rounds-- > 0 ? setImmediate(next) : resolve());
      next();
    });
  }

  // What the app does by itself.
  app() {
    for (const m of this.machineList.values()) {
      if (m.away) {
        m.layout = 'unavailable';
        continue;
      }
      if (m.readAt !== null && this.now >= m.readAt) {
        m.readAt = null;
        if (this.cannotRead(m.doc.value, m.name)) m.layout = 'unavailable';
        else {
          m.layout = 'ready';
          m.model = copy(m.doc.value);
        }
      }
      if (m.layout !== 'ready') continue;
      // A block whose terminal is gone goes out.
      let dropped = false;
      for (const { tab } of tabsOf(m.doc.value))
        for (const block of [...blocksOf(tab.root)]) {
          const terminal = block.content?.terminal;
          if (
            !terminal ||
            this.terms.get(named(m.name, terminal))?.state === 'live'
          )
            continue;
          const parent = parentOf(tab.root, block.id);
          parent.children = parent.children.filter(c => c !== block);
          dropped = true;
        }
      if (dropped) this.changed(m, true);
    }
  }

  async advance(ms, step = 1000) {
    const end = this.now + ms;
    while (this.now < end) {
      const target = Math.min(end, this.now + step);
      let still = 0; // timers run since the clock last moved
      for (;;) {
        const due = this.timers
          .filter(t => t.at <= target)
          .sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        // A timer of no delay that sets itself again would keep this going for ever.
        still = due.at > this.now ? 1 : still + 1;
        if (still > STILL)
          throw new Error('the agent never stops asking its clock: a timer of no delay is set again every time it runs');
        this.timers.splice(this.timers.indexOf(due), 1);
        this.now = Math.max(this.now, due.at);
        due.fn(due.cx);
        await this.drain();
      }
      this.now = target;
      this.app();
      // (The world's clock is each pane's own: see Agent.tick.)
      for (const agent of this.agents) agent.tick(true);
      await this.drain();
    }
  }

  // herdr-core's API, as `hc connect` speaks it.
  rpc({ method, params }) {
    const name = params.on ?? null;
    const m = this.machineList.get(name);
    const fail = (message, kind = null) => ({
      error: { message, data: { kind } },
    });
    this.log.push({
      what: method,
      machine: name,
      name: params.name,
      version: params.version,
    });
    // What happens first: another writer gets in, or the core says no (it throws).
    try {
      this.before?.(method, params);
    } catch (error) {
      this.log[this.log.length - 1].failed = true;
      return fail(String(error.message));
    }
    if (!m) return fail(`no machine "${name}"`, 'machine_unknown');
    if (m.away) return fail(`${name} is unreachable`, 'unavailable');
    // Any other document than the app's layout: kept as written, read by nobody else.
    if (params.name !== 'herdr-app') {
      const held = (m.others[params.name] ??= { value: null, version: 0 });
      if (method === 'doc.get')
        return { result: { value: copy(held.value), version: held.version } };
      if (params.version !== held.version)
        return fail('the document changed', 'conflict');
      held.value = copy(params.value);
      held.version += 1;
      return { result: { version: held.version } };
    }
    if (method === 'doc.get')
      return { result: { value: copy(m.doc.value), version: m.doc.version } };
    if (method === 'doc.set') {
      // A layout is a list of spaces. What the real core does with anything else must
      // never be found out: no test gets such a write through (it stays in the log).
      if (!Array.isArray(params.value?.spaces)) {
        this.log[this.log.length - 1].refused = true;
        return fail('a layout document without spaces', 'invalid');
      }
      if (params.version !== m.doc.version)
        return fail('the document changed', 'conflict');
      m.doc.value = copy(params.value);
      this.changed(m);
      this.log[this.log.length - 1].value = copy(params.value);
      return { result: { version: m.doc.version } };
    }
    return fail(`unknown method ${method}`);
  }

  async wait(what) {
    while (this.held.has(what)) await this.held.get(what);
  }

  async hc(args) {
    const [command, ...rest] = args;
    const answer = (code, out) => ({
      code,
      stdout: JSON.stringify(out),
      stderr: '',
    });
    if (command === 'run') {
      const cut = rest.indexOf('--');
      const flags = rest.slice(0, cut);
      const argv = rest.slice(cut + 1);
      const labels = {};
      let on = null;
      let cwd = null;
      for (let i = 0; i < flags.length; i += 1) {
        if (flags[i] === '--label') {
          const [key, ...value] = flags[(i += 1)].split('=');
          labels[key] = value.join('=');
        } else if (flags[i] === '--on') on = flags[(i += 1)];
        else if (flags[i] === '--cwd') cwd = flags[(i += 1)];
      }
      const entry = { what: 'hc run', machine: on, cwd, labels, argv };
      this.log.push(entry);
      await this.wait('hc run');
      const m = this.machineList.get(on);
      if (!m || m.away)
        return { code: 1, stdout: '', stderr: `${on} is unreachable` };
      const address = named(on, `t${m.count++}`);
      const terminal = {
        address,
        machine: on,
        state: 'live',
        labels,
        created_ms: this.now,
        cwd,
        fifo: true,
        heard: argv.slice(5),
      };
      this.terms.set(address, terminal);
      entry.address = address;
      this.onRun?.(terminal);
      return answer(0, { address, state: 'live' });
    }
    const address = rest.filter(a => !a.startsWith('--'))[0];
    const terminal = this.terms.get(address);
    const m = this.machineList.get(machineOf(address));
    if (command === 'get') {
      this.log.push({ what: 'hc get', address });
      await this.wait('hc get');
      if (!m || m.away || terminal?.state !== 'live')
        return answer(1, { error: { kind: 'not_found' } });
      return answer(0, { address, state: 'live', labels: terminal.labels });
    }
    if (command === 'kill') {
      this.log.push({ what: 'hc kill', address });
      await this.wait('hc kill');
      if (!m || m.away || terminal?.state !== 'live')
        return answer(1, { error: { kind: 'not_found' } });
      terminal.state = 'gone';
      return answer(0, {});
    }
    throw new Error(`the fake core has no hc ${command}`);
  }

  async exec(command, args, options = {}) {
    // The daemon's script (transport.js, bridge): where it is, then one of its commands.
    if (command === 'python3') {
      const at = args.indexOf('status');
      if (at < 0) return { code: 0, stdout: '/state/bridge_test.py\n', stderr: '' };
      const name = options.on ?? null;
      this.log.push({ what: 'status', machine: name, slot: args[at + 1] });
      if (this.machineList.get(name)?.away) throw new Error(`${name} is unreachable`);
      const daemon = this.daemons.get(`${name ?? ''}|${args[at + 1]}`);
      return {
        code: 0,
        stdout: JSON.stringify(daemon ?? { alive: false, meta: null, log: false }),
        stderr: '',
      };
    }
    if (args[1].includes('hc connect')) {
      const request = args[1].includes('<')
        ? fs.readFileSync(args[3], 'utf8')
        : args[3];
      const asked = JSON.parse(request);
      await this.wait(asked.method);
      const reply = this.rpc(asked);
      // (Late on its way back: what the core read is old when it is heard, and a
      // write by it is one on an older version.)
      if (asked.method === 'doc.get' && this.readLate)
        await new Promise(resolve => {
          this.timers.push({
            at: this.now + this.readLate,
            fn: () => resolve(),
            cx: null,
          });
        });
      return {
        code: 0,
        stdout: `${JSON.stringify({ jsonrpc: '2.0', id: 1, ...reply })}\n`,
        stderr: '',
      };
    }
    // The feed: sh -c FEED sh <pane> <lines…>, on the stand-in's machine.
    const name = options.on ?? null;
    const [pane, ...lines] = args.slice(3);
    this.log.push({ what: 'feed', machine: name, pane, lines });
    const m = this.machineList.get(name);
    if (!m || m.away) throw new Error(`${name} is unreachable`);
    if (this.feedFails) return { code: 1, stdout: '', stderr: 'cannot create' };
    const terminal = this.live(name).find(
      t => t.labels[LABEL] === pane && t.fifo
    );
    if (!terminal) return { code: 3, stdout: '', stderr: '' };
    terminal.heard.push(...lines);
    return { code: 0, stdout: '', stderr: '' };
  }

  panes() {
    const all = [];
    for (const m of this.machineList.values())
      for (const { tab } of tabsOf(m.model))
        for (const block of blocksOf(tab.root)) {
          const pane = named(m.name, block.id);
          const terminal = block.content.terminal
            ? named(m.name, block.content.terminal)
            : null;
          all.push({
            pane,
            terminal,
            ...(block.content.mod ? { mod: block.content.mod } : {}),
            tab: named(m.name, tab.id),
            focused: this.focus?.pane === pane,
            zoomed: this.zoomed === pane,
          });
        }
    return all;
  }

  run(name, args = {}) {
    this.ran.push([name, args]);
    if (this.ignores.has(name)) return null;
    if (name === 'pane.focus') {
      const move = () => {
        const pane = this.panes().find(p => p.pane === args.pane);
        if (pane) this.focus = { pane: pane.pane, terminal: pane.terminal };
      };
      // With a lag, whoever asks in the same moment still finds the focus where it was
      // (two copies' frames both see a stand-in in front).
      // (In the order asked: not before one that is still on its way.)
      const lands = Math.max(this.now + this.focusLag, this.focusLands);
      this.focusLands = lands;
      if (lands > this.now) this.timers.push({ at: lands, fn: move, cx: null });
      else move();
    }
    if (name === 'pane.swap' && args.target) this.swap(args.pane, args.target);
    return null;
  }
}

// A terminal's last report as the core keeps it: { state, app, kind }, each where said.
const reported = t => {
  const line = (t.heard ?? []).findLast(l => l.startsWith('s state='));
  if (!line) return null;
  const [state, app, kind] = ['state', 'app', 'kind'].map(
    key => new RegExp(`(?:^|:)${key}=([^:]*)`).exec(line.slice(2))?.[1]
  );
  return { state, ...(app ? { app } : {}), ...(kind ? { kind } : {}) };
};

export const world = new World();

export const appHome = () => '/tmp/mc-test-app',
  checking = () => world.isChecking,
  window = () => ({ active: world.active, platform: 'linux' }),
  panes = () => world.panes(),
  props = () => world.paneProps,
  run = (name, args) => world.run(name, args),
  setShared = (key, value) => {
    world.sharedState.set(key, value);
    return null;
  },
  shared = key => world.sharedState.get(key) ?? null,
  focused = () =>
    world.focus
      ? {
          space: null,
          tab: null,
          shown: null,
          agent: null,
          cwd: null,
          pane: null,
          terminal: null,
          ...world.focus,
        }
      : null,
  terminals = () =>
    // (`listed: false`: a terminal the core has and the app's list does not, yet.)
    world.live().filter(t => t.listed !== false).map(t => ({
      address: t.address,
      name: t.name ?? null,
      state: t.state,
      labels: { ...t.labels },
      created_ms: t.created_ms,
      cwd: t.cwd,
      // (What it runs, where a test says it: herdr.d.ts `terminals()` has `argv`.)
      ...(t.argv ? { argv: [...t.argv] } : {}),
      // What it last reported of itself: the last state line it was told.
      status:
        (t.heard ?? [])
          .findLast(line => line.startsWith('s state='))
          ?.match(/state=(\w+)/)?.[1] ?? null,
      // And that report whole, as the app has it beside the word (seen on 0.1.16).
      report: reported(t),
    })),
  keys = () => world.keyList,
  updates = () => ({ app: { version: world.version } }),
  machines = () =>
    [...world.machineList.values()].map(m => ({
      name: m.name,
      layout: m.layout,
    }));
export const exec = (...a) => world.exec(...a);
export const hc = (...a) => world.hc(...a);
