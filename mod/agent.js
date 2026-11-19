// A native pane as an agent in Herdr: the half that talks to Herdr (standin.js says why
// there is a stand-in terminal at all, and holds the script and the document's shapes).
//
// Herdr lists a terminal as an agent when it reports a state and has a block in a tab's
// tree, which each machine keeps in its core's `herdr-app` document. No app command puts
// a terminal into a tab without showing it, so the block is written into the document
// through the core's own API (`doc.get` / `doc.set`, guarded by the document's version).
// The stand-in has none of Herdr's labels: without its block it is on no screen, and
// Herdr neither adopts nor restores it (a block whose terminal is gone, the app drops).
//
// The stand-in lives on the machine of the pane's space, whichever machine Claude is on:
// a tab shows only terminals of its own machine. The app names what is on another machine
// with the machine in front ("far/t3", "far/p…"); `this.at` holds the bare ids.
import * as fs from 'fs/promises';
import {
  appHome,
  checking,
  exec,
  focused,
  hc,
  keys,
  machines,
  panes,
  props,
  run,
  setShared,
  shared,
  terminals,
  updates,
} from 'herdr';

import {
  FEED,
  LABEL,
  SCRIPT,
  bare,
  findPane,
  atItsEnd,
  firstPane,
  isFirst,
  isPaneId,
  linesFor,
  machineOf,
  named,
  orphans,
  placeOf,
  propsOf,
  stateOf,
  terminalsOf,
  traded,
  withStandIn,
  withoutBlock,
} from './standin.js';
import { bridge, newUuid, slotName } from './transport.js';

const MOD = 'my-claude';
const DOC = 'herdr-app';
const BIG_REQUEST = 30000; // longer than this goes to `hc connect` as a file (an argument holds 128 KiB)
// The switch, for every pane of this app: { off, app, why, at, machines }. Set when the
// app could not read a layout with a stand-in's block in it (`app`: its version; under
// another version panes try again), by `/agent off`, and where a machine's own switch
// says so (`app: '*'`: until `/agent on`). No pane has a stand-in while it is off.
const SWITCH = 'my-claude.agent';
// A machine's own switch, in its core: the document { agent: { off, why, at } }. Written
// by tools/standin-clean.py before it takes blocks out, so that no pane puts them back;
// `/agent on` takes it away.
const OWN = 'my-claude';
const SLOT = 'my-claude.slot'; // on the stand-in's terminal too: its pane's conversation
// After a block was written (see watch):
const WATCH = 40000; // how long the app's reading of that layout is watched
const SURE = 10000; // unreadable: the machine answered all this time, and the app read nothing of it
const CURE = 20000; // the block is out: the layout reads again within this, or it was not the block
const STAYED = 60000; // a stand-in the app has shown this long has come to stay
const MOMENT = 300; // after the pane ran a command from its stand-in: the command's own time to act
const ABSENT_EVERY = 60000; // how often stand-ins of panes that do not run are looked after
const MOVE_EVERY = 60000; // how often a stand-in's block may be moved to the tab's other end

// Oldest first, and the same for everyone who looks: where two were started in the same
// instant their addresses decide.
const byAge = (a, b) =>
  a.created - b.created || (a.address < b.address ? -1 : 1);

// When something that did not work is tried again: `first` ms after the first time,
// `factor` times as long after each one more, five minutes at most.
const backoff = (first, tries, factor = 2) =>
  Date.now() + Math.min(300000, first * factor ** tries);

// The live stand-ins in the app's list of terminals: [{ address, machine, pane, slot,
// created, status }]; those of one machine, of one pane (its id as that machine has
// it), of one conversation, where asked. `pane` is the label as it stands. A terminal
// that carries the label is a stand-in whatever the label says: counted as one, and
// ended when nothing is there for it. A name is made of the label (of a fifo, of a pane)
// only where isPaneId takes it for a pane's id: that is the caller's to ask.
function standIns({ machine, pane, slot } = {}) {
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

// The switch as it is stored, or null when it is not off for this version of the app.
export function agentSwitch() {
  const off = shared(SWITCH);
  return off?.off && (off.app === '*' || off.app === appVersion()) ? off : null;
}

// The Agents that run in this app (a tab not shown since the app started has none yet),
// and what all of them need done once.
const copies = new Set();
let endedFor = null; // the switch for which every stand-in was ended: { at, done: their addresses }
let absentAt = 0; // when stand-ins of panes that do not run are next looked after
let absentBusy = false;

// For tests: a new app.
export function forgetAll() {
  copies.clear();
  endedFor = null;
  absentAt = 0;
  absentBusy = false;
}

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
const layoutOf = machine =>
  machines().find(m => (m.name ?? null) === machine)?.layout ?? null;

// One call to herdr-core's API on this machine: `hc connect` speaks it over stdin and
// stdout. `guard` gives the call a deadline (see Session.guard).
async function core(guard, method, params) {
  const request = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  let result;
  if (request.length < BIG_REQUEST)
    result = await guard(
      exec('sh', ['-c', 'printf \'%s\\n\' "$1" | hc connect', 'sh', request], {
        timeout: 20000,
      }),
      24000,
      method
    );
  else {
    const folder = `${appHome()}/data/${MOD}`;
    const file = `${folder}/core-${newUuid().slice(0, 13)}.json`;
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(file, `${request}\n`);
    try {
      result = await guard(
        exec('sh', ['-c', 'hc connect < "$1"', 'sh', file], { timeout: 20000 }),
        24000,
        method
      );
    } finally {
      await fs.unlink(file).catch(() => {});
    }
  }
  let reply;
  try {
    reply = JSON.parse(result.stdout.split('\n')[0]);
  } catch {
    throw new Error(
      `herdr-core answered something else: ${(result.stderr || result.stdout).slice(0, 160)}`
    );
  }
  if (reply.error) {
    const error = new Error(reply.error.message ?? `${method} failed`);
    error.kind = reply.error.data?.kind ?? null;
    throw error;
  }
  return reply.result;
}

// Commands that go by the agent in front. Herdr takes that agent from the focused pane,
// and a native pane is no terminal: from one, agent.next and agent.prev count from the
// first agent of the list, and a mod that skips the agent in front (attention: the jump
// to whoever needs the person most) does not skip this one. So a native pane takes the
// keys bound to these commands itself: its stand-in gets the focus first, the command
// runs after, and Herdr goes on from the stand-in. (A binding in a pane's own key context
// comes before the app's.) Keys are read once in a run of the app: after these commands
// move to other keys, the app is started again.
const FROM_AGENT = [
  { action: 'agent.next', run: ['agent.next'] },
  { action: 'agent.prev', run: ['agent.prev'] },
  { action: 'mod.open:attention', run: ['mod.open', { name: 'attention' }] },
];
const KEYS = 'MyClaudeAgent';
let keysBound = false;

function bindKeys(cx) {
  if (keysBound || checking()) return;
  keysBound = true;
  for (const key of keys()) {
    const index = FROM_AGENT.findIndex(c => c.action === key.action);
    if (index < 0 || key.section !== 'global') continue;
    try {
      cx.bind_keys([
        {
          keystroke: key.keys,
          action: `my_claude_agent_${index}`,
          context: KEYS,
        },
      ]);
    } catch {
      // A key the kit spells another way stays the app's alone.
    }
  }
}

export class Agent {
  constructor(view, cx) {
    bindKeys(cx);
    this.view = view;
    this.at = null; // where the pane is: { machine, space, tab, pane }, ids as that machine has them
    this.address = null; // the stand-in's terminal, as the app names it
    this.seen = false; // the app shows the stand-in's block among its panes
    this.seenAt = 0; // since when, without a break
    this.told = null; // what the stand-in was last told: its lines
    this.toldStatus = null; // and the state among them
    this.written = null; // a block just written, while the app's reading of it is watched
    this.busy = false;
    this.failures = 0;
    this.error = null; // the last failure in words, null once something worked
    this.retryAt = 0; // after a failure: not before this
    this.lookAt = 0; // while the app does not show the stand-in: looked into again at this time
    this.looks = 0; // how often since the app last showed it
    this.sweepAt = 0;
    this.order = null; // the tab's panes in order, when their order was last looked into
    this.front = false; // the stand-in's block was put first in its tab, not last
    this.movedAt = 0; // when its block was last moved to the tab's other end (see settle)
    this.settles = 0; // looks into the order it has now (see settle)
    this.settleAt = 0; // when that order is looked into once more
    this.fromAt = 0; // when the pane last ran a command from its stand-in (see from)
    this.handed = []; // when the keyboard was last handed to the pane
    this.came = null; // the last time it was: { at, mark: how much the box held then }
    this.took = new Map(); // texts passed on to it (see typed): how much of each is in the box
    this.again = false; // a redraw is on its way (see frame)
    this.retired = false; // not wanted, and what stood for it was ended
    this.closed = false;
    this.gone = null; // once closing: resolves true when it is the pane that closes, not the app
    this.ownSlot = Boolean(props()?.slot); // else the pane is known by its tab
    copies.add(this);
  }

  // `agent: false` in a pane's props leaves it out of Herdr's agents.
  get wanted() {
    if (this.view.p.fixture || checking() || this.view.p.agent === false)
      return false;
    return !agentSwitch();
  }

  // Why the pane is not among Herdr's agents, for /status.
  get offWords() {
    const off = agentSwitch();
    if (!off) return 'off (agent: false in the props of this pane)';
    const since = Number.isFinite(off.at)
      ? ` since ${new Date(off.at).toLocaleString()}`
      : '';
    return `off${since}: ${off.why ?? 'no reason given'}. /agent on turns it on again`;
  }

  // True while Herdr hears the pane's state through the stand-in: Herdr then rings and
  // toasts for it as for any agent, and the pane keeps its own sound and note to itself.
  get speaks() {
    return (
      this.wanted &&
      Boolean(this.address) &&
      this.seen &&
      this.failures === 0 &&
      // A machine that is away hears nothing, whatever was last told to it.
      layoutOf(this.at?.machine ?? null) !== 'unavailable'
    );
  }

  get paneId() {
    return this.at ? named(this.at.machine, this.at.pane) : null;
  }

  guard(promise, ms, what) {
    return this.view.session.guard(promise, ms, what);
  }

  core(method, params) {
    return core((p, ms, what) => this.guard(p, ms, what), method, params);
  }

  // The pane's clock and every change of its state come here.
  tick() {
    const v = this.view;
    if (this.busy || this.closed) return;
    const now = Date.now();
    // A block that was written is watched before all else, and whatever the switch says.
    if (this.written && this.watch(now)) return;
    if (!this.wanted) return this.retire();
    this.retired = false;
    if (now >= absentAt && !absentBusy) this.speakForAbsent(now);
    // Until its log was read once, a pane does not know how its conversation stands.
    if (!v.session.snapshotAt) return;
    if (now < this.retryAt) return;
    // The app's own word: the stand-in's block is among the panes while its terminal
    // lives. Not there (never made, ended, its machine started again, its block taken
    // out by terminal.park or by another screen's older document): made or put back.
    const all = panes();
    const seen =
      Boolean(this.address) && all.some(p => p.terminal === this.address);
    if (seen && !this.seen) this.seenAt = now;
    this.seen = seen;
    if (seen) {
      // Looked into from the start again only once it has stayed: a block that shows
      // for a moment and is taken out again (another screen's older document) would
      // otherwise be written every few seconds for good.
      if (now - this.seenAt >= STAYED) {
        this.looks = 0;
        this.lookAt = 0;
      }
      if (now >= this.sweepAt) this.sweep(all);
      if (this.astray(all)) return this.work(() => this.settle());
    } else if (now >= this.lookAt) return this.work(() => this.attach());
    if (!this.address) return;
    const said = this.say();
    // After a failure it is told again even with nothing new to say: the telling that
    // works is what shows the way to it is open again (see speaks).
    if (said.lines.join('\n') !== this.told || this.failures)
      this.work(() => this.tell(said));
  }

  // What the stand-in is to be told now: { status, lines }.
  say() {
    const v = this.view;
    const report = v.report();
    // Its folder means something only where Claude's folders are.
    const here = (v.p.machine ?? null) === (this.at?.machine ?? null);
    // Herdr takes an agent as looked at while its block is drawn, and a zoomed pane
    // hides the stand-in's: the end of a turn would ring and toast in front of the
    // person. So what starts while the pane is zoomed and in view is not told at all;
    // it is told as soon as the person looks away.
    const quiet =
      v.looking() &&
      this.toldStatus === 'idle' &&
      panes().some(p => p.pane === this.paneId && p.zoomed);
    const status = quiet ? 'idle' : stateOf(report.status);
    return {
      status,
      lines: linesFor({ ...report, status, cwd: here ? report.cwd : null }),
    };
  }

  heard(said) {
    this.told = said.lines.join('\n');
    this.toldStatus = said.status;
  }

  work(job) {
    this.busy = true;
    job().then(
      () => {
        this.busy = false;
        this.failures = 0;
        this.error = null;
      },
      error => {
        this.busy = false;
        this.failures += 1;
        this.error = String(error?.message ?? error);
        // Tried again, ever more rarely: a machine that is away comes back.
        this.retryAt = backoff(4000, this.failures);
      }
    );
  }

  // Not wanted (any more): the switch went off, or `agent: false` came into the pane's
  // props. What stands for the pane ends, once: the one it knows, and any that carries
  // its conversation's name (one an earlier run of the app left, which this copy of the
  // pane never looked for). A stand-in nobody tells anything would show its last state
  // for good. The app takes a dead terminal's block out itself.
  retire() {
    this.error = null;
    if (this.retired || checking() || this.view.p.fixture) return;
    this.retired = true;
    const left = this.leftovers().map(s => s.address);
    // The switch is for every pane: also for those of tabs not shown since the app
    // started, which have no copy running to end theirs. Every stand-in the app lists
    // ends, once for all the copies that run.
    const off = agentSwitch();
    if (off && endedFor?.at !== off.at) {
      endedFor = { at: off.at, done: new Set() };
      left.push(...standIns().map(s => s.address));
    }
    for (const address of new Set([this.address, ...left])) {
      // Not twice for the same switch: another copy may have ended this one already.
      if (!address || (off && endedFor.done.has(address))) continue;
      if (off) endedFor.done.add(address);
      void this.end(address);
    }
    this.address = null;
    this.seen = false;
    this.told = null;
    this.toldStatus = null;
  }

  // The stand-ins that carry this pane's conversation's name, by the app's list alone:
  // [{ address, pane }], the pane's id as the app names it. What stands for the pane
  // before it has looked for its stand-in (one an earlier run of the app left).
  leftovers() {
    const slot = this.view.slot;
    if (!slot) return [];
    return standIns({ slot })
      .filter(s => isPaneId(s.pane))
      .map(s => ({ address: s.address, pane: named(s.machine, s.pane) }));
  }

  // Finds the pane in a machine's document. A pane opened without props is the mod's pane
  // of its tab (see identity in main.js); one with a slot of its own is found by it, in
  // its tab once it knows that, else on any machine.
  async locate() {
    const v = this.view;
    const tab = v.p.tab && v.p.tab !== 'none' ? v.p.tab : null;
    if (!this.ownSlot && !tab) return null;
    const names = tab
      ? [machineOf(tab)]
      : [
          ...new Set([
            v.p.machine ?? null,
            null,
            ...machines().map(m => m.name ?? null),
          ]),
        ];
    const match = this.ownSlot
      ? p => Boolean(p.slot) && slotName(p.slot) === v.slot
      : p => !p.slot;
    for (const machine of names) {
      let doc;
      try {
        doc = await this.core('doc.get', { name: DOC, on: machine });
      } catch (error) {
        if (names.length === 1) throw error;
        continue; // a machine that is away has nothing on screen either
      }
      const found = findPane(doc.value, MOD, { tab, match });
      // The pane's id names the stand-in's fifo (a path on that machine): an id of any
      // other make than the app's is not taken from a document.
      if (found && isPaneId(found.pane))
        return { at: { machine, ...found }, doc };
    }
    return null;
  }

  // One stand-in for the pane: where the app lists more (two screens started one each,
  // two copies of the pane attached in the same moment) the oldest stays and the others
  // end. Answers them all as they were listed, the oldest first.
  keepOldest() {
    const { machine, pane } = this.at;
    const listed = standIns({ machine, pane }).sort(byAge);
    for (const extra of listed.slice(1)) void this.end(extra.address);
    return listed;
  }

  // The pane's stand-in that lives, or null: a terminal that carries the pane's id as
  // its label. The app's list answers first (it has every terminal of every machine it
  // reaches). One it does not list yet is asked of the core: the terminals that have a
  // block in the pane's tab.
  async standIn(doc) {
    const { machine, pane, tab } = this.at;
    const [listed] = this.keepOldest();
    if (listed) return listed.address;
    for (const terminal of terminalsOf(doc, tab)) {
      const address = named(machine, terminal);
      const result = await this.guard(
        hc(['get', '--json', address]),
        15000,
        'hc get'
      ).catch(() => null);
      let facts = null;
      try {
        facts = result?.code === 0 ? JSON.parse(result.stdout) : null;
      } catch {
        facts = null;
      }
      if (facts?.state === 'live' && facts.labels?.[LABEL] === pane)
        return address;
    }
    return null;
  }

  // Ends a stand-in. Never fails: one that is gone already, or cannot be reached now, is
  // looked after by whoever looks next.
  end(address) {
    return this.guard(hc(['kill', '--json', address]), 15000, 'hc kill').catch(
      () => null
    );
  }

  // The pane was closed while attach was out: what stands for it by now ends with it,
  // unless it is the app that closes (see close).
  async leave(address) {
    if (address && (await this.gone)) await this.end(address);
  }

  async attach() {
    const found = await this.locate();
    if (this.closed) return;
    // Not in a document yet (a pane just made), or not to be told apart: asked again later.
    if (!found) throw new Error('the pane is not in a layout document');
    this.at = found.at;
    const { machine, tab } = this.at;
    let doc = found.doc;
    let address = await this.standIn(doc.value);
    if (this.closed) return this.leave(address);
    // Before anything is started or written there: the machine may be switched off.
    if (!address || placeOf(doc.value, bare(address))?.tab !== tab) {
      if (await this.switchedOff(machine)) return;
      if (this.closed) return this.leave(address);
    }
    if (!address) {
      const said = this.say();
      // Where Claude works when that is on this machine, else the space's own folder: a
      // space with no other terminal is named after this one's.
      const folder =
        (this.view.p.machine ?? null) === machine
          ? (this.view.cwd ?? null)
          : (doc.value.spaces?.find(s => s.id === this.at.space)?.folder ??
            null);
      address = await this.start(said.lines, folder);
      this.heard(said);
      if (this.closed) return this.leave(address);
    }
    // Its block, written into the tab unless it is there. Another writer (the app, at
    // any change of a space or tab) makes the version stale: read again, then.
    const terminal = bare(address);
    for (let attempt = 0; ; attempt += 1) {
      const place = placeOf(doc.value, terminal);
      if (place?.tab === tab) {
        this.front = isFirst(doc.value, tab, place.block.id);
        break;
      }
      if (place) {
        // A block in another tab names this address (an address given again after the
        // core started anew, or the pane was moved): the agent would be listed there.
        // This stand-in ends, the app takes that block out, and the next one is put here.
        await this.end(address);
        throw new Error('the stand-in was shown in another tab');
      }
      // Only into a layout the app reads now: what it reads after is then this write's doing.
      if (layoutOf(machine) !== 'ready')
        throw new Error('the layout is not ready');
      const id = `p${newUuid().replace(/-/g, '')}`;
      // First where the native pane is the tab's first pane, else last (see standin.js).
      const first = firstPane(doc.value, tab) === this.at.pane;
      const next = withStandIn(doc.value, tab, terminal, id, first);
      if (!next)
        throw new Error('the tab is not in the layout document as expected');
      try {
        await this.core('doc.set', {
          name: DOC,
          on: machine,
          value: next,
          version: doc.version,
        });
        this.written = { machine, block: id, at: Date.now() };
        this.front = first;
        break;
      } catch (error) {
        if (this.closed) return this.leave(address);
        if (error.kind !== 'conflict' || attempt >= 3) throw error;
        // The other writer may be tools/standin-clean.py, which sets the machine's
        // switch before it takes blocks out: then this one is not put back.
        if (await this.switchedOff(machine)) return this.end(address);
        doc = await this.core('doc.get', { name: DOC, on: machine });
      }
      if (this.closed) return this.leave(address);
    }
    if (this.closed) return this.leave(address);
    this.address = address;
    this.order = null;
    // The app shows what was written a moment later. While it does not, or not for long
    // (a stand-in that ends at once, a block something keeps taking out), that is looked
    // into ever more rarely: only a stand-in that stays starts the count again (tick).
    this.lookAt = backoff(3000, this.looks);
    this.looks += 1;
  }

  // A machine's own switch (see OWN): true when it is off there, and then the app's
  // switch is off too, with the machine's reason.
  async switchedOff(machine) {
    const own = await this.core('doc.get', { name: OWN, on: machine });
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
  // own switch of every machine known to be off, and of this pane's. Answers what there is
  // to say about it, or null.
  async turn(word) {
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
    const tab = this.view.p.tab && this.view.p.tab !== 'none' ? this.view.p.tab : null;
    const here = this.at ? this.at.machine : tab ? machineOf(tab) : null;
    const still = [];
    for (const machine of new Set([...known, here])) {
      try {
        const own = await this.core('doc.get', { name: OWN, on: machine });
        if (!own.value?.agent) continue;
        const { agent: _gone, ...rest } = own.value;
        await this.core('doc.set', {
          name: OWN,
          on: machine,
          value: Object.keys(rest).length ? rest : null,
          version: own.version,
        });
      } catch (error) {
        // Not reached: where it was known to be off it stays off, and that is said.
        if (known.includes(machine))
          still.push(`${machine ?? 'this computer'} (${error?.message ?? error})`);
      }
    }
    setShared(SWITCH, null);
    endedFor = null;
    return still.length
      ? `On again here. Still switched off on ${still.join(', ')}: panes there turn it off again until /agent on reaches it`
      : null;
  }

  // After a block was written, the app must go on reading that machine's layout. It
  // reads a document whole or not at all: should it not take a block of this make, the
  // machine's spaces could not be changed any more. But "unavailable" is also what a
  // machine that is away reads as, so that word alone proves nothing. Unreadable is: the
  // machine answers (its document is read here, again and again for SURE, and not once
  // in vain) and the app has not read its layout in all that time. A machine that is
  // away answers nothing; one that came back is read by the app within a second or
  // two of its first answer (seen: under one second). Then the block comes out. Only if
  // the layout reads ready after that was the block the cause: only then the switch
  // goes off. The watch ends by the clock, whatever else happens: a machine away for
  // longer than WATCH is never looked at this way again.
  // True while nothing else is to be done.
  watch(now) {
    const w = this.written;
    const layout = layoutOf(w.machine);
    if (w.removed) {
      if (layout === 'ready') {
        this.written = null;
        setShared(SWITCH, {
          off: true,
          app: appVersion(),
          why: 'the app could not read a layout with a stand-in block in it',
          at: now,
        });
      } else if (now - w.removed > CURE) this.written = null;
      return Boolean(this.written);
    }
    // By the clock, but not in the middle of a count: an app that first fails on the
    // block late (it reads it only when the tab is shown) is still this block's doing.
    if (now - w.at > WATCH && !w.reached) {
      this.written = null;
      return false;
    }
    if (layout !== 'unavailable') {
      w.reached = 0;
      if (layout === 'ready' && this.seen) this.written = null;
      return false;
    }
    if (now >= (w.probeAt ?? 0)) {
      w.probeAt = now + SURE / 4;
      this.work(() => this.probe(w));
    }
    return true;
  }

  async probe(w) {
    let doc;
    try {
      doc = await this.core('doc.get', { name: DOC, on: w.machine });
    } catch {
      // No answer: the machine is away, and what it answered before counts for nothing.
      // Not a failure of the pane's own doing either: these come every few seconds, and
      // as failures they would put off the next word to the stand-in by minutes.
      w.reached = 0;
      return;
    }
    if (this.written !== w || layoutOf(w.machine) !== 'unavailable') return;
    const next = withoutBlock(doc.value, w.block);
    // The block is not in it: whatever keeps the app from reading, it is not this.
    if (!next) {
      this.written = null;
      return;
    }
    const now = Date.now();
    if (!w.reached) w.reached = now;
    if (now - w.reached < SURE) return;
    await this.core('doc.set', {
      name: DOC,
      on: w.machine,
      value: next,
      version: doc.version,
    });
    w.removed = Date.now();
  }

  // Stand-ins of this machine whose native pane is gone (closed while its tab was not
  // shown, or the app ended first) end here. Judged by the app's list of panes, and only
  // while that list has this pane itself: a machine whose layout is not in says nothing.
  sweep(all) {
    this.sweepAt = Date.now() + 20000;
    const { machine } = this.at;
    // A layout the app cannot read now leaves its list of panes as it last was: a pane
    // another window made since is not in it, and its stand-in is no orphan.
    if (layoutOf(machine) !== 'ready') return;
    if (!all.some(p => p.pane === this.paneId)) return;
    // Two stand-ins for this pane (two copies of it attached in the same moment, each
    // past the look for one): the oldest stays, and is this copy's from now on.
    const own = this.keepOldest();
    if (own.length > 1 && this.address !== own[0].address) {
      this.address = own[0].address;
      this.told = null;
      this.toldStatus = null;
      this.order = null;
    }
    const mine = all
      .filter(p => p.mod === MOD && machineOf(p.pane) === machine)
      .map(p => p.pane);
    for (const left of orphans(mine, standIns({ machine })))
      if (left !== this.address) void this.end(left);
  }

  // True when the order of the tab's panes is to be looked into: something moved. A pane
  // that is no stand-in is beyond this pane's stand-in, whose block was put at one end
  // of the tab (see standin.js): pane.swap moves a pane into the stand-in's place of no
  // room. Or the native pane is the tab's first pane now, or no longer, and the block's
  // end is the other one (see settle). Once for an order, and once more when settle asks
  // for it.
  astray(all) {
    const tab = named(this.at.machine, this.at.tab);
    const inTab = all.filter(p => p.tab === tab);
    const order = inTab.map(p => p.pane).join(' ');
    if (order === this.order) {
      if (!this.settleAt || Date.now() < this.settleAt) return false;
      this.settleAt = 0;
      return true;
    }
    this.order = order;
    this.settles = 0;
    this.settleAt = 0;
    const theirs = new Set(
      standIns({ machine: this.at.machine }).map(s => s.address)
    );
    const isStandIn = p => Boolean(p.terminal) && theirs.has(p.terminal);
    const at = inTab.findIndex(p => p.terminal === this.address);
    const first = inTab.find(p => !isStandIn(p))?.pane === this.paneId;
    const beyond = this.front ? inTab.slice(0, Math.max(at, 0)) : inTab.slice(at + 1);
    return first !== this.front || !beyond.every(isStandIn);
  }

  // A pane traded places with the stand-in (pane.swap toward the tab's edge): it has no
  // room now and cannot be seen, and the stand-in has its place. The app trades them
  // back, by its own command. Or the stand-in is in its own place, at what is no longer
  // its end of the tab: then its block is written to that end, once a minute at most.
  async settle() {
    const { machine, tab } = this.at;
    let doc;
    try {
      doc = await this.core('doc.get', { name: DOC, on: machine });
    } catch (error) {
      // Not read: this order is looked into again, when the pane next tries anything.
      this.order = null;
      throw error;
    }
    const theirs = standIns({ machine }).map(s => bare(s.address));
    const back = traded(doc.value, tab, bare(this.address), theirs);
    this.settles += 1;
    const moved = back
      ? null
      : atItsEnd(doc.value, tab, bare(this.address), this.at.pane);
    if (moved) {
      const wait = this.movedAt + MOVE_EVERY - Date.now();
      // Not now: looked into again when it may be (and only into a layout the app reads).
      if (wait > 0 || layoutOf(machine) !== 'ready') {
        this.settleAt = Date.now() + Math.max(wait, 2000);
        return;
      }
      this.movedAt = Date.now();
      try {
        await this.core('doc.set', {
          name: DOC,
          on: machine,
          value: moved.doc,
          version: doc.version,
        });
      } catch (error) {
        this.order = null;
        throw error;
      }
      this.written = { machine, block: moved.block, at: Date.now() };
      this.front = moved.first;
      return;
    }
    if (!back) {
      // One read is not the last word: the app shows panes in their new places before
      // it has saved them. Once more, a moment later; after that this order is fine.
      if (this.settles === 1) this.settleAt = Date.now() + 2000;
      return;
    }
    run('pane.swap', {
      pane: named(machine, back.standIn),
      target: named(machine, back.other),
    });
    // Carried out, the order changes and all is well. Where the app does not carry it
    // out (a layout it cannot change now) it is asked again, ever more rarely.
    this.settleAt = backoff(2000, this.settles - 1, 4);
  }

  // Stand-ins of panes that do not run (their tab was not shown since the app started)
  // hear nothing: one that said "working" when the app ended says so for good, and the
  // end of its turn, or its question, never reaches the person. A pane that runs speaks
  // for them, by what each conversation's daemon says of itself: once when the app has
  // started, then every minute for as long as one still says working. One call to the
  // daemon's machine per such stand-in and round, and one read of the layout per machine.
  speakForAbsent(now) {
    absentAt = now + ABSENT_EVERY;
    const running = new Set(
      [...copies].filter(c => !c.closed).map(c => c.view.slot)
    );
    const absent = standIns().filter(
      s =>
        s.status === 'working' &&
        isPaneId(s.pane) &&
        s.slot &&
        !running.has(s.slot)
    );
    if (!absent.length) return;
    absentBusy = true;
    const docs = new Map();
    const one = async ({ machine, pane, slot }) => {
      if (!docs.has(machine))
        docs.set(machine, this.core('doc.get', { name: DOC, on: machine }));
      const doc = (await docs.get(machine)).value;
      // Where its Claude runs is in the pane's props, as the pane was opened.
      const opened = propsOf(doc, MOD, pane);
      if (!opened) return;
      const claude = opened.machine ?? null;
      const got = JSON.parse(
        await this.guard(
          bridge(claude, ['status', slot], 20000),
          24000,
          'asking the daemon'
        )
      );
      const meta = got.meta ?? {};
      const status = !got.alive
        ? 'idle'
        : meta.pending?.length || meta.state === 'requires_action'
          ? 'blocked'
          : meta.state === 'running' || meta.state === 'starting'
            ? 'working'
            : 'idle';
      if (status === 'working') return;
      const lines = linesFor({
        status,
        title: meta.title ?? null,
        cwd: claude === machine ? (meta.cwd ?? null) : null,
      });
      await this.feed(machine, pane, lines);
    };
    // One after the other, and what fails waits for the next round.
    (async () => {
      for (const s of absent.slice(0, 12)) await one(s).catch(() => {});
    })().finally(() => {
      absentBusy = false;
    });
  }

  // Starts the stand-in on the machine of the pane's space; answers its address.
  async start(lines, folder) {
    const { machine, pane } = this.at;
    const v = this.view;
    const base = ['run', '--bg', '--json', '--no-parent', '--rm'];
    base.push('--label', `${LABEL}=${pane}`, '--label', `${SLOT}=${v.slot}`);
    if (machine) base.push('--on', machine);
    const program = ['--', 'sh', '-c', SCRIPT, 'sh', pane, ...lines];
    let result = folder
      ? await this.guard(
          hc([...base, '--cwd', folder, ...program]),
          40000,
          'hc run'
        )
      : null;
    // A folder that is not there: started in that machine's home.
    if (!result || result.code !== 0)
      result = await this.guard(hc([...base, ...program]), 40000, 'hc run');
    let address = null;
    try {
      address = JSON.parse(result.stdout).address ?? null;
    } catch {
      address = null;
    }
    if (result.code !== 0 || !address)
      throw new Error(
        `could not start the pane's stand-in: ${(result.stderr || result.stdout).trim().split('\n').pop()}`
      );
    return named(machine, address);
  }

  // Lines for a stand-in, through its fifo on its machine (`pane`: its name there).
  // Answers what the shell said: code 3 where no fifo of that name is.
  feed(machine, pane, lines) {
    return this.guard(
      exec('sh', ['-c', FEED, 'sh', pane, ...lines], {
        on: machine,
        timeout: 8000,
      }),
      12000,
      'telling the stand-in'
    );
  }

  async tell(said) {
    const result = await this.feed(this.at.machine, this.at.pane, said.lines);
    if (result.code !== 0) {
      if (result.code === 3) {
        // Its fifo is gone: nothing can be told to this one ever again. It may live on
        // all the same (the path was taken away, or a second stand-in's end removed
        // the one they shared), and would be found and kept for good, showing its last
        // state. So it ends here, and a new one is made.
        const deaf = this.address;
        this.address = null;
        this.seen = false;
        await this.end(deaf);
      }
      throw new Error(`the stand-in did not take its lines (${result.code})`);
    }
    this.heard(said);
  }

  // The pane's root element with the keys of FROM_AGENT on it.
  keyed(root) {
    return FROM_AGENT.reduce(
      (el, command, index) =>
        el.on_action(`my_claude_agent_${index}`, () => this.from(command.run)),
      root.key_context(KEYS)
    );
  }

  // Runs a command that goes by the agent in front, with the stand-in in front.
  from([name, args]) {
    const standIn = this.address
      ? panes().find(p => p.terminal === this.address)
      : null;
    if (standIn) {
      run('pane.focus', { pane: standIn.pane });
      this.fromAt = Date.now();
    }
    run(name, args ?? {});
  }

  // The pane a focused terminal stands for, when that is this one: by its address, and
  // before the pane has found its stand-in (it looks only once its log is read: a tab
  // first shown since the app started, by a jump to its agent) by the labels on it.
  standsFor(terminal) {
    if (!terminal) return null;
    if (this.address) return terminal === this.address ? this.paneId : null;
    if (!this.wanted) return null;
    return this.leftovers().find(s => s.address === terminal)?.pane ?? null;
  }

  // Every frame of the pane. Herdr gives the keyboard to the stand-in when the person
  // goes to the agent (agent.focus, agent.next, a row of an agent list, the toast), and
  // when a command run from it (see `from`) went nowhere: it is meant for the pane.
  frame(cx) {
    if (this.closed) return;
    const terminal = focused()?.terminal;
    const pane = this.standsFor(terminal);
    if (!pane) return;
    const now = Date.now();
    // The pane itself has just put the stand-in in front (see from), and the command it
    // ran may act a moment later (a mod acts when it starts): not taken back before
    // that. Should the command have gone nowhere, the pane is drawn again then.
    if (now - this.fromAt < MOMENT) {
      if (this.again) return;
      this.again = true;
      cx.timer.after(MOMENT - (now - this.fromAt), cx => {
        this.again = false;
        cx.notify();
      });
      return;
    }
    this.handed = this.handed.filter(at => now - at < 1000);
    if (this.handed.length >= 5) {
      // Not without end, should the pane ever fail to take the focus. A pane at rest is
      // not drawn again by itself: it is, when the second is over, and tries once more.
      if (this.again) return;
      this.again = true;
      cx.timer.after(1000, cx => {
        this.again = false;
        cx.notify();
      });
      return;
    }
    this.handed.push(now);
    this.came = { at: now, mark: this.view.boxLength(), pane, terminal };
    run('pane.focus', { pane });
    // The app focuses the pane as a whole a moment after the command: the keyboard goes
    // to its place inside the pane after that. Only while the person is still here:
    // after another quick jump the keyboard is somewhere else by then, and stays there.
    for (const ms of [40, 160])
      cx.timer.after(ms, () => {
        const at = focused();
        if (this.closed || (at?.terminal !== terminal && at?.pane !== pane))
          return;
        this.view.takeKeyboard();
      });
  }

  // What was typed while the keyboard was on its way to the pane, passed on by whoever
  // had it then (`my-claude.typed:<the stand-in's address> <a number> <text>`; a pane
  // frame that puts a text box under every Claude terminal has one under the stand-in
  // too, and the first keys after a jump land there). Only the pane that terminal stands
  // for takes it. Whoever passes it on cannot know that it arrived (a pane just made is
  // not listening yet): it offers all it got so far under one number, again and again,
  // and only what is new of that is taken. It was typed before all the box got since the
  // keyboard came, and goes in front of that while the person is still here; later it
  // is simply more text. Answers false when this pane is not the one meant.
  typed(said, cx) {
    const [, terminal, n, whole] = /^(\S+) (\S+) ([^]+)$/.exec(said) ?? [];
    if (!whole || !this.standsFor(terminal)) return false;
    const key = `${terminal} ${n}`;
    const text = whole.slice(this.took.get(key) ?? 0);
    if (!text) return true;
    // The last few numbers are remembered: an offer of an earlier text may come after a
    // later one began.
    this.took.delete(key);
    this.took.set(key, whole.length);
    if (this.took.size > 8) this.took.delete(this.took.keys().next().value);
    const at = focused();
    const fresh =
      this.came?.terminal === terminal &&
      Date.now() - this.came.at < 3000 &&
      (at?.terminal === terminal || at?.pane === this.came.pane);
    this.view.typeAt(fresh ? this.came.mark : Infinity, text, cx);
    if (fresh) this.came.mark += text.length;
    return true;
  }

  // The pane closes. Its stand-in goes with it, unless the pane itself stays: the app
  // closes its panes when it quits too. Which of the two it is shows a moment into the
  // call: a pane that is closed is still listed when the call begins, and was seen to
  // leave the list some 100 ms in. The app gives a closing pane a quarter of a second.
  // An attach that is out at this time ends what it made once it comes back (see leave).
  close(cx) {
    this.closed = true;
    copies.delete(this);
    const mine = this.address
      ? [{ address: this.address, pane: this.paneId }]
      : this.wanted
        ? this.leftovers()
        : [];
    // Nothing stands for the pane and nothing is on its way: nothing to wait for.
    if (!mine.length && !this.busy) {
      this.gone = Promise.resolve(false);
      return this.gone;
    }
    const looked = new Promise(resolve =>
      cx.timer.after(200, () => resolve(new Set(panes().map(p => p.pane))))
    );
    this.gone = looked.then(listed => {
      const pane = this.paneId ?? mine[0]?.pane ?? null;
      return Boolean(pane) && !listed.has(pane);
    });
    return looked.then(listed =>
      Promise.all(
        mine
          .filter(s => !listed.has(s.pane))
          .map(s => this.end(s.address))
      )
    );
  }
}
