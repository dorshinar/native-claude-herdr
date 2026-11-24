// A real pane for a test: the view class itself, started without the app, over a scripted
// far side (far.mjs). What the app would call later (`cx.spawn`) starts at once and is
// remembered: `settle()` waits for all of it. Import a register module first.
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { named, net, own } from './ends.mjs';
import { attend, handle } from './focus.mjs';
import { appKeeps } from './keeps.mjs';
import { entities, theme } from './tree.mjs';
import { heldIn, nest } from './views.mjs';

// A text field that holds its text, and the keyboard of the stand-in kit (focus.mjs).
export { elsewhere, field, keyboardAt, order } from './focus.mjs';
// The slot the test that runs calls "t" (ends.mjs): for what names it outside the pane.
export { named } from './ends.mjs';

// What the mod keeps from one start of the app to the next (mod/kept.js: a draft, a
// choice), kept for real from here on, in an app of its own (keeps.mjs): by default
// nothing is kept under a key. Returns what is kept, by its key, as the mod has it at
// this moment; `storage.end()` goes back to keeping nothing.
// The keys are the tests' own way of naming a thing, as the app's old storage had them:
// "draft:<slot>", "pastes:<slot>", "sending:<slot>" are a conversation's (`kept.of`),
// any other is a choice (`keep`). The slot "t" is the one the test that runs calls so
// (ends.mjs `named`): its own pane's, another slot in every test.
const OF_A_CONVERSATION = /^(draft|pastes|sending):(.*)$/s;
function at(key) {
  const [, kind, slot] = OF_A_CONVERSATION.exec(key) ?? [];
  if (kind) return kept.of(named(slot))[kind];
  return {
    get: () => keep.getItem(key),
    set: value => keep.setItem(key, value),
    remove: () => keep.removeItem(key),
  };
}
export function storage() {
  const app = appKeeps();
  return {
    app,
    get: key => at(key).get() ?? undefined,
    has: key => at(key).get() !== null,
    set: (key, value) => at(key).set(value),
    delete: key => at(key).remove(),
    end() {
      app.end();
      if (globalThis.__shared) delete globalThis.__shared['my-claude.kept'];
    },
  };
}

const { keep, kept } = await import('../../mod/kept.js');

// A clock the test moves by hand, for a test file that asks for one (each file is a process
// of its own): `Date.now()` stands still until `cx.elapse(ms)`.
let held = null;
// A key is let go, a moment after it went down, and the person's next key comes no
// sooner than a person presses again: what the pane hears wherever the keyboard is
// (main.js `letGo`). A key that picks in a sheet or answers a card is taken for held
// until then (asks.js `repeat`). With a clock that is not held, the moment is taken
// from the time the key went down.
// The same with no time passing (a test that counts its milliseconds): the key went
// down a while ago and was let go since, as far as the pane knows.
export function released(v, key, ms = 120) {
  if (v.asks.down?.key === key) v.asks.down.at -= 2 * ms;
  (v.letGo ??= {})[key] = Date.now() - ms;
}

export function letGo(v, cx, key, ms = 120) {
  if (globalThis.__held) {
    (v.letGo ??= {})[key] = Date.now();
    cx.elapse(ms);
  } else if (v.asks.down?.key === key) {
    v.asks.down.at -= 2 * ms;
    (v.letGo ??= {})[key] = Date.now() - ms;
  }
}

export function holdClock(at = 1_700_000_000_000) {
  held = { now: at };
  globalThis.__held = held; // the far side's waits move it too (far.mjs)
  Date.now = () => held.now;
  return held;
}

const STILL = 200; // timers run at one moment before `elapse` gives up (the suite's most: 6)
const TASKS = 1000; // tasks one `settle` waits for before it gives up (the suite's most: 4)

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
    // No handler of the mod hands an action on. In the app that does not reach the kit's
    // field: the action goes to the handlers above, and one nobody took is carried out
    // as a command of the mod by its name, or fails with a toast "<name> failed" (seen
    // live: Shift+Tab in a field of a server's form changed the mode). Here it fails
    // the test. (A test that counts the calls puts its own in place: it asserts none.)
    propagate() {
      throw new Error(
        'cx.propagate(): an action handed on is a command to the app, not a key for the field (commands.js KEYS `instead`)'
      );
    },
    bind_keys() {},
    focus_handle: handle,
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
    // and in order, one that repeats as often as it fits. A timer of no delay that sets
    // itself again would keep this going for ever, and no time limit ends a loop that
    // never waits: past STILL timers run with the clock standing still this throws.
    elapse(ms) {
      if (!held) throw new Error('holdClock() first: this test file has no clock to move');
      const until = held.now + ms;
      let still = 0; // timers run since the clock last moved
      for (;;) {
        timers.sort((a, b) => a.due - b.due);
        const next = timers[0];
        if (!next || next.due > until) break;
        still = next.due > held.now ? 1 : still + 1;
        if (still > STILL)
          throw new Error('the pane never stops asking its clock: a timer of no delay is set again every time it runs');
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
    // (A task that starts another every time would keep this going for ever, and where
    // none of them waits for anything real no time limit ends it: past TASKS it throws.)
    async settle() {
      for (let n = 0; tasks.length; n += 1) {
        if (n >= TASKS) throw new Error('the pane never stops starting tasks');
        await tasks.shift();
      }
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
  attend(cx);
  return cx;
}

// { v, cx }: a pane as the app would have it after its first frame. `fixture`: a recorded
// log's name, read into the session's state (the session itself stays a live one);
// `until`: only its lines up to that number, to stand at a moment of the conversation.
// `slot`: the conversation's slot, for a test that wants two open panes on one ("t":
// the test's own). With no word of it the pane has a slot no other open pane has, and
// the pane is closed when the test ends (ends.mjs).
export async function realPane({
  fixture,
  until = Infinity,
  cwd = '/w',
  machine = null,
  slot = null,
} = {}) {
  await net();
  const { default: MyClaude } = await import('../../mod/main.js');
  const { applyLines } = await import('../../mod/store.js');
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: slot === null ? own(machine) : named(slot), cwd, machine }, cx);
  cx.started = true;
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
    toolsOpen: false, // the calls fold (transcript.js `FOLDED`)
    copied: null,
    imagePath: () => null,
    userScrolled() {},
    rows: { inView: false }, // no row's own view is drawing
    budget: null, // and nothing is drawn to a budget (transcript.js `Budget`)
    faults: new Map(), // what could not be drawn is kept here (store.js `faultNoted`): its line says so only where it is
    ...over,
  };
  return rest === undefined ? real : loose(real, rest);
}

// An object whose missing members are all `rest`.
export const loose = (real, rest) => new Proxy(real, { get: (o, k) => (k in o ? o[k] : rest) });

// -- what a test of a pane says again and again -------------------------------------------
// Import these; do not declare them again in a test file. (`logged` stood in twenty-one
// files in four shapes: a test copied from a file with the other shape feeds the store a
// line it ignores, and an assertion that something is absent stays green.)
const { apply } = await import('../../mod/store.js');

// A line arrives in the pane's log: `k` is whose it is ('b' the daemon's, 'c' Claude
// Code's, 'u' the person's), `d` what it says.
export function logged(v, cx, k, d) {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
}

// Claude Code's word on a message it was sent: queued, started, completed.
export const lifecycle = (uuid, state) => ({ type: 'command_lifecycle', command_uuid: uuid, state });

// What the kit's `window` was asked while `f` ran, by name (['focus_prev']): a guard
// that no key of the pane asks the kit's window to move the keyboard (its stops are
// not the pane's fields: Shift+Tab by it left /rename's sheet). (With a register
// module's `window`: chain.mjs notes its calls.)
export function windowAsked(f) {
  const was = globalThis.__kit;
  globalThis.__kit = { calls: [] };
  try {
    f();
    return globalThis.__kit.calls.map(([name]) => name);
  } finally {
    globalThis.__kit = was;
  }
}

// One turn of the event loop; `settled`: thirty of them, enough for a chain of promises.
export const flush = () => new Promise(resolve => setImmediate(resolve));
export async function settled(turns = 30) {
  for (let turn = 0; turn < turns; turn += 1) await flush();
}

// The pane with its open sheet past its first moment, in which no key picks anything
// (sheet.js `freshSheet`; test/pane12-sheetkeys.test.mjs is about that moment): for a
// test that presses a sheet's key right after it opened the sheet.
export function stood(v) {
  if (v.sheet) v.sheet.shownAt = Date.now() - 1000;
  return v;
}

// The pane is looked at from here on, whatever is drawn (main.js `looking` goes by when
// the pane was last drawn, and a test that lets time pass draws nothing): for a test of
// what the pane does only while somebody looks, as an Output sheet's reads of a running
// command are (sheets.js `seen`; test/link12-output.test.mjs is about who looks).
export function looked(v) {
  v.looking = () => true;
  return v;
}

// Turns of the event loop until `holds()`; fails, naming `what`, when it never does.
// What is waited for may be the machine's own work (a file written to a real disk, a
// real process): that takes time, not turns. The 300 turns are over in a few
// milliseconds, and where the disk was slower the file "never came" (on a busy machine
// now and then; under an OS sandbox at every run). So after the turns it is looked for
// by the machine's clock, for up to ten seconds (`most` ms; the clock a test holds is
// another).
// A message on the session's ledger as one the pane sent (transport.js `Out`), made by
// hand: on its way, or with `failed` (why) one whose send got no answer.
// The newest message of a session whose send got no answer and of which the log says
// nothing, asked of the ledger as the code asks it (transport.js `sendsAs`: `open`).
// (The session had a getter for this, `unsent`, that nothing under mod/ read: gone.)
export const unsent = session => [...session.sent.values()].findLast(m => m.open) ?? null;

export function outgoing(session, { failed = null, ...message }) {
  const out = session.enter(message);
  if (failed) Object.assign(out, { answer: 'none', why: failed });
  return out;
}

const pause = globalThis.setTimeout; // (the machine's own, whatever a test puts in its place)
export async function until(what, holds, most = 10000) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await flush();
  }
  for (const began = performance.now(); performance.now() - began < most; ) {
    await new Promise(resolve => pause(resolve, 5));
    if (holds()) return;
  }
  assert.fail(`it never came: ${what}`);
}
