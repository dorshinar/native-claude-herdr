// What the stand-in's code reads from the app's lists, and the names and clocks its parts
// share (agent.js: a pane's own stand-in; agentabsent.js: those of panes that do not run).
import { machines, panes, setShared, shared, terminals } from 'herdr';

import { LABEL, machineOf } from './standin.js';

export { MOD } from './transport.js';
export const DOC = 'herdr-app'; // a machine's layout, in its core
export const SLOT = 'my-claude.slot'; // on the stand-in's terminal too: its pane's conversation

// What a pane opened without props goes by in its tab ({ slot, cwd, machine }, see identity
// in main.js), where every copy of the mod reads it as it stands now: the app's shared
// state, { [tab as the app names it]: { slot, cwd, machine, at } }. The mod's own
// storage is no such place: the app gives each copy its own view of it, as the storage
// was when the copy was made, and what another pane wrote down since is not in it (seen
// with a probe mod on 0.1.16). So a pane that runs could not know the conversation of a
// pane opened after it, and could not stand for it. Each pane tells what it goes by
// when it starts (agent.js); the newest few hundred are kept.
const TABS = 'my-claude.tabs';
export const tabRecord = tab => shared(TABS)?.[tab] ?? null;
export function keepTabRecord(tab, { slot, cwd, machine }) {
  const all = shared(TABS) ?? {};
  const had = all[tab];
  if (had && had.slot === slot && had.cwd === cwd && had.machine === machine)
    return;
  const next = Object.entries({
    ...all,
    [tab]: { slot, cwd, machine, at: Date.now() },
  })
    .sort((a, b) => (b[1]?.at ?? 0) - (a[1]?.at ?? 0))
    .slice(0, 300);
  setShared(TABS, Object.fromEntries(next));
}

// Oldest first, and the same for everyone who looks: where two were started in the same
// instant their addresses decide.
export const byAge = (a, b) =>
  a.created - b.created || (a.address < b.address ? -1 : 1);

// When something that did not work is tried again: `first` ms after the first time,
// `factor` times as long after each one more, five minutes at most.
export const backoff = (first, tries, factor = 2) =>
  Date.now() + Math.min(300000, first * factor ** tries);

// The live stand-ins in the app's list of terminals: [{ address, machine, pane, slot,
// created, status }]; those of one machine, of one pane (its id as that machine has
// it), of one conversation, where asked. `pane` is the label as it stands. A terminal
// that carries the label is a stand-in whatever the label says: counted as one, and
// ended when nothing is there for it. A name is made of the label (of a fifo, of a pane)
// only where isPaneId takes it for a pane's id: that is the caller's to ask.
export function standIns({ machine, pane, slot } = {}) {
  return terminals()
    .filter(t => t.state === 'live' && t.labels?.[LABEL])
    .map(t => ({
      address: t.address,
      machine: machineOf(t.address),
      pane: t.labels[LABEL],
      slot: t.labels[SLOT] ?? null,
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
