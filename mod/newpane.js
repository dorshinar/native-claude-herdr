// A pane that a split key made beside the pane the person was in: a conversation of its
// own. The key gives the app `pane.split { direction, mod: "my-claude", props: { new: true } }`.
//
// A pane opened without a slot is known by its tab (main.js `identity`): a second one in
// the same tab shows the first one's conversation, and no pane can change its own props.
// So a copy opened with `new` begins no conversation and starts no daemon. Such a pane is
// replaced by a pane with what a new pane goes by spelled out in its props (a slot; the
// folder and the machine of the pane the person was in): that pane is split off it, and
// it is closed. The new one takes its whole place and has the keyboard, and it is a pane
// with a slot of its own from then on, at every later start of the app too.
//
// A copy's props do not name its pane, and the app's list of panes says nothing of a
// pane's props (seen live, 0.1.16; a pane is not even in that list while its `init`
// runs). The machine's layout document does: every pane's block with its id and the
// props it was made with (seen live: a pane split with `new` was in it 14 ms after the
// split's command returned). So nothing is told apart, by time or by order: a pane made
// with `new` has no state of its own, any copy may replace any such pane, and the panes
// to replace are the document's blocks of this mod whose props have `new` and no slot
// (`taken`). What is closed is named by the document as such a pane, at every command.
// The pane in its place carries the id of the one it replaces (`from`): where the mod's
// files are saved or the app starts in the middle, the document says what is done.
//
// What the document does not say: that a pane made with `new` is to stay as it is (its
// split failed and it went on by its tab; the app did not close it). The module that
// left it so knows, and the module after it would replace it, with the conversation it
// has begun. A pane's id is the same after the mod's files were saved and after the
// app's start (seen live, 0.1.16 to 0.1.17): each such pane is kept by its id where
// every module reads it (kept.js `stays`), and is no pane to replace from then on.
import { v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { focused, panes, run, spaces } from 'herdr';

import { core } from './agent.js';
import { DOC } from './agentlists.js';
import { startFolder } from './input.js';
import { keepStays, stays } from './kept.js';
import { openViews } from './keyboard.js';
import { findPane, machineOf, named } from './standin.js';
import { MOD, newUuid } from './transport.js';
import { SIZE } from './ui.js';

const LOOK_MS = 20; // the clock of a copy made with `new`
const READ_MS = 60; // how often the document is read while something waits for it
const HEARD_MS = 500; // how long a read is waited for before the document is asked for again
const AFTER_MS = 1000; // how often it is read for the panes that went on by their tab
const AFTER_FOR_MS = 60000; // …and for how long
export const WAIT_MS = 2000; // how long a copy waits for its pane to go, or for a document
const LAND_MS = 1000; // how long for the pane asked for to be in the document
const LAG_MS = 100; // how far behind a split the document may be (seen live: 14 ms)
const SETTLED_MS = 1000; // how long after it was loaded the module takes a pane without one in its place for one whose split may be on its way
const CLOSE_MS = 1000; // how long after a pane was asked to be closed that is taken for failed
const CLOSES = 3; // how often it is asked
const MOST = 20; // how many panes are replaced at a time: the rest wait
const SEEN_MS = 400; // how long after a frame a pane that has not begun is taken to be on screen
// Under a pane whose place is taken and which the app did not close.
const LEFT =
  'The new conversation is in the pane beside this one. This pane can be closed.';
// Under a pane that got no conversation of its own, in a tab whose conversation another
// pane already shows.
const SPARE =
  'This pane has no conversation of its own. Close it, or press the key again.';

// A name for a conversation nobody named: what a tab's first pane goes by, and a pane a
// split key made.
export const madeUp = () => `p${newUuid().replace(/-/g, '').slice(0, 12)}`;

// What the copies share (a module is one for all of them):
// WANTS: the copies made with `new`, in the order they were made: each says where the
//   person was (`comesFrom`), which is where a new conversation starts.
// JOBS: pane (as the app names it) → what is being done about that pane of the
//   document: { pane, machine, tab, seen, asked, props, refused, closes, closed, stays,
//   said, over, back }. `over`: 'failed' (the split made no pane), 'stays' (the app does
//   not close it), 'kept' (it may be a pane that went on by its tab, or it is kept as
//   one that stays). `back`: it was kept so before this module had a job for it. A job
//   whose pane the document has no more is gone.
// READS: machine → how its document is read: { asked, n, pending, heard: the latest
//   read that answered, from: when that one was asked, answered: when, fresh: how many
//   panes made with `new` it had, kept: the copies that went on by their tab while it
//   could not be read }.
// MADE: view → the copy made with `new` for it, whatever became of it.
const WANTS = [];
const JOBS = new Map();
const READS = new Map();
let MADE = new WeakMap();
let loaded = Date.now();

const reads = machine => {
  if (!READS.has(machine))
    READS.set(machine, {
      asked: 0,
      n: 0,
      pending: false,
      heard: 0,
      from: 0,
      answered: 0,
      fresh: 0,
      kept: [],
    });
  return READS.get(machine);
};

// A pane to replace, by the props it was made with. (One made with a fixture as well
// shows that at once: main.js `init`.)
const isNew = props => Boolean(props.new && !props.slot && !props.fixture);
const tabsIn = doc =>
  (Array.isArray(doc?.spaces) ? doc.spaces : [])
    .flatMap(space => (Array.isArray(space?.tabs) ? space.tabs : []))
    .map(tab => tab.id);
const alike = (a, b) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every(key => a[key] === b[key]);

// A machine's document is asked for: the next read `every` ms after the last was asked,
// or half a second after it where that one has not answered. (herdr-core answers
// through a process: tens of ms.) An answer older than one already heard says nothing.
function read(machine, now, every = READ_MS) {
  const r = reads(machine);
  if (r.asked && now - r.asked < (r.pending ? Math.max(HEARD_MS, every) : every)) return;
  r.asked = now;
  r.pending = true;
  const mine = (r.n += 1);
  core(promise => promise, 'doc.get', { name: DOC, on: machine }).then(
    doc => {
      if (r.n === mine) r.pending = false;
      if (mine < r.heard) return;
      r.heard = mine;
      r.from = now;
      r.answered = Date.now();
      taken(machine, doc?.value, r.answered);
    },
    () => {
      if (r.n === mine) r.pending = false;
    }
  );
}

// Something on that machine is under way: a pane is being replaced.
const busy = machine =>
  [...JOBS.values()].some(job => job.machine === machine && !job.over && !job.stays);

// A machine's document as it was just read: every block of the mod whose props have
// `new` and no slot is a pane to replace, and has a job (at most `MOST` at a time).
// What a job does next it does here, by this document: no pane is named to the app
// that the document does not have as such a pane now.
// `kept`: a copy made with `new` went on by its tab while the document could not be
// read, and its pane is still open. Which pane that is nobody knows: every such pane
// the document has now stays as it is, and what was under way for one stops. (Such a
// copy has the document read until it is, so that a later key's pane is not among them.)
// A pane the records have as one that stays (kept.js `stays`) has a job that is over
// from the start: 'tab', it goes by its tab. 'left', its place is taken and the app did
// not close it: the app is asked again, while the document has the pane in its place
// (without one the pane is as any made with `new`).
// A tab's record waits for panes (`unknown`): so many copies went on by that tab whose
// panes no document had as panes made with `new` (`byItsTab`). The panes of that tab
// which this document has so and which were none that stay until now are those, as far
// as anybody can know: each stays, and the record waits for so many fewer. (Documents
// follow the layout in its order: a pane of a later key is not in one before theirs.)
// A pane that was left is told from one that goes by its tab by the document alone: no
// copy knows which of the two its pane is. So the line of a pane that was left is said,
// and the app asked again to close it, only in a tab where every pane that stays is
// such a pane (any copy made with `new` that is drawn there is one's). In a tab that
// has one that goes by the tab as well, or waits for one, all of them go by the tab:
// one shows the tab's conversation, the others say that they have none, and none is
// closed (asked again, a pane that was left could be one whose copy has begun).
// And what stays is told, by this document: the jobs that are over, of the tabs it
// has (a document that lacks a tab says nothing of that tab's panes); a pane it has no
// more is none to keep.
function taken(machine, doc, now) {
  const r = reads(machine);
  const tabs = [...new Set(tabsIn(doc))].map(id => named(machine, id));
  const all = []; // the mod's blocks, in the document's order: { id, props, tab }
  for (const tab of tabs)
    findPane(doc, MOD, { tab, match: (props, id) => (all.push({ id, props, tab }), false) });
  const fresh = all.filter(block => isNew(block.props));
  const there = new Set(fresh.map(block => named(machine, block.id)));
  for (const [pane, job] of JOBS)
    if (job.machine === machine && !there.has(pane)) JOBS.delete(pane);
  const open = openViews();
  const kept = r.kept.some(copy => open.includes(copy.v));
  r.kept = [];
  const told = stays();
  const said = new Map(); // pane → 'tab' | 'left', as the records have it
  for (const { stay } of Object.values(told))
    for (const [pane, how] of Object.entries(stay)) said.set(pane, how);
  const found = new Map(); // tab → how many of the panes its record waits for are here
  for (const block of fresh) {
    const pane = named(machine, block.id);
    const placed = all.some(b => b.props.slot && b.props.from === block.id);
    let how = said.get(pane) ?? null;
    if (how === 'left' && !placed) how = null;
    let job = JOBS.get(pane);
    const stayed = Boolean(job && (job.over || job.stays));
    if (!stayed && !how && told[block.tab]?.unknown > 0) {
      how = 'tab';
      found.set(block.tab, (found.get(block.tab) ?? 0) + 1);
    }
    if (!job) {
      job = { pane, machine, tab: block.tab, seen: now, closes: 0, over: null };
      if (how === 'tab') Object.assign(job, { over: 'kept', back: true });
      else if (how === 'left') Object.assign(job, { stays: true, back: true });
      else if (kept) job.over = 'kept';
      else if ([...JOBS.values()].filter(other => !other.over).length >= MOST) continue;
      JOBS.set(pane, job);
    }
    job.tab = block.tab;
    if ((kept || how === 'tab') && !job.over) job.over = 'kept';
    if (!job.over) carryOn(job, block, all, now);
  }
  r.fresh = fresh.length;
  const next = {};
  for (const tab of tabs) {
    const waited = told[tab]?.unknown ?? 0;
    const unknown = Math.max(0, waited - (found.get(tab) ?? 0));
    const here = [...JOBS.values()].filter(
      job => job.machine === machine && job.tab === tab && (job.over || job.stays)
    );
    if (unknown || here.some(job => !job.stays))
      for (const job of here) if (job.stays) Object.assign(job, { stays: false, over: 'kept' });
    const stay = {};
    for (const job of here) stay[job.pane] = job.stays ? 'left' : 'tab';
    if (unknown !== waited || !alike(stay, told[tab]?.stay ?? {})) next[tab] = { stay, unknown };
    if (waited && !unknown)
      for (const copy of open.map(v => MADE.get(v))) if (copy?.tab === tab) copy.asks = 0;
  }
  if (Object.keys(next).length) keepStays(next);
}

// What is kept of a pane (as the app names it) made with `new` that stays as it is:
// 'left' (its place is taken: it holds no conversation), 'tab' (it goes by its tab: it
// holds the tab's conversation, or says that it has none), or null: any other pane,
// and one made with `new` that is still to be replaced.
export function staysAs(pane) {
  for (const { stay } of Object.values(stays()))
    if (Object.hasOwn(stay, pane)) return stay[pane];
  return null;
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
// then as the copy made for it said (`comesFrom`), then as a tab's first pane starts.
// (Right after the module was loaded a split of the module before it may be on its
// way, and not in the document yet: such a pane waits for one more document.)
// The document has no pane in its place a second after the ask, or the app refused:
// the split failed, and the pane stays (its copy goes on by its tab).
// The pane in its place is in the document: the old one goes. The two trade places
// first (seen live: where the split lay along the row or column the old pane already
// stood in, the room of a pane that closes goes to the pane BEFORE it, and the new pane,
// made after it, was left with half: a pane beside a terminal a quarter of the tab
// wide). After the trade the old pane is the later one, and its room goes to the new
// pane. A swap moves panes, not the keyboard. Only where the document has the old one
// before the new one: after a trade it is the other way round.
// A second after it was asked to be closed it is still in the document: the app did not
// close it, and is asked a few more times (`stays`: its copy says what it is).
function carryOn(job, block, all, now) {
  const { pane, machine } = job;
  const at = all.indexOf(block);
  const place = all.findIndex(b => b.props.slot && b.props.from === block.id);
  if (place >= 0) {
    if (job.closes && now - job.closed < CLOSE_MS) return;
    if (job.closes) job.stays = true;
    if (job.closes >= CLOSES) return void (job.over = 'stays');
    if (!job.closes && at < place)
      ask('pane.swap', { pane, target: named(machine, all[place].id) });
    job.closes += 1;
    job.closed = now;
    ask('pane.close', { pane });
    return;
  }
  if (job.asked) {
    if (job.refused || now - job.asked >= LAND_MS) job.over = 'failed';
    return;
  }
  if (job.seen - loaded < SETTLED_MS && now - job.seen < LAG_MS) return;
  const { new: _new, ...rest } = block.props;
  const want = wantFor(job.tab, block.props);
  const space = spaces().find(s => s.active) ?? null;
  const cwd = rest.cwd ?? want?.from.cwd ?? startFolder(space, job.tab, panes());
  const where = rest.machine ?? (want ? want.from.machine : (space?.machine ?? null));
  job.props = { ...rest, slot: madeUp(), cwd, machine: where, from: block.id };
  job.asked = now;
  const refused = () => (job.refused = true);
  if (!ask('pane.split', { pane, direction: 'right', mod: MOD, props: job.props }, refused))
    job.over = 'failed';
}

// For tests: an app that starts anew holds nothing of these, and its module is loaded
// now.
export function bornAnew() {
  WANTS.length = 0;
  JOBS.clear();
  READS.clear();
  MADE = new WeakMap();
  loaded = Date.now();
}

// A copy need not wait to learn that its pane stays as it is where that is certain.
// A copy does not know its pane. But a document asked for after the copy was made has
// as many panes made with `new` as there are open copies made so (each pane has its
// copy: the copy's own pane is among them, and none is on its way into the document),
// the app lists every one of them (none is a pane that was just closed), and the
// records had every one as a pane that stays before this module looked at it.
function certain(copy) {
  const r = reads(copy.machine);
  if (!r.fresh || r.from < copy.at) return false;
  const jobs = [...JOBS.values()].filter(job => job.machine === copy.machine);
  const listed = new Set(panes().map(x => x.pane));
  return (
    jobs.length === r.fresh &&
    jobs.every(job => job.back && (job.over || job.stays) && listed.has(job.pane)) &&
    openViews().filter(v => MADE.has(v)).length === r.fresh
  );
}

// The copy of the mod that stands for a native pane, where that is certain, or null. A
// copy is not told its pane: it knows its name once the mouse was pressed in it
// (keyboard.js `pressed`). Else it is the one copy with the keyboard in a place of its
// own (its box, a card: `held`), that is in the pane's tab or has not learned its tab
// yet; else the copy of the tab's only native pane.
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
export function comesFrom(given) {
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
    this.spare = false; // it gets no conversation of its own (`giveUp`)
    this.due = null; // …and looks at its tab a moment after its next frame (`draw`)
    this.left = null; // the line it says of itself, where it stays as it is: `LEFT`, `SPARE`
    this.tab = null; // the tab it was drawn in when it came to stay as it is (`byItsTab`)
    this.asks = 0; // when it said that no document had its pane, while none has said which it is
    // (A copy that went with its pane is never heard of again: the old ones go here.)
    while (WANTS.length && this.at - WANTS[0].at > 60000) WANTS.shift();
    WANTS.push(this);
    MADE.set(view, this);
    read(this.machine, this.at);
    this.clock = cx.timer.every(LOOK_MS, cx => this.look(cx));
  }

  // Its clock still runs two seconds after it was made, and nothing is under way: its
  // pane is not being replaced. The document could not be read in all that time, or
  // does not have it as a pane made with `new`, or the pane asked for in its place
  // never came, or the app did not close it: no conversation of its own (`giveUp`).
  // Not two seconds where its pane is certainly one that was left so before (`certain`).
  look(cx) {
    const now = Date.now();
    const r = reads(this.machine);
    if (this.left === LEFT) {
      if ([...JOBS.values()].some(job => job.machine === this.machine && !job.over))
        read(this.machine, now);
      else this.clock.cancel();
      return;
    }
    if (this.spare) {
      // (It went on by its tab unread, or no document had its pane: see `taken`.)
      if (
        (r.kept.includes(this) && now - this.at < AFTER_FOR_MS) ||
        (this.asks && now - this.asks < AFTER_FOR_MS)
      )
        read(this.machine, now, AFTER_MS);
      else this.clock.cancel();
      return;
    }
    const unread = now - Math.max(r.answered, this.at) >= WAIT_MS;
    if (!certain(this) && (now - this.at < WAIT_MS || (busy(this.machine) && !unread)))
      return void read(this.machine, now);
    if (unread) r.kept.push(this);
    this.giveUp(cx);
  }

  // No conversation of its own: what is left to it is to go on as a pane opened without
  // props, known by its tab. Which tab that is it can only tell while it is on screen
  // (main.js `tabNow`): it looks a moment after its next frame (`draw`).
  giveUp(cx) {
    const at = WANTS.indexOf(this);
    if (at >= 0) WANTS.splice(at, 1);
    this.spare = true;
    cx.notify();
  }

  // The app did not close a pane of this tab whose place is taken: the conversation is
  // in the pane beside it, so this copy begins none (by its tab it would show another
  // pane's conversation a second time, or make one up that nobody asked for): it says
  // what it is, and has a clock again for what is still asked. Said here, where the
  // copy's tab is the one it is drawn in: where it was made says nothing of that for a
  // copy made anew (the mod's files saved, the app's start).
  // Where another pane of the tab is known by the tab, this one would show that pane's
  // conversation a second time, and what is typed in either would be kept as the
  // other's draft: it begins nothing and says so. One that is on screen and has not
  // begun yet will be: another frame, and another look. Else it is the tab's pane
  // from its next frame on (main.js `lookSoon`). (A pane that has begun and not
  // started yet has its tab from its last frame: main.js `seenTab`.)
  // The module may not have its pane as one that stays: more copies have come to stay
  // in this tab than the documents read had such panes in it (none could be read; one
  // was behind the layout by more than the wait, or came without the tab; the pane is
  // on another machine than the one whose document this copy had read). A later
  // document says which pane it is, to this module or the one after it (`taken`): that
  // one more is waited for is told once, here, in the tab's record, and the document
  // of the tab's machine is read until it has it.
  byItsTab(tab, cx) {
    if (this.v.tabNow() !== tab) return void cx.notify();
    const now = Date.now();
    const unread = reads(this.machine).kept.includes(this);
    const left = [...JOBS.values()].find(job => job.stays && !job.said && job.tab === tab);
    const again = () => {
      this.clock.cancel();
      this.clock = cx.timer.every(LOOK_MS, cx => this.look(cx));
    };
    if (!unread && left) {
      left.said = true;
      this.left = LEFT;
      this.tab = tab;
      again();
      return void cx.notify();
    }
    const kin = openViews().filter(
      v => v !== this.v && !v.ownSlot && !v.p.fixture && !v.fresh
    );
    const theirs = v => (v.ready ? v.p.tab : v.seenTab);
    if (kin.some(v => v.began && theirs(v) === tab)) this.left = SPARE;
    else if (!kin.some(v => !v.began && now - v.lastRender < SEEN_MS))
      this.v.fresh = null;
    else return void cx.notify();
    this.tab = tab;
    const here = openViews().filter(v => MADE.get(v)?.tab === tab).length;
    const known = [...JOBS.values()].filter(
      job => job.tab === tab && (job.over || job.stays)
    ).length;
    // (Not while the app names no tab: main.js `lookNow` waits for one.)
    if (here > known && tab !== 'none') {
      const told = stays()[tab];
      if (here - known > (told?.unknown ?? 0))
        keepStays({ [tab]: { stay: told?.stay ?? {}, unknown: here - known } });
      this.machine = machineOf(tab);
      this.asks = now;
      again();
    }
    cx.notify();
  }

  // A plain empty pane while it waits: some milliseconds, and the pane in its place
  // draws itself in the same room.
  draw(t, cx) {
    if (this.spare && !this.left && !this.due) {
      const tab = this.v.tabNow();
      this.due = cx.timer.after(LOOK_MS, cx => {
        this.due = null;
        this.byItsTab(tab, cx);
      });
    }
    const pane = v_flex().id('mc-new').size_full().bg(t.background);
    if (!this.left) return pane;
    return pane
      .items_center()
      .justify_center()
      .child(div().text_size(SIZE.small).text_color(t.muted).child(this.left));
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
