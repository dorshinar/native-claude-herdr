// A pane that a split key made beside the pane the person was in: a conversation of its
// own. The key gives the app `pane.split { direction, mod: "my-claude", props: { new: true } }`.
//
// A pane opened without a slot is known by its tab (main.js `identity`): a second one in
// the same tab shows the first one's conversation, and no pane can change its own props.
// So a pane made with `new` and no slot never holds a conversation: its copy begins
// none, starts no daemon and shows no box, for as long as the pane is there. Such a pane
// is replaced by a pane with what a new pane goes by spelled out in its props (a slot;
// the folder and the machine of the pane the person was in): that pane is split off it,
// and it is closed. The new one takes its whole place and has the keyboard, and it is a
// pane with a slot of its own from then on, at every later start of the app too. While
// that cannot be done (the document cannot be read, the app makes no pane, or does not
// close this one) the pane says so, and it is tried again whenever the document is next
// read: a few times in its copy's first minute (`AGAIN_AT`), and when another copy made
// with `new` starts (a later key, the mod's files saved, the app's start).
//
// A copy's props do not name its pane, and the app's list of panes says nothing of a
// pane's props (seen live, 0.1.16; a pane is not even in that list while its `init`
// runs). The machine's layout document does: every pane's block with its id and the
// props it was made with (seen live: a pane split with `new` was in it 14 ms after the
// split's command returned). So nothing is told apart, by time or by order: a pane made
// with `new` has no state of its own, any copy may replace any such pane, and the panes
// to replace are the document's blocks of this mod whose props have `new` and no slot
// (`taken`). What is closed is named by the document as such a pane, at every command.
// The pane in its place carries the id of the one it replaces (`from`), and a pane the
// document has with one in its place is only closed. Nothing is kept beyond what this
// module is doing now (`JOBS`): where the mod's files are saved or the app starts in
// the middle, the document says what is done and what is still to do.
import { v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { focused, panes, run, spaces } from 'herdr';

import { core } from './agent.js';
import { DOC } from './agentlists.js';
import { startFolder } from './input.js';
import { openViews } from './keyboard.js';
import { findPane, machineOf, named } from './standin.js';
import { MOD, newUuid } from './transport.js';
import { SIZE } from './ui.js';

const LOOK_MS = 20; // the clock of a copy made with `new`
const READ_MS = 60; // how often the document is read while something waits for it
const HEARD_MS = 500; // how long a read is waited for before the document is asked for again
export const WAIT_MS = 2000; // how long a copy waits for its pane to go before it says why it is still there
// When it is tried again for the panes that are still there, in ms after a copy was
// made: five times in its first minute, then no more (its clock stops).
const AGAIN_AT = [4000, 8000, 16000, 32000, 60000];
const LAND_MS = 1000; // how long for the pane asked for to be in the document (seen live: 14 ms)
const CLOSE_MS = 1000; // how long after a pane was asked to be closed that is taken for failed
const MOST = 20; // how many panes are replaced at a time: the rest wait
// Under a pane whose place is taken and which the app did not close.
const LEFT =
  'The new conversation is in the pane beside this one. This pane can be closed.';
// Under a pane that is still to be replaced, from two seconds after its copy was made:
// while it is tried again (`waits`), and once it is not (`spare`). With what stood in the
// way, where the module knows it.
const WHY = {
  unread: "the app's layout could not be read",
  refused: 'the app refused the split',
  unmade: 'the app made no pane for it',
};
const SPARE =
  'This pane has no conversation of its own. Close it, or press the key again.';
const waits = why =>
  `The new conversation could not be opened yet${why ? `: ${WHY[why]}` : ''}.\nTrying again.`;
const spare = why =>
  why ? `The new conversation could not be opened: ${WHY[why]}.\n${SPARE}` : SPARE;

// A name for a conversation nobody named: what a tab's first pane goes by, and a pane a
// split key made.
export const madeUp = () => `p${newUuid().replace(/-/g, '').slice(0, 12)}`;

// What the copies share (a module is one for all of them):
// WANTS: the copies made with `new`, in the order they were made: each says where the
//   person was (`comesFrom`), which is where a new conversation starts.
// JOBS: pane (as the app names it) → what is being done about that pane of the
//   document: { pane, machine, tab, state, props, asked, refused, failed, closed }.
//   `state`, by the documents read so far:
//     'found'    nothing is asked of the app yet;
//     'asked'    a pane in its place is asked for (`asked`: when);
//     'failed'   none came (`failed`: 'refused' | 'unmade'): until it is tried again;
//     'closing'  the pane in its place is there, and the app is asked to close this
//                one (`closed`: when);
//     'left'     the app did not close it: asked again when it is tried again.
//   A job whose pane the document has no more is gone.
// READS: machine → how its document is read: { asked, n, pending, heard: the latest
//   read that answered, unread: the latest one asked did not }.
const WANTS = [];
const JOBS = new Map();
const READS = new Map();
let loaded = Date.now();

const reads = machine => {
  if (!READS.has(machine))
    READS.set(machine, { asked: 0, n: 0, pending: false, heard: 0, unread: false });
  return READS.get(machine);
};

// A pane to replace, by the props it was made with. (One made with a fixture as well
// shows that at once: main.js `init`.)
const isNew = props => Boolean(props.new && !props.slot && !props.fixture);
const tabsIn = doc =>
  (Array.isArray(doc?.spaces) ? doc.spaces : [])
    .flatMap(space => (Array.isArray(space?.tabs) ? space.tabs : []))
    .map(tab => tab.id);

// A machine's document is asked for: not within 60 ms of the last ask, nor within half
// a second of it where that one has not answered. (herdr-core answers through a
// process: tens of ms.) An answer older than one already heard says nothing. What is
// done by a document goes by when it was asked for: it is no older than that.
function read(machine, now) {
  const r = reads(machine);
  if (r.asked && now - r.asked < (r.pending ? HEARD_MS : READ_MS)) return;
  if (r.pending) r.unread = true;
  r.asked = now;
  r.pending = true;
  const mine = (r.n += 1);
  core(promise => promise, 'doc.get', { name: DOC, on: machine }).then(
    doc => {
      if (r.n === mine) r.pending = false;
      if (mine < r.heard) return;
      r.heard = mine;
      r.unread = false;
      taken(machine, doc?.value, Date.now(), now);
    },
    () => {
      if (r.n !== mine) return;
      r.pending = false;
      r.unread = true;
    }
  );
}

// What the app was asked for a pane may still come about: the next documents say.
const underWay = job =>
  job.state === 'found' || job.state === 'asked' || job.state === 'closing';
// The pane in its place is in the document.
const placed = job => job.state === 'closing' || job.state === 'left';
const busy = machine =>
  [...JOBS.values()].some(job => job.machine === machine && underWay(job));

// It is tried again for the panes of a machine that are still there, by the next
// document: a pane is asked for in the place of one that got none, and the app is asked
// once more to close one whose place is taken.
function renew(machine) {
  for (const job of JOBS.values()) {
    if (job.machine !== machine) continue;
    if (job.state === 'failed') job.state = 'found';
    if (job.state === 'left') job.closed = 0;
  }
}

// A machine's document as it was just read: every block of the mod whose props have
// `new` and no slot is a pane to replace, and has a job (at most `MOST` under way at a
// time). What a job does next it does here, by this document: no pane is named to the
// app that the document does not have as such a pane now. `asked`: when the document
// was asked for.
function taken(machine, doc, now, asked) {
  const all = []; // the mod's blocks, in the document's order: { id, props, tab }
  for (const tab of [...new Set(tabsIn(doc))].map(id => named(machine, id)))
    findPane(doc, MOD, { tab, match: (props, id) => (all.push({ id, props, tab }), false) });
  const fresh = all.filter(block => isNew(block.props));
  const there = new Set(fresh.map(block => named(machine, block.id)));
  for (const [pane, job] of JOBS)
    if (job.machine === machine && !there.has(pane)) JOBS.delete(pane);
  for (const block of fresh) {
    const pane = named(machine, block.id);
    if (!JOBS.has(pane)) {
      if ([...JOBS.values()].filter(underWay).length >= MOST) continue;
      JOBS.set(pane, { pane, machine, tab: block.tab, state: 'found' });
    }
    const job = JOBS.get(pane);
    job.tab = block.tab;
    carryOn(job, block, all, now, asked);
  }
}

// The copy whose word on where the person was a new pane of that tab starts by: the
// eldest that no pane has gone by yet, of the same props where there is one (a held
// key's are all alike).
function wantFor(tab, props) {
  const free = WANTS.filter(want => !want.used && want.from.tab === tab);
  const text = JSON.stringify(props);
  const want = free.find(w => JSON.stringify(w.given) === text) ?? free[0] ?? null;
  if (want) want.used = true;
  return want;
}

// A job goes on, by the document.
// No pane in its place yet: one is asked for, split off it, with a made-up slot and the
// id of the pane it replaces (`from`). The folder and the machine: its own props' first,
// then as the copy made for it said (`comesFrom`), then as a tab's first pane starts,
// in the space that has its tab (a pane left over in a tab of another space than the
// one in front started in the folder of the one in front); asked again, it is for the
// same folder and machine, under another slot.
// Not in the module's first second: the module before it (the mod's files were saved,
// the app started again) may have asked for that pane already, and what it asked for is
// in the document within the time this module gives its own asks (`LAND_MS`). So a pane
// is asked for only by a document that was asked for a full `LAND_MS` after the module
// was loaded, and still has none in its place. (It waited 100 ms after it first saw
// the pane: with a document that far behind, one key gave two conversations, one of
// them empty. A key pressed in that second waits it out.)
// The document has no pane in its place a second after the ask, or the app refused:
// the split failed, and the pane waits to be tried again (its copy says so).
// The pane in its place is in the document: the old one goes. The two trade places
// first (seen live: where the split lay along the row or column the old pane already
// stood in, the room of a pane that closes goes to the pane BEFORE it, and the new pane,
// made after it, was left with half: a pane beside a terminal a quarter of the tab
// wide). After the trade the old pane is the later one, and its room goes to the new
// pane. A swap moves panes, not the keyboard. Only where the document has the old one
// before the new one: after a trade it is the other way round.
// A second after it was asked to be closed it is still in the document: the app did not
// close it, and is asked again when it is tried again (its copy says what it is).
// The pane in its place is in the document no more (he closed it): a pane to replace,
// as any.
function carryOn(job, block, all, now, asked) {
  const { pane, machine } = job;
  const at = all.indexOf(block);
  const place = all.findIndex(b => b.props.slot && b.props.from === block.id);
  if (place >= 0) {
    if (placed(job) && job.closed) {
      if (now - job.closed >= CLOSE_MS) job.state = 'left';
      return;
    }
    if (at < place) ask('pane.swap', { pane, target: named(machine, all[place].id) });
    if (job.state !== 'left') job.state = 'closing';
    job.closed = now;
    ask('pane.close', { pane });
    return;
  }
  if (placed(job)) job.state = 'found';
  if (job.state === 'asked' && (job.refused || now - job.asked >= LAND_MS))
    Object.assign(job, { state: 'failed', failed: job.refused ? 'refused' : 'unmade' });
  if (job.state !== 'found') return;
  if (asked - loaded < LAND_MS) return;
  if (!job.props) {
    const { new: _new, ...rest } = block.props;
    const want = wantFor(job.tab, block.props);
    const space = spaces().find(s => s.tabs?.some(t => t.id === job.tab)) ?? null;
    const cwd = rest.cwd ?? want?.from.cwd ?? startFolder(space, job.tab, panes());
    const where = rest.machine ?? (want ? want.from.machine : (space?.machine ?? null));
    job.props = { ...rest, cwd, machine: where, from: block.id };
  }
  Object.assign(job, { state: 'asked', asked: now, refused: false });
  const refused = () => (job.refused = true);
  const props = { ...job.props, slot: madeUp() };
  if (!ask('pane.split', { pane, direction: 'right', mod: MOD, props }, refused))
    Object.assign(job, { state: 'failed', failed: 'refused' });
}

// For tests: an app that starts anew holds nothing of these, and its module is loaded
// now.
export function bornAnew() {
  WANTS.length = 0;
  JOBS.clear();
  READS.clear();
  loaded = Date.now();
}

// The copy of the mod that stands for a native pane, where that is certain, or null. A
// copy is not told its pane: it knows its name by its machine's document, or once the
// mouse was pressed in it (keyboard.js `known`, `pressed`). Else it is the one copy
// with the keyboard in a place of its own (its box, a card: `held`), that is in the
// pane's tab or has not learned its tab yet; else the copy of the tab's only native
// pane.
function copyOf(pane, all) {
  const copies = openViews().filter(v => v.ready);
  const named = copies.filter(v => v.keyboard.paneId === pane.pane);
  if (named.length === 1) return named[0];
  const holding = copies.filter(
    v => (!v.p.tab || v.p.tab === pane.tab) && v.keyboard.held()
  );
  if (holding.length === 1) return holding[0];
  const here = copies.filter(v => v.p.tab === pane.tab);
  const alone =
    all.filter(x => x.mod === MOD && x.tab === pane.tab).length === 1;
  return alone && here.length === 1 ? here[0] : null;
}

// Where the person was when a pane made with `new` was born, as of the moment its copy
// is made (the pane he was in still has the keyboard then): { tab, cwd, machine }.
// `tab`: that pane's tab, where the new pane is too; null where the app names nobody
// he was in (no key's split is born so).
// `cwd`, `machine`: where the new conversation starts. Its own props come first, as for
// any pane. From a native pane: that conversation's folder, on that conversation's
// machine (a folder is one machine's). From a terminal, or where the conversation
// cannot be told for certain: as a tab's first pane starts (main.js `identity`), in
// the folder of the tab's focused terminal on the space's machine.
function comesFrom(given) {
  const at = focused();
  const all = panes();
  const space = spaces().find(s => s.active) ?? null;
  const pane =
    (at?.pane
      ? all.find(x => x.pane === at.pane)
      : all.find(x => x.focused && (!at?.tab || x.tab === at.tab))) ?? null;
  const tab = pane?.tab ?? at?.tab ?? null;
  const machine = given.machine ?? space?.machine ?? null;
  if (given.cwd) return { tab, cwd: given.cwd, machine };
  const beside = pane?.mod === MOD ? copyOf(pane, all) : null;
  const theirs = beside?.session?.machine ?? null;
  if (beside?.cwd && (given.machine === undefined || machine === theirs))
    return { tab, cwd: beside.cwd, machine: theirs };
  const shown = tab ?? space?.tabs.find(t => t.active)?.id ?? 'none';
  return { tab, cwd: startFolder(space, shown, all), machine };
}

// The copy made with `new`: it says where the person was, has the document read at its
// clock, and waits for its pane to go. Which pane that is it never knows: its clock
// stops when its pane is closed.
export class Newcomer {
  constructor(view, given, cx) {
    this.v = view;
    this.given = given;
    this.at = Date.now(); // when the copy was made
    this.from = comesFrom(given); // the tab, the folder and the machine of the pane the person was in
    this.machine = machineOf(this.from.tab); // whose document has its pane
    this.used = false; // a pane was asked for by what it says (`wantFor`)
    this.tab = null; // the tab it was last drawn in (`draw`)
    this.tries = 0; // how many of the later tries it has made (`AGAIN_AT`)
    this.over = false; // …all of them, and nothing is under way: its clock has stopped
    this.line = null; // what it says of itself, as of its last look or frame (`says`)
    // (A copy that went with its pane is never heard of again: the old ones go here.)
    while (WANTS.length && this.at - WANTS[0].at > 60000) WANTS.shift();
    WANTS.push(this);
    // (What an earlier copy left to be tried again is, by the document read now.)
    renew(this.machine);
    read(this.machine, this.at);
    this.clock = cx.timer.every(LOOK_MS, cx => this.look(cx));
  }

  // The document is read every 60 ms in the copy's first two seconds (its pane may not
  // be in it yet), and for as long as something is under way and it can be read. After
  // that the pane is still there: it is tried again at `AGAIN_AT`, and after the last of
  // those the clock stops. No pane left over reads for ever: what is tried from then on
  // is by another copy's start.
  look(cx) {
    const now = Date.now();
    const age = now - this.at;
    if (age < WAIT_MS || (busy(this.machine) && !reads(this.machine).unread))
      read(this.machine, now);
    else if (this.tries === AGAIN_AT.length) {
      this.over = true;
      this.clock.cancel();
    } else if (age >= AGAIN_AT[this.tries]) {
      this.tries += 1;
      renew(this.machine);
      read(this.machine, now);
    }
    const line = this.says(now);
    if (line === this.line) return;
    this.line = line;
    cx.notify();
  }

  // What the pane says of itself. Nothing in its first two seconds: a pane that is
  // replaced goes within some hundred ms. From then on, by what the module has of its
  // machine's panes (no copy knows which of them is its own).
  // That it can be closed, in a tab where the place of every pane made with `new` is
  // taken and the app left one open: any copy drawn there is such a pane's.
  // Else that the new conversation could not be opened yet and is tried again, or, once
  // its clock has stopped, what he can do; with what stood in the way where that is
  // known: the document unread, or a pane of its machine that the app made no pane for.
  says(now) {
    if (now - this.at < WAIT_MS) return null;
    const jobs = [...JOBS.values()].filter(job => job.machine === this.machine);
    const here = jobs.filter(job => job.tab === this.tab);
    if (here.some(job => job.state === 'left') && here.every(placed)) return LEFT;
    const why = reads(this.machine).unread
      ? 'unread'
      : (jobs.find(job => job.failed && !placed(job))?.failed ?? null);
    return this.over ? spare(why) : waits(why);
  }

  // A plain empty pane while it waits: some milliseconds, and the pane in its place
  // draws itself in the same room. Its line in the middle of it from then on. (A frame
  // is where a copy learns its tab: main.js `tabNow`.)
  draw(t) {
    const tab = this.v.tabNow();
    if (tab !== 'none') this.tab = tab;
    this.line = this.says(Date.now());
    const pane = v_flex().id('mc-new').size_full().bg(t.background);
    if (!this.line) return pane;
    const said = text => div().text_size(SIZE.small).text_color(t.muted).child(text);
    return pane.items_center().justify_center().children(this.line.split('\n').map(said));
  }
}

// A command of the app. False where the app refused it at once; `refused()` where it
// says so later. (herdr.d.ts has `run` answer null; seen live, it can be awaited.)
function ask(name, args, refused = null) {
  try {
    run(name, args)?.catch?.(() => refused?.());
    return true;
  } catch {
    return false;
  }
}
