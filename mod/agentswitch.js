// The switch: whether native panes are among Herdr's agents at all. agent.js makes and
// ends the stand-ins; this says when there are to be none, and why.
import { setShared, shared, updates } from 'herdr';

// For every pane of this app: { off, app, why, at, machines }. Set when the app could not
// read a layout with a stand-in's block in it (`app`: its version; under another version
// panes try again), by `/agent off`, and where a machine's own switch says so (`app: '*'`:
// until `/agent on`). No pane has a stand-in while it is off.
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

// The switch as it is stored, or null when it is not off for this version of the app.
export function agentSwitch() {
  const off = shared(SWITCH);
  return off?.off && (off.app === '*' || off.app === appVersion()) ? off : null;
}

// What /status says of a switch that is off.
export function offWords(off) {
  const since = Number.isFinite(off.at)
    ? ` since ${new Date(off.at).toLocaleString()}`
    : '';
  return `off${since}: ${off.why ?? 'no reason given'}. /agent on turns it on again`;
}

// The app could not read a layout with a stand-in's block in it (agent.js, watch): off
// for this version of the app.
export function layoutUnread(now) {
  setShared(SWITCH, {
    off: true,
    app: appVersion(),
    why: 'the app could not read a layout with a stand-in block in it',
    at: now,
  });
}

// A machine's own switch (see OWN): true when it is off there, and then the app's
// switch is off too, with the machine's reason. `core(method, params)`: herdr-core's API.
export async function machineOff(core, machine) {
  const own = await core('doc.get', { name: OWN, on: machine });
  const off = own.value?.agent;
  if (!off?.off) return false;
  const had = agentSwitch();
  setShared(SWITCH, {
    off: true,
    app: '*',
    why: off.why ?? `switched off on ${machine ?? 'this computer'}`,
    at: off.at ?? Date.now(),
    machines: [...new Set([...(had?.machines ?? []), machine])],
  });
  return true;
}

// `/agent on` and `/agent off`: the switch, for every pane of this app. On: also the
// own switch of every machine known to be off, and of `here`, the machine of the pane
// that was asked. Answers what there is to say about it, or null.
export async function turn(word, core, here) {
  if (word === 'off') {
    setShared(SWITCH, {
      off: true,
      app: '*',
      why: 'turned off with /agent off',
      at: Date.now(),
    });
    return null;
  }
  if (word !== 'on') return 'Usage: /agent on|off';
  const off = shared(SWITCH);
  const known = off?.machines ?? [];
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
  endedFor = null;
  return still.length
    ? `On again here. Still switched off on ${still.join(', ')}: panes there turn it off again until /agent on reaches it`
    : null;
}

// The switch is for every pane: also for those of tabs not shown since the app started,
// which have no copy running to end their stand-ins. So every stand-in the app lists
// ends when it goes off, once for all the copies that run. Answers, for a switch that
// is off: { first: nobody asked for this one yet, done: the addresses ended for it }.
let endedFor = null; // { at, done }
export function ending(off) {
  const first = endedFor?.at !== off.at;
  if (first) endedFor = { at: off.at, done: new Set() };
  return { first, done: endedFor.done };
}

// For tests: a new app.
export function forgetSwitch() {
  endedFor = null;
}
