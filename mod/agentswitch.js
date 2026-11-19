// The switch: whether native panes are among Herdr's agents at all. agent.js makes and
// ends the stand-ins; this says when there are to be none, for whom, and why.
import { setShared, shared, updates } from 'herdr';

// What this app knows of it, for all its panes: { off, app, why, at, machines }.
// - off, app, why, at: the app's own switch, for every pane. Set when the app could not
//   read a layout with a stand-in's block in it (`app`: its version; under another version
//   panes try again) and by `/agent off` (`app: '*'`: until `/agent on`).
// - machines: [{ name, why, at }], the machines whose own switch was found off (`name`
//   null: this computer): for the panes in their spaces, until `/agent on`.
// No pane has a stand-in while the switch is off for it.
const SWITCH = 'my-claude.agent';
// A machine's own switch, in its core: the document { agent: { off, why, at } }. Written
// by tools/standin-clean.py before it takes blocks out, so that no pane puts them back;
// `/agent on` takes it away.
const OWN = 'my-claude';

// The app's version, asked once: it does not change while the app runs.
let version;
const appVersion = () => {
  if (version !== undefined) return version;
  try {
    version = updates()?.app?.version ?? null;
  } catch {
    version = null;
  }
  return version;
};

// The machines known to be off, as stored. (An earlier build kept their names alone, and
// turned the whole app off with them.)
const machinesOf = stored =>
  (stored?.machines ?? []).map(m =>
    m && typeof m === 'object' ? m : { name: m ?? null }
  );

// The switch as it stands for the panes of a machine (null: this computer): what turns
// them off, { off, why, at, machine }, or null. The app's own comes first, and has no
// `machine`; a pane that does not know its machine yet (none given: no machine has that
// name) goes by that alone.
export function agentSwitch(machine) {
  const stored = shared(SWITCH);
  if (stored?.off && (stored.app === '*' || stored.app === appVersion()))
    return stored;
  const own = machinesOf(stored).find(m => m.name === machine);
  return own ? { off: true, machine, why: own.why, at: own.at } : null;
}

// What /status says of a switch that is off.
export function offWords(off) {
  const where =
    off.machine === undefined ? '' : ` on ${off.machine ?? 'this computer'}`;
  const since = Number.isFinite(off.at)
    ? ` since ${new Date(off.at).toLocaleString()}`
    : '';
  return `off${where}${since}: ${off.why ?? 'no reason given'}. /agent on turns it on again`;
}

// The app's own switch goes off; what is known of machines stays beside it.
const appOff = (app, why, at) =>
  setShared(SWITCH, {
    off: true,
    app,
    why,
    at,
    machines: machinesOf(shared(SWITCH)),
  });

// The app could not read a layout with a stand-in's block in it (agent.js, watch): off
// for this version of the app.
export const layoutUnread = now =>
  appOff(
    appVersion(),
    'the app could not read a layout with a terminal that stands for a Claude pane in it',
    now
  );

// A machine's own switch (see OWN): true when it is off there, and then this app knows
// it, for the panes of that machine. `core(method, params)`: herdr-core's API.
export async function machineOff(core, machine) {
  const own = await core('doc.get', { name: OWN, on: machine });
  const off = own.value?.agent;
  if (!off?.off) return false;
  const stored = shared(SWITCH) ?? {};
  setShared(SWITCH, {
    ...stored,
    machines: [
      ...machinesOf(stored).filter(m => m.name !== machine),
      {
        name: machine,
        why: off.why ?? `switched off on ${machine ?? 'this computer'}`,
        at: off.at ?? Date.now(),
      },
    ],
  });
  return true;
}

// `/agent on` and `/agent off`: the app's own switch, for every pane. On: also the own
// switch of every machine known to be off, and of `here`, the machine of the pane that
// was asked. Answers what there is to say about it, or null.
export async function turn(word, core, here) {
  if (word === 'off') {
    appOff('*', 'turned off with /agent off', Date.now());
    return null;
  }
  if (word !== 'on') return 'Usage: /agent on|off';
  const known = machinesOf(shared(SWITCH)).map(m => m.name);
  const still = [];
  for (const machine of new Set([...known, here])) {
    try {
      const own = await core('doc.get', { name: OWN, on: machine });
      if (!own.value?.agent) continue;
      const { agent: _gone, ...rest } = own.value;
      await core('doc.set', {
        name: OWN,
        on: machine,
        value: Object.keys(rest).length ? rest : null,
        version: own.version,
      });
    } catch (error) {
      // Not reached: where it was known to be off it stays off, and that is said.
      if (known.includes(machine))
        still.push(
          `${machine ?? 'this computer'} (${error?.message ?? error})`
        );
    }
  }
  setShared(SWITCH, null);
  ended.clear();
  return still.length
    ? `On again here. Still switched off on ${still.join(', ')}: panes there turn it off again until /agent on reaches it`
    : null;
}

// A switch is for every pane it names: also for those of tabs not shown since the app
// started, which have no copy running to end their stand-ins. So when one goes off, every
// stand-in it is for ends, once for all the copies that run. Answers, for a switch that
// is off: { first: nobody asked for this one yet, done: the addresses ended for it }.
const ended = new Map(); // whose switch (a machine's name, or the app's) → { at, done }
export function ending(off) {
  const whose = off.machine === undefined ? 'the app' : `on ${off.machine}`;
  const first = ended.get(whose)?.at !== off.at;
  if (first) ended.set(whose, { at: off.at, done: new Set() });
  return { first, done: ended.get(whose).done };
}

// For tests: a new app.
export function forgetSwitch() {
  ended.clear();
}
