// Where the transcript's view stands: which rows are drawn, whether the view follows the
// conversation's end, how far from it the person went. Pure: this decides, the pane does
// (scroll_to_item, timers, redraws), so it runs under node for the tests.
//
// The kit has no scroll position to read. It brings a direct child of the scroll area into
// sight with the smallest movement, and it says when the wheel turned. So:
// - the distance from the end is counted from the wheel, within what the children's
//   heights leave to scroll;
// - a jump (a key, a find, "Show earlier") leaves the distance unknown until the wheel
//   next turns: it is then what lies under the child the jump put at the top edge;
// - long text takes its height after the frame that describes it, so the end is asked for
//   again a few times after the rows last changed.
//
// What holds whatever was called, and what test/scroll.test.mjs checks:
// - following means the conversation's own end: no newer rows left out, no row a find
//   started the window at, no room kept under the end, no walk by keys, no distance;
// - the end is asked for only while following;
// - the distance is never more than there is to scroll.

export const WINDOW = 40; // rows drawn from the end; "Show earlier" adds as many
export const MAX_ROWS = 80; // more than this in one frame is too slow: older rows are paged
const FEWEST = 16; // a slow frame never leaves fewer rows than this
const AT_END = 4; // px: nearer to the end than this is at the end
const END = 20; // px of room under the last row
const SETTLE_MS = 1000; // how long after the rows last changed the end is asked for again

const sum = (heights, from = 0) => {
  let all = 0;
  for (let i = from; i < heights.length; i += 1) all += heights[i] ?? 0;
  return all;
};

export class Scroll {
  constructor() {
    // The window: at most `limit` rows, ending `skip` rows before the conversation's last
    // (newer ones are left out while the person reads further back than one frame can
    // draw), and never starting before row `floor` (a find starts the window at its row,
    // so that nothing above the row can push it away).
    this.limit = WINDOW;
    this.skip = 0;
    this.floor = 0;
    // The end has a view's height of room under it, for a find's row to reach the top.
    this.room = false;
    this.extra = 0; // px the room under the end is taller by, as last drawn
    this.following = true;
    // px from the bottom of what is drawn (the room under the end included), by the wheel;
    // not known while `from` is set.
    this.away = 0;
    this.from = null; // the child a jump put at the top edge
    this.keyAt = null; // which of the person's messages drawn the keys are on
    this.probe = false; // the next frame brings that message to the top edge
    this.wantEnd = false; // the next frame asks the kit for the end
    this.moves = 0; // how often the person moved the view: see `moved`
    this.at = null; // the row a find last went to
    this.heights = []; // each child of the scroll area, as the layout reports it
    this.count = null; // rows in the conversation when the window was last asked for
    this.users = 0; // the person's messages among the rows drawn
    this.drawn = null; // what the last frame drew, in a word
    this.settleDue = 0;
    this.settleArmed = false;
    this.settling = false; // the next frame was asked for by the settle timer
  }

  // -- following and leaving ---------------------------------------------------------------

  // To the conversation's end, to stay: whatever held the view elsewhere is let go (the
  // rows paged out, a find's window and room, the walk by keys). The next frame asks the
  // kit for the end, when its last child is known.
  follow() {
    this.following = true;
    this.away = 0;
    this.from = null;
    this.keyAt = null;
    this.probe = false;
    this.skip = 0;
    this.floor = 0;
    this.room = false;
    this.wantEnd = true;
    this.moves += 1;
  }

  // The view left the end by something other than the wheel (a key, a find, a fold): how
  // far is not known yet. `child` is what was brought to the top edge, the first child
  // when nothing says; `atTop` names it later for a jump that happens while drawing.
  detach(child = null) {
    this.leave();
    this.from = child ?? 0;
  }

  // No longer following, wherever the view is: nothing sends it to the end from here on.
  leave() {
    this.following = false;
    this.wantEnd = false;
  }

  // While drawing: this child is given the view's height and brought into sight, which
  // puts it at the top edge.
  atTop(child) {
    if (this.from !== null) this.from = child;
  }

  // The wheel turned by `dy` (up is positive) in a view `viewH` tall. True when the view
  // started or stopped following: the "Latest" button comes and goes with it.
  wheel(dy, viewH) {
    const most = Math.max(0, sum(this.heights) - viewH);
    if (this.from !== null) {
      // After a jump: the rows from the one at the top edge down, less a view.
      this.away = Math.max(0, sum(this.heights, this.from) - viewH);
      this.from = null;
    }
    // Never further than there is to scroll: without that bound, wheeling past the top
    // was counted too, and the end was never "reached" again.
    this.away = Math.min(most, Math.max(0, this.away + dy));
    this.moves += 1;
    // The bottom of the rows drawn is the conversation's end only when nothing newer is
    // paged out.
    const atEnd = this.away < AT_END && !this.skip;
    if (atEnd === this.following) return false;
    if (atEnd) this.follow();
    else this.leave();
    return true;
  }

  // Scrolling from the keyboard. The kit can only bring a child of the scroll area into
  // sight, so the keys go by the person's messages: "prev", "next", "top", "bottom".
  // Returns "top" when the pane is to send the view to its first child now; a message is
  // brought to the top edge by the next frame (`keyRow`), the end by `follow`.
  key(what) {
    if (what === 'bottom') {
      this.follow();
      return null;
    }
    this.detach();
    this.moves += 1;
    const at = (this.keyAt ?? this.users) + (what === 'prev' ? -1 : 1);
    if (what === 'top' || !this.users || at < 0) {
      this.keyAt = null;
      return 'top';
    }
    if (at >= this.users) {
      this.follow();
      return null;
    }
    this.keyAt = at;
    this.probe = true;
    return null;
  }

  // "Show earlier" and "Show later". Earlier: a window more of rows, up to what a frame
  // can draw, then the window slides back and leaves the newest out. A find's floor goes
  // with the same click. The rows come above what was drawn, so the view is at their top:
  // as far from the end as it can be. Later: the window slides forward again, and follows
  // once nothing is left out.
  page(where) {
    this.moves += 1;
    if (where === 'earlier') {
      this.floor = 0;
      if (this.limit < MAX_ROWS)
        this.limit = Math.min(MAX_ROWS, this.limit + WINDOW);
      else this.skip += WINDOW;
      this.detach(0);
      return;
    }
    this.skip = Math.max(0, this.skip - WINDOW);
    if (!this.skip) this.follow();
  }

  // Whether the "Latest" button shows.
  get latest() {
    return !this.following;
  }

  // -- the find bar ------------------------------------------------------------------------

  // A find is about to bring row `index` to the top: the view leaves the end and the
  // walk by keys. Returns what `moved` takes, to tell whether the person moved the view
  // before the find was done with it.
  goTo(index) {
    this.detach();
    this.keyAt = null;
    this.probe = false;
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
    this.leave();
    this.room = true;
  }

  // A find's row is outside the rows drawn, or rows keep coming: the window starts at row
  // `index` and ends `below` rows under it.
  holdAt(index, below) {
    this.leave();
    this.floor = index;
    this.skip = Math.max(0, (this.count ?? 0) - 1 - index - below);
    this.room = false;
  }

  // The find bar closed: the room it kept under the end goes, and the kit keeps the view
  // within what is left, so the bottom is that much nearer: at the end, the view follows
  // again. The window stays where the find put it (rows drawn again above what the person
  // looks at would move it): "Show earlier", "Latest" or the wheel reaching the end let
  // go of it.
  release(viewH) {
    if (!this.room) return;
    this.room = false;
    if (this.endRoom) return; // a walk by keys keeps the room
    if (this.from !== null) {
      const under = sum(this.heights, this.from);
      if (!under) return; // not laid out yet: the wheel's next turn works it out
      this.away = under - viewH;
      this.from = null;
    }
    this.away = Math.max(0, this.away - this.extra);
    if (this.away < AT_END && !this.skip) this.follow();
  }

  // The row a new search starts from: the end while following, else where a find last went.
  anchor(count) {
    return this.following ? count : (this.at ?? count);
  }

  // -- drawing -----------------------------------------------------------------------------

  // What to draw of a conversation of `count` rows: at most `limit` rows before row
  // `until`, none before `floor`. Rows that came while newer ones are left out join them:
  // what is read stays in place.
  window(count) {
    if (this.skip > 0 && this.count !== null && count > this.count)
      this.skip += count - this.count;
    this.count = count;
    this.skip = Math.max(0, Math.min(this.skip, count - 1));
    const until = count - this.skip;
    if (this.floor >= until) this.floor = 0;
    return { limit: this.limit, skip: this.skip, floor: this.floor, until };
  }

  // `users`: where the person's messages are among the elements this frame draws. Returns
  // the one a key asked to bring to the top edge, or -1.
  keyRow(users) {
    this.users = users.length;
    if (this.keyAt !== null && this.keyAt >= users.length) this.keyAt = null;
    const row = this.probe && this.keyAt !== null ? users[this.keyAt] : -1;
    this.probe = false;
    return row;
  }

  // While the keys walk the messages, the end has room for the last one to reach the top;
  // the same for the row a find went to.
  get endRoom() {
    return this.keyAt !== null || this.room;
  }

  // How tall this frame draws the room under the last row, in a view `viewH` tall.
  endHeight(viewH) {
    this.extra = this.endRoom ? Math.max(0, viewH - END) : 0;
    return END + this.extra;
  }

  // The scroll area has `n` children this frame; each says its height after the layout.
  children(n) {
    this.heights.length = n;
  }

  sized(child, height) {
    if (child < this.heights.length) this.heights[child] = height;
  }

  // The frame is described; `drawn` says in a word what it holds. `ask`: send the kit to
  // the end. While following, a frame whose rows differ from the last one's asks again:
  // rows drawn late (a long conversation fills in over a few frames) and rows that grew
  // push the end away; a frame with the same rows leaves the view where the person may
  // have dragged it. `settle`: start asking again for a while (`settleSoon`).
  drew(drawn) {
    const ask = this.following && (this.wantEnd || drawn !== this.drawn);
    const settle = ask && !this.settling;
    this.wantEnd = false;
    this.settling = false;
    this.drawn = drawn;
    return { ask, settle };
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
    const redraw = this.following;
    if (redraw) {
      this.wantEnd = true;
      this.settling = true;
    }
    const again = now < this.settleDue;
    if (!again) this.settleArmed = false;
    return { redraw, again };
  }

  // A frame that came close to the app's limit gets fewer rows next time.
  tighten() {
    if (this.limit > FEWEST) this.limit = Math.max(FEWEST, this.limit - 8);
  }

  // Another conversation in the pane (resumed, rewound), or a pane told how many rows to
  // draw: the window's size starts over.
  rows(n = WINDOW) {
    this.limit = n;
  }
}
