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
  window as appWindow,
} from 'herdr';

import {
  FEED,
  LABEL,
  SCRIPT,
  bare,
  findPane,
  isPaneId,
  linesFor,
  machineOf,
  named,
  orphans,
  placeOf,
  stateOf,
  terminalsOf,
  traded,
  withStandIn,
  withoutBlock,
} from './standin.js';
import { newUuid } from './transport.js';

const MOD = 'my-claude';
const DOC = 'herdr-app';
const BIG_REQUEST = 30000; // longer than this goes to `hc connect` as a file (an argument holds 128 KiB)
// Set when the app could not read a layout with a stand-in's block in it: { off, app,
// why }. No pane writes one again under that version of the app.
const SWITCH = 'my-claude.agent';
const SLOT = 'my-claude.slot'; // on the stand-in's terminal too: its pane's conversation
// After a block was written (see watch):
const WATCH = 40000; // how long the app's reading of that layout is watched
const SURE = 10000; // unreadable: the machine answered all this time, and the app read nothing of it
const CURE = 20000; // the block is out: the layout reads again within this, or it was not the block
const STAYED = 60000; // a stand-in the app has shown this long has come to stay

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
    this.handed = []; // when the keyboard was last handed to the pane
    this.came = null; // the last time it was: { at, mark: how much the box held then }
    this.again = false; // a redraw is on its way (see frame)
    this.retired = false; // not wanted, and what stood for it was ended
    this.closed = false;
    this.gone = null; // once closing: resolves true when it is the pane that closes, not the app
    this.ownSlot = Boolean(props()?.slot); // else the pane is known by its tab
  }

  // `agent: false` in a pane's props leaves it out of Herdr's agents.
  get wanted() {
    if (this.view.p.fixture || checking() || this.view.p.agent === false)
      return false;
    const off = shared(SWITCH);
    return !(off?.off && off.app === appVersion());
  }

  // True while Herdr hears the pane's state through the stand-in: Herdr then rings and
  // toasts for it as for any agent, and the pane keeps its own sound and note to itself.
  get speaks() {
    return (
      this.wanted && Boolean(this.address) && this.seen && this.failures === 0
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
    const inView =
      Date.now() - v.lastRender < 1500 && appWindow()?.active !== false;
    const quiet =
      inView &&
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
        this.retryAt =
          Date.now() + Math.min(300000, 4000 * 2 ** Math.min(this.failures, 7));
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
    for (const address of new Set([this.address, ...left]))
      if (address) hc(['kill', '--json', address]).catch(() => {});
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
    return terminals()
      .filter(
        t =>
          t.state === 'live' &&
          isPaneId(t.labels?.[LABEL]) &&
          t.labels[SLOT] === slot
      )
      .map(t => ({
        address: t.address,
        pane: named(machineOf(t.address), t.labels[LABEL]),
      }));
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
    const slotOf = p =>
      String(p.slot ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .slice(0, 28);
    const match = this.ownSlot
      ? p => Boolean(p.slot) && slotOf(p) === v.slot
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

  // The live stand-ins of a machine, from the app's list: [{ address, pane, created }].
  standIns(machine) {
    return terminals()
      .filter(
        t =>
          t.state === 'live' &&
          t.labels?.[LABEL] &&
          machineOf(t.address) === machine
      )
      .map(t => ({
        address: t.address,
        pane: t.labels[LABEL],
        created: t.created_ms ?? 0,
      }));
  }

  // The pane's stand-in that lives, or null: a terminal that carries the pane's id as
  // its label. The app's list answers first (it has every terminal of every machine it
  // reaches). One it does not list yet is asked of the core: the terminals that have a
  // block in the pane's tab.
  async standIn(doc) {
    const { machine, pane, tab } = this.at;
    const listed = this.standIns(machine)
      .filter(s => s.pane === pane)
      .sort((a, b) => a.created - b.created);
    // One too many (two screens started one each): the oldest stays.
    for (const extra of listed.slice(1))
      hc(['kill', '--json', extra.address]).catch(() => {});
    if (listed[0]) return listed[0].address;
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
    if (!address) {
      const said = this.say();
      // Where Claude works when that is on this machine, else the space's own folder: a
      // space with no other terminal is named after this one's.
      const folder =
        (this.view.p.machine ?? null) === machine
          ? (this.view.cwd ?? this.view.p.cwd ?? null)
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
      if (place?.tab === tab) break;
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
      const next = withStandIn(doc.value, tab, terminal, id);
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
        break;
      } catch (error) {
        if (this.closed) return this.leave(address);
        if (error.kind !== 'conflict' || attempt >= 3) throw error;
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
    this.lookAt = Date.now() + Math.min(300000, 3000 * 2 ** this.looks);
    this.looks += 1;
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
    if (now - w.at > WATCH) {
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
    } catch (error) {
      // No answer: the machine is away, and what it answered before counts for nothing.
      w.reached = 0;
      throw error;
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
    if (!all.some(p => p.pane === this.paneId)) return;
    const mine = all
      .filter(p => p.mod === MOD && machineOf(p.pane) === machine)
      .map(p => p.pane);
    for (const left of orphans(mine, this.standIns(machine)))
      if (left !== this.address) hc(['kill', '--json', left]).catch(() => {});
  }

  // True when a pane that is no stand-in comes after this pane's stand-in in its tab,
  // in an order not looked into yet. The stand-in is put last, so something moved; and
  // pane.swap moves a pane into the stand-in's place of no room (see settle).
  astray(all) {
    const tab = named(this.at.machine, this.at.tab);
    const inTab = all.filter(p => p.tab === tab);
    const after = inTab.slice(
      inTab.findIndex(p => p.terminal === this.address) + 1
    );
    if (!after.length) return false;
    const order = inTab.map(p => p.pane).join(' ');
    if (order === this.order) return false;
    const standIns = new Set(
      this.standIns(this.at.machine).map(s => s.address)
    );
    if (after.every(p => p.terminal && standIns.has(p.terminal))) return false;
    this.order = order;
    return true;
  }

  // A pane traded places with the stand-in (pane.swap toward the tab's edge): it has no
  // room now and cannot be seen, and the stand-in has its place. The app trades them
  // back, by its own command; the document is only read here.
  async settle() {
    const { machine, tab } = this.at;
    const doc = await this.core('doc.get', { name: DOC, on: machine });
    const standIns = this.standIns(machine).map(s => bare(s.address));
    const back = traded(doc.value, tab, bare(this.address), standIns);
    if (!back) return;
    this.order = null;
    run('pane.swap', {
      pane: named(machine, back.standIn),
      target: named(machine, back.other),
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

  async tell(said) {
    const result = await this.guard(
      exec('sh', ['-c', FEED, 'sh', this.at.pane, ...said.lines], {
        on: this.at.machine,
        timeout: 8000,
      }),
      12000,
      'telling the stand-in'
    );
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
    if (standIn) run('pane.focus', { pane: standIn.pane });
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
    this.came = { at: now, mark: this.view.boxLength() };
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
  // had it then (`my-claude.typed:<text>`; a pane frame that puts a text box under every
  // Claude terminal has one under the stand-in too, and the first keys after a jump land
  // there). It was typed before all the box got since the keyboard came: it goes in
  // front of that. Answers false when this pane is not the one meant.
  typed(text, cx) {
    const fresh = this.came && Date.now() - this.came.at < 3000;
    if (!fresh && !this.view.aloneOrFocused()) return false;
    const at = fresh ? this.came.mark : Infinity;
    if (fresh) this.came.mark += text.length;
    this.view.typeAt(at, text, cx);
    return true;
  }

  // The pane closes. Its stand-in goes with it, unless the pane itself stays: the app
  // closes its panes when it quits too. Which of the two it is shows a moment into the
  // call: a pane that is closed is still listed when the call begins, and was seen to
  // leave the list some 100 ms in. The app gives a closing pane a quarter of a second.
  // An attach that is out at this time ends what it made once it comes back (see leave).
  close(cx) {
    this.closed = true;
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
          .map(s => hc(['kill', '--json', s.address]).catch(() => null))
      )
    );
  }
}
