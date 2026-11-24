// What covers the transcript for a moment, and the one way to open, close, draw, size and
// key it. What each sheet shows is in sheets.js and screens.js; they add their entries here.
//
// A sheet is an entry of SHEETS, under its name:
//   title           its heading: text, or (v) => text
//   ask             the request whose answer it shows: asked when it opens, the answer is
//                   `sheet.data` (`wait`: seconds for it; `took(v, sheet)`: after it came)
//   load(v, cx, sheet)  instead of `ask`: whatever else it reads when it opens
//   body(v, t)      what it shows
//   actions(v, t)   buttons in its head
//   key(v, e, cx)   its keys, besides Esc
//   unfolds         true where Ctrl+O unfolds in it as in the conversation: the pane's
//                   bound key, which is nothing under any other sheet (commands.js KEYS)
//   tick(v, cx)     once a second while it is open
//   wide            true for a wider sheet (code, a diff)
//   bare(v)         true when the body sizes and scrolls itself (the code view)
//   keyboard        false when the keyboard stays in the box
//   field(v)        the field it is typed in, where the sheet is one: the keyboard it is
//                   handed goes there (`focusSheet`)
//   waiting, failed, tells   its words while it reads, when it cannot, and for what a
//                   sleeping conversation cannot tell
//
// While one is open, v.sheet = { what, pick, kept, shownAt, …its own state }:
//   pick   the row of its list the arrows are on
//   kept   what it keeps from one opening to the next, for as long as the pane lives
//   shownAt   when it opened, or when what it read took the place of its waiting words
//   keyboard  false in what it was opened with: this opening leaves the keyboard where it
//             is (a sheet that opens by itself, while someone types), until the sheet is
//             handed it (`focusSheet`)
//   loading, asleep, error   where its reading stands: drawn here, the same for every sheet
//
// Nothing here wakes a sleeping conversation by itself. What the pane or the bridge knows
// is shown at once; what only a running Claude Code can tell is asked of one that runs,
// and a sheet that needs it says so and offers to wake it. One that went to a terminal is
// not offered that: only the person's own message brings it back.
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { BACK_BY_MESSAGE } from './transport.js';
import { SIZE, alpha, iconButton, roomy, textButton, viewHeight } from './ui.js';

export const SHEETS = {};

export function defineSheets(entries) {
  Object.assign(SHEETS, entries);
}

const entryOf = v => SHEETS[v.sheet?.what] ?? null;
const loaderOf = entry => entry.load ?? (entry.ask ? askSheet : null);
const waitingOf = entry =>
  entry.waiting ?? (entry.ask ? 'Asking Claude Code…' : null);

// Opens the sheet `what` with `state` as its own. One that is given its `data` has
// nothing to ask for.
export function openSheet(v, what, state, cx) {
  const entry = SHEETS[what];
  if (!entry) return null;
  const sheet = {
    what,
    pick: 0,
    kept: (v.kept[what] ??= {}),
    shownAt: Date.now(),
    ...state,
  };
  const load = 'data' in sheet ? null : loaderOf(entry);
  const waits = Boolean(load && waitingOf(entry));
  sheet.loading = waits;
  v.sheet = sheet;
  if (sheetTakes(v)) v.keyboard.sheet.focus();
  cx.notify();
  if (load)
    cx.spawn(async cx => {
      try {
        await load(v, cx, sheet);
      } catch (e) {
        sheet.error = String(e?.message ?? e);
      }
      sheet.loading = false;
      if (waits) arrived(sheet);
      cx.notify();
    });
  return sheet;
}

// Whether the open sheet takes the keyboard: not one whose keyboard stays in the box, nor
// one that opened by itself while the keyboard was elsewhere.
export const sheetTakes = v => entryOf(v)?.keyboard !== false && v.sheet?.keyboard !== false;

// Whether the open sheet is one Ctrl+O unfolds in (`unfolds`).
export const sheetUnfolds = v => entryOf(v)?.unfolds === true;

// The keyboard to the open sheet, later than its opening (the app handed it to the pane,
// a message brought the folder question up again). Its first moment begins again, as a
// card's does (asks.js `focus`): a key on its way was meant for where the keyboard was.
// A sheet that is a field to type in (`field`: /rename) has the keyboard there, as when
// it opened: on the sheet itself what was typed went nowhere until a click in the field.
export function focusSheet(v) {
  v.sheet.shownAt = Date.now();
  v.sheet.keyboard = true;
  (entryOf(v)?.field?.(v) ?? v.keyboard.sheet).focus();
}

// What a sheet read is shown from here on, where its waiting words stood: its first
// moment begins again. Over a slow link the rows of a list come seconds after the sheet,
// and an Enter that landed as they appeared picked the first of them unseen. (A sheet
// that draws what it has from the start, as the rewind of one message does while its
// files are looked at, has nothing new to pick: its moment is the one of its opening.)
function arrived(sheet) {
  sheet.shownAt = Date.now();
}

// Whether the open sheet is in its first moment (a card's: asks.js FRESH_MS), counted
// from when it opened, when what it read was shown (`arrived`) or, later, from when it
// was handed the keyboard. Nothing is picked in it, in any sheet: the Enter or digit on
// its way was meant for what was there before.
// Asked for every key in `sheetKey`, and by what a sheet takes besides its keys (the
// folder question's button, the field of /rename).
export const freshSheet = v => v.asks.freshSince(v.sheet.shownAt);

// Closed, and the keyboard is back in the box. (A sheet is open for as long as v.sheet
// holds it: where something else takes the keyboard next, dropping v.sheet is all of it.)
export function closeSheet(v, cx) {
  v.sheet = null;
  v.composer.focus();
  cx.notify();
}

// Asked for again while it is open, a sheet closes.
export function toggleSheet(v, what, state, cx) {
  if (v.sheet?.what === what) return closeSheet(v, cx);
  return openSheet(v, what, state, cx);
}

// The sheet's question to Claude Code. A conversation that sleeps is left asleep unless
// `wake` (the sheet's own "Wake it and ask").
export async function askSheet(v, cx, sheet, wake = false) {
  const entry = SHEETS[sheet.what];
  Object.assign(sheet, {
    loading: true,
    asleep: false,
    handedOff: false,
    error: null,
  });
  cx.notify();
  const got = await v.session.ask(entry.ask, { wait: entry.wait ?? 20, wake });
  sheet.loading = false;
  arrived(sheet);
  if (got.asleep)
    Object.assign(sheet, {
      asleep: true,
      handedOff: got.handedOff,
      since: v.session.state.run.spawnedAt ?? null,
    });
  else if (got.error) sheet.error = got.error;
  else {
    sheet.data = got.data;
    entry.took?.(v, sheet);
  }
  cx.notify();
}

export function sheetTick(v, cx) {
  const sheet = v.sheet;
  // The conversation it found asleep runs again (a message was sent, another pane woke
  // it): what it wanted to ask can be asked now.
  if (sheet?.asleep && !sheet.loading && wokeSince(v, sheet))
    cx.spawn(async cx => askSheet(v, cx, sheet));
  entryOf(v)?.tick?.(v, cx);
}

// True once Claude Code was started after the sheet found the conversation asleep.
export function wokeSince(v, sheet) {
  const started = v.session.state.run.spawnedAt ?? null;
  return started !== null && started !== sheet.since;
}

// -- keys ----------------------------------------------------------------------------------------

export function sheetKey(v, e, cx) {
  if (e.key === 'escape') {
    cx.stop_propagation();
    return closeSheet(v, cx);
  }
  // A key that is held down picks nothing in any sheet: the Enter that ran the command
  // which opened it repeats for as long as it is down (asks.js `repeat`). Nor does a key
  // in the sheet's first moment (`freshSheet`): asked here for every sheet, and by none
  // of them again.
  // And the key that picks may still be down when what it picked takes the keyboard
  // elsewhere, or when the first moment is over: said here for every sheet, of every
  // such key (asks.js `goesDown`). (Enter on a row of the earlier conversations closed
  // the list and gave the box the keyboard: held, its repeat sent the draft.)
  // (Not of a digit typed in a field of the sheet: a printable key going down reaches
  // the field's ancestors too, and it is the field's character, nobody's pick: said
  // as a press, the second "1" of "v11" typed fast was the first one's repeat. Only
  // asked there, as a card asks on a form.)
  const typing = e.key !== 'enter' && v.keyboard.place() === 'field';
  const held = picks(e) && (typing ? v.asks.repeat(e.key) : !v.asks.goesDown(e.key));
  if (picks(e) && (held || Boolean(e.is_held) || freshSheet(v))) return cx.stop_propagation();
  return entryOf(v)?.key?.(v, e, cx);
}

// Whether a key is one that picks a row of a list: Enter, or a row's digit.
export const picks = e => e.key === 'enter' || /^[1-9]$/.test(e.key);

// Up and down in a sheet's list of `count` rows: true when the key was one of them.
export function walked(v, e, count, cx) {
  if (e.key !== 'down' && e.key !== 'up') return false;
  v.sheet.pick = (v.sheet.pick + (e.key === 'down' ? 1 : -1) + count) % count;
  cx.notify();
  return true;
}

// -- small parts the bodies share ----------------------------------------------------------------

// What /continue says and /resume shows where the folder has no other conversation.
export const NO_EARLIER = 'No earlier conversation in this folder.';

export function quiet(t, text) {
  return div().p(16).text_size(SIZE.small).text_color(t.dim).child(text);
}

// Name and value, one under the other: the value wraps. `key` tells two lists of one
// sheet apart; `name` is the width of the names, `pad` the air above and below.
// A click on a row copies its value (the conversation's id, a folder, a version): what
// the pane draws itself takes no selection (the kit gives that to its own text view
// alone), and a fact was something to read off the screen and type again. The row
// answers the pointer, and says "Copied" for a moment. A row of three copies its third
// (a fault's trace, where the row shows its first line).
export function factRows(v, t, key, rows, { name = 150, pad = 8 } = {}) {
  return v_flex()
    .w_full()
    .px(12)
    .py(pad)
    .gap(4)
    .children(
      rows.map(([label, value, copies = value], index) => {
        const id = `facts-${key}-${index}`;
        const copied = v.copied === id;
        return h_flex()
          .id(`${v.key}-${id}`)
          .w_full()
          .gap(12)
          .items_start()
          .rounded(4)
          .cursor_pointer()
          .hover(s => s.bg(t.hover))
          .on_click((_e, cx) => v.copy(id, String(copies), cx))
          .text_size(SIZE.small)
          .child(div().w(name).flex_none().text_color(t.dim).child(label))
          .child(div().flex_1().min_w(0).text_color(t.foreground).child(String(value)))
          .when(copied, el => el.child(div().flex_none().text_size(SIZE.tiny).text_color(t.accent).child('Copied')));
      })
    );
}

// What only a running Claude Code can tell, of a conversation that has none.
function asleepNote(v, t, entry, sheet) {
  const tells = entry.tells ?? 'this';
  return v_flex()
    .w_full()
    .p(16)
    .gap(10)
    .child(
      div()
        .text_size(SIZE.small)
        .text_color(t.dim)
        .child(
          sheet.handedOff
            ? `This conversation went to a terminal, and only a running Claude Code can tell ${tells}. ${BACK_BY_MESSAGE}`
            : `This conversation is asleep, and only a running Claude Code can tell ${tells}.`
        )
    )
    .when(!sheet.handedOff, el =>
      el.child(
        h_flex().child(
          textButton(`${v.key}-sheet-wake`, 'Wake it and ask', t, (_e, cx) =>
            cx.spawn(async cx => askSheet(v, cx, sheet, true))
          )
        )
      )
    );
}

// -- the frame -----------------------------------------------------------------------------------

// The height a sheet's body may take: what the transcript's area has, less the sheet's
// own head and the air around it.
export function roomFor(v) {
  return Math.max(160, Math.round(viewHeight(v) - 84));
}

// A sheet's body in a scroll area no taller than the room there is (ui.js `roomy`): the
// body's own height is measured, to tell whether it is taller.
function scrolled(v, sheet, body) {
  const room = roomFor(v);
  return roomy(div().id(`${v.key}-sheet-body`).w_full(), room, sheet.height > room)
    .child(
      div()
        .w_full()
        .on_size_change((size, cx) => {
          if (sheet.height === size.height) return;
          sheet.height = size.height;
          cx.notify();
        })
        .child(body)
    );
}

// The open sheet: its head, and its body or where its reading stands.
export function sheetView(v, t) {
  const sheet = v.sheet;
  const entry = entryOf(v);
  if (!entry) return div();
  const reading = sheet.loading || sheet.asleep || sheet.error;
  const body = sheet.loading
    ? quiet(t, waitingOf(entry) ?? '')
    : sheet.asleep
      ? asleepNote(v, t, entry, sheet)
      : sheet.error
        ? quiet(
            t,
            entry.failed === ''
              ? sheet.error
              : `${entry.failed ?? 'Not available'}: ${sheet.error}`
          )
        : entry.body(v, t);
  return v_flex()
    .id(`${v.key}-sheet`)
    .w_full()
    .rounded(12)
    .border_1()
    .border_color(t.line)
    .bg(t.popover ?? t.surface)
    .shadow_lg()
    .overflow_hidden()
    .track_focus(v.keyboard.sheet)
    .on_key_down((e, cx) => sheetKey(v, e, cx))
    .child(
      h_flex()
        .w_full()
        .h(36)
        .px(12)
        .gap(8)
        .items_center()
        .border_b(1)
        .border_color(t.line)
        .text_size(SIZE.small)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .font_medium()
            .text_color(t.foreground)
            .child(
              typeof entry.title === 'function' ? entry.title(v) : entry.title
            )
        )
        .children(entry.actions?.(v, t) ?? [])
        .child(div().text_size(SIZE.tiny).text_color(t.dim).child('esc'))
        .child(
          iconButton(
            `${v.key}-sheet-x`,
            'x',
            t,
            (_e, cx) => closeSheet(v, cx),
            {
              size: 22,
              glyph: 12,
            }
          )
        )
    )
    .child(!reading && entry.bare?.(v) ? body : scrolled(v, sheet, body));
}

// The sheet over the transcript: a click beside it closes it. Its width is said here and
// nowhere else.
export function sheetVeil(v, t) {
  return v_flex()
    .id(`${v.key}-veil`)
    .absolute()
    .inset_0()
    .items_center()
    .pt(24)
    .px(16)
    .bg(alpha(t.background, 0.82))
    .on_mouse_down('left', (_e, cx) => closeSheet(v, cx))
    // The wheel stops here. A scroll area passes on what it does not use (its list at an
    // end, or nothing to scroll), and what lies under the sheet is the conversation: it
    // scrolled behind the sheet, and lost its place at the end.
    .on_scroll_wheel((_e, cx) => cx.stop_propagation())
    .child(
      div()
        .w_full()
        .max_w(entryOf(v)?.wide ? 1040 : 720)
        .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
        .child(sheetView(v, t))
    );
}
