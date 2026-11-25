// What the stand-in's code reads from the app's lists, and the names and clocks its parts
// share (agent.js: a pane's own stand-in; agentabsent.js: those of panes that do not run).
import { machines, panes, terminals } from 'herdr';

import { resumedIn } from './commands.js';
import { LABEL, MADE, bare, machineOf, stateOf } from './standin.js';

export { MOD } from './transport.js';
export const DOC = 'herdr-app'; // a machine's layout, in its core
export const SLOT = 'my-claude.slot'; // on the stand-in's terminal too: its pane's conversation

// Oldest first, and the same for everyone who looks: where two were started in the same
// instant their addresses decide.
export const byAge = (a, b) =>
  a.created - b.created || (a.address < b.address ? -1 : 1);

// When something that did not work is tried again: `first` ms after the first time,
// `factor` times as long after each one more, five minutes at most.
export const backoff = (first, tries, factor = 2) =>
  Date.now() + Math.min(300000, first * factor ** tries);

// A document of a machine's core (its layout, DOC; its own switch, agentswitch.js) is
// written on the version it was read with, and a write on an older one is refused
// ("conflict"): another writer came first, which for a layout is the app at any change
// of a space or tab. That is the document's way of saying "read again", and no failure
// of anyone's. The one rule for whoever writes one: read again, WRITES writes in a row
// at most; the last of them counts as any other failure, and the count begins again.
export const WRITES = 4;
// Whether a write that failed is read again for. `met`: how many writes in a row met
// another writer's change before this one, counted by whoever asks: in one loop
// (`rewritten`), or from one look to the next (agent.js `settle`, `probe`;
// agentabsent.js `standFor`).
export const readAgain = (error, met) =>
  error?.kind === 'conflict' && met + 1 < WRITES;
// The loop. `change(doc, met)` is given the document as read, { value, version }, and
// makes its change of it (it writes, or finds nothing to write): what it answers is
// answered. Where its write met another writer's change the document is read again and
// it is asked again; whatever else it throws is thrown, and so is the last of WRITES
// such writes. `core(method, params)`: herdr-core's API; `doc`: the document, where the
// caller has read it already.
export async function rewritten(core, name, machine, change, doc = null) {
  for (let met = 0; ; met += 1) {
    doc ??= await core('doc.get', { name, on: machine });
    try {
      return await change(doc, met);
    } catch (error) {
      if (!readAgain(error, met)) throw error;
    }
    doc = null;
  }
}

// The make of the script a stand-in runs, by the labels of its terminal (standin.js,
// MAKE): 0 where none is told, or nothing that reads as one.
export const makeOf = labels => Number(labels?.[MADE]) || 0;

// What a terminal that reports "blocked" says it waits for: "permission", "question" (the
// words Herdr shows), or null. The app's list has a terminal's report whole (`report`,
// which names that only while it waits) beside its state in one word (`status`).
const waitsFor = t => {
  const kind = t.report?.kind;
  return kind === 'permission' || kind === 'question' ? kind : null;
};

// The live stand-ins in the app's list of terminals: [{ address, machine, pane, slot,
// make, created, status, kind }]; those of one machine, of one pane (its id as that
// machine has it), of one conversation, where asked. `pane` is the label as it stands
// (`kind`: see waitsFor). A terminal
// that carries the label is a stand-in whatever the label says: counted as one, and
// ended when nothing is there for it. A name is made of the label (of a fifo, of a pane)
// only where isPaneId takes it for a pane's id: that is the caller's to ask.
export function standIns({ machine, pane, slot } = {}, listed = terminals()) {
  return listed
    .filter(t => t.state === 'live' && t.labels?.[LABEL])
    .map(t => ({
      address: t.address,
      machine: machineOf(t.address),
      pane: t.labels[LABEL],
      slot: t.labels[SLOT] ?? null,
      make: makeOf(t.labels),
      created: t.created_ms ?? 0,
      status: t.status ?? null,
      kind: waitsFor(t),
    }))
    .filter(
      s =>
        (machine === undefined || s.machine === machine) &&
        (pane === undefined || s.pane === pane) &&
        (slot === undefined || s.slot === slot)
    );
}

// What each conversation's daemon says of itself in the app's list of terminals. A daemon
// runs in a terminal of its own on Claude's machine, named "mc-<slot>" (transport.js,
// `launch`), and reports its state there as an agent does (bridge.py, `report`). No tab
// shows that terminal, and the app lists it all the same: with its `name`, and with
// `status` null until it first reports (seen on 0.1.16). A conversation's name →
// [{ machine, state, kind }]: the same name may be in use on more than one machine. The
// state is one of the stand-in's three (stateOf); `kind`: see waitsFor.
const DAEMON = 'mc-';
export function daemonsSay(listed = terminals()) {
  const said = new Map();
  for (const t of listed) {
    const name = bare(t.name);
    if (t.state !== 'live' || !name.startsWith(DAEMON)) continue;
    const slot = name.slice(DAEMON.length);
    const state = stateOf(t.status);
    said.set(slot, [
      ...(said.get(slot) ?? []),
      { machine: machineOf(t.address), state, kind: waitsFor(t) },
    ]);
  }
  return said;
}

// Where a conversation is while it is not here: null (here), "there" (a terminal's
// Claude Code has it, and Herdr lists that terminal as an agent), "going" (handed to a
// terminal, and Herdr lists no such agent: its Claude Code has not come up yet, the
// terminal never opened, or it has ended and nobody took the conversation back).
// `handedOff`: the slot's word that the conversation was handed to a terminal: the
// pane's own session reads it from the log (transport.js `handedOff`), whoever stands
// for a pane that does not run from the daemon's `status` (`meta.handed_off`:
// agentabsent.js `daemonSays`); `id`: the conversation's.
// While it is "there" nothing stands for its panes (agent.js `elsewhere`,
// agentabsent.js `standFor`): Herdr listed two agents for one conversation, the
// pane's stand-in ("idle", with the title: true of the pane, where nothing runs) and
// the terminal's Claude Code, and its protocol has no word for "not here". While it is
// "going" the stand-in stays: it is the conversation's only agent.
// "An agent": the terminal reports a state and has a pane (agent.js, its head: what
// Herdr lists). Which terminal has the conversation is commands.js `resumedIn`'s word,
// the one the pane's own watch goes by.
export function awayIn(handedOff, id, listed = terminals()) {
  if (!handedOff) return null;
  const terminal = resumedIn(id, listed);
  return terminal?.status && panes().some(p => p.terminal === terminal.address)
    ? 'there'
    : 'going';
}
// How long a conversation that was "there" is still taken to be, once the app's list
// has no such agent: a list that misses a terminal at one look is no end (the two
// looks of the pane's own watch, a second apart: builtins.js `endedBy`).
export const BACK_MS = 1000;

// The app's word on a machine's layout: "ready" (read), "loading", "unavailable" (not
// read: the machine is away, or its document is one the app cannot read).
export const layoutOf = machine =>
  machines().find(m => (m.name ?? null) === machine)?.layout ?? null;

// When a closing pane looks whether it is still in the app's list, ms into the call: a
// pane the person closed leaves that list a moment in, the panes of an app that quits
// (or of a mod loaded anew) stay listed. Several times: the app ends the copy a quarter
// of a second in, and its timers come late meanwhile (seen: those of 20 to 100 ms at
// 117, those of 130 to 200 at 230; a pane closed by hand was out of the list after 5
// ms). What one look late in the call asks of the app does not land.
const LEFT_LOOKS = [0, 60, 120, 200];
// `look()` at each of those moments: true when it finds the pane gone. Answers true at
// the first look that does (the later ones are made all the same: gone at one look, it
// is gone at the next), and false after the last. For the pane's kept files (main.js,
// `leaves`) and for its stand-in (agent.js, `close`).
export const leftLooks = (cx, look) =>
  new Promise(resolve => {
    LEFT_LOOKS.forEach((ms, i) =>
      cx.timer.after(ms, () => {
        const gone = Boolean(look());
        if (gone || i === LEFT_LOOKS.length - 1) resolve(gone);
      })
    );
  });

// The panes of a tab as the app lists them now, in order: their names in one line.
export const orderOf = tab =>
  panes()
    .filter(p => p.tab === tab)
    .map(p => p.pane)
    .join(' ');
