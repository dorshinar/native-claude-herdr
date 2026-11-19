// What the stand-in's code reads from the app's lists, and the names and clocks its parts
// share (agent.js: a pane's own stand-in; agentabsent.js: those of panes that do not run).
import { machines, panes, terminals } from 'herdr';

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

// The make of the script a stand-in runs, by the labels of its terminal (standin.js,
// MAKE): 0 where none is told, or nothing that reads as one.
export const makeOf = labels => Number(labels?.[MADE]) || 0;

// The live stand-ins in the app's list of terminals: [{ address, machine, pane, slot,
// make, created, status }]; those of one machine, of one pane (its id as that machine has
// it), of one conversation, where asked. `pane` is the label as it stands. A terminal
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
// [{ machine, state }]: the same name may be in use on more than one machine. The state
// is one of the stand-in's three (stateOf).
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
      { machine: machineOf(t.address), state },
    ]);
  }
  return said;
}

// The app's word on a machine's layout: "ready" (read), "loading", "unavailable" (not
// read: the machine is away, or its document is one the app cannot read).
export const layoutOf = machine =>
  machines().find(m => (m.name ?? null) === machine)?.layout ?? null;

// The panes of a tab as the app lists them now, in order: their names in one line.
export const orderOf = tab =>
  panes()
    .filter(p => p.tab === tab)
    .map(p => p.pane)
    .join(' ');
