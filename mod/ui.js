import { h_flex, TextView } from 'gpui-base';
// Small things every part of the pane draws with: sizes, colours derived from the theme,
// number and time formats, icons.
import { div, svg } from 'gpui-kit';
import { fonts, home, settings } from 'herdr';

export const MOD = 'my-claude';
export const SIZE = { text: 13.5, small: 12, tiny: 11, code: 12.5, head: 12.5 };
export const COLUMN = 880; // the transcript's widest line of text

// Markdown that Claude, a server or the network wrote, wherever it is drawn. Its links go
// through the pane's own opener (web addresses and the read-only file view): left to the
// kit, a link could open any scheme the system knows.
export function prose(v, id, text) {
  return TextView.markdown(id, String(text ?? ''))
    .selectable()
    .on_link_click((url, cx) => v.openLink(url, cx));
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
let proseChoice;
export function proseFont(wanted) {
  if (proseChoice !== undefined && !wanted) return proseChoice;
  let installed = [];
  try {
    installed = fonts();
  } catch {
    installed = [];
  }
  const has = new Set(installed);
  if (wanted && has.has(wanted)) return wanted;
  proseChoice = PROSE.find(name => has.has(name)) ?? null;
  return proseChoice;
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

export function duration(ms) {
  if (ms === null || ms === undefined) return '';
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function tokens(n) {
  if (!n) return '0';
  if (n < 1000) return String(n);
  if (n < 10000) return `${(n / 1000).toFixed(1)}k`;
  if (n < 1000000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1000000).toFixed(1)}M`;
}

export function cost(usd) {
  if (!usd) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

export function bytes(n) {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ms).toISOString().slice(0, 10);
}

// A path as the person reads it: under the session's folder it is relative, under home "~/…".
export function shortPath(path, cwd, homeDir) {
  if (!path) return '';
  if (cwd && path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1);
  if (cwd && path === cwd) return '.';
  const h = homeDir ?? safeHome();
  if (h && path.startsWith(`${h}/`)) return `~${path.slice(h.length)}`;
  return path;
}

function safeHome() {
  try {
    return home();
  } catch {
    return null;
  }
}

export function baseName(path) {
  if (!path) return '';
  const cut = path.replace(/\/+$/, '').lastIndexOf('/');
  return cut < 0 ? path : path.slice(cut + 1);
}

export function oneLine(text, max = 160) {
  const flat = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export function plural(n, word, many) {
  return `${n} ${n === 1 ? word : (many ?? `${word}s`)}`;
}

// A small rounded label: mode, model, counts.
export function pill(
  id,
  label,
  { fg, bg, border, icon: iconName, onClick, title } = {}
) {
  let el = h_flex()
    .id(id)
    .h(22)
    .px(8)
    .gap(5)
    .items_center()
    .flex_none()
    .rounded(6)
    .text_size(SIZE.tiny + 0.5);
  if (bg) el = el.bg(bg);
  if (border) el = el.border_1().border_color(border);
  if (fg) el = el.text_color(fg);
  if (iconName) el = el.child(icon(iconName, 12, fg));
  el = el.child(div().child(label));
  if (onClick) el = el.cursor_pointer().on_click(onClick);
  return el;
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
