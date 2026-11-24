import { TextView } from 'gpui-base';
// Small things every part of the pane draws with: sizes, colours derived from the theme,
// fonts, icons, buttons. (How numbers, times and paths are said is format.js.)
import { div, svg } from 'gpui-kit';
import { fonts, settings } from 'herdr';

import { MOD } from './transport.js';

export { MOD };
export const SIZE = { text: 13.5, small: 12, tiny: 11, code: 12.5, head: 12.5 };
export const COLUMN = 880; // the transcript's widest line of text

// Markdown that Claude, a server or the network wrote, wherever it is drawn. Its links go
// through the pane's own opener (web addresses and the read-only file view): left to the
// kit, a link could open any scheme the system knows.
export function prose(v, id, text) {
  const tell = toPane(v);
  return TextView.markdown(id, String(text ?? ''))
    .selectable()
    .on_link_click((url, cx) => tell(cx, cx => v.openLink(url, cx)));
}

// How tall the pane is: what the layout said, and a guess before it has.
export const paneHeight = v => v.size.height || 700;

// What the transcript's view is tall by a guess: the pane's height less its head and the box.
export const viewGuess = v => Math.max(0, paneHeight(v) - 150);

// How tall the transcript's view is: what the layout said, else (before it has said, and
// where the view got no room at all) the guess.
export const viewHeight = v => v.viewH || viewGuess(v);

// A click in a row that asks something of the pane (a sheet, the clipboard, a task):
// `job(cx)` wants a context that is the pane's. A row the pane draws hears its clicks with
// one. A row drawn by a view of its own (rowviews.js) hears them with that view's: what
// such a context starts ends when the row leaves the window, and its `notify` draws the
// row and not the pane. There the pane does the job itself, a frame later. Asked while
// the element is built; then `tell(cx, job)` in the click.
export function toPane(v) {
  const rows = v.rows.inView === true ? v.rows : null;
  return (cx, job) => (rows ? rows.hand(job) : job(cx));
}

// Where a scroll area stands. The kit has no scroll position to ask for, but a pointer
// event over the area carries the box of what it scrolls (which moves with the scroll),
// and the element around the area hears the same event with its own bounds: the box it
// scrolls in. The two say how far down the area stands, as of the last paint.
// `heard(kind, at, e, cx)` is called at every such event: `kind` is 'wheel', 'move',
// 'press' or 'release'; `at` is { top, total, viewH, dy }: px from the content's top down
// to the area's top edge, px of content, the area's height, and what a wheel event turns
// by (up is positive; the area has not turned yet: `top` is where it was before). Null
// when the event did not say: it was over something that floats above the area.
// A drag of the scrollbar says nothing while it lasts, and what the pane draws meanwhile
// would take the thumb out of the hand that holds it. Its press is heard as one outside
// an element that lies along the area's right edge (`grabs`): `kind` is 'grab' then, and
// `at` null.
// What comes back are the handlers: `holds` for the area itself, `says(kind)` for the
// element around it, `grabs` for the one along the edge (`ported` puts them on all three;
// the conversation, whose elements hear more than this, puts them there itself).
export const SCROLLBAR = 16; // px at the right edge of a scroll area that are its scrollbar
// Whether the point `p` is on the scrollbar of the scroll area whose box is `box`.
export function overScrollbar(box, p) {
  if (!box || !p) return false;
  const right = box.x + box.width;
  return p.x > right - SCROLLBAR && p.x <= right && p.y >= box.y && p.y <= box.y + box.height;
}
export function porter(heard) {
  let content = null;
  return {
    grabs: (e, cx) => {
      if (overScrollbar(e?.bounds, e?.position)) heard('grab', null, e, cx);
    },
    holds: e => {
      content = e?.bounds ?? null;
    },
    says: kind => (e, cx) => {
      const inner = content;
      content = null;
      const box = e?.bounds;
      const at =
        inner && box
          ? { top: box.y - inner.y, total: inner.height, viewH: box.height, dy: e.delta?.y ?? 0 }
          : null;
      heard(kind, at, e, cx);
    },
  };
}

// A scroll area (`area`, with what it holds) in an element around it (named `name`), which
// says where the area stands at every pointer event over it (`porter`): the wheel, a
// move, a press, and the button let go, which is how a drag of the scrollbar ends. How
// one begins is heard by an element of no width along the right edge.
export function ported(name, area, heard) {
  const { holds, says, grabs } = porter(heard);
  return div()
    .id(name)
    .relative()
    .w_full()
    .on_scroll_wheel(says('wheel'))
    .on_mouse_move(says('move'))
    .on_mouse_down('left', says('press'))
    .on_mouse_up('left', says('release'))
    .child(
      area
        .on_scroll_wheel(holds)
        .on_mouse_move(holds)
        .on_mouse_down('left', holds)
        .on_mouse_up('left', holds)
    )
    .child(
      div().id(`${name}:edge`).absolute().top(0).right(0).w(0).h_full().on_mouse_down_out(grabs)
    );
}

// An element as a scroll area no taller than `room`. The kit's scroll area scrolls only
// with a height of its own and no cap as well (one that is merely capped cuts what is
// below, and the wheel does nothing: LOG.md): one whose inside is taller than the room
// (`tall`: its caller measures that) gets the room as its height, and no other gets one.
export const roomy = (el, room, tall) =>
  el
    .when(tall, e => e.h(room))
    .when(!tall, e => e.max_h(room))
    .overflow_y_scrollbar();

// The keyboard to a field (anything with `focus()`: a native input, the text box): now,
// and again a moment later. What is drawn or ends in between takes it away: the click
// that asked for it ends on the pane around the field, and a field is drawn again in the
// frame that follows. `still`: whether it is still wanted by then.
export function focusSoon(cx, field, still = null) {
  field.focus();
  cx.timer.after(40, () => {
    if (!still || still()) field.focus();
  });
}

// A fold is opened or closed under the person's hand: kept where the folds are, the view
// stays where it is (the pane's `userScrolled`), and what the click belongs to draws again.
// `apart`: what folds is no part of the conversation (a card's box, which scrolls by
// itself): nothing there changed shape, and the conversation's end goes on being followed.
export function fold(v, id, value, cx, apart = false) {
  v.open.set(id, value);
  if (!apart) v.userScrolled();
  cx.notify();
}

// What a row's drawing reads besides the row itself (what was copied, the clock) is said
// to the row's own view, which draws again when it is no longer so (rowviews.js `NOW`).
export function noted(v, kind, what, value) {
  if (v.rows.inView === true) v.rows.note(kind, what, value);
  return value;
}

// "#rrggbb" with an alpha, as "#rrggbbaa".
export function alpha(color, a) {
  if (typeof color !== 'string' || !color.startsWith('#')) return color;
  const hex =
    color.length === 4
      ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`
      : color.slice(0, 7);
  // A colour that is already see-through (many themes' border is white at 10%) keeps its
  // own alpha as the starting point.
  const own = color.length === 9 ? parseInt(color.slice(7, 9), 16) / 255 : 1;
  const v = Math.max(0, Math.min(255, Math.round(a * own * 255)));
  return `${hex}${v.toString(16).padStart(2, '0')}`;
}

// The theme's colours plus the ones the pane derives from them.
export function colors(t) {
  return {
    ...t,
    user: t.raised ?? t.surface,
    codeBg: t.surface ?? t.background,
    line: t.border,
    ok: t.ansi2 ?? t.done ?? t.accent,
    bad: t.ansi1 ?? t.blocked,
    warn: t.ansi3 ?? t.working,
    info: t.ansi4 ?? t.accent,
    magenta: t.ansi5 ?? t.accent,
    cyan: t.ansi6 ?? t.accent,
    spark: t.ansi3 ?? t.working ?? t.accent,
  };
}

// The font for Claude's prose. Herdr's own interface font (Geist) comes in one weight, so
// **bold** and *italic* would look like plain text in it: prose uses the first installed
// family that has those faces. `wanted` (the pane's `font` prop) wins when it is installed.
const PROSE = [
  'Inter', 'SF Pro Text', 'SF Pro', 'Helvetica Neue', 'Segoe UI', 'Noto Sans', 'DejaVu Sans',
  'Liberation Sans', 'Arial',
];
// The answer is kept for each `wanted`: a frame asks, and the list of fonts is long.
// Not one made of no list (the app could not say, or listed none yet: it stood until
// the app started again): that is asked again, a minute later at the soonest.
const proseChoice = new Map();
let noFonts = -Infinity; // when the app last listed none
export function proseFont(wanted) {
  const key = wanted || '';
  if (proseChoice.has(key)) return proseChoice.get(key);
  if (Date.now() - noFonts < 60000) return null;
  let installed = [];
  try {
    installed = fonts();
  } catch {
    installed = [];
  }
  if (!installed.length) {
    noFonts = Date.now();
    return null;
  }
  const has = new Set(installed);
  const choice = wanted && has.has(wanted) ? wanted : (PROSE.find(name => has.has(name)) ?? null);
  proseChoice.set(key, choice);
  return choice;
}

export function codeFont() {
  const s = settings();
  return s.font_family ?? s.font ?? 'JetBrains Mono';
}

export function icon(name, size, color) {
  const el = svg(`mods/${MOD}/icons/${name}.svg`)
    .size(size ?? 14)
    .flex_none();
  return color ? el.text_color(color) : el;
}

// A square icon button.
export function iconButton(
  id,
  name,
  t,
  onClick,
  { size = 26, glyph = 14, color, active } = {}
) {
  return div()
    .id(id)
    .size(size)
    .flex()
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(6)
    .cursor_pointer()
    .text_color(color ?? (active ? t.foreground : t.muted))
    .when(Boolean(active), el => el.bg(t.selected))
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
    .on_click(onClick)
    .child(icon(name, glyph));
}

// The small control under a message (copy it, quote it, go back to before it): quiet
// until pointed at.
export function bubbleAction(v, id, name, tip, onClick) {
  const t = v.t;
  return div()
    .id(id)
    .size(18)
    .flex()
    .items_center()
    .justify_center()
    .rounded(4)
    .cursor_pointer()
    .text_color(alpha(t.dim, 0.55))
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .tooltip(tip)
    .on_click(onClick)
    .child(icon(name, 11));
}

// A small button with a word on it.
export function textButton(id, label, t, onClick, { tone, active } = {}) {
  return div()
    .id(id)
    .h(22)
    .px(8)
    .flex()
    .flex_none()
    .items_center()
    .rounded(5)
    .cursor_pointer()
    .border_1()
    .border_color(active ? (tone ?? t.accent) : t.line)
    .text_size(SIZE.tiny)
    .text_color(tone ?? (active ? t.foreground : t.muted))
    .when(Boolean(active), el => el.bg(t.selected))
    .hover(s => s.bg(t.hover).text_color(tone ?? t.foreground))
    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
    .on_click(onClick)
    .child(label);
}
