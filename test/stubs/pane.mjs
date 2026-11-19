// A real pane for a test: the view class itself, started without the app, over a scripted
// far side (far.mjs). What the app would call later (`cx.spawn`) starts at once and is
// remembered: `settle()` waits for all of it. Import a register module first.
import fs from 'node:fs';

import { entities, theme } from './tree.mjs';
import { heldIn, nest } from './views.mjs';

// A text field that holds its text: enough for the box.
export function field(text = '') {
  const f = {
    text,
    value: () => f.text,
    set_value(next) {
      f.text = next;
    },
    selected_range: () => ({ start: f.text.length, end: f.text.length }),
    set_selected_range() {},
    focus() {
      f.focused = true;
    },
    replace(more) {
      f.text += more;
    },
    on() {},
    set_auto_grow() {},
    release() {},
  };
  return f;
}

// What the app keeps for the mod from one start to the next (drafts, a tab's slot), kept
// for real from here on: the default stand-in forgets everything. Returns the Map behind
// it; `storage.end()` puts the forgetful one back.
export function storage() {
  const kept = new Map();
  const before = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, String(value)),
    removeItem: key => void kept.delete(key),
  };
  kept.end = () => {
    globalThis.localStorage = before;
  };
  return kept;
}

// A clock the test moves by hand, for a test file that asks for one (each file is a process
// of its own): `Date.now()` stands still until `cx.elapse(ms)`.
let held = null;
export function holdClock(at = 1_700_000_000_000) {
  held = { now: at };
  globalThis.__held = held; // the far side's waits move it too (far.mjs)
  Date.now = () => held.now;
  return held;
}

export function context() {
  const tasks = [];
  const timers = []; // what the pane asked its clock for: { due, f, every }
  const task = timer => {
    timers.push(timer);
    return {
      cancel() {
        const at = timers.indexOf(timer);
        if (at >= 0) timers.splice(at, 1);
      },
      is_done: () => !timers.includes(timer),
    };
  };
  const cx = {
    started: false, // tasks asked for while the pane is being made are not run
    notified: 0,
    clipboard: null,
    opened: [],
    notify() {
      cx.notified += 1;
    },
    stop_propagation() {},
    bind_keys() {},
    focus_handle: () => {
      const handle = {
        focused: false,
        focus() {
          handle.focused = true;
        },
        is_focused: () => handle.focused,
      };
      return handle;
    },
    // Kept, and run only when the test lets time pass (`elapse`). As in the kit, each is a
    // task that can be cancelled.
    timer: {
      after(ms, f) {
        return task({ due: Date.now() + ms, f });
      },
      every(ms, f) {
        return task({ due: Date.now() + ms, f, every: ms });
      },
    },
    // The repeating timers still running, by their interval.
    every: () => timers.filter(t => t.every).map(t => t.every),
    // The held clock moves on by `ms`: every timer that comes due runs, at its own time
    // and in order, one that repeats as often as it fits.
    elapse(ms) {
      if (!held) throw new Error('holdClock() first: this test file has no clock to move');
      const until = held.now + ms;
      for (;;) {
        timers.sort((a, b) => a.due - b.due);
        const next = timers[0];
        if (!next || next.due > until) break;
        held.now = Math.max(held.now, next.due);
        if (next.every) next.due += next.every;
        else timers.shift();
        next.f(cx);
      }
      held.now = until;
    },
    spawn(fn) {
      if (cx.started) tasks.push(fn(cx));
    },
    write_to_clipboard(text) {
      cx.clipboard = text;
    },
    read_from_clipboard: () => '',
    open_url(url) {
      cx.opened.push(url);
    },
    async settle() {
      while (tasks.length) await tasks.shift();
    },
  };
  // Nested views as the kit has them (views.mjs). `cx.frame(v)` is a frame of the app:
  // the pane describes itself, then the views it holds that were told to draw.
  cx.kit = nest(cx);
  cx.frame = v => {
    const notes = globalThis.__kit?.calls;
    const from = notes?.length ?? 0;
    const root = cx.kit.frame(() => v.render(cx));
    if (notes) cx.kit.paint(heldIn(notes.slice(from)));
    else cx.kit.paint(entities(root), entities);
    return root;
  };
  return cx;
}

// { v, cx }: a pane as the app would have it after its first frame. `fixture`: a recorded
// log's name, read into the session's state (the session itself stays a live one);
// `until`: only its lines up to that number, to stand at a moment of the conversation.
export async function realPane({ fixture, until = Infinity, cwd = '/w', machine = null } = {}) {
  const { default: MyClaude } = await import('../../mod/main.js');
  const { applyLines } = await import('../../mod/store.js');
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: 't', cwd, machine }, cx);
  cx.started = true;
  // (The box begins with what the pane found kept for it: its draft.)
  v.composer.input = field(v.composer.typed?.[1] ?? '');
  v.session.link = 'live';
  if (fixture)
    applyLines(
      v.session.state,
      fs
        .readFileSync(new URL(`../../fixtures/${fixture}`, import.meta.url), 'utf8')
        .split('\n')
        .filter(line => line && Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0) <= until)
        .join('\n')
    );
  // What a frame sets.
  v.t = theme;
  v.font = 'mono';
  v.prose = null;
  v.size = { width: 900, height: 700 };
  v.viewH = 500;
  return { v, cx };
}

// { v, cx, ask }: a real pane at the moment a recorded conversation asks the person
// something, the card waiting. Without a word it is permission.jsonl at its line 86, where
// Claude Code asks whether Bash may run `echo one > a.txt`. `request`: what the test adds
// to the recorded request (the recording has neither a rule to suggest nor a guarded
// call). `far`: the far side to answer it (far.mjs `farSide`), made before the pane.
// What comes back also has what every test of a card reads: the card's id and its box's,
// the pane drawn, the answers that went to Claude Code, a click on one of its buttons.
export async function askingPane({
  fixture = 'permission.jsonl',
  until = 86,
  request = {},
  far = null,
} = {}) {
  const { farSide } = await import('./far.mjs');
  const { click, ids } = await import('./tree.mjs');
  const side = farSide(far ?? {});
  const { v, cx } = await realPane({ fixture, until });
  const ask = v.session.state.asks[0];
  Object.assign(ask.request, request);
  const id = `${v.key}-ask-${ask.id}`;
  const pane = {
    v,
    cx,
    ask,
    side,
    id,
    box: `${id}:all`,
    draw: () => v.render(cx),
    // The answers that went to Claude Code, in order.
    answers: () => side.asked.filter(a => a.op === 'respond').map(a => a.response),
    async click(key) {
      await click(pane.draw(), `${id}-${key}`, cx);
      await cx.settle();
    },
    open: () => ids(pane.draw()).includes(id),
  };
  return pane;
}

// A pane to draw with, for a test of the drawing alone (no session, no app): the members
// the drawing computes with are real, `over` adds to them or replaces them, and with
// `rest` every other member is that (chain.mjs `anything()`: it answers any call). One
// place says what a drawing may take for granted of the pane: the code in mod/ asks no
// "is it there?" of these.
export function fakePane(over = {}, rest = undefined) {
  const real = {
    key: 'k',
    cwd: '/w',
    home: null,
    font: 'mono',
    prose: null,
    cache: new Map(),
    open: new Map(),
    tall: new Map(),
    allOpen: false,
    copied: null,
    imagePath: () => null,
    userScrolled() {},
    rows: { inView: false }, // no row's own view is drawing
    ...over,
  };
  return rest === undefined ? real : loose(real, rest);
}

// An object whose missing members are all `rest`.
export const loose = (real, rest) => new Proxy(real, { get: (o, k) => (k in o ? o[k] : rest) });
