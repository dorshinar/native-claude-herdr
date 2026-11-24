// Both writers of a machine's layout document in one world: the real pane (main.js) with
// its real Agent AND the real newpane.js, over the fake core of core.mjs (documents with
// versions, stand-in terminals, the app's lists), plus the app's pane.split / pane.swap /
// pane.close with the app's list of panes behind the document (as splits.mjs models
// them; pane.swap is core.mjs's own). Made by pass 18's agent lens
// (`/tmp/p18-agent/probes/both.mjs`); imported first and alone, as a16-world.mjs is.
import { fresh, showTab, world } from './a16-world.mjs';

const { ids } = await import('./core.mjs');
const { context } = await import('./pane.mjs');
const { default: MyClaude } = await import('../../mod/main.js');
const { bornAnew } = await import('../../mod/newpane.js');
const { forgetAll } = await import('../../mod/agent.js');
const { LABEL } = await import('../../mod/standin.js');
const { farSide } = await import('./far.mjs');

const copy = value => JSON.parse(JSON.stringify(value));
export { world, ids, LABEL };

// sc: { lat: ms from a pane's making to its listing (75), eps: ms from the mod's ask to
//   the copy's init (1), closeMs (2), liveAfter: ms from a slot pane's start to its log
//   being read to its end (1500), step: ms per step (5), frames: draw every n ms (50) }
export function scene(sc = {}) {
  const lat = sc.lat ?? 75;
  const eps = sc.eps ?? 1;
  const closeMs = sc.closeMs ?? 2;
  const liveAfter = sc.liveAfter ?? 1500;
  const stepMs = sc.step ?? 5;
  delete world.exec; // (the wrappers of the scene before this one)
  fresh();
  // What `bridge.py status <slot>` answers on Claude's machine (agentabsent.js `daemonSays`).
  const side = farSide({
    bridge: {
      status: () => sc.status ?? { alive: true, meta: { state: 'idle', cwd: '/w', title: null }, log: true },
    },
  });
  bornAnew();
  const held = globalThis.__held;
  const T0 = held.now;
  const m = world.machine(null);
  m.count = 100;
  const due = [];
  // herdr-core answers through a process: `readMs` after it was asked (and a write lands then).
  const readMs = sc.readMs ?? 30;
  const viaCore = world.exec;
  world.exec = (command, args, options) => {
    if (!(command === 'sh' && String(args[1]).includes('hc connect')) || !readMs)
      return viaCore(command, args, options);
    return new Promise((resolve, reject) =>
      due.push({ at: held.now + readMs, f: () => viaCore(command, args, options).then(resolve, reject) })
    );
  };
  const P = []; // every pane of the mod: { id, props, v, cx, gone, how }
  const events = []; // what happened, with its time
  const note = (what, more = {}) =>
    events.push({ t: held.now - T0, what, ...more });
  let n = 0;
  const newId = () => ids.pane((n += 1) + 0x1000);
  const tabId = ids.tab(1);
  // -- the layout
  const doc = () => m.doc.value;
  const root = () => doc().spaces[0].tabs[0].root;
  const parentOf = (node, id) => {
    for (const child of node.children ?? []) {
      if (child.id === id) return node;
      const deeper = parentOf(child, id);
      if (deeper) return deeper;
    }
    return null;
  };
  const listSoon = (ms = lat) =>
    due.push({
      at: held.now + ms,
      f: () => {
        if (m.layout === 'ready') m.model = copy(doc());
      },
    });
  // The app changed its layout itself: the document has it (a new version), the app's
  // list of panes `ms` later.
  const appDid = (ms = lat) => {
    m.doc.version += 1;
    listSoon(ms);
  };
  world.open(null, 1, { blocks: sc.blocks ?? [] });
  const tab = tabId;
  showTab(tab);
  globalThis.__spaces[0].folder = '/space';
  const terminal = (address, cwd = '/term') => {
    world.terms.set(address, {
      address,
      machine: null,
      state: 'live',
      labels: {},
      created_ms: held.now,
      cwd,
      heard: [],
    });
  };
  const addBlock = (block, after = null) => {
    const parent = after ? parentOf(root(), after) : root();
    const kids = parent.children;
    kids.splice(
      after ? kids.findIndex(c => c.id === after) + 1 : kids.length,
      0,
      block
    );
  };
  const focus = pane => {
    const row = world.panes().find(x => x.pane === pane);
    world.focus = { pane, terminal: row?.terminal ?? null, tab };
  };
  // -- copies
  const copyFor = p => {
    const cx = context();
    const v = new MyClaude();
    world.paneProps = p.props ?? null;
    Object.assign(p, { v, cx });
    v.init({}, cx);
    world.paneProps = null;
    note('init', { pane: p.name, props: p.props });
  };
  const settleCopy = p => {
    const v = p.v;
    if (!v || p.set || !v.ready) return;
    p.set = true;
    p.cx.started = true;
    v.size = { width: 900, height: 700 };
    v.viewH = 500;
    due.push({
      at: held.now + (p.liveAfter ?? liveAfter),
      f: () => {
        if (p.gone !== null) return;
        v.session.link = 'live';
        v.session.snapshotAt = 1;
        note('log read', { pane: p.name });
      },
    });
  };
  const make = (props, how, after = null, name = null) => {
    const id = newId();
    const p = {
      id,
      name: name ?? `${how}${n}`,
      props,
      how,
      gone: null,
      v: null,
      cx: null,
      set: false,
      made: held.now - T0,
    };
    P.push(p);
    addBlock(
      {
        type: 'block',
        id,
        content: { mod: 'my-claude', ...(props ? { props } : {}) },
      },
      after
    );
    return p;
  };
  const closeNow = (id, by) => {
    const p = P.find(x => x.id === id);
    const parent = parentOf(root(), id);
    if (!parent) return;
    parent.children = parent.children.filter(c => c.id !== id);
    m.doc.version += 1;
    // (A pane that is closed leaves the app's list at once.)
    if (m.layout === 'ready') m.model = copy(doc());
    if (world.focus?.pane === id) {
      const left = world.panes().filter(x => x.mod);
      world.focus = left.length
        ? { pane: left.at(-1).pane, terminal: null, tab }
        : null;
    }
    if (!p) return;
    p.gone = held.now - T0;
    p.by = by;
    note('closed', { pane: p.name, by, began: Boolean(p.v?.began) });
    try {
      void p.v?.close(p.cx)?.catch?.(() => {});
    } catch (error) {
      note('close threw', { pane: p.name, error: String(error) });
    }
  };
  // -- the app's commands
  const inRun = Object.getPrototypeOf(world).run.bind(world);
  world.run = (name, args = {}) => {
    if (name === 'pane.split' || name === 'pane.swap' || name === 'pane.close')
      note(name, {
        pane: nameOf(args.pane),
        target: args.target ? nameOf(args.target) : undefined,
      });
    const how = sc.fail?.[name.slice(5)];
    // Refused as the app refuses: not carried out, and nothing said (a mod's `run`
    // answers nothing whatever becomes of the command: seen live, pass 24). 'throw' (a
    // refusal said at once) and 'rejects' (said afterwards) were this stand-in's own:
    // no app was seen to do either. The words are still taken, and are 'deaf'.
    if (how === 'throw' || how === 'rejects' || how === 'deaf') {
      world.ran.push([name, args]);
      return null;
    }
    if (name === 'pane.split') {
      world.ran.push([name, args]);
      if (!parentOf(root(), args.pane)) return null;
      const p = make(args.props, 'split', args.pane);
      appDid();
      due.push({
        at: held.now + eps,
        f: () => {
          if (p.gone === null) copyFor(p);
        },
      });
      due.push({ at: held.now + lat, f: () => p.gone === null && focus(p.id) });
      return null;
    }
    if (name === 'pane.close') {
      world.ran.push([name, args]);
      due.push({
        at: held.now + closeMs,
        f: () => closeNow(args.pane, 'the mod'),
      });
      return null;
    }
    // (pane.swap among them: the two trade places as core.mjs has it, each place
    // keeping its size.)
    return inRun(name, args);
  };
  const nameOf = id => P.find(p => p.id === id)?.name ?? id;
  // -- time
  const alive = () => P.filter(p => p.gone === null && p.v);
  const happens = () => {
    for (;;) {
      const next = due.findIndex(x => x.at <= held.now);
      if (next < 0) break;
      due.splice(next, 1)[0].f();
    }
  };
  let lastFrame = 0;
  const frames = sc.frames ?? 50;
  async function run(ms) {
    const end = held.now + ms;
    while (held.now < end) {
      happens();
      for (const p of alive()) {
        try {
          p.cx.elapse(0);
        } catch (error) {
          note('clock threw', {
            pane: p.name,
            error: String(error?.stack ?? error).slice(0, 400),
          });
        }
        settleCopy(p);
      }
      world.app();
      await world.drain();
      happens();
      for (const p of alive()) settleCopy(p);
      if (frames && held.now - lastFrame >= frames) {
        lastFrame = held.now;
        const listed = new Set(world.panes().map(x => x.pane));
        for (const p of alive()) {
          if (!listed.has(p.id)) continue;
          try {
            p.cx.frame(p.v);
          } catch (error) {
            note('frame threw', {
              pane: p.name,
              error: String(error?.stack ?? error).slice(0, 300),
            });
          }
        }
        await world.drain();
      }
      held.now += stepMs;
    }
  }
  // -- what he does
  // A native pane that is there from the start (listed), begun: `props` null: known by its tab.
  const native = (props, name, after = null, opts = {}) => {
    const p = make(props, 'start', after, name);
    m.doc.version += 1;
    m.model = copy(doc());
    focus(p.id);
    p.liveAfter = opts.liveAfter ?? 0;
    copyFor(p);
    if (!props?.slot && !props?.new) {
      // (As `lookNow` does once the pane was drawn in its tab.)
      p.v.begin(p.v.identity(p.v.p), p.cx);
    }
    settleCopy(p);
    return p;
  };
  // A split key in the pane that has the keyboard.
  const key = (given = {}) => {
    const at = world.focus?.pane;
    const p = make({ new: true, ...given }, 'key', at);
    appDid();
    copyFor(p);
    due.push({ at: held.now + lat, f: () => p.gone === null && focus(p.id) });
    note('key', { pane: p.name, beside: nameOf(at) });
    return p;
  };
  // The mod's files are saved: every copy is made anew, and the module holds nothing.
  const reload = () => {
    const open = P.filter(p => p.gone === null && p.v);
    for (const p of open) {
      p.v.session?.close();
      p.v.keyboard.close();
      p.v.care?.close();
    }
    forgetAll();
    bornAnew();
    note('reload');
    for (const p of open) {
      p.set = false;
      copyFor(p);
      if (!p.props?.slot && !p.props?.new) p.v.begin(p.v.identity(p.v.p), p.cx);
      settleCopy(p);
    }
  };
  const standIns = () =>
    world
      .live(null)
      .filter(t => t.labels[LABEL])
      .map(t => ({
        address: t.address,
        for: nameOf(t.labels[LABEL]),
        slot: t.labels['my-claude.slot'],
        said: (t.heard ?? [])
          .filter(l => l.startsWith('s '))
          .map(l => /state=(\w+)/.exec(l)[1]),
        block: Boolean(
          world.children(tab).some(c => c.content?.terminal === t.address)
        ),
      }));
  const order = () =>
    world
      .children(tab)
      .map(c =>
        c.content?.terminal
          ? `[${world.terms.get(c.content.terminal)?.labels[LABEL] ? `S:${nameOf(world.terms.get(c.content.terminal).labels[LABEL])}` : c.content.terminal}]`
          : nameOf(c.id)
      );
  const end = () => {
    for (const p of alive()) {
      p.v.session?.close();
      p.v.keyboard.close();
      p.v.care?.close();
    }
    forgetAll();
    bornAnew();
  };
  return {
    reload,
    side,
    held,
    T0,
    m,
    P,
    events,
    note,
    run,
    native,
    key,
    terminal,
    addBlock,
    focus,
    closeNow,
    standIns,
    order,
    end,
    tab,
    nameOf,
    appDid,
    doc,
    root,
    alive,
  };
}
