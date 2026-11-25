// What a test makes ends with the test, and a test's pane has a slot of its own.
//
// Why: the mod keeps things by a conversation's slot for as long as the app runs (a
// hand-over's record, what the box keeps, the last openings), and a test file is one
// process. Every pane of `realPane` was the slot "t" and none was closed, so a test's
// pane met what the panes of the tests before it had left (pass 25: 240 of 472 test
// files made a session beside an open one of its slot; seventeen tests went red at a
// merge because one test's hand-over refused the next test's Enter).
//
// The rules, in this one place:
//   - every `Session` made while a test runs is closed when that test ends
//     (`session.close()`, what `onMac` did for its own pane). One made outside any test
//     (at the file's top, in a `before`) is the file's and stays.
//   - a pane made with no word of its slot (`realPane()`, `drive()`) has a slot no other
//     open pane has. The first of a test gets the slot the test calls "t" (`named`); one
//     made while that is open gets another (`own`). A test that closed its pane and makes
//     one again has the conversation again, as after a start of the app: a test that
//     wants the same slot twice CLOSES the first pane (`v.session.close()`), or asks.
//   - "t" is a name, not a slot: in every test it is another slot (`named('t')`: "t-7"),
//     so nothing a test left under it is there for the next. `storage()`'s keys
//     ("draft:t") and `realPane({ slot: 't' })` go by it; what else names the slot (an
//     element's id, a file of the box, the far side's words) reads it from the pane
//     (`v.slot`, `v.key`).
//   - two open panes on one slot are for a test that ASKS: `realPane({ slot: 't' })`, or
//     a slot's own name given to whoever makes the session (`new Session({ slot })`).
//
// The hooks are the file's (node:test's root): this module is imported where a test file
// begins (the register modules, pane.mjs, drive.mjs), never first from inside a test.
// Only a test file has them (`*.test.mjs`): in a script that is run for what it prints
// (stubs/fold24-walk.mjs under a plant) node:test would print a summary of no tests.
import { afterEach, beforeEach } from 'node:test';

// What stands open, innermost last: [0] is the file's own, then the test that runs (and
// a subtest of it): { slots: the test's own slot by its stem, sessions }. A session is
// held weakly: a test of what keeps a closed pane (test/rows3-senders.test.mjs) must
// not find it kept by this list.
const frames = [{ slots: new Map(), sessions: [] }];
const frame = () => frames[frames.length - 1];
// (One that is closed, or gone, is noted no longer. What a WeakRef is asked for is
// held until the job that asked ends, and every pane made asks all of them (`own`):
// noted for good, every closed pane of a run of walks was asked for at the start of
// each walk after it and so held through that walk, with every row it had read:
// 480 walks of test/stubs/scroll26-walk.mjs ended at 768 MB: 26T9.)
const sessions = () => {
  const at = frame();
  const live = [];
  at.sessions = at.sessions.filter(ref => {
    const session = ref.deref();
    if (!session || session.closed) return false;
    live.push(session);
    return true;
  });
  return live;
};
let given = 0; // slots given out in this file

const fresh = stem => `${stem}-${(given += 1)}`;
const first = stem => {
  const { slots } = frame();
  if (!slots.has(stem)) slots.set(stem, fresh(stem));
  return slots.get(stem);
};

// The slot the test that runs calls `name`: "t" is the test's own, any other is itself.
export const named = name => (name === 't' ? first('t') : name);

// A slot for a pane that says nothing of its slot: the test's own (of that `stem`: "t",
// or what a maker calls its panes) unless an open session of this test has it on that
// machine.
export function own(machine = null, stem = 't') {
  const slot = first(stem);
  const taken = sessions().some(
    s => !s.closed && s.slot === slot && (s.machine ?? null) === machine
  );
  return taken ? fresh(stem) : slot;
}

// Every session made from here on is noted with the test that runs. (The class is the
// mod's and is not changed: its `super()` passes through a class of the tests' own,
// which notes the session and is otherwise the one it extends.)
let netted = false;
export async function net() {
  if (netted) return;
  netted = true;
  const { Session } = await import('../../mod/transport.js');
  const Base = Object.getPrototypeOf(Session);
  class Noted extends Base {
    constructor(...args) {
      super(...args);
      frame().sessions.push(new WeakRef(this));
    }
  }
  Object.setPrototypeOf(Session, Noted);
}

if (/\.test\.mjs$/.test(globalThis.process?.argv?.[1] ?? '')) {
  beforeEach(async () => {
    frames.push({ slots: new Map(), sessions: [] });
    // (Only where the mod is loaded at all: the stand-ins for `herdr` say so.)
    if (globalThis.__modLoaded) await net();
  });
  afterEach(() => {
    if (frames.length < 2) return;
    for (const session of sessions()) session.close();
    frames.pop();
  });
}

// Every session the test that runs has made so far is closed: for a test that goes
// through a table of cases, each with a pane or a session of its own (a new app, a
// new far side for each case), where the case before is over.
export function allClosed() {
  for (const session of sessions()) session.close();
}

// The sessions of the test that runs that are open: for a test of this module.
export const open = () => sessions().filter(s => !s.closed);

// How many sessions are noted with the test that runs, closed ones that were not yet
// looked at among them: for a test of what a run of walks keeps (26T9).
export const noted = () => frame().sessions.length;
