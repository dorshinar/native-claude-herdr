// Where the transcript's view stands: which rows are drawn, how far down the content the
// view is, whether it follows the conversation's end. Pure: this decides, the pane does
// (scroll_to_item, timers, redraws), so it runs under node for the tests.
//
// The kit has no scroll position to ask for, but it tells:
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
// What holds whatever was called, and what test/scroll.test.mjs checks:
// - following means the conversation's end is in view, as far as known: no newer rows
//   left out, the view at the end of what is drawn (the room kept under the end for a
//   find or the keys is not counted);
// - "Latest" shows exactly while not following;
// - the end is asked for only while following and nothing keeps the view where it is
//   (a find's row or window, a walk by keys, a fold just clicked, the scrollbar held);
// - a view that does not go after the end stays on what the person reads (`spot`):
//   whatever the layout does around it, it is brought back there.

export const WINDOW = 40; // rows drawn from the end; "Show earlier" adds as many
export const MAX_ROWS = 80; // more than this in one frame is too slow: older rows are paged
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
    // The window: at most `limit` rows, ending `skip` rows before the conversation's last
    // (newer ones are left out while the person reads further back than one frame can
    // draw), and never starting before row `floor` (a find starts the window at its row,
    // so that nothing above the row can push it away).
    this.limit = WINDOW;
    this.base = WINDOW; // `limit` while following
    this.skip = 0;
    this.floor = 0;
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
    this.walk = null; // the keys went past the rows drawn: { of, dir }, for the next frame
    // The row the next frame brings to the view's top edge, with `into` px of it above
    // the edge: { id, into }. `into` is the one `keyRow` last gave out.
    this.bring = null;
    this.into = 0;
    // Where the person reads while the view does not go after the end: the row at the
    // top edge and how much of it is above the edge, { id, into }.
    this.spot = null;
    this.fixes = 0; // how often in a row the view was put back there
    this.known = new Map(); // row → its height when last laid out whole (`dipped`)
    this.userIds = []; // the person's messages among the rows drawn
    this.before = 0; // rows before the first one drawn
    this.asDrawn = null; // what the rows are as a frame's children: see `held`
    // The window is as the last frame drew it, whole: it begins at row `before`, and
    // nothing moved it since (see `window`).
    this.whole = false;
    this.names = []; // the row each child draws, by its id; null for what is not a row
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
    return this.keyId !== null || this.room || this.floor > 0;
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
    for (const to of this.sent)
      this.top =
        to === 'end'
          ? this.total - this.viewH
          : // A child that is as tall as the view, or the first one: its top at the view's.
            sum(this.heights, to);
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
    this.skip = 0;
    this.floor = 0;
    this.room = false;
    this.limit = this.base;
    this.whole = false;
    this.spot = null;
    this.fixes = 0;
    this.wantEnd = true;
    this.moves += 1;
  }

  // No longer following, wherever the view is: nothing sends it to the end from here on.
  leave() {
    this.following = false;
    this.wantEnd = false;
  }

  // The end came into view by itself (rows folded, a find closed): following again, the
  // view left where a find or the keys keep it.
  resume() {
    if (this.kept) this.following = true;
    else this.follow();
  }

  // Nothing is being laid out or put in place: what the sizes say is how things are.
  get settled() {
    return !this.pinned && !this.resting && this.stretch === null && !this.grabbed;
  }

  // Where the person reads is noted, to find it again when the layout moves it.
  mark() {
    this.spot = null;
    let y = 0;
    for (let i = 0; i < this.heights.length; i += 1) {
      const h = this.heights[i] ?? 0;
      if (this.names[i] != null && y + h > this.top + 1) {
        // Less than nothing when the edge is above the row, in what is not a row.
        this.spot = { id: this.names[i], into: this.top - y };
        return;
      }
      y += h;
    }
  }

  // How far down the view is to be for the person to read on where they did; null when
  // that row is not drawn.
  where() {
    const child = this.spot ? this.names.indexOf(this.spot.id) : -1;
    if (child < 0) return null;
    const into = Math.min(this.spot.into, Math.max(0, (this.heights[child] ?? 0) - 1));
    const most = Math.max(0, this.total - this.viewH);
    return Math.min(sum(this.heights, child) + into, most);
  }

  // The view is not where the person reads (the kit pulled it back in a layout's short
  // pass, rows came or went above it): the next frame brings it back. True when it is to.
  keep() {
    if (this.chasing || this.grabbed || this.stretch !== null) return false;
    if (this.bring || this.walk) return false;
    const want = this.where();
    if (want === null || Math.abs(want - this.top) <= 1) {
      this.fixes = 0;
      return false;
    }
    if (this.fixes >= FIXES) {
      // It does not hold there: where the view is now is the place.
      this.fixes = 0;
      this.mark();
      return false;
    }
    this.fixes += 1;
    this.bring = { ...this.spot };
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
    this.pinned = true;
    this.wantEnd = false;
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
  key(what) {
    if (what === 'bottom') {
      this.follow();
      return null;
    }
    this.byHand();
    this.land();
    this.wantEnd = false;
    this.pinned = true;
    const ids = this.userIds;
    const dir = what === 'prev' ? -1 : 1;
    const here = this.keyId === null ? ids.length : ids.indexOf(this.keyId);
    const at = here + dir;
    if (what === 'top' || (at < 0 && !this.before)) {
      this.keyId = null;
      this.top = 0;
      this.trail.length = 0;
      this.decide();
      return 'top';
    }
    if (at < 0) {
      this.turn('earlier');
      this.walk = { of: ids[0] ?? null, dir };
    } else if (at < ids.length) {
      this.keyId = ids[at];
      this.bring = { id: this.keyId, into: 0 };
    } else if (this.skip && ids.length) {
      this.turn('later');
      this.walk = { of: ids[ids.length - 1], dir };
    } else this.follow();
    return null;
  }

  // What the rows from row `top` on are as a frame draws them: { n: how many children,
  // `most` at most; until: the first row they do not hold, `upTo` at most }. The window
  // is counted by this wherever it moves (a page turned by its line or by the keys, a
  // run's line clicked, rows that come under a view that does not follow): by children,
  // as a frame is drawn, and a run of calls folded into its line is one child however
  // many rows it holds. The frame says what the rows are (`keyRow`: transcript.js
  // `heldFrom`); a row each where none did.
  held(top, most, upTo) {
    if (this.asDrawn) return this.asDrawn(top, most, upTo, this.floor);
    const n = Math.max(0, Math.min(most, upTo - top));
    return { n, until: top + n };
  }

  // The first row of what is drawn.
  get first() {
    const by = (this.count ?? 0) - this.skip - this.limit;
    return Math.max(this.floor, this.asDrawn ? this.before : by, 0);
  }

  // The window turns a page: WINDOW of a frame's children. Earlier: as many more over
  // what is drawn, up to what a frame can draw; past that the frame's first WINDOW stay
  // and what was under them is left out with the newest; a find's floor goes with it.
  // Later: as many more under what is drawn. (It turned by WINDOW rows: where they were
  // rows behind the line of a folded run, six clicks in a row past a run of 300 calls,
  // the page was the page it had been.)
  turn(where) {
    this.whole = false;
    const count = this.count ?? 0;
    const until = count - this.skip;
    if (where === 'later') {
      this.skip = Math.max(0, count - this.held(until, WINDOW, count).until);
      return;
    }
    const first = this.first;
    this.floor = 0;
    if (this.limit < MAX_ROWS)
      this.limit = Math.min(MAX_ROWS, this.limit + WINDOW);
    else {
      const kept = this.held(first, MAX_ROWS - WINDOW, until).until;
      this.skip = Math.max(this.skip, count - kept);
    }
    if (this.skip) this.leave(); // the end is not among the rows drawn
  }

  // What is drawn changed shape under the person's hand so that other rows fit the
  // window: a run of calls unfolded by its line, or folded (transcript.js `turnRun`).
  // As in `window`, no row leaves the top of what is drawn, so the line that was
  // clicked stays where it is: the window begins where it did, is as many children as
  // it takes to hold what it held, up to what a frame can draw, and what is past that is
  // left out with the newest; where there is room again, it reaches as far as it did
  // when following. `held(most, upTo)` says what the rows from the window's first row
  // on are, drawn: { n: children, `most` at most, until: the first row they do not
  // hold, `upTo` at most }. `floor`: the window's first row from here on (as a find's).
  span(held, floor = this.floor) {
    this.whole = false;
    const count = this.count ?? 0;
    const need = held(MAX_ROWS, count - this.skip).n;
    const { n, until } = held(Math.max(this.base, need), count);
    this.limit = Math.max(this.base, n);
    this.floor = floor;
    this.skip = Math.max(0, count - until);
    if (this.skip) this.leave();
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
  // `index` and ends `below` rows under it.
  holdAt(index, below) {
    this.whole = false;
    this.pinned = true;
    this.floor = index;
    this.skip = Math.max(0, (this.count ?? 0) - 1 - index - below);
    this.room = false;
    if (this.skip) this.leave(); // the end is not among the rows drawn
  }

  // The find bar closed: the room it kept under the end goes, and with the end in view
  // the view follows again. Otherwise the window stays where the find put it (rows drawn
  // again above what the person looks at would move it): "Show earlier", "Latest" or
  // reaching the end let go of it.
  release() {
    this.room = false;
    if (this.keyId !== null) return; // a walk by keys keeps the room
    this.land();
    if (this.atEnd) this.follow();
  }

  // The row a new search starts from: the end while following, else where a find last went.
  anchor(count) {
    return this.following ? count : (this.at ?? count);
  }

  // -- drawing -----------------------------------------------------------------------------

  // What to draw of a conversation of `count` rows: at most `limit` rows before row
  // `until`, none before `floor`. While the view goes after the end, the window moves on
  // with it. Otherwise no row leaves the top of what is drawn, or everything under it
  // would move up under the person's eyes: rows that come are drawn under the others, up
  // to what a frame can draw, and past that they are left out with the newest.
  // Nor does a row come over the top of what is drawn: where the last frame was whole
  // (`whole`), the window is as many children as the rows from its first row on are
  // now, fewer too. (It only grew: a call that came running, a child under its run's
  // line, made the window one larger, and when the call ended and went behind the
  // line, the window kept that size: one more row over the page's first for every
  // call, thirty calls forty rows to seventy, and the view sent back each time to
  // the row the person reads.) Where the view goes after the end again the window
  // is `base`.
  window(count) {
    const came = this.count === null ? 0 : count - this.count;
    const stays = !this.following || this.kept;
    if (came < 0) this.whole = false; // rows were taken away: another conversation's
    if (!stays && this.limit < this.base) this.limit = this.base;
    if (stays && this.skip) this.skip += Math.max(0, came);
    else if (stays && (came > 0 || this.whole)) {
      // (As children, `held`: a call that comes and goes behind its run's line takes
      // none of the frame's room. Counted as a row each, calls that came into a folded
      // run grew the window over its top, and then stood behind "Show later".)
      const { n, until } = this.held(this.first, MAX_ROWS, count);
      if (!this.whole) this.limit = Math.max(this.limit, n);
      else if (came > 0 || n < this.limit) this.limit = Math.max(1, n);
      if (came > 0) this.skip = count - until;
    }
    if (stays && came > 0 && this.skip) this.leave();
    this.count = count;
    this.skip = Math.max(0, Math.min(this.skip, count - 1));
    const until = count - this.skip;
    if (this.floor >= until) this.floor = 0;
    this.land(); // where the last frame sent the view
    this.stretch = null;
    return { limit: this.limit, skip: this.skip, floor: this.floor, until };
  }

  // What this frame draws: `users`, where the person's messages are among its elements;
  // `ids`, the row each element draws; `from`, how many rows come before them. Returns
  // the element to bring to the top edge now (a key asked, or a page turned and the row
  // that was read goes back there), TOP when the keys found no message in the page they
  // turned, or -1. `into` then says how many px of that row go above the edge.
  // `held`: what the rows are as a frame's children, for `held`. `until`: the first row
  // after what the frame holds: rows that stand behind the line of a run it draws are
  // not left out ("Show later (N newer)" counted them, and a click on it brought nothing).
  // `cut`: the frame's time ended it before its window was full.
  keyRow({ users, ids, from, until = null, held = null, cut = false }) {
    this.before = from;
    if (held) this.asDrawn = held;
    if (until !== null && this.count !== null)
      this.skip = Math.max(0, Math.min(this.skip, this.count - until));
    // Whether the window can be held to this frame's first row (`window`): the frame
    // drew all of its window, down to the conversation's end, and what it drew is what
    // the count of children says of the rows from that first row on. Asked only of a
    // view that does not go after the end: one walk of the frame's rows.
    this.whole =
      Boolean(this.asDrawn) &&
      !cut &&
      !this.skip &&
      this.count !== null &&
      (!this.following || this.kept) &&
      this.held(this.first, MAX_ROWS + 1, this.count).n === ids.length;
    this.userIds = users.map(i => ids[i]);
    this.into = 0;
    if (this.keyId !== null && !this.userIds.includes(this.keyId)) {
      this.keyId = null;
      if (this.following) this.wantEnd = true; // the room under the end goes
    }
    const walk = this.walk;
    this.walk = null;
    if (walk) {
      const here =
        walk.of === null ? this.userIds.length : this.userIds.indexOf(walk.of);
      const id = (here < 0 ? null : this.userIds[here + walk.dir]) ?? null;
      this.keyId = id;
      if (id !== null) this.bring = { id, into: 0 };
      else if (walk.dir > 0) {
        // No message of the person in the rows that came: on to the end, when they are
        // its rows.
        if (!this.skip) this.follow();
      } else {
        this.sent.push(0);
        return TOP;
      }
    }
    const bring = this.bring;
    this.bring = null;
    const row = bring ? ids.indexOf(bring.id) : -1;
    if (row >= 0) this.into = Math.max(0, Math.round(bring.into));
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
  // draws, `keys[i]` what child i is, row or not (see `sizes`). Each says its height
  // after the layout when that is news. The last one is the room under the end: its
  // height is the one `endHeight` gave.
  children(n, names = [], keys = []) {
    this.keys = keys;
    this.heights = Array.from({ length: n }, (_, i) => this.sizes.get(keys[i]));
    if (n) this.heights[n - 1] = END + this.extra;
    this.names = names;
    // The row this frame brings to the top edge is where the person reads from here on.
    const id = this.stretch === null ? null : names[this.stretch];
    if (id != null) this.spot = { id, into: this.into };
    // What the person did took the row they read from the frame (a run folded over it,
    // a page turned away from it): where the view comes to rest is where they read
    // (`rest`). (Kept, the view jumped to that row when it was drawn again: a run folded
    // from a later page of it, then unfolded, and the line that was clicked was gone
    // from under the pointer.)
    else if (this.pinned && this.spot && !names.includes(this.spot.id)) this.spot = null;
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
    const busy = this.stretch !== null || this.bring || this.walk;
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
    if (this.chasing) this.spot = null;
    else if (!this.spot) this.mark();
    return { redraw: this.following !== was || this.wantEnd, again: false };
  }

  // The frame is described; `drawn` says in a word what it holds. `ask`: send the kit to
  // the end. While following, a frame whose rows differ from the last one's asks again:
  // rows drawn late (a long conversation fills in over a few frames) and rows that grew
  // push the end away; a frame with the same rows leaves the view where it is. `settle`:
  // start asking again for a while (`settleSoon`). `check`: start the timer that calls
  // `rest`.
  drew(drawn) {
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
    return { ask, settle, check };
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
  // draw: the window's size starts over.
  rows(n = WINDOW) {
    this.whole = false;
    this.limit = n;
    this.base = n;
  }
}
