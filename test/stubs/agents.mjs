// What tests of mod/agent.js share: a native pane with its Agent on the fake world's clock
// (core.mjs), and words for what that world then holds. Importing this makes core.mjs the
// `herdr` module of the mod.
import './register-core.mjs';

import { ids, world } from './core.mjs';

const { Agent } = await import('../../mod/agent.js');
const { keepTabRecord } = await import('../../mod/kept.js');
const { LABEL, MADE, MAKE } = await import('../../mod/standin.js');

export const SWITCH = 'my-claude.agent'; // the app's shared key
export const OWN = 'my-claude'; // a machine's own document
export const SLOT = 'my-claude.slot';
export const bare = id => String(id).slice(String(id).lastIndexOf('/') + 1);

// A native pane in a tab of its own, its agent on the world's clock. `claude`: the
// machine Claude runs on, when that is not the space's.
export function pane(machine, n, { claude = machine, open, view } = {}) {
  const at = world.open(machine, n, open);
  const v = world.view({
    tab: at.tab,
    slot: `slot-${n}`,
    machine: claude,
    ...view,
  });
  const cx = world.cx();
  const agent = new Agent(v, cx);
  world.agents.push(agent);
  return { ...at, machine, view: v, agent, cx };
}

// What a pane opened without props goes by in its tab ({ slot, cwd, machine }), as that
// pane told every copy when it began (main.js `identity`, the one place that tells it:
// an Agent tells nothing). Whoever stands for the pane while it does not run reads it.
export const told = (tab, record) =>
  keepTabRecord(tab, { cwd: null, machine: null, ...record });

export const standIns = p =>
  world.live(p.machine).filter(t => t.labels[LABEL] === bare(p.pane));
export const standIn = p => standIns(p)[0] ?? null;
export const blockOf = (p, terminal) =>
  world
    .children(p.tab)
    .find(b => b.content.terminal === bare(terminal.address)) ?? null;
// The stand-in's pane as the app lists it.
export const shown = p =>
  world.panes().find(x => x.terminal === standIn(p).address);
export const takeOut = (p, block) => {
  const kids = world.children(p.tab);
  kids.splice(kids.indexOf(block), 1);
  world.changed(world.machine(p.machine), true);
};

// Blocks for `open`: a shell that lives (on `machine`), and a native pane.
export const shell = (n, terminal, more = {}, machine = null) => {
  const address = `${machine ? `${machine}/` : ''}${terminal}`;
  world.terms.set(address, {
    address,
    machine,
    state: 'live',
    labels: {},
    heard: [],
  });
  return { type: 'block', id: ids.pane(n), content: { terminal }, ...more };
};
export const native = (n, props = {}) => ({
  type: 'block',
  id: ids.pane(n),
  content: { mod: 'my-claude', props },
});

// A pane that does not run: its tab was not shown since the app started. Its stand-in
// is there from before, with what it was last told. `claude`: where its Claude runs;
// `props`: what the pane was opened with (default: the machine alone, as a pane known
// by its tab has it); `make`: the make of the script it runs (default: this build's;
// null: none on its terminal, as the builds before there were makes left them).
export function absent(
  machine,
  n,
  slot,
  { claude = machine, said = 'working', props, make = MAKE } = {}
) {
  const m = world.machine(machine);
  const address = `${machine ? `${machine}/` : ''}t${m.count++}`;
  const at = world.open(machine, n, {
    blocks: [
      native(n, props ?? (claude === null ? {} : { machine: claude })),
      {
        type: 'block',
        id: ids.pane(900 + n),
        content: { terminal: bare(address) },
        size: { px: 0 },
        max: 0,
      },
    ],
  });
  const terminal = {
    address,
    machine,
    state: 'live',
    labels: {
      [LABEL]: ids.pane(n),
      [SLOT]: slot,
      ...(make === null ? {} : { [MADE]: String(make) }),
    },
    created_ms: world.now,
    heard: [`s state=${said}:app=claude-code`, 't Claude Code'],
    fifo: true,
  };
  world.terms.set(address, terminal);
  return { ...at, machine, terminal };
}

// The app can no longer read a machine's layout, whatever is in it; and can again.
export const unreadable = name => {
  world.cannotRead = (doc, machine) => machine === name;
  world.machine(name).readAt = world.now;
};
export const readable = name => {
  world.cannotRead = () => false;
  world.machine(name).readAt = world.now;
};
export const layoutWrites = () =>
  world.count('doc.set', e => e.name === 'herdr-app');
