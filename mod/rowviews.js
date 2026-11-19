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
//   pane hands its callback draws the pane from wherever it is used;
// - each view has its own 50 ms to describe itself; one that takes longer keeps what it
//   showed, alone;
// - long markdown that moves between the pane's drawing and a view's is blank for some
//   frames (80 ms seen), and the rows under it jump.
//
// So:
// - a row is drawn by the pane in the first frame that draws it, and by its own view from
//   the next one on, still being written or done: it never moves again while it is among
//   the rows drawn. (A row with pictures stays the pane's: `plain`.);
// - views are made and released in one place, `tend`: a timer that a frame of the pane
//   starts, which makes it the pane's own call. What a click in a row's view asks of the
//   pane (a sheet, the clipboard) is handed to it too (`hand`);
// - a view is told to draw again when what its last drawing read is no longer so
//   (`stale`): the row's `rev` and its steps', what is unfolded in it, the theme, the
//   fonts, the folder. Where the pane knows of a change (`refresh`, from its `changed`
//   and `userScrolled`) the view is told at once; whatever else changed, the pane's next
//   frame finds the view behind and `tend` tells it, a frame late;
// - a view is released when a frame of the pane no longer holds its row (the row left
//   the window, the conversation started over): never more views than a frame has rows.
import { View, div } from 'gpui-kit';

import { isBusy } from './store.js';
import { pictured, rowOrError } from './transcript.js';

// What is unfolded (the pane's `open`): a Map that says what was asked of it while a
// row's own view draws (`watch`), so that the view knows what it read.
export class Opens extends Map {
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

// What a row's drawing reads besides the row (ui.js `noted`, and `Opens`), and how each
// is asked again: [kind](pane, what) is what the drawing was given then.
const NOW = {
  open: (v, id) => Map.prototype.get.call(v.open, id),
  copied: (v, id) => v.copied === id,
  busy: v => isBusy(v.session.state),
  past: (_v, at) => Date.now() > Number(at),
};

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
    // row → { rows, row, entity, told, stamp, reads, ms }. `told`: it draws again when a
    // frame next holds it; what it last read is not looked at until then.
    this.views = new Map();
    this.cx = null; // the context `tend` was last given: the pane's, from wherever
    this.jobs = []; // what clicks in rows' views asked of the pane
    this.inView = false; // a row's own view is drawing
    this.reading = null; // what that drawing reads
    this.holding = null; // the views this frame holds, while it is being described
    this.held = new Set(); // the views the last whole frame holds, newest row first
    this.wanted = []; // rows the last frame drew itself: each has a view from the next
    this.behind = false; // a view the frame holds is behind and has not been told
    this.armed = false; // `tend` is on its way
    this.left = false; // views are behind that `tell` did not get to
    this.lost = new WeakSet(); // rows whose view could not be told even by `tend`: the pane's
    this.look = ''; // the theme, in a word
    this.globals = ''; // what every row's drawing reads of the pane
    this.count = { made: 0, released: 0, draws: 0, ms: 0, worst: 0, lost: 0 };
    this.took = 0; // ms the views drew since `spent` was last asked
    this.note = (kind, what, value) => {
      this.reading?.set(`${kind} ${what}`, [kind, what, value]);
    };
  }

  around() {
    const v = this.pane;
    return `${this.look}|${v.font}|${v.prose}|${v.cwd}|${v.home}|${v.allOpen ? 1 : 0}`;
  }

  // A row with pictures is the pane's to draw: a picture is fetched by the call that
  // first draws it, and a fetch a view started would end with the view.
  plain(row) {
    return pictured(row) || this.lost.has(row);
  }

  // -- a frame of the pane -------------------------------------------------------------------

  // The pane starts to describe its rows. `look`: the theme, in a word.
  begin(look) {
    this.look = look;
    this.globals = this.around();
    this.holding = new Set();
    this.wanted = [];
    this.behind = false;
  }

  // The view that draws `row`, for this frame to hold; null when the pane draws the row.
  mount(row) {
    const rec = this.views.get(row);
    if (!rec || !this.holding || this.plain(row)) return null;
    this.holding.add(rec);
    if (!rec.told && this.stale(rec)) this.behind = true;
    return rec.entity;
  }

  // The pane drew `row` itself in this frame: it has a view of its own from the next.
  want(row) {
    if (this.holding && !this.plain(row)) this.wanted.push(row);
  }

  // The frame's rows are described: `tend` comes after it when there is something to do.
  end(cx) {
    if (!this.holding) return;
    this.held = this.holding;
    this.holding = null;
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
    for (const job of this.jobs.splice(0)) job(cx);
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
        reads: null,
        ms: 0,
      };
      rec.entity = cx.new(RowView, rec);
      this.views.set(row, rec);
      this.count.made += 1;
      made = true;
    }
    this.globals = this.around();
    this.tell(true);
    // A frame of the pane holds the new views; the views `tell` left are behind in it,
    // which brings this back.
    if (made || this.left) cx.notify();
  }

  // -- between frames ------------------------------------------------------------------------

  // Whether a view's last drawing still holds.
  stale(rec) {
    if (rec.stamp !== `${revOf(rec.row)}|${this.globals}`) return true;
    for (const [kind, what, was] of rec.reads.values())
      if (NOW[kind](this.pane, what) !== was) return true;
    return false;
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
      if (rec.told || !this.stale(rec) || this.lost.has(rec.row)) continue;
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
      spent += rec.ms;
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
    if (this.tell() || this.left) this.cx.notify();
  }

  // A click in a row's own view asks something of the pane: `job(cx)` is run by `tend`,
  // after the frame this asks for.
  hand(job) {
    this.jobs.push(job);
    this.cx.notify();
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
  draw(rec) {
    const v = this.pane;
    const began = Date.now();
    rec.told = false;
    rec.stamp = `${revOf(rec.row)}|${this.around()}`;
    rec.reads = new Map();
    this.reading = rec.reads;
    this.inView = true;
    v.open.watch = this.note;
    try {
      return rowOrError(v, rec.row) ?? div();
    } finally {
      v.open.watch = null;
      this.inView = false;
      this.reading = null;
      rec.ms = Date.now() - began;
      this.took += rec.ms;
      this.count.draws += 1;
      this.count.ms = rec.ms;
      this.count.worst = Math.max(this.count.worst, rec.ms);
    }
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
