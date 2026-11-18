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
  linesFor,
  machineOf,
  named,
  orphans,
  placeOf,
  terminalsOf,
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
    this.told = null; // what the stand-in was last told
    this.written = null; // a block just written, until the app is seen to take it
    this.busy = false;
    this.failures = 0;
    this.retryAt = 0; // after a failure: not before this
    this.lookAt = 0; // while the app does not show the stand-in: looked into again at this time
    this.looks = 0;
    this.sweepAt = 0;
    this.handed = []; // when the keyboard was last handed to the pane
    this.closed = false;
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
    return Boolean(this.address) && this.seen && this.failures === 0;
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
    // A block that was written is watched even after the switch went off.
    if (this.written && this.check()) return;
    if (!this.wanted) return;
    // Until its log was read once, a pane does not know how its conversation stands.
    if (!v.session.snapshotAt) return;
    const now = Date.now();
    if (now < this.retryAt) return;
    // The app's own word: the stand-in's block is among the panes while its terminal
    // lives. Not there (never made, ended, its machine started again, its block taken
    // out by terminal.park or by another screen's older document): made or put back.
    const all = panes();
    this.seen =
      Boolean(this.address) && all.some(p => p.terminal === this.address);
    if (this.seen) {
      this.looks = 0;
      if (now >= this.sweepAt) this.sweep(all);
    } else if (now >= this.lookAt) return this.work(() => this.attach());
    if (!this.address) return;
    const lines = this.lines();
    if (lines.join('\n') !== this.told) this.work(() => this.tell(lines));
  }

  lines() {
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
      Boolean(this.told?.startsWith('s state=idle')) &&
      panes().some(p => p.pane === this.paneId && p.zoomed);
    return linesFor({
      ...report,
      status: quiet ? 'idle' : report.status,
      cwd: here ? report.cwd : null,
    });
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
      if (found) return { at: { machine, ...found }, doc };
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

  async attach() {
    const found = await this.locate();
    if (this.closed) return;
    // Not in a document yet (a pane just made), or not to be told apart: asked again later.
    if (!found) throw new Error('the pane is not in a layout document');
    this.at = found.at;
    const { machine } = this.at;
    let doc = found.doc;
    let address = await this.standIn(doc.value);
    let made = false;
    if (!address) {
      const lines = this.lines();
      address = await this.start(lines);
      this.told = lines.join('\n');
      made = true;
    }
    // Its block, written into the tab unless it is there. Another writer (the app, at
    // any change of a space or tab) makes the version stale: read again, then.
    const terminal = bare(address);
    for (let attempt = 0; !placeOf(doc.value, terminal); attempt += 1) {
      // Only into a layout the app reads now: what it reads after is then this write's doing.
      if (layoutOf(machine) !== 'ready')
        throw new Error('the layout is not ready');
      const id = `p${newUuid().replace(/-/g, '')}`;
      const next = withStandIn(doc.value, this.at.tab, terminal, id);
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
        made = true;
        break;
      } catch (error) {
        if (error.kind !== 'conflict' || attempt >= 3) throw error;
        doc = await this.core('doc.get', { name: DOC, on: machine });
      }
    }
    this.address = address;
    // The app shows what was written a moment later. Where all is in place and it still
    // does not show it, that is looked into ever more rarely.
    this.looks = made ? 0 : this.looks + 1;
    this.lookAt = Date.now() + Math.min(300000, 3000 * 2 ** this.looks);
  }

  // After a block was written, the app must go on reading that machine's layout. It
  // reads a document whole or not at all: should a later version not take a block of
  // this make, the machine's spaces could not be changed any more. Then the block comes
  // out again and the switch goes off. True while that is being done.
  check() {
    const w = this.written;
    if (layoutOf(w.machine) === 'unavailable') {
      if (Date.now() >= this.retryAt) this.work(() => this.undo(w));
      return true;
    }
    if (this.seen || Date.now() - w.at > 20000) this.written = null;
    return false;
  }

  async undo(w) {
    const doc = await this.core('doc.get', { name: DOC, on: w.machine });
    const next = withoutBlock(doc.value, w.block);
    if (next)
      await this.core('doc.set', {
        name: DOC,
        on: w.machine,
        value: next,
        version: doc.version,
      });
    this.written = null;
    setShared(SWITCH, {
      off: true,
      app: appVersion(),
      why: 'the app could not read a layout with a stand-in block in it',
      at: Date.now(),
    });
    if (this.address) hc(['kill', '--json', this.address]).catch(() => {});
    this.address = null;
    this.seen = false;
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

  // Starts the stand-in on the machine of the pane's space; answers its address.
  async start(lines) {
    const { machine, pane } = this.at;
    const v = this.view;
    const base = ['run', '--bg', '--json', '--no-parent', '--rm'];
    base.push(
      '--label',
      `${LABEL}=${pane}`,
      '--label',
      `my-claude.slot=${v.slot}`
    );
    if (machine) base.push('--on', machine);
    const program = ['--', 'sh', '-c', SCRIPT, 'sh', pane, ...lines];
    // It starts where Claude works when that is on its machine: a space with no other
    // terminal is named after this one's folder.
    const folder =
      (v.p.machine ?? null) === machine ? (v.cwd ?? v.p.cwd ?? null) : null;
    let result = folder
      ? await this.guard(
          hc([...base, '--cwd', folder, ...program]),
          40000,
          'hc run'
        )
      : null;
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

  async tell(lines) {
    const result = await this.guard(
      exec('sh', ['-c', FEED, 'sh', this.at.pane, ...lines], {
        on: this.at.machine,
        timeout: 8000,
      }),
      12000,
      'telling the stand-in'
    );
    if (result.code !== 0) {
      // Its fifo is gone: so is the stand-in, or it soon will be. A new one is made.
      if (result.code === 3) this.address = null;
      throw new Error(`the stand-in did not take its lines (${result.code})`);
    }
    this.told = lines.join('\n');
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

  // Every frame of the pane. Herdr gives the keyboard to the stand-in when the person
  // goes to the agent (agent.focus, agent.next, a row of an agent list, the toast), and
  // when a command run from it (see `from`) went nowhere: it is meant for the pane.
  frame(cx) {
    if (!this.address || focused()?.terminal !== this.address) return;
    // Not without end, should the pane ever fail to take the focus.
    const now = Date.now();
    this.handed = this.handed.filter(at => now - at < 1000);
    if (this.handed.length >= 5) return;
    this.handed.push(now);
    run('pane.focus', { pane: this.paneId });
    // The app focuses the pane as a whole a moment after the command: the keyboard goes
    // to its place inside the pane after that.
    for (const ms of [40, 160])
      cx.timer.after(ms, () => this.view.takeKeyboard());
  }

  // The pane closes. Its stand-in goes with it, unless the pane itself stays: the app
  // closes its panes when it quits too. Which of the two it is shows a moment into the
  // call (a pane that is closed is still listed when the call begins), and the app gives
  // a closing pane a quarter of a second.
  async close(cx) {
    this.closed = true;
    const address = this.address;
    const pane = this.paneId;
    if (!address) return;
    await new Promise(resolve => cx.timer.after(120, () => resolve()));
    if (panes().some(p => p.pane === pane)) return;
    await hc(['kill', '--json', address]).catch(() => null);
  }
}
