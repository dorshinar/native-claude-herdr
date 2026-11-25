// Where the transcript's view stands: which rows are drawn (the window), how far down the
// content the view is, whether it follows the conversation's end. Pure: this decides, the
// pane does (scroll_to_item, timers, redraws), so it runs under node for the tests.
//
// THE WINDOW. A conversation has thousands of rows and a frame can draw MAX_ROWS children,
// so a frame draws a window of the rows. What a maintainer has to hold of it:
//
//   start  a ROW (its place among the conversation's rows), or null.
//          null: the window goes with the conversation's end: it is the last `tail`
//          children. A row: the window begins at that row and STAYS there: it is the rows
//          from `start` on, `limit` children at most, and the rows after them are left out
//          ("Show later (N newer)").
//   limit  CHILDREN the window holds at most while it stays: what a frame can draw
//          (MAX_ROWS). Only a find makes it less (its row is the frame's oldest, which a
//          frame draws last: few rows are drawn for sure), until a page is turned; a
//          fold clicked there keeps the rows left out where they are (`put`).
//   tail   CHILDREN the window is while it goes with the end (WINDOW; a pane may be told).
//   more   CHILDREN it is more than that there: "Show earlier" clicked with the end in
//          view, a run unfolded there (the view stays at the end, and so does the
//          window). None again when the view next comes to the end by an act
//          (`follow`).
//   skip   ROWS left out after the window. Worked out, never kept: from the two above,
//          by `fit` and by nothing else, at every frame and at every act that moves
//          the window; none where it goes with the end (`follow`).
//   floor  a ROW: a find put `start` there, or a run was folded from a later page of
//          it; null: none (row 0 is a row: a find at the conversation's first row).
//          It changes nothing of what is drawn: it says that the window is kept even
//          with the end in view (`kept`).
//
// ONE UNIT. The window is counted in a frame's CHILDREN wherever it moves: a row that
// shows is one, a run of calls folded into its line is one however many rows it holds, an
// unfolded run is its line and its rows, a row that shows nothing is none. Only the frame
// knows what the rows are as children, so it hands over the two counts (`keyRow`:
// transcript.js `heldFrom`, `heldBack`): `held(row, most, upTo)`, the children from a row
// on, and `back(row, most)`, the children before a row. Rows (`start`, `floor`, `skip`,
// `count`, `before`) and children (`limit`, `tail`, WINDOW, MAX_ROWS) are never added to
// each other. (They were: 25C1, a pager that turned by rows past a folded run; 26B1, a
// window held to 79 children that "Show earlier" could no longer grow.)
//
// THE RULES by which every act moves it:
// 1. The window goes with the end exactly while the view does (`chasing`). Whatever
//    takes the view from the end leaves the window where it is (`hold`: `start` is the
//    first row drawn): the wheel, the scrollbar, a key, a page turned, a find, a fold
//    clicked, Ctrl+O, rows that come while the view is kept in place.
// 2. While it stays, nothing but the person moves `start`. Rows that come, answers that
//    grow, calls that end, runs that form change what stands UNDER `start`: more of it is
//    drawn while a frame has room, the rest is left out, and when the rows fold again it
//    is drawn again. So what he reads does not move, and no row comes or goes over it.
// 3. A page turned (the two lines, the keys past the first or last message drawn):
//    earlier, `start` goes up by WINDOW children; later, the window's end goes down by
//    WINDOW children and `start` follows only as far as a frame cannot draw both. Either
//    way the row he read is still drawn, and is brought back to where it stood.
// 4. What is drawn changed shape everywhere (Ctrl+O, "/tools"): the window is put around
//    the row he reads (`around`): `start` is ABOVE children over it, and that row is
//    brought back to where it stood, at the end too (F41: the look changed under his
//    hand, as a fold he opened). A fold clicked changes the shape under one line:
//    `start` stays (rule 2), but for a run folded from a later page of it (`put`).
// 5. A find puts `start` at its row (`holdAt`) with a small `limit`; "Latest", the end
//    key and reaching the end let go of everything (`follow`: `start` is null again).
//
// THE VIEW. The kit has no scroll position to ask for, but it tells:
// - a pointer event over the scroll area (the wheel, a mouse move, a button let go)
//   carries the box of what is scrolled, and the box around the area hears the same event
//   with its own bounds: the difference is how far down the view is, exactly, and the
//   content's height comes with it. A wheel event says where the view was before it turns;
// - every child says its height after a layout that changed something;
// - the kit keeps the view's offset from the content's top when the content changes, pulls
//   it back inside when the content got shorter, and goes where it was sent
//   (`scroll_to_item`: the least movement that shows the child) after the frame's layout;
// - long text is laid out a few px tall for one pass when the rows around it change, and
//   whole in the next: the kit pulls the view back for the short pass and leaves it there;
// - a drag of the scrollbar says nothing while it lasts: a press outside the area's
//   children when it starts, the button let go when it ends.
// So `top` is where the view is believed to be: exact at every pointer event, worked out
// in between from where the kit was sent and what the children's heights became.
//
// What holds whatever was called, and what test/scroll.test.mjs and the walk
// (test/scroll26-walk.test.mjs: a person's oracle) check:
// - following means the conversation's end is in view, as far as known: no newer rows
//   left out, the view at the end of what is drawn (the room kept under the end for a
//   find or the keys is not counted);
// - "Latest" shows exactly while not following;
// - the end is asked for only while following and nothing keeps the view where it is
//   (a find's row or window, a walk by keys, a fold just clicked, the scrollbar held);
// - a view that does not go after the end stays on what the person reads (`spot`: the
//   row or the run's line at its top edge): whatever the layout does around it, it is
//   brought back there.

export const WINDOW = 40; // rows drawn from the end; "Show earlier" adds as many
export const MAX_ROWS = 80; // more than this in one frame is too slow: older rows are paged
const ABOVE = WINDOW; // children kept over the row he reads where the window is put around it
export const TOP = -2; // `keyRow`: nothing to bring to the top edge, the view goes to its first child
const AT_END = 4; // px: nearer to the end than this is at the end
const END = 20; // px of room under the last row
const SETTLE_MS = 1000; // how long after the rows last changed the end is asked for again
// A layout may take a few passes (long text takes its height after the frame that drew
// it): it is done when no size has come for this long.
const REST_MS = 120;
// A row that was this tall and is this short is long text in its short pass (see above).
const DIP_FROM = 400;
const DIP_TO = 40;
const FIXES = 4; // how often in a row the view is put back before it is left where it is
const TRIES = 8; // frames a row that is to come to the top edge is waited for
// px the area scrolls for each px a wheel event names (63 named, 78 scrolled, on the
// machine this was measured on), until two events in a row show what it is here.
const WHEEL = 78 / 63;

const sum = (heights, until = heights.length) => {
  let all = 0;
  for (let i = 0; i < until; i += 1) all += heights[i] ?? 0;
  return all;
};

export class Scroll {
  constructor() {
    // The window (the head of this file): the row it begins at while it stays, null
    // while it goes with the end; the children it holds at most; the children it is
    // while it goes with the end; the rows left out after it (`fit`); a find's row.
    this.start = null;
    this.limit = WINDOW;
    this.tail = WINDOW;
    this.more = 0;
    this.skip = 0;
    this.floor = null;
    // The end has a view's height of room under it, for a find's row to reach the top.
    this.room = false;
    this.extra = 0; // px the room under the end is taller by, as last drawn
    this.following = true;
    // The person changed what is drawn or where the view is (a fold, a jump): whether the
    // end is in view is known when the layout is done with it. Until then nothing is
    // asked of the kit: the view stays where that left it (`rest`).
    this.pinned = false;
    this.resting = false; // the pane's timer for `rest` runs
    this.sizedAt = 0; // when the layout last said its sizes
    this.grabbed = false; // the scrollbar is held
    this.top = 0; // px from the content's top down to the view's top edge
    this.viewH = 0;
    this.total = 0; // px of content
    this.sent = []; // where the kit was sent and has not been yet: 'end' or a child
    this.stretch = null; // the child that has the view's height for this frame
    // Where the view was before the wheel's turns since the last look, and where each was
    // taken to leave it: [{ top }, { top, dy }, ...]. An event shows the view as it was
    // last painted, which may be before some of them.
    this.trail = [];
    this.scale = WHEEL;
    this.keyId = null; // the message of the person the keys are on
    this.walk = null; // the keys went past the rows drawn: { dir, row }, for the next frame
    // The row the next frame brings to the view's top edge, with `into` px of it above
    // the edge: { id, into }. `into` is the one `keyRow` last gave out.
    this.bring = null;
    this.into = 0;
    // Where the person reads while the view does not go after the end: the row or the
    // run's line at the top edge and how much of it is above the edge, { id, into }.
    this.spot = null;
    // The next frame's first row or line is where he reads, with so many px of it
    // above the edge: `put`.
    this.under = null;
    this.fixes = 0; // how often in a row the view was put back there
    this.known = new Map(); // row → its height when last laid out whole (`dipped`)
    this.userIds = []; // the person's messages among the rows drawn
    this.before = 0; // rows before the first one drawn
    this.cut = false; // the last frame's time ended it before it reached its first row
    this.asDrawn = null; // what the rows are as a frame's children: see `held`, `back`
    this.rowOf = new Map(); // what the last frame drew (`marks`) → its place among the rows
    this.names = []; // the row each child draws, by its id; null for what is not a row
    // What each child is where the person reads it (`spot`): a row by its id, a run's
    // line by its name; null for what is neither.
    this.marks = [];
    this.wantEnd = false; // the next frame asks the kit for the end
    this.moves = 0; // how often the person moved the view: see `moved`
    this.at = null; // the row a find last went to
    this.heights = []; // each child of the scroll area, as the layout reports it
    // What each child is (`keys`), and the height the kit last said for it. The kit
    // tells a child by its id and says its height only when that changed: a child that
    // moved up or down the list, or came back, is as tall as it last said. (Nothing is
    // ever dropped from this: the kit may remember a child for as long, and a number for
    // every row a pane ever drew is little.)
    this.keys = [];
    this.sizes = new Map();
    this.sizing = false; // sizes are coming in, `laid` has not looked at them yet
    this.count = null; // rows in the conversation when the window was last asked for
    this.drawn = null; // what the last frame drew, in a word
    this.settleDue = 0;
    this.settleArmed = false;
    this.settling = false; // the next frame was asked for by the settle timer
  }

  // -- where the view is -------------------------------------------------------------------

  // px from the view to where following would put it. Less than nothing inside the room
  // kept under the end.
  get away() {
    return this.total - this.extra - this.viewH - this.top;
  }

  // The conversation's end is in view: the end of what is drawn, with nothing newer left
  // out.
  get atEnd() {
    return !this.skip && this.away < AT_END;
  }

  // Something keeps the view where the person put it: a find's row or window, a walk by
  // keys. The end may be in view all the same; it is not gone after.
  get kept() {
    return this.keyId !== null || this.room || this.floor !== null;
  }

  // Following, and nothing in the way of going after the end.
  get chasing() {
    return this.following && !this.pinned && !this.kept;
  }

  // The kit went where it was sent, and keeps the view inside the content. It goes after
  // the layout of the frame that sent it: this is called when that layout's sizes are in,
  // and before the next frame at the latest (a layout that changed nothing says nothing).
  land() {
    if (this.heights.length) this.total = sum(this.heights);
    if (this.sent.length) this.trail.length = 0;
    for (const to of this.sent) {
      if (to === 'end') {
        this.top = this.total - this.viewH;
        continue;
      }
      // A child that is as tall as the view, or the first one: its top at the view's.
      // One that is `under` px less tall than the view (a row brought back to where it
      // stood, under the top edge: `keyRow`): the kit moves by the least that shows it,
      // so from above its bottom comes to the view's, and its top is `under` px down.
      const y = sum(this.heights, to);
      const under = to === this.stretch && this.into < 0 ? -this.into : 0;
      if (!under || this.top > y) this.top = y;
      else if (this.top < y - under) this.top = y - under;
    }
    this.sent.length = 0;
    // The kit pulled the view back inside content that got shorter (a fold, a page turned
    // by the keys, the room under the end let go): where the wheel's turns were taken to
    // lead no longer says where the view is. The next event would show it at a place none
    // of them led to, and `look` would take that for a wheel that goes further, or less
    // far, than thought.
    const inside = Math.max(0, Math.min(this.top, this.total - this.viewH));
    if (inside !== this.top) this.trail.length = 0;
    this.top = inside;
  }

  // A pointer event said where the view is: `at` is { top, total, viewH }, or null when
  // the event did not say. What it says is as of the last paint: after turns of the wheel
  // that no paint has shown yet, it is where one of them started, and then where the
  // turns were taken to lead stands. A look that shows the one turn since the last says
  // how far a turn goes.
  look(at) {
    if (!at) return void this.land();
    const trail = this.trail;
    const last = trail.length - 1;
    let shown = last;
    while (shown >= 0 && Math.abs(trail[shown].top - at.top) >= 0.5) shown -= 1;
    if (shown >= 0 && shown < last) return;
    const inside = at.top > 0 && at.top < at.total - at.viewH - 1;
    if (shown < 0 && last === 1 && inside) {
      const scale = (trail[0].top - at.top) / trail[1].dy;
      if (scale > 0.2 && scale < 8) this.scale = scale;
    }
    trail.length = 0;
    this.sent.length = 0;
    this.top = at.top;
    this.total = at.total;
    this.viewH = at.viewH;
  }

  // The view's box is `height` px tall. True when `laid` is to be called once the layout
  // is done (the same for `sized`).
  view(height) {
    this.viewH = height;
    return this.batch();
  }

  batch() {
    if (this.sizing) return false;
    this.sizing = true;
    return true;
  }

  // -- following and leaving ---------------------------------------------------------------

  // To the conversation's end, to stay: whatever held the view elsewhere is let go (the
  // rows paged out, a find's window and room, the walk by keys). The next frame asks the
  // kit for the end, when its last child is known.
  follow() {
    this.following = true;
    this.pinned = false;
    this.grabbed = false;
    this.keyId = null;
    this.walk = null;
    this.bring = null;
    this.start = null;
    this.skip = 0;
    this.floor = null;
    this.room = false;
    this.limit = this.tail;
    this.more = 0;
    this.spot = null;
    this.fixes = 0;
    this.wantEnd = true;
    this.moves += 1;
  }

  // No longer following, wherever the view is: nothing sends it to the end from here on,
  // and the window stays where it is.
  leave() {
    this.following = false;
    this.wantEnd = false;
    this.hold();
  }

  // The end came into view by itself (rows folded, a find closed): following again, the
  // view left where a find or the keys keep it.
  resume() {
    if (this.kept) this.following = true;
    else this.follow();
  }

  // Everything drawn is in view, nothing is left out after it, and rows stand before
  // it: the view can be nowhere but at the conversation's end, and the window is the
  // end's again at once (`laid`, `drew`). (`rest` says so a moment later. Until then
  // the pane showed the two or three lines a fold had left of the page, under "Show
  // earlier (11 more)": 26P1.) Not what a find or the keys keep in place, nor while a
  // row is being brought somewhere, nor where a child has not said its height yet.
  get short() {
    if (this.chasing || this.kept || this.skip || !(this.first > 0)) return false;
    if (this.stretch !== null || this.bring || this.walk || this.grabbed) return false;
    let all = 0;
    for (const h of this.heights) {
      if (h === undefined) return false;
      all += h;
    }
    return this.viewH > 0 && this.heights.length > 0 && all - this.extra <= this.viewH;
  }

  // Nothing is being laid out or put in place: what the sizes say is how things are.
  get settled() {
    return !this.pinned && !this.resting && this.stretch === null && !this.grabbed;
  }

  // Where the person reads is noted, to find it again when the layout moves it: the row
  // or the run's line at the view's top edge.
  mark() {
    this.spot = null;
    let y = 0;
    for (let i = 0; i < this.heights.length; i += 1) {
      const h = this.heights[i] ?? 0;
      if (this.marks[i] != null && y + h > this.top + 1) {
        // Less than nothing when the edge is above it, in what is neither.
        this.spot = this.read(this.marks[i], this.top - y);
        return;
      }
      y += h;
    }
  }

  // A place he reads: the row or the line `id`, `into` px of it above the edge; `row`,
  // where it stands among the conversation's rows, and `from`, the first row of the
  // frame it was read in (to find what stands there when it is drawn no longer:
  // `keep`).
  read(id, into) {
    const row = this.rowOf.get(id);
    return row === undefined ? { id, into } : { id, into, row, from: this.before };
  }

  // Whether the place he reads was noted in the window as it is: in a frame that began
  // where this one does. Or where the window does, while this frame begins before it:
  // a run that begins before the window's first row and has come to hold every row
  // from there on is drawn from its own first row, under its line. (Forty calls that
  // ended in one read of the log, the row he read among them: the frame began at the
  // run's start, which was taken for a window that had been moved, and the view kept
  // its offset, 540 px past the run's line.)
  get here() {
    const from = this.spot?.from;
    return from === this.before || (this.before < this.first && from === this.first);
  }

  // How far down the view is to be for the person to read on where they did, were there
  // content enough for it; null when that row is not drawn.
  where() {
    const child = this.spot ? this.marks.indexOf(this.spot.id) : -1;
    if (child < 0) return null;
    const into = Math.min(this.spot.into, Math.max(0, (this.heights[child] ?? 0) - 1));
    return sum(this.heights, child) + into;
  }

  // What is to come to the top edge for the view to be `y` px down: the row or the run's
  // line that stands there, { id, into }; null where neither does.
  placeAt(y) {
    let top = 0;
    for (let i = 0; i < this.heights.length; i += 1) {
      const h = this.heights[i] ?? 0;
      if (y < top + h) return this.marks[i] != null && y >= top ? this.read(this.marks[i], y - top) : null;
      top += h;
    }
    return null;
  }

  // Whether a row stands at the view's top edge.
  atEdge(id) {
    const child = this.marks.indexOf(id);
    return child >= 0 && Math.abs(sum(this.heights, child) - this.top) <= 1;
  }

  // The view is not where the person reads (the kit pulled it back in a layout's short
  // pass, rows came or went above it): the next frame brings it back. True when it is to.
  keep() {
    if (this.chasing || this.grabbed || this.stretch !== null) return false;
    if (this.bring || this.walk || this.under !== null) return false;
    const there = this.where();
    // The row he reads is drawn no longer, with no act of his (the log went on: a run
    // formed over it, a full frame left it out with the newest): what stands where it
    // did comes to the top edge (`keyRow`: the run's line, or the row before). (The
    // view kept its offset: in a page that got shorter by a run of forty calls it
    // stood in the empty room under the end.)
    // (Not where the window was moved since: a find on its way put it elsewhere.)
    if (there === null && typeof this.spot?.row === 'number' && this.here) {
      if (this.fixes >= FIXES) {
        this.fixes = 0;
        this.mark();
        return false;
      }
      this.fixes += 1;
      this.bring = { ...this.spot };
      return true;
    }
    const want = there === null ? null : Math.max(0, Math.min(there, this.total - this.viewH));
    if (want === null || Math.abs(want - this.top) <= 1) {
      this.fixes = 0;
      // (The content ends before the row can stand where it did: the place is kept
      // while the layout goes on, rows that folded and rows that came in one burst
      // of the log; where the view comes to rest is where he reads: `rest`.)
      return false;
    }
    if (this.fixes >= FIXES) {
      // It does not hold there: where the view is now is the place.
      this.fixes = 0;
      this.mark();
      return false;
    }
    this.fixes += 1;
    // (By what stands at that place: a row comes back with so many px of it above the
    // edge, whichever row the edge was above when it was noted.)
    this.bring = this.placeAt(want) ?? { ...this.spot };
    return true;
  }

  // Whether this layout shows long text in its short pass. Heights that are not are
  // remembered, to tell.
  dipped(sure = false) {
    let dip = false;
    for (let i = 0; i < this.heights.length; i += 1) {
      const id = this.names[i];
      if (id == null || i === this.stretch) continue;
      const h = this.heights[i] ?? 0;
      if (!sure && h < DIP_TO && (this.known.get(id) ?? 0) > DIP_FROM) dip = true;
      else this.known.set(id, h);
    }
    if (this.known.size > 4 * MAX_ROWS)
      for (const id of [...this.known.keys()])
        if (!this.names.includes(id)) this.known.delete(id);
    return dip;
  }

  // The person moved the view and it is known where to: following or not, by that.
  // `down`: towards the end, which lets go of what a find or the keys kept. True when the
  // "Latest" button comes or goes.
  decide(down = false) {
    this.pinned = false;
    const atEnd = this.atEnd;
    if (atEnd && (!this.following || (down && this.kept))) {
      this.follow();
      return true;
    }
    this.mark();
    if (atEnd === this.following) return false;
    this.leave();
    return true;
  }

  // What is drawn changed shape under the person's hand (a fold opened or closed): the
  // view stays on what it shows, and when the layout is done with it, it is known
  // whether the end is still in view.
  reshaped() {
    if (this.chasing) this.mark();
    this.hold();
    this.pinned = true;
    this.wantEnd = false;
  }

  // What is drawn changed shape everywhere under the person's hand (Ctrl+O, "/tools":
  // rule 4): the window is put around the row he reads, ABOVE children over it, and the
  // next frame brings that row back to where it stood; where it went behind a run's
  // line, the line. (The window stayed the rows it was, counted from its end: with
  // every run unfolded they were other children, the row he read was not among them,
  // and a second Ctrl+O left him at the conversation's end: 26H2.) Not where a find
  // holds the window at its row: that row is the window's first, and stays.
  around() {
    this.land();
    this.mark();
    this.reshaped();
    const row = this.spot ? this.rowOf.get(this.spot.id) : undefined;
    if (row === undefined) return;
    // (A find's window stays while he reads the find's row: any other row of its few
    // children may be pushed out of them by this.)
    if (row !== this.floor) {
      this.start = this.back(row, ABOVE).from;
      this.limit = MAX_ROWS;
      this.fit();
    }
    this.bring = { ...this.spot, row };
  }

  // While drawing: the kit is sent to this child, which comes to the top edge. Either it
  // is the first one, or `stretched`: given the view's height for this frame.
  atTop(child, stretched = false) {
    this.sent.push(child);
    this.trail.length = 0;
    this.pinned = true;
    this.spot = null; // `children` names the row, `rest` whatever is there otherwise
    if (stretched) this.stretch = child;
  }

  // The wheel turned by `dy` (up is positive); `at` is where the view was before it did
  // (see `look`). True when the view started or stopped following.
  wheel(dy, at = null) {
    this.look(at);
    const from = this.top;
    // Never further than there is to scroll: a wheel turned past the top or the end
    // moves nothing.
    this.top = Math.max(
      0,
      Math.min(from - dy * this.scale, this.total - this.viewH)
    );
    const trail = this.trail;
    if (!at || trail.length > 30) trail.length = 0;
    else {
      if (!trail.length) trail.push({ top: from });
      trail.push({ top: this.top, dy });
    }
    this.byHand();
    return this.decide(dy < 0);
  }

  // The mouse moved over the rows; `at` as for `look`. It moves nothing, but the view may
  // be elsewhere than was worked out: at the end, it follows. (Not the other way: text
  // that grew after its frame has pushed the end away, and the pane is about to go after.)
  saw(at) {
    if (!at) return false;
    // While the scrollbar is dragged no such event comes: its button was let go where
    // the pane does not hear it.
    if (this.grabbed) return this.dropped(at);
    this.look(at);
    if (!this.settled || this.following || !this.atEnd) return false;
    this.resume();
    return true;
  }

  // A press on the scrollbar: the view is in the person's hand until the button is let go.
  grab(at = null) {
    this.look(at);
    this.grabbed = true;
    this.byHand();
    if (!this.following) return false;
    this.leave();
    return true;
  }

  // The button was let go over the scroll area; `at` as for `look`. After a drag of the
  // scrollbar, seen to begin or not, the view is somewhere else.
  dropped(at) {
    const held = this.grabbed;
    this.grabbed = false;
    if (!at) return false;
    this.land();
    const was = this.top;
    if (!held && Math.abs(at.top - was) <= AT_END) return this.saw(at);
    this.look(at);
    if (held) this.byHand();
    else if (Math.abs(this.top - was) <= AT_END) return false; // not shown yet: the wheel's
    return this.decide();
  }

  // The person moved the view themselves: a row that was being brought to the top edge
  // stays where they left it.
  byHand() {
    this.moves += 1;
    this.bring = null;
    this.walk = null;
  }

  // Scrolling from the keyboard. The kit can only bring a child of the scroll area into
  // sight, so the keys go by the person's messages: "prev", "next", "top", "bottom".
  // Returns "top" when the pane is to send the view to its first child now; a message is
  // brought to the top edge by the next frame (`keyRow`), the end by `follow`. Past the
  // first or last message drawn, the window turns a page first and the walk goes on in it.
  //
  // WHICH message: the nearest of his above where he READS, or below it. He reads at the
  // view's top edge: with one of his messages standing there (the keys put it there, or
  // the wheel did), the one before it, or after it; with none there, the last one whose
  // top is above the edge, or the first one under it. With the end in view and none of
  // his at the edge he reads the END: the previous one is his last, as ever, and there
  // is no next. (It went by the message the keys were last ON, wherever the view had
  // gone since: after a turn of the wheel some screens up, "previous" went DOWN to the
  // message before the keys' one. And with the keys on no message the next one was
  // "past the last": after the top key or the wheel, "next" went to the conversation's
  // end, past every message of his under the view. Before that, 2417520: the previous
  // one was his last one drawn wherever the view stood, and a message already at the
  // edge was brought there again: a dead key.)
  key(what) {
    if (what === 'bottom') {
      this.follow();
      return null;
    }
    this.byHand();
    this.land();
    this.hold();
    this.wantEnd = false;
    this.pinned = true;
    const ids = this.userIds;
    const dir = what === 'prev' ? -1 : 1;
    const edge = ids.findIndex(id => this.atEdge(id));
    const above = this.above(ids);
    let at;
    if (edge >= 0) at = edge + dir;
    else if (this.atEnd) at = dir < 0 ? ids.length - 1 : ids.length;
    else at = dir < 0 ? above - 1 : above;
    if (what === 'top' || (at < 0 && !this.first)) {
      this.keyId = null;
      this.top = 0;
      this.trail.length = 0;
      this.decide();
      return 'top';
    }
    // Past the page: it turns, and the walk goes on in the page that comes (`keyRow`),
    // by ROWS: back, to his last message before the rows this page holds; on, to his
    // first one after them. (It went on from a MESSAGE of this page, by its name: "the
    // one before his first here", "the one after his last". A page that holds all a
    // frame can draw loses rows at its other end as it turns, that message among
    // them: "previous" then went to the top of the page that came, past his nearest
    // message, and "next" to the conversation's end; and so did "next" from a page
    // that holds none of his messages.)
    if (at < 0) {
      const row = this.first;
      this.turn('earlier');
      this.walk = { dir, row };
    } else if (at < ids.length) {
      this.keyId = ids[at];
      this.bring = { id: this.keyId, into: 0 };
    } else if (this.skip) {
      const row = (this.count ?? 0) - this.skip;
      this.turn('later');
      this.walk = { dir, row };
    } else this.follow();
    return null;
  }

  // How many of the messages `ids` stand above the view's top edge.
  above(ids) {
    let n = 0;
    for (const id of ids) {
      const child = this.marks.indexOf(id);
      if (child < 0 || sum(this.heights, child) < this.top - 1) n += 1;
      else break;
    }
    return n;
  }

  // What the rows from row `top` on are as a frame draws them: { n: how many children,
  // `most` at most; until: the first row they do not hold, `upTo` at most }. And the
  // other way, `back`: { n; from: the first row of the `most` children before row
  // `until` }. The one unit the window is counted by (the head of this file): the frame
  // says what the rows are (`keyRow`: transcript.js `heldFrom`, `heldBack`); a row each
  // where none did.
  held(top, most, upTo) {
    if (this.asDrawn) return this.asDrawn.held(top, most, upTo);
    const n = Math.max(0, Math.min(most, upTo - top));
    return { n, until: top + n };
  }

  back(until, most) {
    if (this.asDrawn?.back) return this.asDrawn.back(until, most);
    const n = Math.max(0, Math.min(most, until));
    return { n, from: until - n };
  }

  // The first row of the window.
  get first() {
    if (this.start !== null) return this.start;
    const count = this.count ?? 0;
    // (What the last frame drew; one its time cut short did not reach its first row.)
    if (this.asDrawn && !this.cut) return Math.max(0, Math.min(this.before, count - 1));
    return this.back(count, this.limit).from;
  }

  // The window stays where it is from here on (rule 1): it begins at the row it begins
  // at now, and holds what a frame can draw.
  hold() {
    if (this.start !== null) return;
    this.start = this.first;
    this.limit = MAX_ROWS;
  }

  // The rows left out after the window, by where it begins and what it holds; with rows
  // left out the end is not in view. Called wherever `start` or `limit` changed, and at
  // every frame: the rows under `start` may be other children than they were.
  fit() {
    const count = this.count ?? 0;
    // (A conversation cut short before the row it began at, a rewind: the last rows
    // of what is left.)
    if (this.start !== null && this.start >= count) this.start = this.back(count, this.tail).from;
    if (this.start !== null) this.start = Math.max(0, Math.min(this.start, count - 1));
    if (this.floor !== this.start) this.floor = null;
    if (this.start === null) return void (this.skip = 0);
    // (By the frame's own count: what stands behind the line of a run it draws, and
    // what shows nothing, is held, not left out: "Show later (N newer)" counted
    // such rows, and a click on it brought nothing. The frame said the same a second
    // time, by an `until` of its own that `keyRow` took: it changed `skip` in none
    // of 61,399 frames of the two walks, and is gone: 26C2.)
    const { until } = this.held(this.start, this.limit, count);
    // (Never all of them: a frame draws its first row whatever its room.)
    this.skip = Math.max(0, Math.min(count - until, count - 1 - this.start));
    if (this.skip) this.leave();
  }

  // The window turns a page (rule 3): WINDOW of a frame's children. Earlier: it begins
  // as many children further up, what a frame cannot draw of it is left out under it,
  // and a find lets go. Later: it ends as many children further down, and begins where
  // it did, or as far down as a frame can still draw the rest. (It turned by WINDOW
  // rows: past the line of a folded run of 300 calls, six clicks in a row drew the page
  // they found. Then by children, with a `limit` that the frame's own count could hold
  // at 79: every later click made it 80 and drew the same 79, 26B1. And "later" moved
  // the window's end alone: the page was replaced whole, 33 rows past the row he had
  // read, 26B3; after a find, with rows on neither page, 26H1.)
  turn(where) {
    const count = this.count ?? 0;
    this.hold();
    if (where === 'earlier') {
      // (With the end in view the window goes on with the end, a page more.)
      const atEnd = this.following && !this.kept;
      // (It ends where it ended, as far as a frame can draw: what stood under it
      // stays as it was, in a find's small window too, and no row comes from behind
      // "Show later". With none left out it holds all a frame can draw: rule 2.)
      const until = count - this.skip;
      const more = this.back(this.start, WINDOW);
      this.start = more.from;
      this.limit = this.skip ? Math.min(MAX_ROWS, this.held(this.start, MAX_ROWS, until).n) : MAX_ROWS;
      if (atEnd) this.more += more.n;
    } else {
      const end = this.held(count - this.skip, WINDOW, count).until;
      this.start = Math.max(this.start, this.back(end, MAX_ROWS).from);
      this.limit = Math.min(MAX_ROWS, this.limit + WINDOW);
    }
    this.fit();
  }

  // The window begins at row `row` from here on and holds what a frame can draw: a run
  // of calls unfolded by its line, or folded, also from a later page of it, where its
  // line is the page's first child (transcript.js `turnRun`). `over`: he clicked the
  // line where it stood over the page's first row (the child before the first one
  // that is read), and it stays under his pointer: "line", the next frame's first
  // row is that line, where it stood; "under", the line stands over the page still,
  // and its first row right under it (`children`). (What he read was the row that
  // stood under the line: with the run's first rows drawn between the two, the
  // line he had clicked went up by their height.)
  put(row, over = null) {
    if (over !== null) {
      this.land();
      const first = this.marks.findIndex(mark => mark != null);
      if (first > 0) this.under = this.top - sum(this.heights, over === 'line' ? first - 1 : first);
    }
    // With rows left out after it, it holds what it held up to them (the run's calls,
    // unfolded, are more children), or what a window is at the end: no row comes
    // from behind "Show later" for a click that unfolded nothing.
    const until = (this.count ?? 0) - this.skip;
    this.start = row;
    this.limit = this.skip ? Math.min(MAX_ROWS, Math.max(this.tail, this.held(row, MAX_ROWS, until).n)) : MAX_ROWS;
    // (Folded from a later page of it: the window is kept at the run's line with the
    // end in view too, as at a find's row. The end's rows came over the line he had
    // clicked otherwise.)
    if (over === 'line') this.floor = row;
    // (Clicked with the end in view, which stays in view: the window that goes with
    // the end holds what this one does, and no row leaves its top when the layout
    // is done. His message over the line he had unfolded did.)
    else if (this.following && !this.kept)
      this.more = Math.max(this.more, this.held(row, MAX_ROWS, this.count ?? 0).n - this.tail);
    this.fit();
  }

  // "Show earlier" and "Show later": the page turns under the view, which stays where the
  // person reads.
  page(where) {
    this.byHand();
    this.land();
    this.mark();
    this.turn(where);
    this.wantEnd = false;
    this.pinned = true;
    if (this.spot) this.bring = { ...this.spot };
  }

  // Whether the "Latest" button shows.
  get latest() {
    return !this.following;
  }

  // -- the find bar ------------------------------------------------------------------------

  // A find is about to bring row `index` to the top: the walk by keys ends, and where the
  // view is is known when the find is done with it. Returns what `moved` takes, to tell
  // whether the person moved the view before that.
  goTo(index) {
    this.keyId = null;
    this.bring = null;
    this.walk = null;
    this.spot = null;
    this.hold();
    this.wantEnd = false;
    this.pinned = true;
    this.at = index;
    return this.moves;
  }

  // The person moved the view (the wheel, a key, a button) since `goTo` gave `since`.
  moved(since) {
    return this.moves !== since;
  }

  // A find's row is among the rows drawn: it comes to the top edge where it is, for which
  // the end needs room under it.
  holdHere() {
    this.pinned = true;
    this.room = true;
  }

  // A find's row is outside the rows drawn, or rows keep coming: the window starts at row
  // `index` and holds the `below` rows under it (and the line of the run the row may
  // stand in, which is drawn over it).
  holdAt(index, below) {
    this.pinned = true;
    // (A row of the page before, noted by a turn of the wheel while the find was on
    // its way, is not where he reads in this one.)
    this.spot = null;
    this.start = index;
    this.floor = index;
    this.limit = below + 2;
    this.room = false;
    this.fit();
  }

  // The find bar closed: the room it kept under the end goes, and with the end in view
  // the view follows again. Otherwise the window stays where the find put it (rows drawn
  // again above what the person looks at would move it): "Show earlier", "Latest" or
  // reaching the end let go of it. It is the find's no longer (`floor`): when the end
  // comes into view, the view follows. (Kept, a run the find had unfolded and folded
  // again at closing left four lines under "Show earlier (6 more)" for good.)
  release() {
    this.room = false;
    this.floor = null;
    if (this.keyId !== null) return; // a walk by keys keeps the room
    this.land();
    if (this.atEnd) this.follow();
  }

  // The row a new search starts from: the end while following, else where a find last went.
  anchor(count) {
    return this.following ? count : (this.at ?? count);
  }

  // -- drawing -----------------------------------------------------------------------------

  // What to draw of a conversation of `count` rows: at most `limit` children before row
  // `until`, none before row `floor`. While the view goes after the end, the window goes
  // with it: the last `tail` children. Otherwise it stays (the head of this file, rules
  // 1 and 2): it begins at `start` whatever came or changed since, so no row leaves the
  // top of what is drawn and none comes over it, and everything under the person's eyes
  // stays where it is; rows that come are drawn under the others, up to what a frame
  // can draw, and past that they are left out with the newest.
  // (The window was counted from its END, `limit` children up from the last row not
  // left out, and held to its first row by making `limit` what the last frame had
  // drawn. An answer whose first word came, a child more with no row more, pushed the
  // page's first row out, one row for every answer: 26B2; in a full frame a call that
  // ended did the same: 26B4; a `limit` held to a folded page of 13 was still 13 for
  // the find that came next, whose row was then not drawn: 26H1; and with everything
  // folded again by a second Ctrl+O the frame was the two lines that `limit` had been
  // held to, under "Show earlier (11 more)": 26P1.)
  window(count) {
    if (this.chasing) {
      this.start = null;
      this.limit = Math.min(MAX_ROWS, this.tail + this.more);
    } else this.hold();
    this.count = count;
    this.fit();
    this.land(); // where the last frame sent the view
    this.stretch = null;
    return { limit: this.limit, skip: this.skip, floor: this.start ?? 0, until: count - this.skip };
  }

  // What this frame draws: `users`, where the person's messages are among its elements;
  // `ids`, the row each element draws; `marks`, what each is where it is read (a run's
  // line too, where it stands at its run's start: transcript.js `recentRows`);
  // `at`, the row each stands at among the conversation's rows; `from`, how many rows
  // come before them. Returns the element to bring to the top edge now (a key asked, or
  // a page turned and what was read goes back there), TOP when the keys found no
  // message in the page they turned, or -1. `into` then says how many px of that
  // element go above the edge; less than nothing: it stands so many px UNDER the edge
  // (the pane gives it the view's height less that: `land`).
  // `held`, `back`: what the rows are as a frame's children, for `held` and `back`.
  // `cut`: the frame's time ended it before its window was full.
  keyRow({ users, ids, marks = ids, at = null, from, held = null, back = null, cut = false }) {
    this.before = from;
    this.cut = cut;
    if (held) this.asDrawn = { held, back };
    this.rowOf = new Map();
    if (at) for (const [i, name] of marks.entries()) if (name != null) this.rowOf.set(name, at[i]);
    this.userIds = users.map(i => ids[i]);
    this.into = 0;
    if (this.keyId !== null && !this.userIds.includes(this.keyId)) {
      this.keyId = null;
      if (this.following) this.wantEnd = true; // the room under the end goes
    }
    const walk = this.walk;
    this.walk = null;
    if (walk && cut && (walk.tries ?? 0) < TRIES) {
      // (A frame its time cut short has not drawn the page that came: the frames go
      // on, and so does the walk.)
      this.walk = { ...walk, tries: (walk.tries ?? 0) + 1 };
    } else if (walk) {
      // His messages in the page that came, each by its row (`key`).
      const rows = users.map(i => (at ? at[i] : from + i));
      const n = walk.dir < 0 ? rows.findLastIndex(row => row < walk.row) : rows.findIndex(row => row >= walk.row);
      const id = n < 0 ? null : this.userIds[n];
      this.keyId = id;
      if (id !== null) this.bring = { id, into: 0 };
      else if (walk.dir > 0) {
        // No message of the person in the rows that came: on to the end, when they are
        // its rows.
        if (!this.skip) this.follow();
      } else {
        // (He reads the top of the page the keys turned, not the row he read before.)
        this.spot = null;
        this.sent.push(0);
        return TOP;
      }
    }
    const bring = this.bring;
    this.bring = null;
    let row = bring ? marks.indexOf(bring.id) : -1;
    // (Under the edge: never by more than half the view. The edge was in the room over
    // the page's first row, a line or two.)
    if (row >= 0) this.into = Math.max(-Math.floor(this.viewH / 2), Math.round(bring.into));
    else if (bring && cut && (bring.tries ?? 0) < TRIES) {
      // Not drawn yet: the frames go on, and so does this.
      this.bring = { ...bring, tries: (bring.tries ?? 0) + 1 };
    } else if (bring && at && typeof bring.row === 'number') {
      // It went behind its run's line (`around`): the line, or what stands before it.
      for (let i = 0; i < at.length && at[i] <= bring.row; i += 1) if (marks[i] != null) row = i;
    }
    return row;
  }

  // While the keys walk the messages, the end has room for the last one to reach the top;
  // the same for the row a find went to.
  get endRoom() {
    return this.keyId !== null || this.room;
  }

  // How tall this frame draws the room under the last row, in a view `viewH` tall.
  endHeight(viewH) {
    this.extra = this.endRoom ? Math.max(0, viewH - END) : 0;
    return END + this.extra;
  }

  // The scroll area has `n` children this frame: `names[i]` is the id of the row child i
  // draws, `keys[i]` what child i is, row or not (see `sizes`), `marks[i]` what it is
  // where the person reads it: the row's id, a run's line's name. Each says its height
  // after the layout when that is news. The last one is the room under the end: its
  // height is the one `endHeight` gave.
  children(n, names = [], keys = [], marks = names) {
    this.keys = keys;
    this.heights = Array.from({ length: n }, (_, i) => this.sizes.get(keys[i]));
    if (n) this.heights[n - 1] = END + this.extra;
    this.names = names;
    this.marks = marks;
    // (Not in a frame its time cut short: that one begins further down.)
    if (this.under !== null && !this.cut) {
      const first = marks.findIndex(mark => mark != null);
      if (first >= 0) this.spot = this.read(marks[first], this.under);
      this.under = null;
    }
    // The row this frame brings to the top edge is where the person reads from here on.
    const id = this.stretch === null ? null : marks[this.stretch];
    if (id != null) this.spot = this.read(id, this.into);
    // What the person did took the row they read from the frame (a run folded over it,
    // a page turned away from it): where the view comes to rest is where they read
    // (`rest`). (Kept, the view jumped to that row when it was drawn again: a run folded
    // from a later page of it, then unfolded, and the line that was clicked was gone
    // from under the pointer.)
    // (Not a frame its time cut short: that one has not reached the row yet.)
    else if (this.pinned && !this.cut && this.spot && !marks.includes(this.spot.id)) this.spot = null;
  }

  // True for the first size of a layout: the pane then calls `laid` when all are in.
  sized(child, height) {
    if (child < this.heights.length) {
      this.heights[child] = height;
      if (this.keys[child] != null) this.sizes.set(this.keys[child], height);
    }
    return this.batch();
  }

  // A layout has said its sizes, at `now`. The view is where the kit left it. `redraw`:
  // the pane is to draw again (the end got away from a view that goes after it, or the
  // view from where the person reads). `check`: start the timer that calls `rest`.
  laid(now = 0) {
    this.sizing = false;
    this.sizedAt = now;
    this.land();
    const dip = this.dipped();
    // A row has the view's height for this frame: the next one tells.
    if (this.stretch !== null || this.grabbed) return { redraw: false, check: false };
    if (this.chasing) {
      // Following, and text grew after the frame that drew it: after the end again.
      if (!this.atEnd) this.wantEnd = true;
      return { redraw: !this.atEnd, check: false };
    }
    // (Not long text in its short pass.)
    if (!dip && this.short) {
      this.follow();
      return { redraw: true, check: false };
    }
    const check = !this.resting;
    this.resting = true;
    // Long text in its short pass: the next pass says how things are.
    return { redraw: !dip && this.keep(), check };
  }

  // The pane's timer, a moment after `drew` or `laid` said `check`. A layout may take a
  // few passes: when no size has come for a while, it is done, and the view is where it
  // stays. Whether that is the end may have changed with no move of the person: a fold,
  // rows that grew or came under a view that is kept in place, a find's row arriving.
  // `redraw`: "Latest" comes or goes, or the view is put back where the person reads.
  // `again`: not done yet, ask once more in a moment.
  rest(now) {
    if (this.grabbed) {
      this.resting = false;
      return { redraw: false, again: false };
    }
    const busy = this.stretch !== null || this.bring || this.walk || this.under !== null;
    if (busy || now - this.sizedAt < REST_MS) return { redraw: false, again: true };
    this.land();
    this.dipped(true);
    if (this.keep()) return { redraw: true, again: true };
    this.resting = false;
    const chased = this.chasing;
    this.pinned = false;
    if (chased) return { redraw: false, again: false };
    const was = this.following;
    if (!this.atEnd) this.leave();
    else if (!was) this.resume();
    // Where the view rests is where he reads, by what stands at the top edge NOW. (A
    // place noted as "76 px over that row", in the room over a page's first row, was
    // kept when a page had been turned and other rows stood in those 76 px: a call he
    // unfolded there pushed "that row" down, and the view went after it.)
    if (this.chasing) this.spot = null;
    else this.mark();
    return { redraw: this.following !== was || this.wantEnd, again: false };
  }

  // The frame is described; `drawn` says in a word what it holds. `ask`: send the kit to
  // the end. While following, a frame whose rows differ from the last one's asks again:
  // rows drawn late (a long conversation fills in over a few frames) and rows that grew
  // push the end away; a frame with the same rows leaves the view where it is. `settle`:
  // start asking again for a while (`settleSoon`). `check`: start the timer that calls
  // `rest`. `redraw`: the window is other rows from here on (`short`): once more.
  drew(drawn) {
    const redraw = this.short;
    if (redraw) this.follow();
    const changed = drawn !== this.drawn;
    const ask = this.chasing && (this.wantEnd || changed);
    const settle = ask && !this.settling;
    if (ask) {
      this.sent.push('end');
      this.trail.length = 0;
    }
    this.wantEnd = false;
    this.settling = false;
    this.drawn = drawn;
    // After a fold or a jump, and when other rows are drawn under a view that does not
    // go after the end (the layout may say nothing: children it knows, as tall as they
    // were), `rest` looks where that leaves the view.
    const check = (this.pinned || (changed && !this.chasing)) && !this.resting;
    if (check) this.resting = true;
    return { ask, settle, check, redraw };
  }

  // The log brought something new.
  news() {
    if (this.following) this.wantEnd = true;
  }

  // The end is asked for again until a second after the rows last changed. True when the
  // pane is to start its timer (it runs already otherwise); each time the timer fires,
  // `settleTick` says whether to redraw and whether to fire again.
  settleSoon(now) {
    this.settleDue = now + SETTLE_MS;
    if (this.settleArmed) return false;
    this.settleArmed = true;
    return true;
  }

  settleTick(now) {
    const redraw = this.following && !this.kept;
    if (redraw) {
      this.wantEnd = true;
      this.settling = true;
    }
    const again = now < this.settleDue;
    if (!again) this.settleArmed = false;
    return { redraw, again };
  }

  // Another conversation in the pane (resumed, rewound), or a pane told how many rows to
  // draw: the window's size starts over. (Where it begins and what it holds is said by
  // what comes next: the pane follows the end, main.js `sticky`, and `window`.)
  rows(n = WINDOW) {
    this.tail = n;
    this.more = 0;
  }
}
