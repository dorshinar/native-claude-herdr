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
// replacement failed) never finds itself, and goes on as any pane without props does, by
// its tab: nothing stays blank, and no conversation is made up at each start.
// What it takes for its own pane it closes, so nothing is guessed (`whichIsMine`): a
// wrong guess would close another conversation's pane, and what is kept for its box.
import { v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { focused, panes, run, spaces } from 'herdr';

import { startFolder } from './input.js';
import { openViews } from './keyboard.js';
import { MOD, newUuid } from './transport.js';
import { SIZE } from './ui.js';

const LOOK_MS = 20; // how often such a copy looks at the app's list of panes
export const FIND_MS = 2000; // how long it looks for its own pane
const LAND_MS = 1000; // how long for the pane it asked for in its place
const CLOSE_MS = 1000; // how long after it asked to be closed it takes that for failed
const CLOSES = 3; // how often it asks to be closed
// Under a pane whose place is taken and which the app did not close.
const LEFT =
  'The new conversation is in the pane beside this one. This pane can be closed.';

// A name for a conversation nobody named: what a tab's first pane goes by, and a pane a
// split key made.
export const madeUp = () => `p${newUuid().replace(/-/g, '').slice(0, 12)}`;

// The panes of this mod that were born and are not told apart yet, the eldest first:
// { tab: the tab the person was in, base: the mod's panes the app listed in it at the
// birth, at: when }. A copy made with `new` is one, and so is the pane such a copy asked
// for in its place. And the panes that were told (`TAKEN`): none is a later birth's.
const BIRTHS = [];
const TAKEN = new Set();

// Which of the mod's panes a birth is, or null: it cannot be told (yet).
//   base: the mod's panes listed in the tab when the eldest birth not told yet was born
//     (for a copy alone, at its own `init`);
//   now: the mod's panes listed there now, [{ pane, focused }]; taken: the ones told;
//   births: how many births of the tab are not told yet, this one among them; last:
//     this is the one born last.
// One birth and one pane that was not listed at it: that pane. Two births and two such
// panes: the pane born last has the keyboard, the other is the other's. Nothing is told
// while fewer panes appeared than were born (the one that is there may be either's), and
// nothing where more appeared (a pane that is nobody's birth is among them: the app
// lists its panes anew, and the focused one may be another conversation's, which this
// copy would then close), nor of three births but the last.
export function whichIsMine({
  base,
  now,
  taken = [],
  births = 1,
  last = true,
}) {
  const known = new Set([...base, ...taken]);
  const fresh = now.filter(x => !known.has(x.pane));
  if (fresh.length !== births) return null;
  if (births === 1) return fresh[0].pane;
  const held = fresh.filter(x => x.focused);
  if (held.length !== 1) return null;
  if (last) return held[0].pane;
  return births === 2 ? fresh.find(x => !x.focused).pane : null;
}

// The same for a copy that has looked for `waited` ms: { is: 'me', pane }, { is: 'wait' }
// or { is: 'give up' } (it was listed at its `init`, or the app never listed it).
export function findSelf({ waited = 0, limit = FIND_MS, ...seen }) {
  const pane = whichIsMine(seen);
  if (pane !== null) return { is: 'me', pane };
  return { is: waited >= limit ? 'give up' : 'wait' };
}

// The mod's panes of a tab as the app lists them now. (A split's pane is in the tab of
// the pane it was split off.)
const natives = tab =>
  panes()
    .filter(x => x.mod === MOD && x.tab === tab)
    .map(x => ({ pane: x.pane, focused: Boolean(x.focused) }));

function born(tab, at) {
  const birth = { tab, base: new Set(natives(tab).map(x => x.pane)), at };
  BIRTHS.push(birth);
  return birth;
}

function forget(birth) {
  const at = BIRTHS.indexOf(birth);
  if (at >= 0) BIRTHS.splice(at, 1);
}

// The pane a birth is, once it can be told: no other birth is that one from then on.
// (A birth nobody asks about any more is let go: its copy went with its clock. And a
// pane that is listed no more is not held back: the app may give its name to another.)
function told(birth, at) {
  const listed = new Set(panes().map(x => x.pane));
  for (const pane of [...TAKEN]) if (!listed.has(pane)) TAKEN.delete(pane);
  for (const other of [...BIRTHS])
    if (at - other.at > FIND_MS + 1000) forget(other);
  if (!BIRTHS.includes(birth)) return null;
  const here = BIRTHS.filter(other => other.tab === birth.tab);
  const pane = whichIsMine({
    base: here[0].base,
    now: natives(birth.tab),
    taken: TAKEN,
    births: here.length,
    last: birth === here.at(-1),
  });
  if (pane === null) return null;
  TAKEN.add(pane);
  forget(birth);
  return pane;
}

// For tests: an app that starts anew holds nothing of these.
export function bornAnew() {
  BIRTHS.length = 0;
  TAKEN.clear();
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

export class Newcomer {
  constructor(view, given, cx) {
    this.v = view;
    this.given = given;
    this.at = Date.now(); // when the copy was made
    this.from = comesFrom(given); // the tab, the folder and the machine of the pane the person was in
    this.birth = born(this.from.tab, this.at);
    this.pane = null; // its own pane, once it found it
    this.props = null; // what the pane in its place is opened with
    this.flight = null; // that pane's birth, from when the app was asked for it
    this.refused = false; // the app said no to it
    this.asked = 0; // when the app was last asked for something
    this.closes = 0; // how often it was asked to close this pane
    this.left = false; // its place is taken and the app did not close it: the pane says so
    this.clock = cx.timer.every(LOOK_MS, cx => this.look(cx));
  }

  look(cx) {
    const now = Date.now();
    if (this.closes) return this.stillHere(now, cx);
    if (this.flight) {
      // Only when the app lists the pane in its place does this one go: a split that
      // failed with no word would leave the person with no pane at all.
      const landed = this.refused ? null : told(this.flight, now);
      if (landed) this.leave(now, landed);
      else if (this.refused || now - this.asked >= LAND_MS) this.giveUp(cx);
      return;
    }
    // (The app named no pane he was in when this copy was made: no split of his.)
    if (!this.from.tab) return void this.giveUp(cx);
    const pane = told(this.birth, now);
    if (pane) this.replace(pane, now, cx);
    else if (now - this.at >= FIND_MS) this.giveUp(cx);
  }

  // A pane with a slot of its own beside this one, which then goes: the other props it
  // was given go along (`opts`, `font`, `agent`).
  replace(pane, now, cx) {
    const { new: _new, ...rest } = this.given;
    this.pane = pane;
    this.props = { ...rest, slot: madeUp(), cwd: this.from.cwd, machine: this.from.machine };
    this.flight = born(this.from.tab, now);
    this.asked = now;
    const refused = () => {
      this.refused = true;
    };
    if (
      !ask(
        'pane.split',
        { pane, direction: 'right', mod: MOD, props: this.props },
        refused
      )
    )
      this.giveUp(cx);
  }

  // The two trade places first (seen live: where the split lay along the row or column
  // this pane already stood in, the room of a pane that closes goes to the pane BEFORE
  // it, and the new pane, made after this one, was left with half: a pane beside a
  // terminal a quarter of the tab wide). After the trade this pane is the later one, and
  // its room goes to the new pane. A swap moves panes, not the keyboard.
  leave(now, landed = null) {
    this.closes += 1;
    this.asked = now;
    if (landed) ask('pane.swap', { pane: this.pane, target: landed });
    ask('pane.close', { pane: this.pane });
  }

  // Its clock still runs a second after the app was asked to close its pane: the pane
  // was not closed. The conversation is in the pane beside it, so this copy begins none
  // (by its tab it would show another pane's conversation a second time, or make one up
  // that nobody asked for): it asks a few more times and says what it is. (The app's
  // next start brings such a pane back listed: it goes by its tab then.)
  // Where the app lists the pane no more, the one that was closed was not this copy's
  // after all: this pane is still on screen, and goes on by its tab.
  stillHere(now, cx) {
    if (now - this.asked < CLOSE_MS) return;
    if (!panes().some(x => x.pane === this.pane)) return void this.giveUp(cx);
    if (!this.left) {
      this.left = true;
      cx.notify();
    }
    if (this.closes >= CLOSES) return void this.clock.cancel();
    this.leave(now);
  }

  // It goes on as a pane opened without props: known by its tab, from its next frame on
  // (main.js `lookSoon`).
  giveUp(cx) {
    this.clock.cancel();
    forget(this.birth);
    if (this.flight) forget(this.flight);
    this.v.fresh = null;
    cx.notify();
  }

  // A plain empty pane while it looks and replaces itself: some milliseconds, and the
  // pane in its place draws itself in the same room.
  draw(t) {
    const pane = v_flex().id('mc-new').size_full().bg(t.background);
    if (!this.left) return pane;
    return pane
      .items_center()
      .justify_center()
      .child(div().text_size(SIZE.small).text_color(t.muted).child(LEFT));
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
