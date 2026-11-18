import { h_flex, Input, InputState } from 'gpui-base';
// The find bar (Ctrl+F; Cmd+F on macOS): looks through the whole conversation, not only
// the rows drawn now. find.js says where the text is; this goes there and marks the row.
//
// Going to a row takes three things, because the kit can only bring a direct child of the
// scroll area into sight and the transcript draws a window of rows: what hides the text is
// unfolded (a run of quiet steps, a tool call, a thought, "show more"); the window is moved
// over the row when the row is outside it; and the frame that draws the row gives it the
// view's height for that one frame, as the scroll keys do, which puts it at the top edge.
//
// Nothing here runs while the bar is closed: `view.find` is null then.
import { div } from 'gpui-kit';
import { window as appWindow } from 'herdr';

import {
  createFinder,
  searchSome,
  standAt,
  startSearch,
  stops,
} from './find.js';
import { foldRuns } from './transcript.js';
import { COLUMN, SIZE, icon, iconButton } from './ui.js';

const BAR = 'MyClaudeFind';
const ACTIONS = {
  next: 'my_claude_find_next',
  prev: 'my_claude_find_prev',
  close: 'my_claude_find_close',
  again: 'my_claude_find_again',
};
const SLICE_MS = 8; // of reading rows at a time, so a long conversation does not hold up the pane
const NEAR = 5; // rows below the row gone to at first: with it, the six recentRows always draws
const AFTER = 15; // and once it is in sight
const CUTS = 5; // frames that may run out of time above it before the window starts at it
const TRIES = 30; // frames spent on one row at most
const SETTLE_MS = 900; // how long the rows above it may still be taking their height
const AGAIN_MS = 150;
const FAR = 1e6; // further from the end than the wheel will scroll back by itself
let keysBound = false;

// The key that opens the bar, as a binding and a key event spell it.
export const findKeystroke = () =>
  appWindow()?.platform === 'macos' ? 'cmd-f' : 'ctrl-f';

function bindKeys(cx) {
  if (keysBound) return;
  const context = `${BAR} > Input`;
  cx.bind_keys([
    { keystroke: 'enter', action: ACTIONS.next, context },
    { keystroke: 'shift-enter', action: ACTIONS.prev, context },
    { keystroke: 'down', action: ACTIONS.next, context },
    { keystroke: 'up', action: ACTIONS.prev, context },
    { keystroke: 'escape', action: ACTIONS.close, context },
    { keystroke: findKeystroke(), action: ACTIONS.again, context },
  ]);
  keysBound = true;
}

function makeInput(v) {
  const input = InputState.new({ placeholder: 'Find in the conversation' });
  input.on('change', (_e, cx) => {
    if (v.find && input.value() !== v.find.query) runFind(v, cx);
  });
  // While the field has the keyboard, the pane must not take its keys for the box.
  input.on('focus', () => {
    v.fieldFocus = input;
  });
  input.on('blur', () => {
    if (v.fieldFocus === input) v.fieldFocus = null;
  });
  return input;
}

// Opens the bar, or goes back to its field; with `text`, looks for that.
export function openFind(v, cx, text) {
  if (!v.ready) return;
  bindKeys(cx);
  v.sheet = null;
  // The field is kept when the bar closes: it opens again with what was looked for last.
  const input = (v.findInput ??= makeInput(v));
  if (!v.find) {
    const f = {
      input,
      finder: createFinder({ key: v.key, cwd: v.cwd ?? null }),
      query: null,
      scan: null, // a search under way
      how: 'go',
      busy: false, // it took more than one piece: the count is not known yet
      rev: -1, // the conversation's state when it was searched
      stops: [], // one per row that holds the text, top to bottom
      at: -1, // which of them the search stands on, or would first
      now: null, // the stop it stands on
      marks: new Set(), // the ids of the rows that hold the text
      opened: [], // what was unfolded for `now`: [id, how it was]
      want: null, // the row to bring to the top edge: see findProbe
      pending: 0, // steps asked for while a search was under way
      mark: id =>
        f.now && (f.now.row === id || f.now.inner.includes(id))
          ? 'now'
          : f.marks.has(id)
            ? 'hit'
            : null,
    };
    v.find = f;
    // The bar takes a line from the view: the end is asked for again.
    if (v.stick) v.wantEnd = true;
  }
  if (text !== undefined) input.set_value(text);
  const typed = input.value();
  // What was looked for last is counted and marked again; the view moves at the first
  // step, not for opening the bar.
  if (typed !== v.find.query) runFind(v, cx, text === undefined ? 'quiet' : 'go');
  input.set_selected_range({ start: 0, end: typed.length });
  input.focus();
  cx.timer.after(40, () => {
    if (v.find) input.focus();
  });
  cx.notify();
}

export function closeFind(v, cx) {
  if (!v.find) return;
  v.find = null;
  if (v.fieldFocus === v.findInput) v.fieldFocus = null;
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
  f.anchor = f.now
    ? f.now.index
    : v.stick
      ? rows.length
      : (v.findAt ?? rows.length);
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
  f.marks = new Set();
  for (const stop of f.stops) {
    f.marks.add(stop.row);
    for (const id of stop.inner) f.marks.add(id);
  }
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
  } else if (
    f.now &&
    f.now.row === stand.row &&
    f.now.open.join('\n') === stand.open.join('\n')
  ) {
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

// What the last stop unfolded goes back to how it was, unless the person changed it since.
function fold(v, f) {
  for (const [id, had] of f.opened) {
    if (v.open.get(id) !== true) continue;
    if (had === undefined) v.open.delete(id);
    else v.open.set(id, had);
  }
  f.opened = [];
}

function goTo(v, cx, stop) {
  const f = v.find;
  const rows = v.session.state.items;
  fold(v, f);
  const ids = [...stop.open];
  const run = foldRuns(rows).find(
    r => r.start <= stop.index && stop.index <= r.end
  );
  if (run) ids.push(run.id);
  for (const id of ids) {
    f.opened.push([id, v.open.has(id) ? v.open.get(id) : undefined]);
    v.open.set(id, true);
  }
  f.now = stop;
  v.findAt = stop.index;
  // As when scrolling by keys, the view stops following the end; and the wheel's own
  // count of how far it is from there must not bring it back after a few notches.
  v.userScrolled();
  v.away = Math.max(v.away, FAR);
  v.keyAt = null;
  v.room = true;
  v.floor = 0;
  f.want = {
    row: stop.row,
    index: stop.index,
    away: v.away,
    tries: 0,
    cuts: 0,
    grown: false,
    since: null, // when it was first drawn
    next: 0, // not looked at again before this
  };
  cx.notify();
}

// Called while the pane draws: which of this frame's rows to bring to the top edge, or -1.
// `view` is what recentRows drew of the rows before `until`.
//
// A row that was not drawn is outside the window: the window is moved to end just below
// it, near enough to be drawn whatever the rows cost, and another frame asked for. Once
// drawn, the row is brought to the top edge in every frame that changes what is above it:
// the window gets more rows below it, rows drawn for the first time take the frame's time
// (so fewer of them are drawn above it, then more), and long text takes its height a
// moment after its frame. All of that happens out of sight, above the edge.
//
// Where rows are heavy the frame's time keeps ending among the rows above, at another row
// each frame, and the row would not stay where it is put once this stops. The window then
// starts at the row (`view.floor`) and is short enough to be drawn whatever it costs.
export function findProbe(v, view, until, cx) {
  const f = v.find;
  const want = f?.want;
  if (!want) return -1;
  // The wheel moved since: the view is the person's.
  if (v.away !== want.away) {
    f.want = null;
    return -1;
  }
  const now = Date.now();
  const at = view.ids.indexOf(want.row);
  // Between two looks the row is held where it is: every frame puts it at the edge.
  if (now < want.next) return at;
  const again = ms => {
    want.next = now + ms;
    cx.timer.after(ms + 5, cx => cx.notify());
  };
  const last = v.session.state.items.length - 1;
  const near = Math.max(0, last - want.index - NEAR);
  const pinned = v.floor === want.index;
  want.tries += 1;
  if (at < 0 || want.tries > TRIES) {
    if (want.tries > TRIES) f.want = null;
    else {
      v.skip = near;
      again(0);
    }
    return at;
  }
  want.since ??= now;
  if (view.cut && !pinned) {
    want.cuts += 1;
    if (want.cuts > CUTS) {
      v.floor = want.index;
      v.skip = near;
      again(0);
    } else again(40);
  } else if (!pinned && !want.grown) {
    // More rows below it now that it is in sight: they do not move it.
    want.grown = true;
    v.skip = Math.min(v.skip, Math.max(0, last - want.index - AFTER));
    again(40);
  } else if (pinned || now - want.since > SETTLE_MS) f.want = null;
  else again(AGAIN_MS);
  return at;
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
          : `${n} ${n === 1 ? 'match' : 'matches'}`;
  const button = (name, glyph, tip, onClick) =>
    iconButton(`${v.key}-find-${name}`, glyph, t, onClick, {
      size: 22,
      glyph: 12,
    }).tooltip(tip);
  return h_flex()
    .id(`${v.key}-find`)
    .w_full()
    .flex_none()
    .justify_center()
    .border_b(1)
    .border_color(t.line)
    .child(
      h_flex()
        .w_full()
        .max_w(COLUMN)
        .h(36)
        .px(20)
        .gap(6)
        .items_center()
        .child(icon('search', 13, t.dim))
        .child(
          div()
            .id(`${v.key}-find-field`)
            .flex_1()
            .min_w(0)
            .cursor_text()
            .key_context(BAR)
            .on_action(ACTIONS.next, (_e, cx) => stepFind(v, 1, cx))
            .on_action(ACTIONS.prev, (_e, cx) => stepFind(v, -1, cx))
            .on_action(ACTIONS.close, (_e, cx) => closeFind(v, cx))
            .on_action(ACTIONS.again, () =>
              f.input.set_selected_range({
                start: 0,
                end: f.input.value().length,
              })
            )
            // The click is the field's own: the pane around it would take the keyboard.
            .on_mouse_down('left', (_e, cx) => {
              cx.stop_propagation();
              f.input.focus();
              cx.timer.after(40, () => {
                if (v.find === f) f.input.focus();
              });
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
        .child(
          button('close', 'x', 'Close (Esc)', (_e, cx) => closeFind(v, cx))
        )
    );
}
