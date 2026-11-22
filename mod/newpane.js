// A pane that a split key made beside the pane the person was in: a conversation of its
// own. The key gives the app `pane.split { direction, mod: "my-claude", props: { new: true } }`.
//
// A pane opened without a slot is known by its tab (main.js `identity`): a second one in
// the same tab shows the first one's conversation, and no pane can change its own props.
// So a copy opened with `new` begins no conversation and starts no daemon. It finds out
// which pane it is, makes up what a new pane goes by (a slot; the folder and the machine
// of the pane the person was in) and replaces itself by a pane with those props spelled
// out: it splits that pane off its own and closes its own. The new one takes its whole
// place and has the keyboard, and it is a pane with a slot of its own from then on, at
// every later start of the app too.
//
// What the app says of a pane's birth (seen live, 0.1.16): a copy's props do not name its
// pane. While its `init` runs the pane is not in `panes()` yet and the pane the person was
// in is still the focused one; some milliseconds later the new pane is listed, and has
// the keyboard. When the mod's files are saved, or the app starts, every copy is made
// anew and finds its pane listed already (seen at a save; at the app's start it is not
// sure). Copies share what a module holds. What a copy asked its clock for stops when
// its pane is gone.
// So a copy with `new` that was listed at its `init` (the app brought back one whose
// replacement failed) is never told its pane, and has no conversation of its own: it
// goes on as any pane without props does, by its tab, or says that it has none where
// another pane already shows the tab's (`Newcomer.byItsTab`). Nothing stays blank, and no
// conversation is made up at each start.
// What is taken for such a copy's pane is closed, so nothing is guessed (`tell`): a
// wrong guess would close another conversation's pane, and what is kept for its box.
// A held key makes several at once (seen live: a pane is listed 65 to 85 ms after its
// copy was made, a key repeats every 30 to 50 ms, and the pane asked for in a copy's
// place is made a millisecond after the ask): what tells them apart is the order the
// copies were made in, which the module knows exactly (every copy's `init` runs in it:
// `arrived`), against the order the app lists their panes in. That the app lists no pane
// before one it made earlier is taken from it, and that of panes listed together the one
// made last has the keyboard: neither was seen for two at once.
import { v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { checking, focused, panes, run, spaces } from 'herdr';

import { startFolder } from './input.js';
import { openViews } from './keyboard.js';
import { MOD, newUuid } from './transport.js';
import { SIZE } from './ui.js';

const LOOK_MS = 20; // how often such a copy looks at the app's list of panes
export const FIND_MS = 2000; // how long a pane is looked for after its copy was made
const LAND_MS = 1000; // how long for the pane asked for in its place
const CLOSE_MS = 1000; // how long after a pane was asked to be closed that is taken for failed
const CLOSES = 3; // how often it is asked
// How long after a copy that no key's split made ran its `init` a copy with `new` is
// taken for one the app made with it (the app's start, the mod's files saved, a tab
// shown for the first time), not for a key's: as long as a pane may take to appear.
export const BURST_MS = 600;
// And how long after the module was loaded: the app's start, or the mod's files saved.
// The copies of the tab that is shown are made then, one after the other (seen live: 25
// panes listed at the first `init`); a key pressed by hand within three seconds of
// that is not likely, and its pane goes on by its tab.
export const START_MS = 3000;
const TAKEOVER_MS = 100; // how long a job stands still before another copy's clock carries it on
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

// What the copies share about births:
// SEEN: the mod's panes the app has listed at a look so far. A look is taken at every
//   copy's `init` and at the clock of every copy made with `new`, so a pane seen for the
//   first time (a fresh one) was listed since the look before, and is no copy's that was
//   made after that look.
// BIRTHS: the copies whose pane is not told yet, in the order they were made:
//   { kind, tab, at }. 'new': a copy made with `new`, in the tab the person was in.
//   'flight': the pane asked for in such a copy's place. It is born when ITS copy is
//   made, not at the ask: a key's copy may be made in between. Which of those two the
//   app made first, and lists first, is not known (it had the ask before the key, and
//   made the key's copy before the other): both are `unsure`, and neither is told.
//   `stray`: a copy made with `new` that is taken for no key's (`Newcomer`). Its pane
//   may be still to come all the same: it keeps its place among the births for as long
//   as a pane takes to appear, and what it takes is nobody else's.
// JOBS: the replacements under way: { pane: the one that goes, tab, props: what the
//   pane in its place is opened with, asked, started: when that pane's copy was made,
//   target: that pane once told, blind: it is there and cannot be told, closes, stays,
//   over, tended }. They are the module's: the copy whose pane goes carries its job on
//   at its clock, and where it has not for a moment (`TAKEOVER_MS`) any other copy made
//   with `new` does. A copy is gone with its pane, and where two were taken for each
//   other each one's pane is closed by what the other began.
// OTHERS: when a copy that is neither was made whose pane may be still to come: no pane
//   was seen to appear for it since.
// ORPHANS: the panes that appeared at the last looks and are nobody's birth:
//   [{ tab, at }]. The app lists them and made no copy for them yet: the next copies
//   made in that tab are theirs.
const SEEN = new Set();
const BIRTHS = [];
const JOBS = [];
const OTHERS = [];
const ORPHANS = [];
let steps = 0; // the asks for a pane and the copies made with `new`, counted in their order
let loaded = Date.now(); // when this module was: the copies made right then are the app's, not a key's

// Which of a tab's fresh panes are which births', or null where that cannot be told.
//   queue: the kinds of the tab's births not told yet, the eldest first;
//   fresh: the mod's panes of the tab seen for the first time at this look, in the
//     app's order, [{ pane, focused }].
// → one entry for each birth this look settles (as many of the eldest as panes
//   appeared; all of them where more appeared): its pane, or null.
// The app lists a pane no sooner than the ones it made before it: the fresh ones are
// the eldest births'. One: the eldest's. Several at once, all of one kind: as the app
// lists them (a pane of a copy made with `new` that is taken for another such copy's is
// replaced all the same, and two panes asked for trade no more than their places). Of
// both kinds: the one born last has the keyboard, and the others are told where they are
// of one kind. Nothing else is told: what is taken for a `new` copy's pane is closed,
// and the app's order of two panes it lists at once was not seen.
// More panes than births: one of them is nobody's birth, and which is not said.
// (A birth that is 'unsure' is of no kind: it takes its place among the others, and
// what it takes is not gone by: `look`.)
export function tell(queue, fresh) {
  if (fresh.length > queue.length) return queue.map(() => null);
  const born = queue.slice(0, fresh.length);
  const alike = kinds => kinds.every(kind => kind === kinds[0]);
  if (alike(born)) return fresh.map(x => x.pane);
  const held = fresh.filter(x => x.focused);
  if (held.length !== 1) return born.map(() => null);
  const elder = alike(born.slice(0, -1));
  const rest = fresh.filter(x => !x.focused).map(x => (elder ? x.pane : null));
  return [...rest, held[0].pane];
}

function forget(birth) {
  const at = BIRTHS.indexOf(birth);
  if (at >= 0) BIRTHS.splice(at, 1);
}

// A birth is settled: its pane is told, or never will be. A copy made with `new` whose
// pane is told is replaced; one whose pane is not gets no conversation of its own
// (`Newcomer.look`).
function settle(birth, pane) {
  forget(birth);
  if (birth.kind === 'flight') {
    if (pane) birth.job.target = pane;
    else birth.job.blind = true;
    return;
  }
  if (!pane) return void (birth.spoiled = true);
  const { new: _new, ...rest } = birth.given;
  const { cwd, machine } = birth.from;
  const props = { ...rest, slot: madeUp(), cwd, machine };
  const tended = Date.now();
  birth.job = { pane, tab: birth.tab, props, asked: 0, started: 0, closes: 0, tended };
  JOBS.push(birth.job);
}

// The app's list of panes is taken in: each pane of the mod seen for the first time
// goes to the births of its tab (a split's pane is in the tab of the pane it was split
// off). A pane that is listed no more is not held back (the app may give its name to
// another), and a birth older than a pane is looked for is let go (its copy went with
// its clock).
function look(now) {
  const all = panes();
  const listed = new Set(all.map(x => x.pane));
  for (const pane of [...SEEN]) if (!listed.has(pane)) SEEN.delete(pane);
  for (const birth of [...BIRTHS])
    if (now - birth.at > (birth.stray ? BURST_MS : FIND_MS)) forget(birth);
  const fresh = all.filter(x => x.mod === MOD && !SEEN.has(x.pane));
  for (const x of fresh) SEEN.add(x.pane);
  for (const tab of new Set(fresh.map(x => x.tab))) {
    const here = fresh
      .filter(x => x.tab === tab)
      .map(x => ({ pane: x.pane, focused: Boolean(x.focused) }));
    const queue = BIRTHS.filter(birth => birth.tab === tab);
    // (More panes than births: the panes of copies that are neither, the eldest
    // first; past those, panes no copy was made for yet.)
    const more = Math.max(0, here.length - queue.length);
    for (const _ of here.slice(0, more).slice(OTHERS.splice(0, more).length))
      ORPHANS.push({ tab, at: now });
    tell(
      queue.map(birth => (birth.unsure || birth.stray ? 'unsure' : birth.kind)),
      here
    ).forEach((pane, at) =>
      settle(queue[at], queue[at].unsure || queue[at].stray ? null : pane)
    );
  }
  while (OTHERS.length && now - OTHERS[0] >= BURST_MS) OTHERS.shift();
  while (ORPHANS.length && now - ORPHANS[0].at >= BURST_MS) ORPHANS.shift();
}

// A copy is made in a tab where the app lists a pane no copy was made for: it is that
// pane's (the app made it for a pane it lists: its start, a tab shown for the first
// time), and no birth. So is one made in the moment such a pane is first seen in
// another tab: the tab the app names then may be the one shown before.
function adopts(tab, now) {
  const here = ORPHANS.findIndex(orphan => orphan.tab === tab);
  const at = here >= 0 ? here : ORPHANS.findIndex(orphan => orphan.at === now);
  if (at >= 0) ORPHANS.splice(at, 1);
  return at >= 0;
}

// Every copy of the mod says so when it is made (main.js `init`), with its props: the
// order of the births is the order of these calls.
// The pane a job asked for says by its slot that it is there: it is born now, behind
// every copy made since the ask. A copy that is neither such a pane nor made with `new`
// is one the app made for a pane it lists (its start, the mod's files saved, a tab
// shown for the first time), or a pane somebody opened by hand; its props do not say
// which, nor where. Where the tab that is shown lists a pane without a copy, it is taken
// for that pane's. Else its pane may be still to come: the copies made with `new` that
// are not told yet are no key's births then, or cannot be told from that pane when it
// appears: they get no conversation of their own, nor does one made within `BURST_MS`
// after (`Newcomer`).
export function arrived(given) {
  if (checking()) return;
  const now = Date.now();
  look(now);
  if (given.new && !given.slot && !given.fixture) return;
  const job = given.slot
    ? JOBS.find(j => j.props.slot === given.slot && !j.started && !j.over)
    : null;
  if (job) {
    job.started = now;
    const between = BIRTHS.filter(
      b => b.kind === 'new' && b.tab === job.tab && b.step > job.step
    );
    for (const birth of between) birth.unsure = true;
    const unsure = between.length > 0;
    BIRTHS.push({ kind: 'flight', tab: job.tab, at: now, job, unsure });
    return;
  }
  if (adopts(spaces().find(s => s.active)?.tabs.find(t => t.active)?.id, now)) return;
  for (const birth of BIRTHS.filter(b => b.kind === 'new')) settle(birth, null);
  OTHERS.push(now);
}

// A job goes on. The pane in its place is asked for, split off the one that goes. Only
// when that pane's copy was made and the app lists it does the old one go: a split that
// failed with no word would leave the person with no pane at all.
// The two trade places first (seen live: where the split lay along the row or column
// the old pane already stood in, the room of a pane that closes goes to the pane BEFORE
// it, and the new pane, made after it, was left with half: a pane beside a terminal a
// quarter of the tab wide). After the trade the old pane is the later one, and its room
// goes to the new pane. A swap moves panes, not the keyboard. Once: a second trade
// would put the old pane back. (A new pane that is there and cannot be told from
// another keeps the room it has.)
// The pane asked for is not told a second after the ask. Its copy was made: it is
// there, and the app will list it; the old pane goes (by its tab it would be one pane
// more than keys were pressed, with the tab's conversation). No copy was made: the
// split failed.
// The pane that was asked to be closed is listed no more: done. A second later it still
// is: the app did not close it, and is asked a few more times (`stays`: the pane says
// what it is).
function carryOn(job, now) {
  if (job.over) return;
  if (!job.asked) {
    job.asked = now;
    job.step = steps += 1;
    const { pane, props } = job;
    const refused = () => (job.refused = true);
    if (!ask('pane.split', { pane, direction: 'right', mod: MOD, props }, refused))
      job.over = 'failed';
    return;
  }
  if (!job.closes) {
    if (job.refused) job.over = 'failed';
    else if (job.target || job.blind) leave(job, now);
    else if (now - job.asked >= LAND_MS) {
      if (job.started) leave(job, now);
      else job.over = 'failed';
    }
    return;
  }
  if (!panes().some(x => x.pane === job.pane)) job.over = 'gone';
  else if (now - job.asked < CLOSE_MS) return;
  else if (job.closes >= CLOSES) job.over = 'stays';
  else {
    job.stays = true;
    leave(job, now);
  }
}

function leave(job, now) {
  job.closes += 1;
  job.asked = now;
  if (job.target && job.closes === 1)
    ask('pane.swap', { pane: job.pane, target: job.target });
  ask('pane.close', { pane: job.pane });
}

// What the clock of a copy made with `new` does, `mine` being that copy's birth.
function work(now, mine) {
  look(now);
  for (const job of [...JOBS]) {
    if (job !== mine.job && now - job.tended < TAKEOVER_MS) continue;
    job.tended = now;
    carryOn(job, now);
    if (job.over) JOBS.splice(JOBS.indexOf(job), 1);
  }
}

// For tests: an app that starts anew holds nothing of these. (`at`: when its module was
// loaded; long ago where the test does not say.)
export function bornAnew(at = -Infinity) {
  SEEN.clear();
  BIRTHS.length = 0;
  JOBS.length = 0;
  OTHERS.length = 0;
  ORPHANS.length = 0;
  loaded = at;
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

// The copy made with `new`: it looks and carries the jobs on at its clock, and waits for
// what becomes of its own pane. (`arrived` looked at the app's list just before it is
// made.)
export class Newcomer {
  constructor(view, given, cx) {
    this.v = view;
    this.at = Date.now(); // when the copy was made
    this.from = comesFrom(given); // the tab, the folder and the machine of the pane the person was in
    // No key's birth: the app named no pane he was in, or it made this copy itself: for
    // a pane it lists (`adopts`), at its start, or with others that are no births
    // (`arrived`).
    const mine = adopts(this.from.tab, this.at);
    const stray =
      mine ||
      !this.from.tab ||
      this.at - loaded < START_MS ||
      OTHERS.some(at => this.at - at < BURST_MS);
    const step = (steps += 1);
    this.birth = { kind: 'new', tab: this.from.tab, at: this.at, step, given, from: this.from, stray, spoiled: stray };
    if (!mine && this.from.tab) BIRTHS.push(this.birth);
    this.pane = null; // the pane taken for its own, once it is told
    this.spare = false; // it gets no conversation of its own (`giveUp`)
    this.due = null; // …and looks at its tab a moment after its next frame (`draw`)
    this.left = null; // the line it says of itself, where it stays as it is: `LEFT`, `SPARE`
    this.clock = cx.timer.every(LOOK_MS, cx => this.look(cx));
  }

  // Its pane is not told within two seconds (it was listed at its `init`: the app
  // brought it back), or cannot be, or the pane asked for in its place never came: no
  // conversation of its own (`giveUp`).
  // Its clock still runs when the app lists the pane taken for its own no more: the one
  // that was closed was not this copy's after all, and the same holds for this one (a
  // pane that is gone is not drawn, and begins nothing: `draw`). Where that pane is
  // still listed a second after it was asked to be closed, the app did not close it. The
  // conversation is in the pane beside it, so this copy begins none (by its tab it
  // would show another pane's conversation a second time, or make one up that nobody
  // asked for): it says what it is. (The app's next start brings such a pane back
  // listed: it goes by its tab then.)
  look(cx) {
    const now = Date.now();
    const { birth } = this;
    work(now, birth);
    const { job } = birth;
    if (!job) {
      if (birth.spoiled || now - this.at >= FIND_MS) this.giveUp(cx);
      return;
    }
    this.pane = job.pane;
    if (job.over === 'failed' || job.over === 'gone') return void this.giveUp(cx);
    if (job.stays && !this.left) {
      this.left = LEFT;
      cx.notify();
    }
    if (job.over === 'stays') this.clock.cancel();
  }

  // No conversation of its own: what is left to it is to go on as a pane opened without
  // props, known by its tab. Which tab that is it can only tell while it is on screen
  // (main.js `tabNow`): it looks a moment after its next frame (`draw`).
  giveUp(cx) {
    this.clock.cancel();
    forget(this.birth);
    this.spare = true;
    cx.notify();
  }

  // Where another pane of the tab is known by the tab, this one would show that pane's
  // conversation a second time, and what is typed in either would be kept as the
  // other's draft: it begins nothing and says so. One that is on screen and has not
  // begun yet will be: another frame, and another look. Else it is the tab's pane
  // from its next frame on (main.js `lookSoon`). (A pane that has begun and not
  // started yet has its tab from its last frame: main.js `seenTab`.)
  byItsTab(tab, cx) {
    if (this.v.tabNow() !== tab) return void cx.notify();
    const now = Date.now();
    const kin = openViews().filter(
      v => v !== this.v && !v.ownSlot && !v.p.fixture && !v.fresh
    );
    const theirs = v => (v.ready ? v.p.tab : v.seenTab);
    if (kin.some(v => v.began && theirs(v) === tab)) this.left = SPARE;
    else if (!kin.some(v => !v.began && now - v.lastRender < SEEN_MS))
      this.v.fresh = null;
    cx.notify();
  }

  // A plain empty pane while it looks and is replaced: some milliseconds, and the pane
  // in its place draws itself in the same room.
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
