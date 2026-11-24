// The real pane (mod/main.js) with its real Agent in the fake core's world (core.mjs),
// on one held clock: what Herdr is told, and what the pane rings itself, as the pane's
// own clock and log bring it about. (agents.mjs drives an Agent alone, over a made-up
// view: what the view answers there is the test's word, not the pane's.) Imported
// first and alone: it puts the kit, and core.mjs as `herdr`, in place.
import './register-tree.mjs';

import { allClosed } from './ends.mjs';

import fs from 'node:fs';
import { registerHooks } from 'node:module';

const core = new URL('./core.mjs', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'herdr') return { url: core, shortCircuit: true };
    return next(specifier, context);
  },
});

export const { world } = await import('./core.mjs');
const { farSide } = await import('./far.mjs');
const stub = await import('./pane.mjs');
const { context, holdClock } = stub;
const { forgetAll } = await import('../../mod/agent.js');
const { default: MyClaude } = await import('../../mod/main.js');
const store = await import('../../mod/store.js');
const { FEED, LABEL } = await import('../../mod/standin.js');

const FIXTURES = new URL('../../fixtures/', import.meta.url);
const linesOf = name =>
  fs
    .readFileSync(new URL(name, FIXTURES), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));

// A new app and a new world, their clocks one: the world's `now` is the held clock's.
// What the pane asks of Claude's machine goes to the far side (far.mjs); what it asks of
// herdr-core (`hc connect`, a stand-in's feed, a daemon's `status`) to the world.
export function fresh() {
  // (A new app: the panes of the one before are closed.)
  allClosed();
  forgetAll();
  world.reset();
  const held = holdClock(1_800_000_000_000);
  Object.defineProperty(world, 'now', {
    get: () => held.now,
    set: at => {
      held.now = at;
    },
    configurable: true,
  });
  Date.now = () => held.now;
  globalThis.__notified = [];
  globalThis.__shared = {};
  const side = farSide();
  const inWorld = world.exec.bind(world);
  world.exec = (command, args, options) =>
    command === 'sh' &&
    (String(args[1]).includes('hc connect') || args[1] === FEED)
      ? inWorld(command, args, options)
      : globalThis.__exec(command, args, options);
  return side;
}

// The app shows that tab (`spaces()`, from the world's document of this computer).
export function showTab(tab) {
  world.shown = tab;
  globalThis.__spaces = world.machine(null).doc.value.spaces.map((s, i) => ({
    id: s.id,
    active: i === 0,
    folder: s.folder,
    tabs: s.tabs.map(t => ({ id: t.id, active: t.id === tab })),
  }));
}

// A real pane opened with a slot of its own in tab `n` of the world, its log read to
// its end: `fixture` up to the line numbered `until`.
export function pane(n, { slot = 't', fixture = null, until = Infinity } = {}) {
  const at = world.open(null, n, { props: { slot } });
  world.paneProps = null;
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  v.ownSlot = true;
  v.start({ slot, cwd: '/w', machine: null }, cx);
  cx.started = true;
  v.session.link = 'live';
  const p = {
    ...at,
    v,
    cx,
    drawn: 0,
    fixture: fixture ? linesOf(fixture) : [],
  };
  for (const line of p.fixture)
    if (line.s <= until) store.apply(v.session.state, line);
  v.size = { width: 900, height: 700 };
  v.viewH = 500;
  v.session.snapshotAt = 1;
  return p;
}

// The fixture's lines numbered `from` to `to` arrive in the pane's log, now.
// (What the log brings asks for a frame, as the pane's read loop does: transport.js.)
export function feed(p, from, to) {
  for (const line of p.fixture)
    if (line.s >= from && line.s <= to)
      store.apply(p.v.session.state, { ...line, t: Date.now() });
  p.v.changed(p.cx);
  p.cx.notify();
}
// A line arrives in the pane's log (pane.mjs `logged`), and a frame is asked for.
export function logged(v, cx, k, d) {
  stub.logged(v, cx, k, d);
  cx.notify();
}

// When the app draws the pane, in a second of its clock.
export const FRAMES = {
  'a frame each second': () => true,
  'frames when the pane asks': p => p.cx.notified !== p.drawn,
  'no frame': () => false,
};
export function frame(p) {
  p.drawn = p.cx.notified;
  p.cx.frame(p.v);
}
// `n` seconds of the pane's clock (its `everySecond` runs the Agent's tick), each with
// a frame where `draws` says so, the app's own doing, and what was awaited.
export async function seconds(p, n, draws = FRAMES['no frame']) {
  for (let second = 0; second < n; second += 1) {
    if (draws(p)) frame(p);
    p.cx.elapse(1000);
    world.app();
    await world.drain();
  }
}

export const standIn = p =>
  world.live(null).find(t => t.labels[LABEL] === p.pane.split('/').pop());
// The states the stand-in was told from its line numbered `from` on: "blocked(permission)".
export const told = (terminal, from = 0) =>
  (terminal?.heard ?? [])
    .slice(from)
    .filter(line => line.startsWith('s state='))
    .map(line => {
      const state = /state=(\w+)/.exec(line)[1];
      const kind = /kind=(\w+)/.exec(line)?.[1];
      return kind ? `${state}(${kind})` : state;
    });
// What the pane rang and toasted itself: "done", 'toast "w finished"'.
export const rang = () =>
  globalThis.__notified.map(n =>
    n[0] === 'sound' ? n[1] : `toast "${n[1].title}"`
  );
// What the pane says of itself under the shared key, by its slot.
export const shared = (slot = 't') =>
  world.sharedState.get('my-claude.status')?.[slot]?.status ?? null;
