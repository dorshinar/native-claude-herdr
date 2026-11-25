// The transcript's rows, each drawn by a view of its own.
//
// The pane used to describe every row at every frame: about 12,000 calls of the kit is
// what a frame can take, and half of a frame's were the tokens of code. A view of its own
// keeps what it described. The kit asks it again only when told, so a frame of the pane
// costs a box per row, and a row is described again when it changed.
//
// How the kit has such views (probed in the sandbox, app 0.1.16):
// - one is made with `cx.new(Class, props)`, never while a view describes itself, and
//   `props` is the very object given; `cx.notify(entity)` tells it to describe itself
//   again; `entity.release()` ends it. A released one in a frame fails the whole frame;
// - `cx.notify(entity)` is not taken in every call: in a pane opened fresh, the task that
//   reads the log (started in `init`) is refused ("expects a live Entity from the current
//   application"), with any context it holds; a timer of the pane is not. (A pane the app
//   loaded again after a save took it in both: the difference was not found.);
// - what is made while a view's own call runs (a click on one of its elements) is that
//   view's and ends with it: views, timers, tasks, whichever context made them. And
//   `cx.notify()` there draws that view, not the pane. Only the context a timer of the
//   pane hands its callback draws the pane from wherever it is used. The same holds for
//   what a task of the pane's own makes when such a click wakes it (it goes on within a
//   millisecond, as the click's handler returns), also after its `cx.sleep(0)`: a timer
//   and a task made each way, the row's view released a second later, none came back;
//   the ones `tend` made did (see `hand`);
// - each view has its own 50 ms to describe itself; one that takes longer keeps what it
//   showed, alone. The kit ends that call from outside: nothing more of it runs, no
//   `catch` and no `finally` (a view that took 80 ms: seen). It is not asked again when
//   the pane is drawn, only when it is told (`cx.notify(entity)`), and then draws as any
//   other;
// - long markdown that moves between the pane's drawing and a view's is blank for some
//   frames (80 ms seen), and the rows under it jump.
//
// So:
// - a row is drawn by the pane in the first frame that draws it, and by its own view from
//   the next one on, still being written or done: it never moves again while it is among
//   the rows drawn. A row with pictures too: the kit paints a picture in a view of its
//   own as anywhere (one first drawn by a row's view showed after that one drawing). Only
//   the read of a picture's copy must not start there (`later`);
// - views are made and released in one place, `tend`: a timer that a frame of the pane
//   starts, which makes it the pane's own call. What a click in a row's view asks of the
//   pane (a sheet, the clipboard) is handed to it too (`hand`);
// - a view is told to draw again when what its last drawing read is no longer so
//   (`stale`): the row's `rev` and its steps', what is unfolded in it, the theme, the
//   fonts, the folder. Where the pane knows of a change (`refresh`, from its `changed`
//   and `userScrolled`) the view is told at once; whatever else changed, the pane's next
//   frame finds the view behind and `tend` tells it, a frame late;
// - a view is released when a frame of the pane no longer holds its row (the row left
//   the window, the conversation started over, the row shows nothing any more): never
//   more views than a frame has rows;
// - a view whose drawing did not come to its end is told again a moment later (`cut`,
//   `lookSoon`), without waiting for something else to draw the pane;
// - the view of a row with steps (an agent) is told once for what the log brings within
//   a moment (`gather`): its steps change in bursts, and each drawing is all of its last
//   steps. So is, for a shorter moment, the view of any row whose last drawing was a
//   heavy one: a long answer that is being written.
import { h_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';

import { isBusy } from './store.js';
import { commandKnown, rowBudget, rowOrError, shows } from './transcript.js';
import { SIZE, textButton } from './ui.js';

// What is unfolded (the pane's `open`): a Map that says what was asked of it while a
// row's own view draws (`watch`), so that the view knows what it read.
// The names under which the shape of the folded runs is kept: a run's fold ("fold:…":
// transcript.js `runsIn`) and a call's or a thought's own (rowparts.js `ids.tool`,
// `ids.thinking`). Not the rest: how far a block is paged is kept here too, and changes
// at every piece of an answer being written.
const SHAPES = /^fold:|-tool-|-think-/;
export class Opens extends Map {
  // How often one of those changed: for who keeps something worked out from the runs
  // as they are drawn (transcript.js `linesOf`).
  turns = 0;

  turned(key) {
    if (typeof key !== 'string' || SHAPES.test(key)) this.turns += 1;
  }

  set(key, value) {
    this.turned(key);
    return super.set(key, value);
  }

  delete(key) {
    this.turned(key);
    return super.delete(key);
  }

  clear() {
    this.turns += 1;
    super.clear();
  }

  get(key) {
    const value = super.get(key);
    this.watch?.('open', key, value);
    return value;
  }

  has(key) {
    this.watch?.('open', key, super.get(key));
    return super.has(key);
  }
}

// What a row's drawing reads of a picture (the pane's `pictures`, by its path): its copy
// once that is there, until then how often reading it failed.
export const pictureSeen = known => (known ? (known.local ?? known.tries) : null);

// What a row's drawing reads besides the row (ui.js `noted`, and `Opens`), and how each
// is asked again: [kind](pane, what) is what the drawing was given then.
const NOW = {
  open: (v, id) => Map.prototype.get.call(v.open, id),
  copied: (v, id) => v.copied === id,
  busy: v => isBusy(v.session.state),
  past: (_v, at) => Date.now() > Number(at),
  found: (v, name) => Boolean(v.find?.now?.pages?.[name]),
  picture: (v, path) => pictureSeen(v.pictures.get(path)),
  commands: (v, name) => commandKnown(v, name),
};

// What a view that is behind counts as, in ms of a frame's drawing, when what every row
// reads changed (everything unfolded, the theme, a font): what it took the last time says
// nothing of what it takes now (a folded call took 0). The same for a view whose ROW is
// in another state than its last drawing drew (`was`): a call that ran was a line, and
// now that it ended it is its whole answer. (Counted by their last drawings, 23 edits
// that ended in one read of the log were all told at once, a millisecond each: 42,000
// calls of the kit in one paint.) Any other counts as 1 at least: the clock is in whole
// ms, and says 0 of most rows.
const UNKNOWN_MS = 8;
const LOOK_MS = 120; // after views were told, until they are looked at (`lookSoon`)
// How long the view of a row with steps waits for more news before it is told. (A
// running agent's row is a few thousand calls of the kit to draw, and was drawn at every
// change of its steps: at a call, and again at its answer a moment later. Eleven agents
// at a step a second each were 110 such drawings in five seconds; they are 55.)
const GATHER_MS = 300;
// And the view of a row without steps whose last drawing took more than HEAVY calls of
// the kit, by the row's own count (transcript.js `Budget`). (An answer that is being
// written was drawn whole at every piece: 3,000 to 4,000 calls at 10 KB, ten to nineteen
// times a second. Its newest words now show a tenth of a second late at most.)
const GATHER_HEAVY_MS = 100;
const HEAVY = 2000;
const AGAIN_MS = 5000; // before a row that was cut short twice is tried once more

// A row's count of changes with those of its steps: an agent's steps change without a
// word to the agent's own row.
function revOf(row) {
  if (!row.children?.length) return row.rev;
  const all = { revs: 0, rows: 0 };
  const add = one => {
    all.revs += one.rev ?? 0;
    all.rows += 1;
    for (const kid of one.children ?? []) add(kid);
  };
  add(row);
  return `${all.revs}/${all.rows}`;
}

// The view of one row. Its props are the row's record in `Rows`, the very object.
class RowView extends View {
  init(props) {
    this.rec = props;
  }

  render() {
    return this.rec.rows.draw(this.rec);
  }
}

export class Rows {
  // `budget`: ms of drawing that views are told to do in one frame.
  constructor(pane, budget = Infinity) {
    this.pane = pane;
    this.budget = budget;
    // row → { rows, row, entity, told, stamp, around, reads, ms, began, cutAt, cuts, again,
    // none, shown, since, cost }. `told`: it draws again when a frame next holds it; what it
    // last read is not looked at until then. `began`: a drawing of it is under way (see
    // `cut`). `none`: its last drawing was of nothing. `shown`: the row's count of
    // changes when it was last drawn with something to show. `since`: when news of the
    // row was first held back for more (`gather`). `cost`: what its last drawing took,
    // in calls of the kit by the row's own count. `begun`: what its last drawing read,
    // as far as it came. `opened`: what the line of a row cut short folds (`tooSlow`).
    this.views = new Map();
    this.cx = null; // the context `tend` was last given: the pane's, from wherever
    this.jobs = []; // what clicks in rows' views asked of the pane
    this.soon = false; // one of them is from a view's drawing and wants a frame for it (`later`)
    this.inView = false; // a row's own view is drawing
    this.reading = null; // what that drawing reads
    this.holding = null; // the views this frame holds, while it is being described
    this.held = new Set(); // the views the last whole frame holds, newest row first
    this.wanted = []; // rows the last frame drew itself: each has a view from the next
    this.behind = false; // a view the frame holds is behind and has not been told
    this.drawing = false; // a view the frame holds was told: it draws with this frame
    this.armed = false; // `tend` is on its way
    this.looking = false; // and so is a look at the views that were told (`lookSoon`)
    this.left = false; // views are behind that `tell` did not get to
    this.due = null; // when the first view that waits for more news is to be told
    this.gathering = false; // the timer for that runs (`gatherSoon`)
    this.lost = new WeakSet(); // rows whose view could not be told even by `tend`: the pane's
    this.look = ''; // the theme, in a word
    this.globals = ''; // what every row's drawing reads of the pane
    // (`gathers`: how often views that waited for more news were told, `gatherSoon`.)
    this.count = { made: 0, released: 0, draws: 0, ms: 0, worst: 0, lost: 0, cut: 0, gathers: 0 };
    this.took = 0; // ms the views drew since `spent` was last asked
    this.note = (kind, what, value) => {
      this.reading?.set(`${kind} ${what}`, [kind, what, value]);
    };
  }

  around() {
    const v = this.pane;
    return `${this.look}|${v.font}|${v.prose}|${v.cwd}|${v.home}|${v.allOpen ? 1 : 0}${v.toolsOpen === true ? '|open' : ''}`;
  }

  // A row the pane draws itself at every frame: one whose view could not be told. (A
  // row with pictures was one too, for the read of a picture's copy, which a view must
  // not start: with the frame's sum as all it had at every frame, a block paged in it
  // was held back with no other block paged. See `later`.)
  plain(row) {
    return this.lost.has(row);
  }

  // -- a frame of the pane -------------------------------------------------------------------

  // The pane starts to describe its rows. `look`: the theme, in a word.
  begin(look) {
    this.rest();
    this.look = look;
    this.globals = this.around();
    this.holding = new Set();
    this.wanted = [];
    this.behind = false;
    this.drawing = false;
  }

  // No row's own view is drawing. Said where one may have been cut short (`cut`): what
  // its drawing set for its own time would otherwise stand until another view's ended
  // (pictures not read, clicks handed to the pane that are the pane's own).
  rest() {
    this.inView = false;
    this.reading = null;
    this.pane.open.watch = null;
    this.pane.budget = null;
  }

  // The view that draws `row`, for this frame to hold; null when the pane draws the row,
  // or nobody: a row that shows nothing has no box in the frame. (Its view, not held,
  // goes after the frame. It used to stay, an empty box with the gap over it: a thought
  // that ended without a word left 10 px for good.)
  mount(row) {
    const rec = this.views.get(row);
    if (!rec || !this.holding || this.plain(row)) return null;
    this.cut(rec);
    const rev = revOf(row);
    // (Asked of a row that changed since it was last drawn: one that did not shows what
    // it showed, and costs the frame nothing.)
    if (rec.none || (rev !== rec.shown && !shows(row))) return null;
    this.holding.add(rec);
    if (rec.told) this.drawing = true;
    else if (this.stale(rec, rev)) this.behind = true;
    return rec.entity;
  }

  // The pane drew `row` itself in this frame: it has a view of its own from the next.
  // False for a row that stays the pane's to draw.
  want(row) {
    if (!this.holding || this.plain(row)) return false;
    this.wanted.push(row);
    return true;
  }

  // The frame's rows are described: `tend` comes after it when there is something to do.
  end(cx) {
    if (!this.holding) return;
    this.held = this.holding;
    this.holding = null;
    if (this.drawing) this.lookSoon(cx);
    const work =
      this.wanted.length > 0 ||
      this.behind ||
      this.jobs.length > 0 ||
      this.held.size < this.views.size;
    if (!work || this.armed) return;
    this.armed = true;
    cx.timer.after(0, own => this.tend(own));
  }

  // After a frame, in a call of the pane's own: what clicks in rows' views asked for is
  // done, views the frame does not hold are released, the rows it drew itself get theirs,
  // and views that are behind are told.
  tend(cx) {
    this.armed = false;
    this.cx = cx;
    this.rest();
    this.soon = false;
    for (const job of this.jobs.splice(0)) {
      // One that fails says so where the pane says such things. (Thrown at this timer,
      // it took the jobs after it and the views' turn with it, and named no click.)
      try {
        job(cx);
      } catch (e) {
        this.pane.error = `That did not work: ${e?.message ?? e}`;
        cx.notify();
      }
    }
    for (const [row, rec] of this.views) {
      if (this.held.has(rec)) continue;
      rec.entity.release();
      this.views.delete(row);
      this.count.released += 1;
    }
    let made = false;
    for (const row of this.wanted.splice(0)) {
      if (this.views.has(row)) continue;
      const rec = {
        rows: this,
        row,
        entity: null,
        told: true,
        stamp: null,
        around: null,
        reads: null,
        ms: 0,
        began: null,
        cutAt: null,
        cuts: 0,
        again: null,
        none: false,
        shown: revOf(row), // (the pane drew it in the frame before this)
        was: row.state, // the row's state as it was last drawn (`tell`)
        since: null,
        cost: 0,
        begun: null,
        opened: null,
      };
      rec.entity = cx.new(RowView, rec);
      this.views.set(row, rec);
      this.count.made += 1;
      made = true;
    }
    this.globals = this.around();
    if (this.tell(true)) this.lookSoon(cx);
    this.gatherSoon(cx);
    // A frame of the pane holds the new views; the views `tell` left are behind in it,
    // which brings this back.
    if (made || this.left) cx.notify();
  }

  // Whether the view waits for more news before it is told: a row that only the log
  // changed (`why`: of `stale`), with steps for GATHER_MS from the first change not drawn
  // yet, one whose last drawing was heavy for GATHER_HEAVY_MS. What the person did in it
  // (a fold, a find) is drawn at once.
  gather(rec, why, now = Date.now()) {
    const wait = rec.row.children?.length ? GATHER_MS : rec.cost > HEAVY ? GATHER_HEAVY_MS : 0;
    if (why !== 1 || !wait) return false;
    rec.since ??= now;
    const due = rec.since + wait;
    if (now >= due) return false;
    this.due = Math.min(this.due ?? Infinity, due);
    return true;
  }

  // The views that wait for more news are told when the wait of the first is over: one
  // timer at a time, from `tend` (the timer is the pane's) and then from itself while
  // views still wait.
  gatherSoon(cx) {
    if (this.gathering || this.due === null) return;
    this.gathering = true;
    cx.timer.after(Math.max(0, this.due - Date.now()), own => {
      this.gathering = false;
      this.due = null;
      this.count.gathers += 1;
      this.cx = own;
      this.rest();
      if (this.tell(true)) this.lookSoon(own);
      // (As after `tend`: a frame of the pane brings it back for the views this left.)
      if (this.left) own.notify();
      this.gatherSoon(own);
    });
  }

  // Views were told to draw: a moment later each has, or its drawing was cut short, and
  // the pane is drawn so that `tend` tells that one again, within a frame's worth as any
  // other. Without this a view cut short kept what it showed (or nothing, at its first
  // drawing) until something else drew the pane. Only from a call of the pane's own (a
  // frame, `tend`): the timer is the pane's.
  lookSoon(cx) {
    if (this.looking) return;
    this.looking = true;
    cx.timer.after(LOOK_MS, own => {
      this.looking = false;
      this.cx = own;
      this.rest();
      let short = false;
      for (const rec of this.held) if (this.cut(rec)) short = true;
      // (And for what a drawing left for the pane to do: `later`.)
      if (short || this.soon) own.notify();
    });
  }

  // Whether a drawing of this view began and did not end: the kit ended it at its 50 ms
  // (or it threw past `draw`). The view shows what it did before, and is to draw again.
  // `cuts`: how often in a row that happened to the row as it is now.
  cut(rec) {
    if (rec.began === null) return false;
    rec.cuts = rec.cutAt === rec.began ? rec.cuts + 1 : 1;
    rec.cutAt = rec.began;
    rec.began = null;
    rec.told = false;
    this.count.cut += 1;
    return true;
  }

  // -- between frames ------------------------------------------------------------------------

  // Whether a view's last drawing still holds: 0 when it does, 1 when only the row itself
  // changed (the log's news), 2 when what the drawing read of the pane is no longer so
  // (a fold, the theme, a find) or it was never drawn.
  stale(rec, rev = revOf(rec.row)) {
    const read = () => {
      for (const [kind, what, was] of rec.reads.values())
        if (NOW[kind](this.pane, what) !== was) return true;
      return false;
    };
    if (rec.stamp === `${rev}|${this.globals}`) return read() ? 2 : 0;
    return rec.around === this.globals && !read() ? 1 : 2;
  }

  // The views that are behind are told to draw again, the newest rows first, until that
  // is a frame's worth of drawing (by what each took the last time): the others are
  // `left` for after the frame. Returns how many were told.
  // Where the kit does not take that in the call this runs in (see the head), the views
  // are `left` too: the pane's next frame finds them behind, and `tend` after it is a
  // call the kit takes it in. `own`: this is `tend`. A view it cannot tell either is
  // given up: the pane draws that row itself from now on.
  tell(own = false) {
    let spent = 0;
    let told = 0;
    this.left = false;
    for (const rec of this.held) {
      this.cut(rec);
      const why = rec.told ? 0 : this.stale(rec);
      if (!why || this.lost.has(rec.row) || this.gather(rec, why)) continue;
      if (spent > this.budget) {
        this.left = true;
        break;
      }
      try {
        this.cx.notify(rec.entity);
      } catch {
        this.left = true;
        if (!own) break;
        this.lost.add(rec.row);
        this.count.lost += 1;
        continue;
      }
      rec.told = true;
      const known = rec.around === this.globals && rec.was === rec.row.state;
      spent += Math.max(rec.ms, known ? 1 : UNKNOWN_MS);
      told += 1;
    }
    return told;
  }

  // Something a row shows may have changed (the log brought news, a fold was clicked):
  // the views that are behind are told. From any call: it makes nothing, which a call of
  // a row's own view must not. The pane draws with them: its frame looks where that left
  // the scroll, and brings `tend` back for the views that were left.
  refresh() {
    if (!this.cx || this.holding || !this.views.size) return;
    this.globals = this.around();
    // (A view that waits for more news has its timer from `tend`, after the frame this
    // asks for: `gatherSoon`.)
    const waits = () => this.due !== null && !this.gathering;
    if (this.tell() || this.left || waits()) this.cx.notify();
  }

  // The pane's clock went on a second and a row counts them (a workflow that runs:
  // transcript.js `clock`) while Claude rests or a card waits: the views whose words are
  // due are told, and each draws alone. No frame of the pane with them, which `refresh`
  // asks for: nothing but the row's own words changed, and the run may go on for hours.
  // `cx`: the context of the pane's timer, a call the kit takes it in, as `tend` is; a
  // frame is asked for only where views were left for after one.
  tick(cx) {
    if (this.holding || !this.views.size) return;
    this.cx = cx;
    this.rest();
    this.globals = this.around();
    if (this.tell(true)) this.lookSoon(cx);
    this.gatherSoon(cx);
    if (this.left) cx.notify();
  }

  // A click in a row's own view asks something of the pane: `job(cx)` is run by `tend`,
  // after the frame this asks for (57 to 80 ms after the click, in the sandbox). Not at
  // once: every such job makes something that must outlive the row's view (the timer that
  // takes "Copied" back, the read behind a file, a sheet, a rewind), and nothing made in
  // the click's own turn does: not with the pane's context kept here, not in a task of
  // the pane's that the click wakes (the head says what was seen). A frame of the pane
  // and the timer it starts are the first call that is the pane's again.
  hand(job) {
    this.jobs.push(job);
    this.cx.notify();
  }

  // A row's own view found something missing that only the pane may fetch (a picture's
  // copy: what a view's call starts ends with the view): `job(cx)` is run by `tend`, as
  // a click's is (`hand`). Said while the view describes itself, when nothing can be
  // asked of the kit: with `soon`, the look that follows every drawing of a view asks
  // for the frame (`lookSoon`); without, it waits for the pane's next one.
  later(job, soon = true) {
    this.jobs.push(job);
    if (soon) this.soon = true;
  }

  // The pane closes: every view goes.
  drop() {
    for (const rec of this.views.values()) rec.entity.release();
    this.views.clear();
    this.held = new Set();
    this.wanted = [];
    this.jobs = [];
  }

  // -- a row's own view ----------------------------------------------------------------------

  // A row's view describes it (`RowView.render`). What the drawing reads is noted.
  // The kit may end this call before it returns (a view has 50 ms), and then nothing
  // more of it runs: until its last line the view counts as told and not drawn, with
  // `began` to say that a drawing was under way (`cut`). (The stamp used to be set
  // first: a view cut short counted as drawn, and showed its old picture for good.)
  draw(rec) {
    const v = this.pane;
    const began = Date.now();
    const around = this.around();
    const rev = revOf(rec.row);
    const stamp = `${rev}|${around}`;
    const reads = new Map();
    rec.began = stamp;
    this.reading = reads;
    this.inView = true;
    v.open.watch = this.note;
    // Cut short twice as it is now: a third drawing at once would end the same way. A
    // line says so, which costs nothing, until the row changes; and the row is tried
    // again when the pane is drawn a while later (the machine may only have been busy),
    // after a longer while each time.
    let el;
    if (rec.cuts >= 2 && rec.cutAt === stamp && (rec.again === null || began < rec.again)) {
      rec.again ??= began + AGAIN_MS * (rec.cuts - 1);
      this.note('past', rec.again, false);
      el = this.tooSlow(rec);
    } else {
      rec.again = null;
      rec.opened = null;
      rec.begun = reads;
      const budget = rowBudget();
      el = rowOrError(v, rec.row, budget);
      rec.cost = budget.cost;
      rec.cuts = 0;
      rec.cutAt = null;
    }
    this.rest();
    rec.reads = reads;
    rec.stamp = stamp;
    rec.around = around;
    rec.none = el === null || el === undefined;
    rec.shown = rec.none ? null : rev;
    rec.was = rec.row.state;
    rec.told = false;
    rec.since = null;
    rec.began = null;
    rec.ms = Date.now() - began;
    this.took += rec.ms;
    this.count.draws += 1;
    this.count.ms = rec.ms;
    this.count.worst = Math.max(this.count.worst, rec.ms);
    return el ?? div();
  }

  // What is unfolded or paged in a row, by the person or by a find: the folds its
  // drawings read that are set, in the last one that came to its end and in the one
  // that was cut short. (Not the mark an answer keeps of how it was written.)
  openedIn(rec) {
    const keys = new Set();
    for (const reads of [rec.reads, rec.begun])
      for (const [kind, what] of reads?.values() ?? [])
        if (
          kind === 'open' &&
          Map.prototype.has.call(this.pane.open, what) &&
          !String(what).endsWith(':newest')
        )
          keys.add(what);
    return [...keys];
  }

  // In place of a row whose drawing the kit cut short twice: a line that says so, and the
  // way back. What is open in the row folds, and the row is drawn as it shows by itself,
  // which a view has time for; with nothing open, it is tried again now. (The line was
  // all there was: a block paged too far, a large diagram asked for all the same, and
  // the row stayed that line, with nothing left to fold it by, until the pane was loaded
  // again.)
  tooSlow(rec) {
    const v = this.pane;
    const opened = (rec.opened ??= this.openedIn(rec));
    return h_flex()
      .gap(8)
      .items_center()
      .text_size(SIZE.tiny)
      .text_color(v.t.dim)
      .child(div().child('This row took too long to draw.'))
      .child(
        textButton(
          `${v.key}-slow-${rec.row.id}`,
          opened.length ? 'Fold it' : 'Try again',
          v.t,
          (_e, cx) => {
            for (const key of opened) v.open.delete(key);
            rec.cuts = 0;
            rec.cutAt = null;
            rec.again = null;
            rec.opened = null;
            v.userScrolled();
            cx.notify();
          }
        )
      );
  }

  // ms the views took to draw since this was last asked.
  spent() {
    const took = this.took;
    this.took = 0;
    return took;
  }

  // For the `stats` command.
  report() {
    return { live: this.views.size, ...this.count };
  }
}
