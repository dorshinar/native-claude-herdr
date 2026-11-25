// A native pane as an agent in Herdr: the half that talks to Herdr (standin.js says why
// there is a stand-in terminal at all, and holds the script and the document's shapes;
// agentswitch.js is the switch that turns all of this off; agentkeys.js the keyboard's
// way from the stand-in to the pane; agentabsent.js what a pane that runs does for the
// stand-ins of panes that do not; agentlists.js what they all read from the app's lists).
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
  machines,
  panes,
  run,
  terminals,
} from 'herdr';

import {
  absentAnew,
  absentLetGo,
  copies,
  madeElsewhere,
  oneTooMany,
  ownPanes,
  speakForAbsent,
  standForAbsent,
} from './agentabsent.js';
import { Handover, forgetListed } from './agentkeys.js';
import {
  BACK_MS,
  DOC,
  MOD,
  SLOT,
  backoff,
  byAge,
  layoutOf,
  leftLooks,
  makeOf,
  orderOf,
  readAgain,
  rewritten,
  standIns,
} from './agentlists.js';
import {
  agentSwitch,
  ending,
  endsAgain,
  forgetSwitch,
  layoutUnread,
  machineOff,
  offWords,
  turn,
} from './agentswitch.js';
import {
  FEED,
  LABEL,
  MADE,
  MAKE,
  SCRIPT,
  bare,
  atItsEnd,
  belongsFirst,
  breaches,
  isPaneId,
  linesFor,
  machineOf,
  mayBeBusy,
  named,
  orphans,
  paneAt,
  placeOf,
  roomless,
  stateOf,
  stranded,
  takesBlock,
  terminalsOf,
  traded,
  withStandIn,
  withoutBlock,
} from './standin.js';
import { readToEnd } from './states.js';
import { Deadlines, newUuid, unexpected } from './transport.js';

const BIG_REQUEST = 30000; // longer than this goes to `hc connect` as a file (an argument holds 128 KiB)
// After a block was written (see watch):
const WATCH = 40000; // how long the app's reading of that layout is watched
const SURE = 10000; // unreadable: the machine answered all this time, and the app read nothing of it
const CURE = 20000; // the block is out: the layout reads again within this, or it was not the block
const STAYED = 60000; // a stand-in the app has shown this long has come to stay
const MOVE_EVERY = 60000; // how often a stand-in's block may be moved to the tab's other end
const REMAKE_EVERY = 5000; // from one stand-in made anew (its new block written) to the next that is ended, among this app's panes
const REMAKE_LONGEST = 20000; // …and from its end, where the new one is not made (its machine went away, its pane closed)
let remakeAt = 0; // when the next one may be ended (see remake)
let remaking = null; // the Agent whose stand-in was ended and whose new one has no block yet
const SWEEP_EVERY = 20000; // how often stand-ins whose native pane is gone are looked for
const END_OUT = 20000; // an end asked for a switch this long ago with no answer gets none: its asker closed (see retireAgain)
const AWAY_SOON = 2000; // while its conversation is in a terminal: how soon what still stands for the pane is ended again, at first (see keepAway)
const AWAY_HELD = 3000; // …and how long a stand-in that has the keyboard is left to hand it to the pane first
// Why the pane is not among Herdr's agents while its conversation is in a terminal, for /status.
const AWAY_WORDS =
  "not listed while the conversation is in a terminal: Herdr lists that terminal's Claude Code";
let othersAt = 0; // when those of machines no copy of this app holds a pane on are next looked for (see sweepOthers)
// Such a machine, while the lists have an orphan of it → { n: how often in a row it was asked in vain, at: not again before, ended: the stand-ins whose end was last asked for there }
const others = new Map();
// A stand-in's block and a pane that traded places are traded back by the stand-in's
// own copy and, where the pane is a native one, by the pane's (see settle): one swap,
// and a second would trade them the wrong way again. So the swap is asked once for a
// document as it was read, whoever of this app's copies asks: the stand-in's block, as
// the app names it → { version: the document's when it was asked, by: the copy }.
// The copy that asked may ask again (the app did not carry it out); another does once
// the document is a newer one and still says so, or that copy is gone.
const trades = new Map();
const mayTrade = (copy, block, version) => {
  for (const [key, t] of trades) if (t.by.closed) trades.delete(key);
  const was = trades.get(block);
  if (was && was.by !== copy && was.version === version) return false;
  trades.set(block, { version, by: copy });
  return true;
};
// What fails is told in /status ("Herdr agent: not listed: …"), in the screen's words:
// there the stand-in is the terminal that stands for this pane.
const ITS_TERMINAL = 'the terminal that stands for this pane';
// Why no block is written (and so no stand-in started):
const NOT_READY = 'the layout is not ready';
const UNEXPECTED = 'the tab is not in the layout document as expected';

// For tests: a new app.
export function forgetAll() {
  remakeAt = 0;
  remaking = null;
  othersAt = 0;
  others.clear();
  trades.clear();
  forgetListed();
  copies.clear();
  absentAnew();
  forgetSwitch();
}

// One call to herdr-core's API on this machine: `hc connect` speaks it over stdin and
// stdout. `guard` gives the call a deadline (see Session.guard).
export async function core(guard, method, params) {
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
    throw new Error(unexpected('herdr-core', (result.stderr || result.stdout).slice(0, 160)));
  }
  if (reply.error) {
    const error = new Error(reply.error.message ?? `${method} failed`);
    error.kind = reply.error.data?.kind ?? null;
    throw error;
  }
  return reply.result;
}

// The machines whose document may have a copy's pane: its tab's; for a copy that does
// not know its tab (opened with a slot of its own, and not drawn yet) first those the
// app lists a pane of the mod on (it names every native pane with its machine, and a
// copy's own pane is one of them), then the machine of the tab the app has in front (a
// pane just made is in that tab, and listed only some 80 ms later); then, as before,
// Claude's machine, this computer, the others.
// (Claude's machine came first, and a pane's document is its tab's machine's: a pane in
// a tab of this computer whose Claude runs far off knew its name, and had the keyboard,
// only after the far core's answer; with that link hanging, not for 20 s.)
// Among the machines the app names so, this computer first: its ask needs no link. (In
// the list's order a far machine listed ahead of it was asked ahead of it: with that
// link hanging a pane in a tab of this computer waited 20 s for each such machine.)
// And a far machine whose layout the app calls "unavailable" (an offline core among
// them) after every other: it is asked all the same, for what the app says may be old.
const docsFor = (view, tab) => {
  if (tab) return [machineOf(tab)];
  const shown = [
    ...panes()
      .filter(x => x.mod === MOD)
      .map(x => machineOf(x.pane)),
    ...[focused()?.tab].filter(Boolean).map(machineOf),
  ];
  const all = [
    ...new Set([
      ...shown.filter(m => m === null),
      ...shown,
      view.p.machine ?? null,
      null,
      ...machines().map(m => m.name ?? null),
    ]),
  ];
  const away = m => m !== null && layoutOf(m) === 'unavailable';
  return [...all.filter(m => !away(m)), ...all.filter(away)];
};

// Which panes of the app a copy of the mod can be, as the layout documents say
// (agentabsent.js `ownPanes`): their names as the app has them, from the first document
// that has one; none where none has (a pane just made is in its machine's document
// some ms later). One, as a rule, and that is the copy's own pane. Asked by the pane
// itself as it starts (main.js `whoAmI`), for where the keyboard is: it needs no Agent
// (the switch may be off, and an Agent looks only once its log is read). Throws where
// no document could be read.
export async function whichPanes(view) {
  const tab = view.p.tab && view.p.tab !== 'none' ? view.p.tab : null;
  const slot = view.ownSlot ? view.slot : null;
  if (!slot && !tab) return [];
  const guard = (p, ms, what) => view.session.guard(p, ms, what);
  let failed = null;
  let read = 0;
  for (const machine of docsFor(view, tab)) {
    let doc;
    try {
      doc = await core(guard, 'doc.get', { name: DOC, on: machine });
    } catch (error) {
      failed ??= error;
      continue; // a machine that is away has nothing on screen either
    }
    read += 1;
    // (By its slot anywhere in the document: the tab such a copy goes by is the app's
    // word on the tab being shown, and may be another pane's. See `locate`.)
    // (Each pane once: a pane's block may stand twice in a document for a moment.)
    const mine = ownPanes(doc.value, slot, slot ? null : tab);
    if (mine.length) return [...new Set(mine.map(p => named(machine, p.pane)))];
  }
  if (!read && failed) throw failed;
  return [];
}

// Lines for a stand-in, through its fifo on its machine (`pane`: its name there). Answers
// what the shell said: code 3 where no fifo of that name is.
const feed = (guard, machine, pane, lines) =>
  guard(
    exec('sh', ['-c', FEED, 'sh', pane, ...lines], {
      on: machine,
      timeout: 8000,
    }),
    12000,
    `telling ${ITS_TERMINAL}`
  );

// What a copy of the mod does for the others while it does not run itself. A pane
// opened without props learns its tab, and with it its conversation, when it is first
// drawn; and after the mod's files were saved (an install) every copy is made anew.
// With no native pane on screen none of them ran, for hours perhaps: a stand-in that
// said "working" said so until a native tab was shown. But a copy that is not drawn has
// its clock and can call out (seen in the sandbox app, 0.1.16: timers, exec and fs from
// copies that were never drawn). So while it waits it speaks for the stand-ins of panes
// that do not run, as a pane that runs does (agentabsent.js `speakForAbsent`: what it
// asks of an Agent is here). It makes no stand-in and writes no layout: that takes a
// pane whose own block the app shows, and a watch of what was written.
export class Caretaker extends Deadlines {
  constructor() {
    super();
    this.closed = false; // its pane runs now, or closed: an Agent does this from here on
  }

  core(method, params) {
    return core((p, ms, what) => this.guard(p, ms, what), method, params);
  }

  feed(machine, pane, lines) {
    return feed((p, ms, what) => this.guard(p, ms, what), machine, pane, lines);
  }

  // Ends a stand-in whose conversation is in a terminal (agentabsent.js
  // `speakForAbsent`), as an Agent does. Never fails.
  end(address) {
    return this.guard(hc(['kill', '--json', address]), 15000, 'hc kill').catch(
      () => null
    );
  }

  // The copy's clock, once a second: its calls' deadlines, and the others' stand-ins
  // (one round a minute for all the copies there are, as for the panes that run).
  tick() {
    if (this.closed || checking()) return;
    const now = Date.now();
    super.tick(now);
    // (The app's own switch: where it is off nobody has a stand-in.)
    if (!agentSwitch(undefined)) speakForAbsent(this, now);
  }

  // What it held for all the others is let go, as a pane that closes lets it go.
  close() {
    this.closed = true;
    absentLetGo(this);
  }
}

export class Agent {
  constructor(view, cx) {
    this.view = view;
    // The keyboard between the stand-in and the pane, and the keys that go by the agent
    // in front (agentkeys.js): the pane asks it directly (keyed, from, frame, typed).
    this.keys = new Handover(this, cx);
    this.at = null; // where the pane is: { machine, space, tab, pane }, ids as that machine has them
    this.address = null; // the stand-in's terminal, as the app names it
    this.seen = false; // the app shows the stand-in's block among its panes
    this.seenAt = 0; // since when, without a break
    this.told = null; // what the stand-in was last told: its lines
    this.toldStatus = null; // and the state among them
    this.toldTo = null; // and which terminal that was (see attach)
    this.shared = 0; // looks in a row that found more than one stand-in for the pane (see sweep)
    this.hid = false; // a state other than idle was kept from Herdr (see say), and Herdr has heard none since
    this.unheard = false; // a turn ended that Herdr never heard of, away from the person (see ended)
    this.written = null; // a block just written, while the app's reading of it is watched
    this.busy = false;
    this.failures = 0;
    this.error = null; // the last failure in words, null once something worked
    this.retryAt = 0; // after a failure: not before this
    this.lookAt = 0; // while the app does not show the stand-in: looked into again at this time
    this.looks = 0; // how often since the app last showed it
    this.sweepAt = 0;
    this.missAt = 0; // while the app's list has not this pane itself: when that is next looked into (see missing)
    this.missed = 0; // …and how often in a row it was
    this.order = null; // the tab's panes in order, when their order was last looked into (null: none was, see astray)
    this.movedAt = 0; // when its block was last moved to the tab's other end (see settle)
    this.met = 0; // how often in a row that move met another writer's change of the document
    this.settles = 0; // looks into the order it has now (see settle)
    this.toldFirst = false; // a new state was told ahead of a look into the order that was due (see tick)
    this.cramped = 0; // how many looks in a row found the pane itself in a stand-in's place (see settle)
    this.settleAt = 0; // when that order is looked into once more
    this.absentAt = 0; // when panes that do not run are next looked for (agentabsent.js)
    this.retired = false; // not wanted, and what stood for it was ended
    this.away = false; // its conversation is in a terminal's Claude Code, which Herdr lists: nothing stands for the pane (see elsewhere)
    this.awaySince = 0; // since when it is away
    this.goingAt = 0; // since when this copy knows its conversation as handed to a terminal with no such agent in the app's list (see elsewhere, attach)
    this.awayAt = 0; // while away: when what still stands for the pane is next looked for (see keepAway)
    this.awayTries = 0; // …and how often in a row something did
    this.heldMove = false; // its block belongs at the tab's other end, and was left where it is while the conversation is on its way to a terminal (see settle)
    this.remade = new Set(); // the panes whose stand-in this copy ended to make it anew: once each (see outdated)
    this.notOwn = null; // a name the pane took for its own that no layout has as a pane of its conversation, or that a copy of another conversation holds (see own, disowns)
    this.awaited = null; // such a name that was in no layout at one look: looked for once more (see locate)
    this.yielded = new WeakSet(); // the copies this one made let go of its own pane, once each (see reclaim)
    this.crowd = null; // while it shares its pane with another copy: what the other copies of its conversation held when it came to (see crowded)
    this.closed = false;
    this.gone = null; // once closing: resolves true when it is the pane that closes, not the app
    // Whether the pane was opened with a slot of its own: else it is known by its tab.
    // As the pane kept it when its copy was made (main.js `init`): the pane starts after
    // its kept files were read, and the app's word on props is not asked that late.
    this.ownSlot = Boolean(view.ownSlot);
    this.since = Date.now(); // when this copy of the pane was made
    // (What a pane known by its tab goes by there is told by the pane as it begins,
    // main.js `identity`: a copy that stands for it while it does not run reads that.)
    copies.add(this);
  }

  // The machine of the pane's space (null: this computer), as far as the pane knows where
  // it is: one opened with a slot of its own learns its tab when it is first shown.
  get machine() {
    if (this.at) return this.at.machine;
    const tab = this.view.p.tab;
    return tab && tab !== 'none' ? machineOf(tab) : undefined;
  }

  // `agent: false` in a pane's props leaves it out of Herdr's agents; so does the switch,
  // the app's own or its machine's.
  get on() {
    if (this.view.p.fixture || checking() || this.view.p.agent === false)
      return false;
    return !agentSwitch(this.machine);
  }

  // Whether something is to stand for the pane now: it is one of Herdr's agents (`on`),
  // and its conversation is not in a terminal's Claude Code (`away`: see elsewhere).
  get wanted() {
    return this.on && !this.away;
  }

  // Why the pane is not among Herdr's agents, for /status.
  get offWords() {
    const off = agentSwitch(this.machine);
    if (off) return offWords(off);
    return this.on ? AWAY_WORDS : 'off (agent: false in the props of this pane)';
  }

  // `/agent on` and `/agent off` (agentswitch.js): what there is to say about it, or null.
  async turn(word) {
    const core = (method, params) => this.core(method, params);
    const said = await turn(word, core, this.machine ?? null);
    // On again: the panes that do not run are looked after at once, not in a minute.
    if (word === 'on') absentAnew();
    return said;
  }

  // A machine's own switch: true when it is off there (and then for its panes here).
  switchedOff(machine) {
    return machineOff((method, params) => this.core(method, params), machine);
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

  // The pane's clock and every change of its state come here. `clock`: it is the clock,
  // a timer of the pane's own, and not a task that has waited for something.
  tick(clock = false) {
    const v = this.view;
    if (this.busy || this.closed) return;
    const now = Date.now();
    // A block that was written is watched before all else, and whatever the switch says.
    if (this.written && this.watch(now)) return;
    if (!this.on) return this.retire();
    this.retired = false;
    speakForAbsent(this, now);
    // What the pane has learned of itself since says the pane this copy took is
    // another's: let go of, and its own is looked for at the next look (see misplaced).
    // Before the two gates below: letting go asks nothing of anyone, and a copy that
    // may not look yet (its log is being read; a failure put its next try off, by up
    // to five minutes) held the other pane's stand-in all that time, and nobody handed
    // the keyboard on from it (agentkeys.js `frame`).
    if (this.misplaced()) this.giveBack();
    // And one that holds none (it let go, or has not looked at all) while another copy
    // holds the pane it knows for its own: that copy lets go now, not at this one's
    // look (see reclaim).
    else if (!this.at) this.reclaim();
    // And one that shares its pane with another copy, where the others hold other
    // panes than when it last looked: it looks again (see crowded).
    else if (this.crowded()) this.letGo();
    // Until its log was read to its end, a pane does not know how its conversation
    // stands: what a piece of a long log ends on is the past (states.js `readToEnd`).
    if (!readToEnd(v.session)) return;
    // Its conversation is in a terminal's Claude Code: nothing stands for the pane
    // (see elsewhere), and what it does for others goes on (keepAway). Asked once the
    // log is read: where the conversation is, is the log's word.
    const report = v.report();
    this.goingAt = report.away === 'going' ? this.goingAt || now : 0;
    if (this.elsewhere(report.away, now)) return this.keepAway(now, clock);
    // (A move of its block that was left while the conversation was on its way there:
    // looked into again, see settle.)
    if (this.heldMove && !report.away) {
      this.heldMove = false;
      this.order = null;
    }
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
      if (this.missing(all, now) || (now >= this.sweepAt && this.sweep(all)))
        return this.work(() => this.left());
    } else if (now >= this.lookAt) return this.work(() => this.attach());
    if (!this.address) return;
    // (With the list this tick read: asked of the app again here, it was a third
    // reading of all the panes each second for every pane at rest.)
    const said = this.say(all, report);
    const news = said.lines.join('\n') !== this.told;
    // The order of the tab's panes is looked into where that is due (astray), by the
    // document. A new state is told first, and the look is the next tick's: a look
    // waits for the core's answer, 24 seconds where the core hangs, and a card that
    // waits is not kept from Herdr that long for a pane opened beside this one.
    // Once: a state that changes at every tick does not keep the pane's place from
    // being looked into, nor does a telling that is tried again after a failure.
    const first = news && !this.failures && !this.toldFirst;
    if (seen && !first && this.astray(all, now)) {
      this.toldFirst = false;
      return this.work(() => this.settle());
    }
    // After a failure it is told again even with nothing new to say: the telling that
    // works is what shows the way to it is open again (see speaks).
    if (news || this.failures) {
      this.toldFirst = first;
      return this.work(() => this.tell(said));
    }
    // Nothing of its own to do: a pane that does not run and has no stand-in gets one.
    // (By the clock only: it reads the mod's storage, which a task that has waited
    // cannot be sure to read as this mod's.)
    if (seen && clock) standForAbsent(this, now);
  }

  // What the stand-in is to be told now: { status, lines }. `all`: the app's list of
  // panes, and `report`: what the pane says of itself, where whoever asks has just read
  // them (`tick`).
  say(all = null, report = this.view.report()) {
    const v = this.view;
    // Its folder means something only where Claude's folders are.
    const here = (v.p.machine ?? null) === (this.at?.machine ?? null);
    // Herdr takes an agent as looked at while its block is drawn, and a zoomed pane
    // hides the stand-in's: the end of a turn would ring and toast in front of the
    // person. So what starts while the pane is zoomed and in view is not told at all;
    // it is told as soon as the person looks away.
    // "In view" is the app's word here (main.js `inFront`: its window is in front and
    // shows the pane's tab, which the pane fills), not a frame of the pane a moment
    // ago: a pane at rest or with a card waiting has no frames, and a run's clock
    // ticks its row alone. By frames a card of a run's agent was told at once, the
    // turn Claude began by itself at the run's end too, and a turn's card some seconds
    // after it came: rung and toasted over the pane the person was looking at.
    const mine =
      this.toldStatus === 'idle'
        ? (all ?? panes()).find(p => p.pane === this.paneId)
        : null;
    const quiet = Boolean(mine?.zoomed) && v.inFront(mine.tab);
    const stands = stateOf(report.status);
    if (quiet && stands !== 'idle') this.hid = true;
    // (Before the pane again: the end that was to be told, `ended`, is no news to him.)
    if (quiet) this.unheard = false;
    // A turn's end Herdr is to hear of and never heard the turn of: the turn first,
    // the rest at the next tick, and Herdr rings, toasts and marks it as any other.
    const status = quiet
      ? 'idle'
      : this.unheard && stands === 'idle'
        ? 'working'
        : stands;
    return {
      status,
      lines: linesFor({ ...report, status, cwd: here ? report.cwd : null }),
    };
  }

  heard(said, address = this.address) {
    this.told = said.lines.join('\n');
    this.toldStatus = said.status;
    this.toldTo = address;
    if (said.status !== 'idle') this.hid = this.unheard = false;
  }

  // The moment to ring for what ended has come (main.js `fireAlert`; `turn`: a turn
  // ended, not a card with none under way). A turn kept from Herdr because the person
  // was before the zoomed pane, who left, and it ended before the next tick could say
  // "working": Herdr heard nothing, so it rings for nothing, and the pane leaves the
  // ringing to Herdr (`speaks`): the end was lost for good. Where he is not before the
  // pane now, Herdr is told the turn after all, and then its end (`say`). By the app's
  // word (`inFront`), not by a frame: a frame of a moment ago still reads as "looking"
  // just after he left. Before it, he saw the end: nothing is told, then or later.
  ended(turn) {
    const hid = this.hid;
    this.hid = false;
    if (!hid || !turn || !this.speaks) return;
    const mine = panes().find(p => p.pane === this.paneId);
    if (!this.view.inFront(mine?.tab)) this.unheard = true;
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

  // A job for another pane's sake (agentabsent.js). It holds this pane's turn, so that
  // nothing of its own runs beside it; how it ends counts neither for nor against this
  // pane's own stand-in.
  aside(job) {
    this.busy = true;
    job()
      .catch(() => {})
      .then(() => {
        this.busy = false;
      });
  }

  // While a conversation is in a terminal (/terminal, or Enter on a command only the
  // terminal's Claude Code has), Herdr listed TWO agents for it: the pane's stand-in
  // ("idle", with the title: true of the pane, where nothing runs) and the terminal's
  // own Claude Code; a jump to the first landed in a pane that says "in a terminal".
  // Herdr's protocol has no word for "not here" (OSC 7501: working, blocked, idle,
  // done), so the true thing to say is nothing: the stand-in is retired while the
  // terminal's Claude Code is one of Herdr's agents (`there`: the pane's word, main.js
  // `report`, agentlists.js `awayIn`), and made again when it no longer is, by the
  // path that makes one at a pane's start (attach). One agent for one conversation.
  // Not before the terminal's Claude Code is listed (its prompt is up): from his Enter
  // until then, and where no terminal ever comes, the stand-in is the conversation's
  // only agent, and stays. (Seen in the test app, 2026-11-24: the end of the stand-in
  // and the app's write that takes its block out leave the zoom and the keyboard on
  // the terminal he types in.)
  // Back here once the app's list has had no such agent for BACK_MS (`goingAt`: a
  // list that misses a terminal at one look is no end, and would cost a stand-in
  // started and ended, with two writes of the layout), or at once where the slot no
  // longer says that the conversation was handed off. `where`: the pane's word
  // ("there", "going", null). True while nothing is to stand for the pane.
  elsewhere(where, now) {
    if (where === 'there') {
      if (!this.away) {
        this.away = true;
        this.awaySince = now;
        this.awayAt = 0;
        this.awayTries = 0;
      }
      return true;
    }
    if (!this.away) return false;
    if (where === 'going' && now - this.goingAt < BACK_MS) return true;
    this.away = false;
    // (Looked for at once, and from the start: as a pane that begins.)
    this.lookAt = 0;
    this.looks = 0;
    return false;
  }

  // The stand-ins that are to end while this pane's conversation is in a terminal, by
  // the app's list: the pane's own, and those of the conversation whose pane no other
  // copy holds (a pane of it whose tab is not shown: nobody else knows that its
  // conversation is away without asking its daemon; a copy that holds its pane ends
  // its own, when its log says so). And the one this copy remembers, where the list
  // does not have it (yet): not where that address is another terminal's by now.
  awayStandIns() {
    const mine = this.at
      ? standIns({ machine: this.at.machine, pane: this.at.pane }).map(s => s.address)
      : [];
    const kin = this.leftovers()
      .filter(s => s.pane === this.paneId || !this.holder(s.pane))
      .map(s => s.address);
    const listed = [...new Set([...mine, ...kin])];
    if (this.address && !listed.includes(this.address) && !this.anothers(this.address))
      listed.push(this.address);
    return listed;
  }

  // What a copy does while its conversation is in a terminal (see elsewhere).
  // What stands for the pane ends: no write of the layout (the app takes a dead
  // terminal's block out itself). Looked for again, by the app's list alone: one whose
  // end did not land (its machine was away), one another screen's app made; soon at
  // first, then ever more rarely (five minutes in the end) while something is found,
  // and as often as a sweep while nothing is.
  // And what the copy does for others goes on, as far as it needs no stand-in of its
  // own: the stand-ins of panes that are gone end (sweep), a pane left in a stand-in's
  // place with no room gets its room (astray, settle: its own, with no stand-in of
  // its own to trade back), and a pane that does not run gets a stand-in, where this
  // app has shown a block of this copy's before (standForAbsent: only a copy whose
  // own block the app shows makes one for another).
  keepAway(now, clock) {
    const theirs = now >= this.awayAt ? this.awayStandIns() : null;
    // Not one that has the keyboard at this moment (an agent key pressed in the pane
    // put its stand-in in front, agentkeys.js `from`, as the terminal's prompt came
    // up): the keyboard is handed to the pane first, as after any such key (`frame`:
    // this copy still answers for the stand-in it holds). Looked at again in a
    // moment, for AWAY_HELD at most. Only the one this copy holds: for any other of
    // them nobody hands the keyboard on (a copy that is away answers for no stand-in
    // by its labels, agentkeys.js `standsFor`): one this copy let go of with its pane
    // a moment ago, one of a pane it came by while away. Those waited out the three
    // seconds all the same, the keyboard in a terminal that draws nothing; they end
    // at once, and the app has the keyboard.
    const front = theirs ? (focused()?.terminal ?? null) : null;
    if (front && front === this.address && now - this.awaySince < AWAY_HELD)
      this.awayAt = now + 250;
    else if (theirs) {
      for (const address of theirs) void this.end(address);
      this.address = null;
      this.seen = false;
      this.told = null;
      this.toldStatus = null;
      this.awayTries = theirs.length ? this.awayTries + 1 : 0;
      this.awayAt = theirs.length
        ? backoff(AWAY_SOON, this.awayTries - 1)
        : now + SWEEP_EVERY;
    }
    if (now < this.retryAt) return;
    // Its pane, where this copy began while the conversation was away (the mod's
    // files were saved, the app started): found as at any start, and nothing is
    // started for it. A copy that holds its pane is its pane's own to every other
    // copy (agentabsent.js `ownCopy`), and sweeps as one.
    if (!this.at) {
      if (now >= this.lookAt) {
        this.lookAt = backoff(3000, this.looks);
        this.looks += 1;
        return this.work(() => this.place());
      }
      return;
    }
    const all = panes();
    if (now >= this.sweepAt && this.sweep(all))
      return this.work(() => this.left());
    if (all.some(p => p.pane === this.paneId) && this.astray(all, now))
      return this.work(() => this.settle());
    if (clock && this.seenAt) standForAbsent(this, now);
  }

  // Which pane this copy is, and nothing else (see keepAway). (The pane's own place
  // is looked into with the first order of its tab this copy sees: astray.)
  async place() {
    const found = await this.locate();
    if (this.closed) return;
    if (!found) throw new Error('the pane is not in a layout document');
    this.at = found.at;
  }

  // Not wanted (any more): the switch went off, or `agent: false` came into the pane's
  // props. What stands for the pane ends, once: the one it knows, and any that carries
  // its conversation's name (one an earlier run of the app left, which this copy of the
  // pane never looked for). A stand-in nobody tells anything would show its last state
  // for good. The app takes a dead terminal's block out itself. (Once for this copy:
  // what a switch that went off still has to end after that is `retireAgain`'s.)
  retire() {
    this.error = null;
    if (checking() || this.view.p.fixture) return;
    // The switch is for every pane it names (the app's: all; a machine's: those of its
    // spaces): also for those of tabs not shown since the app started, which have no
    // copy running to end theirs. Every such stand-in the app lists ends, once for all
    // the copies that run.
    const off = agentSwitch(this.machine);
    const ended = off ? ending(off) : null;
    const whose = off?.machine === undefined ? {} : { machine: off.machine };
    // (And they are looked for again when that is due, by whichever copy asks then,
    // whether or not it has ended its own.)
    if (ended?.again) this.retireAgain(ended.round, whose);
    if (this.retired) return;
    this.retired = true;
    const left = this.leftovers().map(s => s.address);
    if (ended?.first) left.push(...standIns(whose).map(s => s.address));
    for (const address of new Set([this.address, ...left])) {
      // Not twice for the same switch: another copy may have ended this one already.
      if (!address || ended?.done.has(address)) continue;
      // The one it remembers, where the list above does not have it as a stand-in:
      // not where that address is another terminal's by now (see `anothers`).
      if (!left.includes(address) && this.anothers(address)) continue;
      this.endFor(ended?.round, address);
    }
    this.address = null;
    this.seen = false;
    this.told = null;
    this.toldStatus = null;
  }

  // Ends a stand-in for a switch that went off, and keeps whether that end landed
  // (`round`: agentswitch.js `ending`; none where the pane's own props keep it out).
  endFor(round, address) {
    if (!round) return void this.end(address);
    round.done.add(address);
    round.open.set(address, Date.now());
    void this.end(address).then(result => {
      if (result?.code === 0) return void round.open.delete(address);
      if (!round.open.has(address)) return;
      round.open.set(address, 0);
      // (Its answer may come after the last look that was due.)
      endsAgain(round, true);
    });
  }

  // A switch's stand-ins are looked for again (agentswitch.js `ending` says when, and
  // why once was not enough), by the app's list:
  // - one whose end was asked and did not land is asked to end again while the list
  //   has it, ever more rarely (`backoff`: every five minutes in the end, for as long
  //   as the switch is off and it is listed). Each kill was asked once: with a remote
  //   space's machine away at `/agent off` it failed, and when the machine was back
  //   its stand-in said "working" in Herdr's list for good. One the list has no more
  //   is gone, unless its machine's lists say nothing now;
  // - where the list is to be read again, every stand-in the switch names that nobody
  //   asked to end yet ends: a pane that made one for a pane that does not run closed
  //   while `hc run` was out, as the switch went off, and the terminal lived on with
  //   its label and no block, nobody's.
  retireAgain(round, whose) {
    const now = Date.now();
    const listed = new Set(standIns(whose).map(s => s.address));
    const retry = round.retry > 0 && now >= round.retry;
    if (retry) round.retry = 0;
    let open = false; // an end is still to land
    for (const [address, at] of [...round.open]) {
      if (!listed.has(address)) {
        // (A machine the app knows no more has no lists to wait for.)
        const layout = layoutOf(machineOf(address));
        if (layout === 'unavailable' || layout === 'loading') open = true;
        else round.open.delete(address);
        continue;
      }
      open = true;
      // (Not beside an answer that is still to come: one asked END_OUT ago gets none.)
      if (retry && (!at || now - at >= END_OUT)) this.endFor(round, address);
    }
    if (round.after.length && now >= round.after[0]) {
      round.after.shift();
      for (const address of listed) {
        if (round.done.has(address)) continue;
        this.endFor(round, address);
        open = true;
      }
    }
    endsAgain(round, open);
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

  // The pane's own name as the app has it, where the pane itself knows it: its machine's
  // document had one pane it can be (main.js `whoAmI`), or a press in it told it
  // (keyboard.js `pressed`). Not a name that no layout had as a pane of this
  // conversation when it was looked for (locate), nor one whose pane a copy of another
  // conversation holds (disowns).
  get own() {
    const name = this.view.keyboard?.paneId ?? null;
    return name && name !== this.notOwn ? name : null;
  }

  // True where the pane this copy took is not its own, by what the pane has learned of
  // itself since: its own name, else the tab it is drawn in (main.js `learnTab`). A copy
  // that looks before it knows either takes the first pane of its conversation that no
  // other copy holds (findIn), and it never looked again once its stand-in was shown:
  // two panes of one conversation were taken in the order their copies looked (every
  // install and start of the app), each stand-in told by the other pane's copy, for
  // good. (Asked at every tick, not where the tab is learned: a copy that is at work
  // for the pane at that moment lets go when that is done.)
  misplaced() {
    if (!this.at) return false;
    const own = this.own;
    if (own) return this.paneId !== own;
    const tab = this.view.p.tab;
    return (
      Boolean(tab) &&
      tab !== 'none' &&
      named(this.at.machine, this.at.tab) !== tab
    );
  }

  // Finds the pane in a machine's document, among the panes this copy can be
  // (agentabsent.js `ownPanes`). A pane opened without props is the mod's pane of its
  // tab (see identity in main.js), which a pane a split key made is not; one with a
  // slot of its own (`slot`) is found by it, in its tab once it knows that, else on
  // any machine.
  async locate() {
    const v = this.view;
    const tab = v.p.tab && v.p.tab !== 'none' ? v.p.tab : null;
    if (!this.ownSlot && !tab) return null;
    const slot = this.ownSlot ? v.slot : null;
    // By its own name where the pane knows it: two panes of one conversation in one
    // tab are told apart by nothing else. A name that is no such pane (of another
    // conversation, in no layout; for a pane known by its tab, in another tab) is not
    // gone by again: the pane is found as one that knows no name.
    // One that is in no layout is looked for once more first, at the next look: a pane
    // just made is in the app's list, where a press names it, before its machine's
    // document has it. (A second pane of a conversation, split off in the same tab and
    // pressed at once, lost its name here: it shared the first pane and its stand-in
    // from then on, and no later press gave the name back.)
    const own = this.own;
    if (own) {
      const mine = await this.findOwn(own, slot, this.ownSlot ? null : tab);
      if (mine) {
        const where = named(mine.at.machine, mine.at.tab);
        if (this.ownSlot && where !== tab) v.tabIs(where);
        return mine;
      }
      if (mine === null && this.awaited !== own) {
        this.awaited = own;
        return null;
      }
      // (Not a name the read took back, `findOwn`: it may be this pane's all the same,
      // and a press may yet say so.)
      if (this.own === own) this.notOwn = own;
    }
    const found = await this.findIn(tab, slot);
    if (found || !tab || !this.ownSlot) return found;
    // Not in the tab it goes by: a pane with a slot of its own takes the tab it is
    // drawn in from the app's word on the tab being shown (main.js), and may have got
    // another pane's. Its slot says where it is, and its tab is put right.
    const there = await this.findIn(null, slot);
    if (there) v.tabIs(named(there.at.machine, there.at.tab));
    return there;
  }

  // The copy of the mod, other than this one, that runs and took that pane for its own
  // (its name as the app has it), or null.
  holder(name) {
    for (const copy of copies)
      if (copy !== this && !copy.closed && copy.paneId === name) return copy;
    return null;
  }

  // True for a copy of the mod that runs this pane's conversation (a second pane of
  // it, a second window on this one). What a pane knows of itself by its name alone
  // counts among those only: a press names the pane the app has in front a moment
  // later (keyboard.js `pressed`), and where the focus moved in that moment the name
  // is another pane's, of any conversation.
  kin(copy) {
    return copy.view.slot === this.view.slot;
  }

  // True where the name this pane took for its own is a pane of another conversation:
  // a copy of that conversation holds it (`other`: holder(own)), and it came by it
  // through its own conversation's props in a layout (findOwn and findIn both ask
  // them). The name is not gone by again, as where a layout said so (locate): that
  // copy is not made to let go for it, and this one keeps what it holds. (It did
  // both: the other pane's only copy looked again, and handed no keyboard on from
  // its stand-in for as long as this one "knew the pane for its own", which is until
  // its next look: its log being read, a failure's five minutes.)
  disowns(other) {
    if (!other || this.kin(other)) return false;
    this.notOwn = this.own;
    return true;
  }

  // What this copy took for its pane is another copy's (see findIn), or not its own by
  // what the pane has learned since (misplaced), or gone (left): it lets go of the pane
  // and of what stands for it, and looks for its own at the next look.
  letGo() {
    this.at = null;
    this.crowd = null;
    this.address = null;
    this.seen = false;
    this.told = null;
    this.toldStatus = null;
    this.order = null;
    this.lookAt = 0;
  }

  // Lets go of a pane that is not this copy's own (misplaced). Where the pane knows its
  // own by name, the copy that came by that one without knowing its name lets go with
  // it, as it would when this copy takes it (findOwn): its own pane is, as a rule, the
  // one let go of here, and it takes that at its next look, whenever this copy may look
  // again itself. Both or neither: while that copy is at work for the pane, this one
  // keeps what it has, and is asked again at the next tick.
  giveBack() {
    const own = this.own;
    const other = own ? this.holder(own) : null;
    if (this.disowns(other)) return;
    const theirs = Boolean(other) && other.own !== own;
    if (theirs && other.busy) return;
    this.letGo();
    if (theirs) other.letGo();
  }

  // This copy holds no pane and knows its own by name: the copy that came by that pane
  // without knowing its name lets go of it, as it would when this copy takes it
  // (findOwn), whenever this copy may look itself. (All that time the other copy
  // handed the keyboard on from the pane's stand-in, into its own box: agentkeys.js
  // `frame`. From here on this copy does, by the name.) Not while that copy is at work
  // for the pane: asked again at the next tick. Once for each copy: one that holds the
  // pane again after that found no other to take (two windows on one pane share it:
  // findIn), and would let go and look again at every tick.
  reclaim() {
    const own = this.own;
    const other = own ? this.holder(own) : null;
    if (this.disowns(other)) return;
    if (!other || other.own === own || other.busy) return;
    if (this.yielded.has(other)) return;
    this.yielded.add(other);
    other.letGo();
  }

  // The panes the other copies of this conversation hold now, in one line.
  kinHold() {
    return [...copies]
      .filter(copy => copy !== this && !copy.closed && this.kin(copy))
      .map(copy => copy.paneId ?? '')
      .sort()
      .join(' ');
  }

  // True where this copy is to look for its pane again: it came to share a pane (it
  // knows no name for its own, and every pane it can be was held when it looked:
  // findIn, two windows on one pane), another copy still holds that pane, and the
  // copies of its conversation hold other panes now than they did then. It never
  // looked again once its stand-in was shown, and "held" is a moment's word: with
  // three panes of one conversation in a tab, a copy looked while a second one, which
  // had just learned its name by a press, was on its way from the pane it had taken
  // to its own. The first took a pane a third copy held, the second moved, and the
  // pane it left was nobody's for good: two copies told one stand-in, and the third
  // pane's said "idle" through every turn. (No pane is asked after here: the look
  // that follows reads the document, and takes a pane no copy holds where there is
  // one now. Where there is none it shares again, and is not asked again until the
  // others hold other panes: two windows on one pane ask nothing more than before.)
  crowded() {
    if (this.crowd === null || !this.at || this.own) return false;
    const other = this.holder(this.paneId);
    return Boolean(other) && this.kin(other) && this.kinHold() !== this.crowd;
  }

  // True where the pane of another copy that runs knows that name for its own: that
  // copy's, whether it holds it yet or not (it may not have looked since it let go).
  // A copy of this conversation: a name another conversation's copy goes by is not a
  // pane of this one's to leave alone (see kin).
  anothersOwn(name) {
    for (const copy of copies)
      if (
        copy !== this &&
        !copy.closed &&
        copy.own === name &&
        this.kin(copy)
      )
        return true;
    return false;
  }

  // The pane of that name (as the app has it) where it is one this copy can be (`slot`:
  // see locate), and it is in that tab where one is given: { at, doc }. Null where its machine's document has no such
  // pane (yet), false where it has one that is not this copy's to take. It is this
  // copy's whoever holds it: a
  // copy that came by it without knowing its own name lets go and finds another (two
  // that both know it by name share it; a press leaves no two open panes of one
  // conversation with one name: keyboard.js `pressed`).
  async findOwn(name, slot, tab = null) {
    const machine = machineOf(name);
    const doc = await this.core('doc.get', { name: DOC, on: machine });
    if (!isPaneId(bare(name))) return false;
    const found = paneAt(doc.value, MOD, name);
    if (!found) return null;
    if (!ownPanes(doc.value, slot, found.tab).some(p => p.pane === bare(name)))
      return false;
    if (tab && named(machine, found.tab) !== tab) return false;
    // The document's own word for it (main.js `whoAmI`: the one pane this copy can be,
    // as `whichPanes` counts them) holds only while the document has one such pane. It
    // has more now: the name is taken back, and the pane is found as one that knows no
    // name (`findIn` shares such panes out among the copies). (One read made the name
    // for good: a second pane opened with a slot another pane has read the document
    // before its own block was in it, and went by the other pane's name from then on.)
    // Panes, not blocks: this pane's own block twice (in two tabs, as a move may show
    // it for a moment) is one pane, and its name stands.
    const alike = new Set(
      ownPanes(doc.value, slot, slot ? null : found.tab).map(p => p.pane)
    );
    if (alike.size > 1 && this.view.keyboard?.sure) {
      this.view.keyboard.unsure();
      return false;
    }
    const other = this.holder(name);
    if (other && other.own !== name) {
      if (other.busy)
        throw new Error('another copy of the pane is at work for it');
      other.letGo();
    }
    this.at = { machine, space: found.space, tab: found.tab, pane: bare(name) };
    return { at: this.at, doc };
  }

  // The first of the panes this copy can be (`slot`: see locate), in that tab, or with
  // no tab given on any machine: { at, doc }, or null.
  // A pane another copy holds is passed over while there is one that none holds: two
  // panes opened with one slot, or two without props in one tab, are told apart by
  // nothing else, and both copies took the first (they fed one stand-in the same lines,
  // each made one for it at every start, and the second pane had none of its own). The
  // pane is this copy's from the moment it is found, with nothing awaited in between: a
  // copy that looks in the same moment passes over it. In its own tab a copy passes
  // over only what a copy that goes by that tab too holds: one that came by the pane
  // looking anywhere (it was never drawn, and took the first of its slot) gives it up,
  // with the stand-in it made, and finds its own. Never one whose holder knows it for
  // its own by name (`own`), nor one a copy that does not hold it at this moment knows
  // so (anothersOwn). Where every such pane is held, the first is taken as
  // before: two copies of one pane (a second window) share it and its stand-in.
  async findIn(tab, slot) {
    const names = docsFor(this.view, tab);
    const read = []; // the documents that were read and had no pane to take: [machine, doc, its panes this copy can be]
    for (const machine of names) {
      let doc;
      try {
        doc = await this.core('doc.get', { name: DOC, on: machine });
      } catch (error) {
        if (names.length === 1) throw error;
        continue; // a machine that is away has nothing on screen either
      }
      const mine = ownPanes(doc.value, slot, tab);
      const free = ({ pane }) => {
        const name = named(machine, pane);
        if (this.anothersOwn(name)) return false;
        const other = this.holder(name);
        return (
          !other ||
          (other.own !== name && Boolean(tab) && other.view.p.tab !== tab)
        );
      };
      const found = mine.find(free);
      // The pane's id names the stand-in's fifo (a path on that machine): an id of any
      // other make than the app's is not taken from a document.
      if (found && isPaneId(found.pane)) {
        const other = this.holder(named(machine, found.pane));
        // (Not while that copy is at something for the pane: asked again later.)
        if (other?.busy)
          throw new Error('another copy of the pane is at work for it');
        other?.letGo();
        this.at = { machine, ...found };
        return { at: this.at, doc };
      }
      read.push([machine, doc, mine]);
    }
    // None that no copy holds: the first of them, shared with the copy that has it.
    for (const [machine, doc, [found]] of read) {
      if (found && isPaneId(found.pane)) {
        this.at = { machine, ...found };
        // (Looked for again when the others hold other panes than now: `crowded`.)
        this.crowd = this.kinHold();
        return { at: this.at, doc };
      }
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

  // True for a stand-in that lives and is to end all the same, for a new one to be
  // made: it runs an older make of the script (standin.js, MAKE: a stand-in outlives
  // installs), or it carries another conversation's name than this pane goes by (what
  // speaks and stands for panes that do not run takes the conversation from that
  // label). `found`: { slot, make }, as its terminal's labels have them.
  // Once for each copy of the pane, whatever the labels say after that. So two copies
  // that do not agree on one pane (two apps that know it by different conversations)
  // replace what they find once each and then keep what is there; and labels that
  // cannot be read cost one stand-in, not one at every look. A pane that has no
  // conversation name yet replaces nothing for its name.
  // Once for the pane the copy holds, not once in the copy's life: of two panes of one
  // conversation a copy may take the other's first (findIn), and be made to let go of
  // it after (reclaim, giveBack). It had spent its one time there, and kept the old
  // make on its own pane until the mod was next loaded anew.
  outdated(found) {
    if (this.remade.has(this.paneId)) return false;
    const slot = this.view.slot;
    return found.make < MAKE || (Boolean(slot) && found.slot !== slot);
  }

  // Ends a stand-in that is to be made anew (see outdated). The next look, a moment
  // later, finds none and makes one, with its block, as for a pane that never had any
  // (the app takes the old block out with its terminal): one write to the layout. One
  // at a time among the panes of this app, and some seconds apart: after an install
  // every pane with props starts at once. The seconds are counted from the new one's
  // block (`remadeNow`), not from the old one's end: a new one that was made late (a
  // machine slow to start it, a layout that was not ready) had its block written in
  // the second in which the next pane ended its old one. (All panes of the mod run in
  // one module, whatever their props: seen in the sandbox app, 0.1.16.)
  async remake(found) {
    const now = Date.now();
    if (now < remakeAt) {
      // (Looked into again soon: the one before may have its block well before then.)
      this.lookAt = Math.min(remakeAt, now + REMAKE_EVERY);
      return;
    }
    remakeAt = now + REMAKE_LONGEST;
    remaking = this;
    this.remade.add(this.paneId);
    this.address = null;
    this.seen = false;
    this.told = null;
    this.toldStatus = null;
    await this.end(found.address);
    this.lookAt = Date.now() + 2000;
  }

  // The stand-in this pane ended to make it anew has its new block (or the pane goes,
  // and makes none): the next pane's turn comes REMAKE_EVERY from now.
  remadeNow() {
    if (remaking !== this) return;
    remaking = null;
    remakeAt = Math.min(remakeAt, Date.now() + REMAKE_EVERY);
  }

  // The pane's stand-in that lives, { address, slot, make }, or null: a terminal that
  // carries the pane's id as its label. The app's list answers first (it has every
  // terminal of every machine it reaches). One it does not list yet is asked of the
  // core: the terminals that have a block in the pane's tab. (The core's answer has no
  // word for what a terminal reports: such a one comes without `status`.)
  async standIn(doc) {
    const [listed] = this.keepOldest();
    if (listed) return listed;
    const { machine, pane, tab } = this.at;
    return this.unlisted(
      terminalsOf(doc, tab).map(terminal => named(machine, terminal)),
      pane
    );
  }

  // The first of those terminals (addresses as the app names them) that lives and
  // carries that pane's id as its label, by the core's own word: { address, slot,
  // make }, or null. For this pane, or one that does not run (agentabsent.js).
  async unlisted(addresses, pane) {
    for (const address of addresses) {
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
        return {
          address,
          slot: facts.labels[SLOT] ?? null,
          make: makeOf(facts.labels),
        };
    }
    return null;
  }

  // True where the address this copy remembers for its stand-in is another terminal's
  // by the app's list: listed there under another pane's label, or under none (the
  // person's shell, a conversation's daemon). Such a one is let go of and never ended.
  // (herdr-core was not seen to give an address twice: 0.1.21 counts on after it starts
  // anew. Should one ever do so, `hc kill` by a remembered address would end a terminal
  // that is not the pane's.) Only the app's own list is read, and an address it does
  // not have is none of these: the pane's own stand-in a moment after it was started
  // ends as before, where the list comes late.
  anothers(address) {
    const pane = this.at?.pane;
    return terminals().some(
      t => t.address === address && t.labels?.[LABEL] !== pane
    );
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

  // The switch went off while attach was out. It was asked before the look began
  // (tick), several waits ago, and is asked again after each wait that is followed by
  // something started or written (as agentabsent.js `standFor` asks it): `/agent off`
  // ended the stand-ins the app listed at that moment, and this look went on to start
  // one and to write its block, once or twice, for the next tick to end. Nothing more
  // is started or written, and what stands for the pane by now ends, started here or
  // found (a block written for it the app takes out with its terminal).
  async unwanted(address) {
    if (address) await this.end(address);
  }

  // Whether a stand-in is still due at such a wait: the switch is on, and the pane's
  // conversation is not in a terminal's Claude Code by now (the pane's word at this
  // moment: `away` is the tick's, and no tick runs while a look is out. A look that
  // waited through the terminal's start, its calls held or slow, went on to start a
  // stand-in beside the terminal's agent, for the next tick to end).
  due() {
    return this.wanted && this.view.report().away !== 'there';
  }

  async attach() {
    const found = await this.locate();
    if (this.closed) return;
    // Not in a document yet (a pane just made), or not to be told apart: asked again later.
    if (!found) throw new Error('the pane is not in a layout document');
    this.at = found.at;
    const { machine, tab } = this.at;
    const doc = found.doc;
    const listed = await this.standIn(doc.value);
    let address = listed?.address ?? null;
    if (this.closed) return this.leave(address);
    if (!this.due()) return this.unwanted(address);
    // What stands for the pane says that a turn runs or waits, and this copy has told
    // it nothing yet: it has said so since before this copy (the app was closed, the
    // mod's files were saved). The pane hears of it: a conversation that broke off
    // meanwhile needs the person, and nobody has seen that (main.js `stoodBusy`).
    // One found by asking the core (the app does not list it yet) says nothing of its
    // state: it may say so too, and "idle" told over a turn that was cut off is a
    // turn that finished, to Herdr.
    if (listed && this.told === null && mayBeBusy(listed.status))
      this.view.stoodBusy();
    // One to end and make anew (see outdated): only where a new one could be made now.
    // Else it stays, and is told as it is.
    if (
      listed &&
      this.outdated(listed) &&
      takesBlock(doc.value, tab) &&
      layoutOf(machine) === 'ready'
    )
      return this.remake(listed);
    // Nothing is started where its block could not be written now (placeBlock asks the
    // same again at the write): it would live on with no block, on no agent list.
    if (!address) {
      if (!takesBlock(doc.value, tab)) throw new Error(UNEXPECTED);
      if (layoutOf(machine) !== 'ready') throw new Error(NOT_READY);
      // Another pane is making this one's stand-in at this moment (it took the pane
      // for one with no copy of its own): not made twice. It is found here when done.
      if (madeElsewhere(this.paneId)) {
        this.lookAt = Date.now() + 2000;
        return;
      }
    }
    // Before anything is started or written there: the machine may be switched off.
    if (!address || placeOf(doc.value, bare(address))?.tab !== tab) {
      if (await this.switchedOff(machine)) return;
      if (this.closed) return this.leave(address);
      if (!this.due()) return this.unwanted(address);
    }
    if (!address) {
      // The log is being read anew since this look began: what the pane would say of
      // itself now is the past (see tick). Looked into again when it has been read.
      if (!readToEnd(this.view.session)) {
        this.lookAt = Date.now() + 2000;
        return;
      }
      // The conversation was handed to a terminal, and this copy has known the app's
      // list without that terminal's agent for less than BACK_MS (a copy that begins
      // while the list misses the terminal at one look; the same clock as for one
      // that was away, see elsewhere): none is started yet. Looked into again when
      // that time is over.
      if (this.goingAt && Date.now() - this.goingAt < BACK_MS) {
        this.lookAt = this.goingAt + BACK_MS;
        return;
      }
      const said = this.say();
      // Where Claude works when that is on this machine, else the space's own folder: a
      // space with no other terminal is named after this one's.
      const folder =
        (this.view.p.machine ?? null) === machine
          ? (this.view.cwd ?? null)
          : (doc.value.spaces?.find(s => s.id === this.at.space)?.folder ??
            null);
      address = await this.start(said.lines, folder);
      this.heard(said, address);
      if (this.closed) return this.leave(address);
      if (!this.due()) return this.unwanted(address);
    }
    // Its block, written into the tab unless it is there. Another writer (the app, at
    // any change of a space or tab) makes the version stale: read again, then, a few
    // times (agentlists.js `rewritten`).
    const terminal = bare(address);
    // (The pane closed or the switch went off under this look: what stands for the pane
    // is let go of or ended, and nothing more is done here.)
    const gone = ending => ending.then(() => false);
    const placed = await rewritten(
      (method, params) => this.core(method, params),
      DOC,
      machine,
      async (doc, met) => {
        if (met) {
          if (this.closed) return gone(this.leave(address));
          // (Before the next write, where another writer came first.)
          if (!this.due()) return gone(this.unwanted(address));
        }
        const place = placeOf(doc.value, terminal);
        // (There already. Where and how it stands there, and the pane's own place, are
        // looked into once it is shown, with the first order this copy sees: astray.)
        if (place?.tab === tab) return true;
        if (place) {
          // A block in another tab names this address (an address given again after the
          // core started anew, or the pane was moved): the agent would be listed there.
          // This stand-in ends, the app takes that block out, and the next one is put here.
          await this.end(address);
          throw new Error(`${ITS_TERMINAL} was shown in another tab`);
        }
        try {
          const written = await this.placeBlock(doc, this.at, terminal);
          this.wrote(machine, tab, written.id);
          return true;
        } catch (error) {
          if (this.closed) return gone(this.leave(address));
          // (Not written, and the switch is off: there is no next look to place it.)
          if (!this.due()) return gone(this.unwanted(address));
          // The other writer may be tools/standin-clean.py, which sets the machine's
          // switch before it takes blocks out: then this one is not put back.
          if (readAgain(error, met) && (await this.switchedOff(machine)))
            return gone(this.end(address));
          throw error;
        }
      },
      doc
    );
    if (!placed) return;
    if (this.closed) return this.leave(address);
    // (Its block was being written as the switch went off: not left for the next tick.)
    if (!this.due()) return this.unwanted(address);
    // What was told was told to one terminal. Another one found in its place (the one
    // this copy told ended, and a pane that runs, or another screen's app, made one for
    // this pane meanwhile) has heard none of it: it says what its maker told it, and
    // with nothing new to say this copy told it nothing, for good (a stand-in that
    // said "idle" through a card that waited).
    if (this.toldTo !== address) {
      this.told = null;
      this.toldStatus = null;
    }
    this.address = address;
    this.order = null;
    this.remadeNow();
    // The app shows what was written a moment later. While it does not, or not for long
    // (a stand-in that ends at once, a block something keeps taking out), that is looked
    // into ever more rarely: only a stand-in that stays starts the count again (tick).
    this.lookAt = backoff(3000, this.looks);
    this.looks += 1;
  }

  // The one place a stand-in's block is written into a layout, for this pane and for
  // one that does not run (agentabsent.js): the tab of its native pane, at the end where
  // it belongs. Only into a layout the app reads now: what it reads after is then this
  // write's doing. `doc`: that machine's document as read, { value, version }; `where`:
  // the native pane, { machine, tab, pane } as that machine has them; `terminal`: the
  // stand-in's, as that machine names it. Answers the block written, { id, first }, for
  // the caller to watch (see wrote). Throws where nothing was written: `kind` is
  // "conflict" when another writer came first.
  async placeBlock(doc, { machine, tab, pane }, terminal) {
    if (layoutOf(machine) !== 'ready') throw new Error(NOT_READY);
    const id = `p${newUuid().replace(/-/g, '')}`;
    // First where the native pane is the first of the tab's panes and not the only
    // one, else last (see standin.js).
    const first = belongsFirst(doc.value, tab, pane);
    const next = withStandIn(doc.value, tab, terminal, id, first);
    if (!next) throw new Error(UNEXPECTED);
    await this.core('doc.set', {
      name: DOC,
      on: machine,
      value: next,
      version: doc.version,
    });
    return { id, first };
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
  // The watch ends well when the app has read the layout as it was written: it lists
  // the block, in a tab that is no longer as it listed it before the write (a block that
  // was only moved was listed before, too).
  wrote(machine, tab, block) {
    const name = named(machine, tab);
    this.written = {
      machine,
      block: named(machine, block),
      tab: name,
      before: orderOf(name),
      at: Date.now(),
    };
  }

  // True while nothing else is to be done.
  watch(now) {
    const w = this.written;
    const layout = layoutOf(w.machine);
    if (w.removed) {
      if (layout === 'ready') {
        this.written = null;
        layoutUnread(now);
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
      const order = orderOf(w.tab);
      if (
        layout === 'ready' &&
        order !== w.before &&
        order.split(' ').includes(w.block)
      )
        this.written = null;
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
    // (Nor by a copy that closed while the read was out: see settle.)
    if (this.closed || this.written !== w || layoutOf(w.machine) !== 'unavailable')
      return;
    const next = withoutBlock(doc.value, bare(w.block));
    // The block is not in it: whatever keeps the app from reading, it is not this. (Or
    // it is all its tab holds: not taken out, see withoutBlock.)
    if (!next) {
      this.written = null;
      return;
    }
    const now = Date.now();
    if (!w.reached) w.reached = now;
    if (now - w.reached < SURE) return;
    try {
      await this.core('doc.set', {
        name: DOC,
        on: w.machine,
        value: next,
        version: doc.version,
      });
    } catch (error) {
      // Another writer came first: the machine answers, and the next look reads its
      // document again. No failure of the pane's own doing either, a few times in a
      // row: a document that keeps changing counts as any other failure, as in attach,
      // and the count begins again.
      if (!readAgain(error, w.met ?? 0)) {
        w.met = 0;
        throw error;
      }
      w.met = (w.met ?? 0) + 1;
      return;
    }
    w.removed = Date.now();
  }

  // True where the pane this copy holds is not in the app's list of a layout it reads,
  // and that is to be looked into now (`left`: its machine's document has the last
  // word). Asked at every tick, with the list the tick read; answered yes at once,
  // and then ever more rarely while the pane stays out of the list and in the
  // document. (The sweep asked this, every twenty seconds: for that long a copy went
  // on telling the stand-in of a pane that was closed, the pane that was left had
  // nobody to tell its own, and a jump to its agent left the keyboard in the
  // stand-in: the walk's `strand` followed by `jump`.)
  missing(all, now) {
    if (all.some(p => p.pane === this.paneId)) {
      this.missed = 0;
      this.missAt = 0;
      return false;
    }
    if (now < this.missAt || layoutOf(this.at.machine) !== 'ready') return false;
    this.missAt = backoff(2000, this.missed);
    this.missed += 1;
    return true;
  }

  // Stand-ins of this machine whose native pane is gone (closed while its tab was not
  // shown, or the app ended first) end here. Judged by the app's list of panes, and only
  // while that list has this pane itself: a machine whose layout is not in says nothing.
  // True where the list of a layout the app reads has not this pane itself: looked
  // into by `left`.
  sweep(all) {
    this.sweepAt = Date.now() + SWEEP_EVERY;
    this.sweepOthers(all);
    const { machine } = this.at;
    // A layout the app cannot read now leaves its list of panes as it last was: a pane
    // another window made since is not in it, and its stand-in is no orphan.
    if (layoutOf(machine) !== 'ready') return false;
    if (!all.some(p => p.pane === this.paneId)) return true;
    // The address it remembers is another terminal's by now (see `anothers`): let go
    // of, and the next look finds the pane's stand-in or makes one. (`seen` goes by the
    // address alone at every tick; this look is where the app's list is read.)
    if (this.address && this.anothers(this.address)) {
      this.address = null;
      this.seen = false;
      this.told = null;
      this.toldStatus = null;
      this.order = null;
      return false;
    }
    // Two stand-ins for this pane (two copies of it attached in the same moment, each
    // past the look for one): the oldest stays, and is this copy's from now on.
    // (Not while its conversation is in a terminal: none stays, see keepAway.)
    const own = this.away ? [] : this.keepOldest();
    if (own.length > 1 && this.address !== own[0].address) {
      // (One to make anew is not taken up here: the next look finds it, see attach.)
      this.address = this.outdated(own[0]) ? null : own[0].address;
      this.told = null;
      this.toldStatus = null;
      this.order = null;
    }
    // The stand-ins of one pane share its fifo's name: what is told while more than
    // one lives is heard by one of them, and that may be one that ends here. So once
    // the oldest is alone again it is told anew, whatever was told meanwhile: it said
    // what it was started with for good, where the pane had nothing new to say (a
    // card that waited, told to a stand-in that ended a moment later). Looked at
    // again soon while they are more than one (their ends land within seconds), ever
    // more rarely, and as often as any sweep at most.
    if (own.length > 1) {
      this.sweepAt = Math.min(this.sweepAt, backoff(2000, this.shared));
      this.shared += 1;
    } else if (this.shared) {
      this.shared = 0;
      this.told = null;
      this.toldStatus = null;
    }
    const mine = all
      .filter(p => p.mod === MOD && machineOf(p.pane) === machine)
      .map(p => p.pane);
    for (const left of orphans(mine, standIns({ machine })))
      if (left !== this.address) void this.end(left);
    // And of a pane that no copy holds (its tab was not shown since the app started),
    // all but the oldest: nobody else ends those before its tab is shown.
    for (const extra of oneTooMany(machine)) void this.end(extra);
    return false;
  }

  // Stand-ins of a machine on which no copy of this app holds a pane are in nobody's
  // sweep: the only native pane of a remote space closed while its tab was not shown
  // since the app started (no copy of its own), or its copy's kill did not land in the
  // closing pane's quarter second, and Herdr kept an agent with its last state for a
  // pane that is gone, until some native pane ran on that machine again. So a copy on
  // another machine looks for them: once for all the copies that run, by the app's
  // lists alone, and only in a layout the app reads. (A machine a copy holds a pane on
  // is that copy's: it judges by a list that has its own pane.) What the lists call an
  // orphan is then asked of that machine's document: see endOrphans.
  // Each machine is asked ever more rarely while asking it is in vain, by a count of
  // its own: it reads ready and does not answer; or it answers, and nothing new ends
  // (its document has the pane and the app's list never does; an end that was asked
  // for and has not come). One count for all of them began anew whenever another
  // machine's orphan ended, and such a machine was asked every 20 s for good. Where
  // the lists have no orphan of a machine left, it begins anew.
  sweepOthers(all) {
    const now = Date.now();
    if (now < othersAt) return;
    othersAt = now + SWEEP_EVERY;
    const held = new Set();
    for (const copy of copies)
      if (!copy.closed && copy.at) held.add(copy.at.machine);
    const theirs = new Map(); // machine → its stand-ins, as listed
    const asked = new Set(); // the machines that have an orphan by the lists
    for (const s of standIns()) {
      if (held.has(s.machine) || layoutOf(s.machine) !== 'ready') continue;
      theirs.set(s.machine, [...(theirs.get(s.machine) ?? []), s]);
    }
    for (const [machine, listed] of theirs) {
      const mine = all
        .filter(p => p.mod === MOD && machineOf(p.pane) === machine)
        .map(p => p.pane);
      const left = new Set(orphans(mine, listed));
      if (!left.size) continue;
      asked.add(machine);
      const was = others.get(machine);
      // (Held back only for the orphans it was asked about: one the lists did not have
      // then is a pane that closed since, and waited up to five minutes beside an
      // orphan that machine never ends.)
      const seen = [...left];
      if (now < (was?.at ?? 0) && seen.every(address => was.seen?.includes(address))) continue;
      // In vain, until it ends something there that it did not ask to end before
      // (counted as it is asked: an answer that is long in coming is not asked for
      // again every round meanwhile).
      const n = (was?.n ?? 0) + 1;
      const before = was?.ended ?? [];
      others.set(machine, { n, at: backoff(SWEEP_EVERY, n), ended: before, seen });
      // Beside the pane's own work, and no failure of its own.
      this.endOrphans(machine, listed.filter(s => left.has(s.address))).then(
        ended => {
          // (Nothing was judged, this copy closed or the layout is read no more: the
          // next copy that asks begins anew.)
          if (!ended) others.delete(machine);
          else if (ended.some(address => !before.includes(address)))
            others.set(machine, { n: 0, at: 0, ended, seen });
        },
        () => {}
      );
    }
    for (const machine of [...others.keys()])
      if (!asked.has(machine)) others.delete(machine);
  }

  // Ends stand-ins of another machine whose native pane the app does not list
  // (`left`: [{ address, pane }], see sweepOthers). This copy has no pane of its own
  // in that list to say the list is whole, so the machine's document is asked first:
  // a pane that is in it lives (another window made it a moment ago, and the app's
  // list comes after), and what stands for it stays. And the app's lists once more
  // after that read: a layout it stopped reading, a pane listed since, an address that
  // is no longer that pane's stand-in (ended meanwhile, and whatever has the address
  // now is not ended by it). Answers the stand-ins whose end it asked for, or null
  // where it judged none.
  async endOrphans(machine, left) {
    const doc = await this.core('doc.get', { name: DOC, on: machine });
    if (this.closed || layoutOf(machine) !== 'ready') return null;
    const ended = [];
    const all = panes();
    const now = standIns({ machine });
    for (const s of left) {
      if (paneAt(doc.value, MOD, s.pane)) continue;
      const name = named(machine, s.pane);
      if (all.some(p => p.mod === MOD && p.pane === name)) continue;
      if (!now.some(t => t.address === s.address && t.pane === s.pane)) continue;
      ended.push(s.address);
      void this.end(s.address);
    }
    return ended;
  }

  // The app lists no such pane any more, and this copy lives: the pane it took was not
  // its own (two panes of one conversation, taken in the order their copies looked:
  // findIn), and the person closed it. The copy that closed with it held the other pane,
  // found that one listed and ended nothing; this one went on telling the closed pane's
  // stand-in, the only block left in that tab, and its own pane's stand-in said what it
  // was last told through every turn. So what stands for the pane that is gone ends, and
  // this copy lets go: its next look finds the pane that is left, and the stand-in
  // there. Only where the pane is in its machine's document no more either: a list
  // that is without it for a moment says nothing.
  async left() {
    const { machine, pane } = this.at;
    const doc = await this.core('doc.get', { name: DOC, on: machine });
    if (this.closed || paneAt(doc.value, MOD, pane)) return;
    const theirs = standIns({ machine, pane }).map(s => s.address);
    // (The one it remembers: not where that is another terminal's by now.)
    if (this.address && !this.anothers(this.address)) theirs.push(this.address);
    this.letGo();
    await Promise.all([...new Set(theirs)].map(address => this.end(address)));
  }

  // ---- The layout: a stand-in's block and its pane's place ----
  //
  // THE RULE, of a machine's layout document, for a pane whose copy runs (standin.js
  // `breaches` is the one function that asks it of a document):
  //   1. its stand-in's block has no room (`size: { px: 0 }`, `max: 0`), and is in the
  //      document once, in the pane's tab;
  //   2. the block stands at its end of the tab: before every pane where the native
  //      pane is the first of the tab's panes and not the only one, else after every
  //      pane; only other stand-ins' blocks are beyond it;
  //   3. the pane stands in a place with room: none sized `px: 0`, no `max: 0` on it.
  //      And so does every pane of its tab that is nobody's to look after (his
  //      terminal): no pane is left in a stand-in's place.
  // It holds at every rest: once nothing this copy asked is out and every wait of its
  // own is over. In between it is broken by the person (pane.swap trades two blocks
  // and the size stays with the place; a pane closed in a stand-in's place; a pane
  // opened or closed that changes which end is the block's), by the app (it takes a
  // dead terminal's block out, and reads a write a moment late) and by nobody else:
  // every write of the mod's own leaves the document no worse by 1 and 3 (the block
  // written at its end, `placeBlock`; the three of `settle`: a trade, a move, the
  // size of a place of no room given up; `probe`, which takes the block out whole). A trade back
  // may give the tab another first pane, and so a block another end (2): the block
  // follows, once a minute at most (MOVE_EVERY), and not while its conversation is
  // on its way to a terminal (`heldMove`).
  // WHO LOOKS, AND WHEN: the pane's own copy, at EVERY order of its tab's panes in
  // the app's list that it has not looked into (the first it sees among them: it
  // knows nothing of what was done before), by the document (`settle`); once more
  // two seconds later (the app shows panes in their new places before it has saved
  // them, and reads a write of the mod's a moment after it); and then for as long
  // as the document breaks the rule for this pane, ever more rarely. Nothing else
  // changes a block's room or place without changing that order: sizes stay with
  // places, `max` with blocks, and a drag of a divider gives weights (a stand-in's
  // block dragged so has `max: 0` and still no room: left as it is until the order
  // next changes).
  // (The order was looked into only where the list itself showed that "something
  // moved": a pane beyond the block, another end, a pane traded with a terminal's
  // block, a terminal's block gone, a look at the document when the copy began. Each
  // was a guess at what the document says, from a list that has no sizes, and each
  // was added after a walk found a pane or a block left in the wrong place for
  // good: a swap and a close in one moment, the mod loaded anew just after, two
  // swaps on end, a swap in the second after a move; and last, a swap and a close
  // between a copy's look for its stand-in and the first order it saw. The document
  // is asked instead: one read for a change of the tab, and one more.)
  //
  // True when the order of the tab's panes is to be looked into now (settle): it is
  // not the order this copy last looked into, or settle asked for one more look and
  // the time of that look has come. The look is the caller's to make: the order
  // counts as looked into from here.
  astray(all, now) {
    const tab = named(this.at.machine, this.at.tab);
    const order = all
      .filter(p => p.tab === tab)
      .map(p => p.pane)
      .join(' ');
    if (order === this.order) {
      if (!this.settleAt || now < this.settleAt) return false;
      this.settleAt = 0;
      return true;
    }
    this.order = order;
    this.settles = 0;
    this.settleAt = 0;
    return true;
  }

  // One look into the tab's order, by the document. A pane traded places with the
  // stand-in (pane.swap toward the tab's edge): it has no room now and cannot be seen,
  // and the stand-in has its place. The app trades them back, by its own command. Or
  // the stand-in is in its own place, at what is no longer its end of the tab: then
  // its block is written to that end, once a minute at most. And where nothing is to
  // be done now, the rule has the last word (`breaches`): an order is fine once the
  // document obeys it for this pane and its stand-in, and is looked into again until
  // then.
  async settle() {
    const { machine, tab } = this.at;
    // The writes that met another writer's change are counted in a row: a look that
    // writes nothing ends the row, as a move that was made does. (One old conflict
    // stayed counted through such looks, and a later row gave up a write early.)
    const met = this.met;
    this.met = 0;
    let doc;
    try {
      doc = await this.core('doc.get', { name: DOC, on: machine });
    } catch (error) {
      // Not read: this order is looked into again, when the pane next tries anything.
      this.order = null;
      throw error;
    }
    // The pane closed (or the mod was loaded anew) while the read was out: nothing is
    // traded or written by a copy that is gone, as attach and left let go of their
    // answers. (It went on: the stand-in's copy and the copy of the pane in its place,
    // both closed with their reads out, each asked for the same trade when the
    // answers came. The one swap for a document is counted by the copy that asked,
    // and one that is gone counts no more, see `trades`: the second swap traded the
    // two the wrong way again, and no copy that had seen that order was left.)
    if (this.closed) return;
    const theirs = standIns({ machine }).map(s => bare(s.address));
    const back = traded(
      doc.value,
      tab,
      bare(this.address),
      theirs,
      this.at.pane
    );
    this.settles += 1;
    // The pane itself in a stand-in's place, another pane's (standin.js `roomless`):
    // traded back from here too, as that stand-in's own copy does it (`back`, in that
    // copy): that copy may not look (it began after the swap and saw no other order;
    // it is gone), and the pane had no room for good. And with no stand-in left to
    // trade with (it ended in the pane's place: its pane was closed a moment before
    // the swap) the pane gives up the size of that place.
    // Looked into again, ever more rarely, for as long as the pane is found so.
    const lost = back ? null : roomless(doc.value, tab, this.at.pane, theirs);
    this.cramped = lost ? this.cramped + 1 : 0;
    if (lost) {
      this.settleAt = backoff(2000, this.cramped - 1, 4);
      if (lost.standIn) {
        const block = named(machine, lost.standIn);
        if (mayTrade(this, block, doc.version))
          run('pane.swap', { pane: block, target: this.paneId });
        return;
      }
    }
    // And a pane of the tab that is nobody's to look after (his terminal: a shell, the
    // one his conversation went to) in a stand-in's place, with no stand-in left to
    // trade with (standin.js `stranded`): the same, by whichever copy of the tab
    // looks. (He handed the conversation over and traded the terminal's pane with
    // the block in the second in which its prompt came up: the stand-in was retired
    // there, and the terminal he was to type in had no room for good.) Looked into
    // once more after it: which end is the block's may have changed with it.
    const others = back || lost ? null : stranded(doc.value, tab, theirs);
    if (others) this.settleAt = backoff(2000, this.settles - 1, 4);
    const given = lost?.doc ?? others?.doc ?? null;
    // (Only into a layout the app reads, as every write here.)
    if (given && layoutOf(machine) === 'ready') {
      try {
        await this.core('doc.set', {
          name: DOC,
          on: machine,
          value: given,
          version: doc.version,
        });
      } catch (error) {
        // Another writer came first: read again at the next tick, a few times in a
        // row, as below. (The pane is still found so: an order that changes under
        // this is looked into for that alone, see astray.)
        if (!readAgain(error, met)) throw error;
        this.met = met + 1;
        this.settleAt = Date.now();
      }
      return;
    }
    const moved = back
      ? null
      : atItsEnd(doc.value, tab, bare(this.address), this.at.pane);
    if (moved) {
      // Not while the conversation is on its way to a terminal: the terminal's pane
      // beside this one is what made the block belong at the tab's other end, and the
      // stand-in ends as soon as that terminal's Claude Code is listed (elsewhere), a
      // second or a few later. Moved there first, each hand-over cost a write of the
      // whole layout, and a second one when the terminal had ended. Looked into again
      // when the conversation is here again (tick). (A block that only stands at the
      // wrong end. One in a pane's place, sized as a pane, is put right whatever the
      // conversation does: left so, it broke the rule's first clause for as long as
      // the conversation was on its way, which is for good where no terminal comes.)
      const sized = placeOf(doc.value, bare(this.address))?.block.size;
      if (typeof sized?.px === 'number' && this.view.report().away) {
        this.heldMove = true;
        return;
      }
      const wait = this.movedAt + MOVE_EVERY - Date.now();
      // Not now: looked into again when it may be (and only into a layout the app reads).
      if (wait > 0 || layoutOf(machine) !== 'ready') {
        this.settleAt = Date.now() + Math.max(wait, 2000);
        return;
      }
      try {
        await this.core('doc.set', {
          name: DOC,
          on: machine,
          value: moved.doc,
          version: doc.version,
        });
      } catch (error) {
        // Nothing was moved (the minute is counted from a move, below): this order is
        // looked into again.
        this.order = null;
        // Another writer came first (the app, at any change of the tab: a pane closed
        // beside this one), which is the document's way of saying "read again", and no
        // failure of the pane's: as one it kept Herdr from hearing the pane for seconds
        // (see speaks), and the pane rang for itself. Read again at the next tick. A
        // few times in a row: a document that keeps changing is left for later, as in
        // attach.
        if (!readAgain(error, met)) throw error;
        this.met = met + 1;
        return;
      }
      this.movedAt = Date.now();
      this.wrote(machine, tab, moved.block);
      // Looked into once more when the app has read that: what he does to the tab
      // before it has (a pane traded with the block, within the app's second) gives
      // the app's list the order it had before the move, nothing has "moved" for
      // `astray`, and the pane sat in the block's place with no room for good.
      this.settleAt = Date.now() + 2000;
      return;
    }
    if (!back) {
      // Nothing to do by this document. Where it breaks the rule for this pane or
      // its stand-in all the same (it is not clear who has whose place; whoever is
      // to act has not yet, or his write is not in it), it is looked into again,
      // ever more rarely, until it obeys: "nothing to do now" was "fine" after two
      // looks, for good.
      const amiss = breaches(doc.value, MOD, {
        standIns: this.address
          ? [{ terminal: bare(this.address), pane: this.at.pane }]
          : [],
        panes: [this.at.pane],
      });
      if (amiss.length) this.settleAt = backoff(2000, this.settles - 1, 4);
      // One read is not the last word: the app shows panes in their new places before
      // it has saved them. Once more, a moment later; after that this order is fine.
      else if (this.settles === 1) this.settleAt = Date.now() + 2000;
      return;
    }
    // (Once for this document, among the copies: see `trades`.)
    if (mayTrade(this, named(machine, back.standIn), doc.version))
      run('pane.swap', {
        pane: named(machine, back.standIn),
        target: named(machine, back.other),
      });
    // Carried out, the order changes and all is well. Where the app does not carry it
    // out (a layout it cannot change now) it is asked again, ever more rarely.
    this.settleAt = backoff(2000, this.settles - 1, 4);
  }

  // Starts a stand-in on the machine of its pane's space; answers its address. For this
  // pane, or `who`: { machine, pane, slot } of one that does not run (agentabsent.js).
  async start(lines, folder, who = { ...this.at, slot: this.view.slot }) {
    const { machine, pane, slot } = who;
    const base = ['run', '--bg', '--json', '--no-parent', '--rm'];
    base.push('--label', `${LABEL}=${pane}`, '--label', `${SLOT}=${slot}`);
    base.push('--label', `${MADE}=${MAKE}`);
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
        `could not start ${ITS_TERMINAL}: ${(result.stderr || result.stdout).trim().split('\n').pop()}`
      );
    return named(machine, address);
  }

  feed(machine, pane, lines) {
    return feed((p, ms, what) => this.guard(p, ms, what), machine, pane, lines);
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
        // (Unless that address is another terminal's by now: see `anothers`.)
        if (!this.anothers(deaf)) await this.end(deaf);
      }
      throw new Error(`${ITS_TERMINAL} did not take its lines (${result.code})`);
    }
    this.heard(said);
  }

  // The pane closes. Its stand-in goes with it, unless the pane itself stays: the app
  // closes its panes when it quits too. Which of the two it is shows a moment into the
  // call: a pane that is closed is still listed when the call begins, and was seen to
  // leave the list 5 ms in (some 100 ms in, on an earlier build). The app gives a
  // closing pane a quarter of a second, and its timers come late: so it looks several
  // times (`leftLooks`, as for the pane's kept files), and what stands for the pane ends
  // at the first look that finds its pane gone. One look 200 ms in came at 230, and
  // what it asked for did not land: the stand-in outlived its pane.
  // An attach that is out at this time ends what it made once it comes back (see leave).
  // Each stand-in of the conversation is judged by its own pane, not only the one this
  // copy holds: of two panes of one conversation it may hold the other's (findIn). Such
  // a copy, closing with its pane, found the pane it held listed and ended nothing; the
  // closed pane's stand-in was left to the other copy's next sweep, and with that pane
  // closed too before then (within 20 s) it lived on with nobody, an agent in Herdr's
  // list for a pane that is gone.
  close(cx) {
    this.closed = true;
    copies.delete(this);
    absentLetGo(this);
    this.remadeNow();
    const others = this.wanted
      ? this.leftovers().filter(s => s.address !== this.address)
      : [];
    const mine = this.address
      ? [{ address: this.address, pane: this.paneId }, ...others]
      : others;
    // Nothing stands for the pane and nothing is on its way: nothing to wait for.
    if (!mine.length && !this.busy) {
      this.gone = Promise.resolve(false);
      return this.gone;
    }
    // What is answered goes by the pane this copy holds, and a copy that holds none
    // answers false: only an attach that comes back with a stand-in acts on it
    // (leave), and that is past the look that set the pane. (It went by the first
    // stand-in of the conversation otherwise: with two panes, the other pane's.)
    const pane = this.paneId;
    const ended = new Set(); // the stand-ins whose end was asked for
    this.gone = leftLooks(cx, () => {
      const listed = new Set(panes().map(p => p.pane));
      for (const s of mine) {
        if (listed.has(s.pane) || ended.has(s.address)) continue;
        // Another pane's: only by the list of a layout the app reads now (see sweep).
        if (
          s.address !== this.address &&
          layoutOf(machineOf(s.pane)) !== 'ready'
        )
          continue;
        ended.add(s.address);
        // (The one it remembers: not where that is another terminal's by now.)
        if (s.address === this.address && this.anothers(s.address)) continue;
        void this.end(s.address);
      }
      return Boolean(pane) && !listed.has(pane);
    });
    return this.gone;
  }
}
