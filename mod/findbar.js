import { h_flex, Input, InputState } from 'gpui-base';
// The find bar (Ctrl+F; Cmd+F on macOS): looks through the whole conversation, not only
// the rows drawn now. find.js says where the text is; this goes there and marks the row.
//
// Going to a row: what hides the text is unfolded (a run of calls, a tool call, a
// thought, "show more"), then the row is brought to the top of the view. The kit can only
// bring a direct child of the scroll area into sight, and the transcript draws a window
// of rows, so there are two ways:
//
// - The row is among the rows drawn, and Claude is not working: it is given the view's
//   height for one frame, as the scroll keys do, which puts it at the top edge where it is.
// - Else (it is outside the window, the frames run out of time above it, or rows keep
//   coming): the window is made to start at the row (`holdAt` in scroll.js) and the view
//   is sent to the window's top. Nothing is above the row then but "Show earlier", so
//   nothing can push it away later.
//
// What has to stay true for the view to stay where it was put: a change in the shape of
// what the scroll area holds (a row unfolded, an element more around a row), or in the
// area's size, makes every long markdown text in it take no height for one layout pass,
// and the kit clamps the scroll position to that shorter content for good. So the bar
// floats over the transcript and takes no room from it, the marks are styles of the rows'
// own boxes, and a row that had to be unfolded is brought to the edge a second time.
//
// Nothing here runs while the bar is closed: `view.find` is null then.
import { div } from 'gpui-kit';
import { window as appWindow } from 'herdr';

import { keyedOn, keysOn } from './commands.js';
import {
  createFinder,
  searchSome,
  standAt,
  startSearch,
  stops,
} from './find.js';
import { plural } from './format.js';
import { bound } from './keymap.js';
import { CAPS, ids as names, pagesOpen } from './rowparts.js';
import { isBusy } from './store.js';
import { changes, foldRuns, turnFooter } from './transcript.js';
import { SIZE, alpha, focusSoon, icon, iconButton } from './ui.js';

const BAR = 'MyClaudeFind'; // the key context of the bar's field
const SLICE_MS = 8; // of reading rows at a time, so a long conversation does not hold up the pane
const NEAR = 5; // rows below the row a window starts at: few enough to be drawn in a frame or two
const AFTER = 15; // and when a frame has the time for them
const HEAVY_MS = 12; // a frame that took longer has no time to spare for more rows
const LOOKS = 12; // frames spent on bringing one row into sight at most
const UNDER = 46; // what the bar covers at the top of the view

// What the bar binds in its field on a platform: the keys the table has for it
// (commands.js KEYS, "find").
export function findBindings(platform) {
  return keysOn('find', platform).map(k => ({
    keystroke: k.keystroke,
    action: k.action,
    context: `${BAR} > Input`,
  }));
}

function bindKeys(cx) {
  bound(cx, 'find', cx => cx.bind_keys(findBindings(appWindow()?.platform)));
}

function makeInput(v) {
  const input = InputState.new({ placeholder: 'Find in the conversation' });
  input.on('change', (_e, cx) => findTyped(v, cx));
  // While the field has the keyboard, the pane must not take its keys for the box.
  return v.keyboard.field(input, { drawn: () => Boolean(v.find) });
}

// The field's text changed: looked for, unless it is what was looked for last. (Asked
// by the field's own word, and by whoever put a text into it: commands.js `pastesThere`.)
export function findTyped(v, cx) {
  if (v.find && v.find.input.value() !== v.find.query) runFind(v, cx);
}

// Opens the bar, or goes back to its field; with `text`, looks for that.
export function openFind(v, cx, text) {
  if (!v.ready) return;
  bindKeys(cx);
  v.sheet = null;
  // The field is kept when the bar closes: it opens again with what was looked for last.
  const input = (v.findInput ??= makeInput(v));
  v.find ??= {
    input,
    finder: createFinder({
      key: v.key,
      cwd: v.cwd ?? null,
      home: v.home ?? null,
      footer: turnFooter,
    }),
    query: null,
    scan: null, // a search under way
    how: 'go',
    busy: false, // it took more than one piece: the count is not known yet
    rev: -1, // the conversation's state when it was searched
    stops: [], // one per row that holds the text, top to bottom
    at: -1, // which of them the search stands on, or would first
    now: null, // the stop it stands on
    marks: new Set(), // the rows that hold the text, by id
    opened: [], // what was unfolded for `now`: [id, how it was, how it was left]
    want: null, // the row to bring into sight: see findProbe
    under: null, // the row at the top edge, where the bar floats: it gets room above it
    pending: 0, // steps asked for while a search was under way
  };
  if (text !== undefined) input.set_value(text);
  const typed = input.value();
  // What was looked for last is counted and marked again; the view moves at the first
  // step, not for opening the bar.
  if (typed !== v.find.query)
    runFind(v, cx, text === undefined ? 'quiet' : 'go');
  input.set_selected_range({ start: 0, end: typed.length });
  focusSoon(cx, input, () => Boolean(v.find));
  cx.notify();
}

export function closeFind(v, cx) {
  if (!v.find) return;
  // What the last stop unfolded goes back as it was. The row the find stood on may
  // go behind its run's line by that: the window is put around it, and the line
  // comes to where the row stood (scroll.js `around`). (The view kept its offset
  // from the content's top: with a run of forty calls folded away under it, it
  // showed whatever stood that far down then.)
  const folded = fold(v, v.find);
  v.find = null;
  v.pos.release();
  if (folded) v.pos.around();
  v.composer.focus();
  cx.notify();
}

// find, find:<text>, find:next, find:prev, find:close: the bar without keys.
export function findCommand(v, what, cx) {
  if (what === 'close') return closeFind(v, cx);
  if (what === 'next' || what === 'prev') {
    if (!v.find) openFind(v, cx);
    return stepFind(v, what === 'next' ? 1 : -1, cx);
  }
  openFind(v, cx, what || undefined);
}

// Searches for what the field holds. `how`: "go" to the nearest place (the words were
// typed); "quiet", only count and mark; "keep", the search is done again because rows came
// or changed, and stays where it stands.
function runFind(v, cx, how = 'go') {
  const f = v.find;
  const state = v.session.state;
  const rows = state.items;
  f.query = f.input.value();
  f.rev = state.rev;
  f.how = how;
  f.early = false;
  // It starts from where it stands; else from where the view is, which is the end while
  // the view follows the conversation.
  f.anchor = f.now ? f.now.index : v.pos.anchor(rows.length);
  f.scan = startSearch(f.finder, rows, f.query);
  pump(v, cx, f.scan);
}

function pump(v, cx, scan) {
  const f = v.find;
  if (!f || f.scan !== scan) return;
  if (!searchSome(scan, SLICE_MS)) {
    if (!f.busy && f.how !== 'keep') {
      // What was found for the words before is not what is looked for now.
      f.busy = true;
      f.stops = [];
      f.marks = new Set();
      f.at = -1;
      leave(v, f);
      cx.notify();
    }
    // Rows are read from the newest up, so the place to stand on first is known before
    // the whole conversation was read: go there now, count later.
    const near =
      f.how !== 'go' || f.early
        ? null
        : scan.back.find(list => list[0].index <= f.anchor);
    if (near) {
      f.early = true;
      goTo(v, cx, stops(near)[0]);
    }
    cx.timer.after(0, cx => pump(v, cx, scan));
    return;
  }
  f.scan = null;
  f.busy = false;
  f.stops = stops(scan.matches);
  f.marks = new Set(f.stops.map(stop => stop.row));
  f.at = standAt(f.stops, f.anchor);
  const stand = f.at >= 0 ? f.stops[f.at] : null;
  const steps = f.pending;
  f.pending = 0;
  if (!stand) leave(v, f);
  else if (f.now && f.now.row !== stand.row && f.how === 'keep') {
    // The row it stood on does not hold the text any more: the steps count from the
    // nearest one that does.
    f.now = null;
    if (steps) move(v, steps, cx);
  } else if (f.now && f.now.row === stand.row && sameOpen(f.now, stand)) {
    // Already there (it went ahead of the count, or more of the same words were typed).
    f.now = stand;
    if (steps) move(v, steps, cx);
  } else if (steps) {
    if (f.now) f.now = stand;
    move(v, steps, cx);
  } else if (f.how === 'go') goTo(v, cx, stand);
  cx.notify();
}

// Enter and the arrows: the next place the text is, or the one before; round at the ends.
export function stepFind(v, by, cx) {
  const f = v.find;
  if (!f || !f.query) return;
  if (f.scan) {
    f.pending += by;
    return;
  }
  // Rows came or changed since the search: it is done again first (only they are read).
  if (v.session.state.rev !== f.rev) {
    f.pending = by;
    return runFind(v, cx, 'keep');
  }
  move(v, by, cx);
}

function move(v, by, cx) {
  const f = v.find;
  const n = f.stops.length;
  if (!n) return;
  // Standing nowhere yet (the bar opened with words from before): the first step goes to
  // the nearest place, whichever way it was asked.
  if (f.now) f.at = (((f.at + by) % n) + n) % n;
  else f.at = Math.max(0, Math.min(f.at, n - 1));
  goTo(v, cx, f.stops[f.at]);
}

// Stands nowhere: nothing holds the text.
function leave(v, f) {
  fold(v, f);
  f.now = null;
  f.want = null;
}

// Whether two stops unfold the same things, as far down their long blocks.
const sameOpen = (a, b) =>
  a.open.join('\n') === b.open.join('\n') &&
  a.open.every(id => (a.pages?.[id]?.[0] ?? 0) === (b.pages?.[id]?.[0] ?? 0));

// What the last stop unfolded goes back to how it was, unless the person changed it
// since. True when something was folded.
function fold(v, f) {
  let changed = false;
  for (const [id, had, left] of f.opened) {
    if (v.open.get(id) !== left) continue;
    if (had === undefined) v.open.delete(id);
    else v.open.set(id, had);
    changed = true;
  }
  f.opened = [];
  return changed;
}

function goTo(v, cx, stop) {
  const f = v.find;
  const rows = v.session.state.items;
  let reshaped = fold(v, f);
  const ids = [...stop.open];
  const run = foldRuns(rows, changes(v), v.toolsOpen === true).find(
    r => r.start <= stop.index && stop.index <= r.end
  );
  if (run) ids.push(run.id);
  const pages = stop.pages ?? {};
  for (const id of ids) {
    if (pages[id]) continue;
    const had = v.open.has(id) ? v.open.get(id) : undefined;
    f.opened.push([id, had, true]);
    if (had !== true) reshaped = true;
    v.open.set(id, true);
  }
  // A long block is opened as many pages down as the text is. One the person has open
  // far enough, and not so far that the text has folded away above, stays as they left it.
  for (const [id, [least, most]] of Object.entries(pages)) {
    const had = v.open.has(id) ? v.open.get(id) : undefined;
    const now = pagesOpen(had);
    if (now >= least && now <= most) continue;
    const to = least || false;
    f.opened.push([id, had, to]);
    reshaped = true;
    v.open.set(id, to);
  }
  f.now = stop;
  f.want = {
    row: stop.row,
    index: stop.index,
    // As when scrolling by keys, the view stops following the end.
    since: v.pos.goTo(stop.index),
    // Rows were unfolded: where the row is put in that same frame is where it would be
    // without the long texts above it. It is put there once more, a moment later.
    twice: reshaped,
    step: null, // then "near", "more", "again", "timed": the window starts at the row
    looks: 0,
    next: 0, // not looked at again before this
  };
  cx.notify();
}

// A call of the conversation is brought to the top of the view with no bar open ("Show
// in conversation" in "Background work"), as it is: by the same frames as a find's row
// (`findProbe`), wherever in the conversation it is. It is not unfolded: an agent's steps
// were just read in the sheet, and a screen of them looks like the sheet again, not like
// the conversation the call stands in ("how do I get back?", 2026-11-19). A call inside
// an agent is a step of that agent: the agent's row is what comes into view, with what
// hides the step unfolded. `v.goal` holds what a find holds for its row (`want`) until
// it is there.
export function bringRow(v, cx, row) {
  const state = v.session.state;
  const opens = [];
  let top = row;
  for (let n = 0; top.parent && n < 8; n += 1) {
    const outer = state.tools.get(top.parent);
    if (!outer) break;
    const id = names.tool(v.key, outer);
    opens.push(id);
    const steps = outer.children ?? [];
    if (steps.indexOf(top) < steps.length - CAPS.steps) opens.push(names.steps(id));
    top = outer;
  }
  const rows = state.items;
  const index = rows.indexOf(top);
  if (index < 0) return false;
  if (v.find) closeFind(v, cx);
  for (const id of opens) v.open.set(id, true);
  const run = foldRuns(rows, changes(v), v.toolsOpen === true).find(r => r.start <= index && index <= r.end);
  if (run) v.open.set(run.id, true);
  // (What was unfolded: the rows' own views are told now, not a frame late. The scroll
  // is told by `goTo` below, which sets all that `userScrolled` would.)
  v.rows.refresh();
  v.goal = {
    want: {
      row: top.id,
      index,
      since: v.pos.goTo(index),
      twice: true, // rows were unfolded: see `goTo`
      step: null,
      looks: 0,
      next: 0,
    },
  };
  cx.notify();
  return true;
}

// Called while the pane draws: which of this frame's rows to give the view's height, so
// that it comes to the top edge, or -1. `view` is what recentRows drew.
export function findProbe(v, view, cx) {
  // (A row asked for with no bar open is brought the same way: `bringRow`.)
  if (v.goal && !v.goal.want) v.goal = null;
  const f = v.goal ?? v.find;
  const want = f?.want;
  if (!want) return -1;
  // The person moved the view since (the wheel, a key, a button): it is theirs.
  if (v.pos.moved(want.since)) {
    f.want = null;
    return -1;
  }
  const now = Date.now();
  if (now < want.next) return -1;
  const again = ms => {
    want.next = now + ms;
    cx.timer.after(ms + 5, cx => cx.notify());
  };
  want.looks += 1;
  if (want.looks > LOOKS) {
    f.want = null;
    return -1;
  }
  const at = view.ids.indexOf(want.row);
  if (want.step === null) {
    // While Claude works, rows come and change shape all the time: only a window that
    // starts at the row keeps it in place then.
    if (at >= 0 && v.pos.floor === null && !view.cut && !isBusy(v.session.state)) {
      // Among the rows drawn, and what is above it was drawn before: to the top edge,
      // where the bar is, so with room above it.
      f.under = want.row;
      v.pos.holdHere();
      if (want.twice) {
        want.twice = false;
        again(80);
      } else f.want = null;
      return at;
    }
    // The window starts at the row and ends just below it, to be drawn for sure. "Show
    // earlier" stands between the row and the bar, but not above the very first row.
    v.pos.holdAt(want.index, NEAR);
    f.under = want.index ? null : want.row;
    want.step = 'near';
    again(0);
    return -1;
  }
  // The window that starts at the row is what this frame draws: to its top.
  v.scroll.scroll_to_item(0);
  v.pos.atTop(0);
  if (want.step === 'near') {
    // More rows below the row do not move it.
    want.step = 'more';
    v.pos.holdAt(want.index, AFTER);
    again(40);
  } else if (want.step === 'more' || want.step === 'again') {
    // Not if they take the frame's time: the row is the first one it would leave out.
    // This frame draws them for the first time; how long the one after it took is what
    // counts.
    if (at < 0) {
      v.pos.holdAt(want.index, NEAR);
      f.want = null;
    } else {
      want.step = want.step === 'more' ? 'again' : 'timed';
      again(40);
    }
  } else {
    if (v.perf.render > HEAVY_MS) v.pos.holdAt(want.index, NEAR);
    f.want = null;
  }
  return -1;
}

// The box of a row, as the bar wants it: a row that holds the text has a line at its left
// edge, the one the search stands on a tint as well, and the row at the top edge, where
// the bar floats, room above it. Styles only (see the top of this file). `stretched`:
// this frame gives the box the view's height.
export function findMark(v, box, id, stretched) {
  const f = v.find;
  if (!id) return box;
  const color = v.t.accent;
  let el = box;
  if (f.now?.row === id)
    el = el.pl(17).border_l(3).border_color(color).bg(alpha(color, 0.08));
  else if (f.marks.has(id))
    el = el.pl(18).border_l(2).border_color(alpha(color, 0.45));
  if (f.under !== id) return el;
  // In the frame that puts the row at the edge the room is inside the box, which is what
  // is brought into sight; after it, above the box.
  return stretched ? el.pt(UNDER) : el.mt(UNDER);
}

export function findBar(v, t) {
  const f = v.find;
  const n = f.stops.length;
  const label = !f.query
    ? ''
    : f.busy
      ? 'Searching…'
      : !n
        ? 'No matches'
        : f.now
          ? `${f.at + 1} of ${n}`
          : plural(n, 'match', 'matches');
  const button = (name, glyph, tip, onClick) =>
    iconButton(`${v.key}-find-${name}`, glyph, t, onClick, {
      size: 22,
      glyph: 12,
    }).tooltip(tip);
  return h_flex()
    .id(`${v.key}-find`)
    .absolute()
    .top(8)
    .right(24)
    .w(Math.max(260, Math.min(380, (v.size.width || 800) - 48)))
    .h(34)
    .pl(10)
    .pr(6)
    .gap(6)
    .items_center()
    .rounded(10)
    .bg(t.popover ?? t.surface)
    .border_1()
    .border_color(t.line)
    .shadow_md()
    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
    .child(icon('search', 13, t.dim))
    .child(
      div()
        .id(`${v.key}-find-field`)
        .flex_1()
        .min_w(0)
        .cursor_text()
        .key_context(BAR)
        .when(true, el => keyedOn(el, 'find', appWindow()?.platform, v))
        // The click is the field's own: the pane around it would take the keyboard.
        .on_mouse_down('left', (_e, cx) => {
          cx.stop_propagation();
          focusSoon(cx, f.input, () => v.find === f);
        })
        .child(
          Input.new(f.input)
            .h(24)
            .w_full()
            .text_size(SIZE.small)
            .text_color(t.foreground)
        )
    )
    .child(
      div()
        .flex_none()
        .px(4)
        .text_size(SIZE.tiny)
        .text_color(f.query && !f.busy && !n ? t.bad : t.dim)
        .child(label)
    )
    .child(
      button('prev', 'arrow-up', 'Previous (Shift+Enter)', (_e, cx) =>
        stepFind(v, -1, cx)
      )
    )
    .child(
      button('next', 'arrow-down', 'Next (Enter)', (_e, cx) =>
        stepFind(v, 1, cx)
      )
    )
    .child(button('close', 'x', 'Close (Esc)', (_e, cx) => closeFind(v, cx)));
}
