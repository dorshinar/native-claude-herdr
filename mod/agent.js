// A native pane as an agent in Herdr: the half that talks to Herdr (standin.js says why
// there is a stand-in terminal at all, and holds the script and the document's shapes).
//
// Herdr lists a terminal as an agent when it reports a state and has a block in a tab's
// tree, which each machine keeps in its core's `herdr-app` document. No app command puts
// a terminal into a tab without showing it, so the block is written into the document
// through the core's own API (`doc.get` / `doc.set`, guarded by the document's version).
// The stand-in has none of Herdr's labels: without its block it is on no screen, and
// Herdr neither adopts nor restores it.
import * as fs from 'fs/promises';
import {
  appHome,
  checking,
  exec,
  focused,
  hc,
  machines,
  panes,
  props,
  run,
  terminals,
} from 'herdr';

import {
  FEED,
  LABEL,
  SCRIPT,
  bare,
  findPane,
  linesFor,
  machineOf,
  orphans,
  placeOf,
  withStandIn,
} from './standin.js';
import { newUuid } from './transport.js';

const MOD = 'my-claude';
const DOC = 'herdr-app';
const BIG_REQUEST = 30000; // longer than this goes to `hc connect` as a file (an argument holds 128 KiB)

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

export class Agent {
  constructor(view) {
    this.view = view;
    this.at = null; // where the pane is: { machine, space, tab, pane }, ids as that machine has them
    this.address = null; // the stand-in's terminal, as the app names it
    this.told = null; // what it was last told
    this.busy = false;
    this.failures = 0;
    this.retryAt = 0;
    this.handedAt = 0;
    this.closed = false;
    this.ownSlot = Boolean(props()?.slot); // else the pane is known by its tab
  }

  // `agent: false` in a pane's props leaves it out of Herdr's agents.
  get wanted() {
    return !this.view.p.fixture && !checking() && this.view.p.agent !== false;
  }

  // True while Herdr hears the pane's state through the stand-in: Herdr then rings and
  // toasts for it as for any agent, and the pane keeps its own sound and note to itself.
  get speaks() {
    return Boolean(this.address) && this.failures === 0;
  }

  get paneId() {
    return this.at
      ? `${this.at.machine ? `${this.at.machine}/` : ''}${this.at.pane}`
      : null;
  }

  guard(promise, ms, what) {
    return this.view.session.guard(promise, ms, what);
  }

  // The pane's clock and every change of its state come here.
  tick() {
    const v = this.view;
    if (!this.wanted || this.busy || this.closed) return;
    // Until its log was read once, a pane does not know how its conversation stands.
    if (!v.session.snapshotAt) return;
    const standIn = this.at ? this.standIn() : null;
    // Its block can be taken out of the tab (terminal.park, another screen's older
    // document): a stand-in without one is put back.
    const placed = standIn && panes().some(p => p.terminal === standIn.address);
    this.address = placed ? standIn.address : null;
    if (!placed) {
      if (Date.now() >= this.retryAt) this.work(() => this.attach());
      return;
    }
    const lines = this.lines();
    if (lines.join('\n') !== this.told && Date.now() >= this.retryAt)
      this.work(() => this.tell(lines));
  }

  lines() {
    const report = this.view.report();
    // Its folder means something only where Claude's folders are.
    const here = (this.view.p.machine ?? null) === (this.at?.machine ?? null);
    return linesFor({ ...report, cwd: here ? report.cwd : null });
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

  // The live stand-in of this pane, from the app's own list. One too many (two screens
  // started one each) ends: the oldest stays.
  standIn() {
    const mine = terminals()
      .filter(
        t =>
          t.state === 'live' &&
          t.labels?.[LABEL] === this.at.pane &&
          machineOf(t.address) === this.at.machine
      )
      .sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0));
    for (const extra of mine.slice(1))
      hc(['kill', '--json', extra.address]).catch(() => {});
    return mine[0] ?? null;
  }

  readDoc(machine) {
    return core((p, ms, what) => this.guard(p, ms, what), 'doc.get', {
      name: DOC,
      on: machine,
    });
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
        doc = await this.readDoc(machine);
      } catch (error) {
        if (names.length === 1) throw error;
        continue; // a machine that is away has nothing on screen either
      }
      const found = findPane(doc.value, MOD, { tab, match });
      if (found) return { at: { machine, ...found }, doc };
    }
    return null;
  }

  async attach() {
    const found = await this.locate();
    if (this.closed) return;
    // Not in a document yet (a pane just made), or not to be told apart: asked again later.
    if (!found) throw new Error('the pane is not in a layout document');
    this.at = found.at;
    let doc = found.doc;
    let address = this.standIn()?.address ?? null;
    if (!address) {
      const lines = this.lines();
      address = await this.start(lines);
      this.told = lines.join('\n');
    }
    // Its block, written into the tab unless it is there. Another writer (the app, at
    // any change of a space or tab) makes the version stale: read again, then.
    const terminal = bare(address);
    for (let attempt = 0; !placeOf(doc.value, terminal); attempt += 1) {
      const next = withStandIn(
        doc.value,
        this.at.tab,
        terminal,
        `p${newUuid().replace(/-/g, '')}`
      );
      if (!next)
        throw new Error('the tab is not in the layout document as expected');
      try {
        await core((p, ms, what) => this.guard(p, ms, what), 'doc.set', {
          name: DOC,
          on: this.at.machine,
          value: next,
          version: doc.version,
        });
        break;
      } catch (error) {
        if (error.kind !== 'conflict' || attempt >= 3) throw error;
        doc = await this.readDoc(this.at.machine);
      }
    }
    this.address = address;
    this.retryAt = Date.now() + 3000; // the app takes a moment to show what was written
    // Stand-ins of panes that are gone from this machine's tabs (the app ended before
    // their pane could take them along) end here.
    const all = terminals()
      .filter(
        t =>
          t.state === 'live' &&
          t.labels?.[LABEL] &&
          machineOf(t.address) === this.at.machine
      )
      .map(t => ({ address: t.address, pane: t.labels[LABEL] }));
    for (const left of orphans(doc.value, MOD, all))
      if (left !== address) hc(['kill', '--json', left]).catch(() => {});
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
    return `${machine ? `${machine}/` : ''}${bare(address)}`;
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
    if (result.code !== 0)
      throw new Error(`the stand-in did not take its lines (${result.code})`);
    this.told = lines.join('\n');
  }

  // Every frame of the pane. Herdr gives the keyboard to the stand-in when the person
  // goes to the agent (agent.focus, agent.next, a row of an agent list, the toast): it is
  // meant for the pane.
  frame(cx) {
    if (!this.address || Date.now() - this.handedAt < 400) return;
    if (focused()?.terminal !== this.address) return;
    this.handedAt = Date.now();
    run('pane.focus', { pane: this.paneId });
    // The app focuses the pane as a whole a moment after the command: the keyboard goes
    // to its place inside the pane after that.
    for (const ms of [40, 160]) cx.timer.after(ms, () => this.view.takeKeyboard());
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
