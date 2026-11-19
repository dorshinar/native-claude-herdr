// Numbers, times, paths and text as the person reads them. Pure, and the only place for
// each: a row, a sheet and the header say a duration, a count or a folder the same way.

// How long something took: "850ms", "12s", "3m 4s", "2h 5m".
export function duration(ms) {
  if (ms === null || ms === undefined) return '';
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// A stretch of time, roughly, with no part that is zero: "40s", "12m", "2h 5m", "4d 3h".
export function span(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  return h % 24
    ? `${Math.floor(h / 24)}d ${h % 24}h`
    : `${Math.floor(h / 24)}d`;
}

// "just now", "5m ago", "3h ago", "12d ago", then the date; nothing for no time.
export function ago(ms, now = Date.now()) {
  if (!Number.isFinite(ms)) return '';
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ms).toISOString().slice(0, 10);
}

export function tokens(n) {
  if (!n) return '0';
  if (n < 1000) return String(n);
  if (n < 10000) return `${(n / 1000).toFixed(1)}k`;
  if (n < 1000000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1000000).toFixed(1)}M`;
}

// What a session cost, in dollars: small sums keep their digits.
export function cost(usd) {
  if (!usd) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

// An amount of a plan's extra usage: the API counts in minor units (cents for USD).
export function money(minor, currency) {
  const amount = ((Number(minor) || 0) / 100).toFixed(2);
  const code = String(currency ?? 'USD').toUpperCase();
  return code === 'USD' ? `$${amount}` : `${amount} ${code}`;
}

export function bytes(n) {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// A whole number with its thousands apart: "12,345".
export function grouped(n) {
  return String(Math.round(n ?? 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// "1 file", "3 files", "2 matches" (`many` where an s does not do).
export function plural(n, word, many) {
  return `${n} ${n === 1 ? word : (many ?? `${word}s`)}`;
}

// At most `max` characters, the last one an ellipsis when something was left out.
export function cut(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// Any text as one line of at most `max` characters.
export function oneLine(text, max = 160) {
  return cut(
    String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
    max
  );
}

// A text without the line breaks at its end. (A pattern for this, /\n+$/, tries every run
// of blank lines in the text and gives each up at its end: seconds on a long output.)
export function endTrimmed(text) {
  const s = String(text ?? '');
  let end = s.length;
  while (end > 0 && (s.charCodeAt(end - 1) === 10 || s.charCodeAt(end - 1) === 13)) end -= 1;
  return end === s.length ? s : s.slice(0, end);
}

// A text's lines as one, nothing left out: each line break, with the blanks around it,
// is one space. (The blanks before a break are cut line by line: a pattern that begins
// with "any blanks" tries every blank of a long line, and each run of them to its end.)
export function joined(text) {
  const lines = String(text ?? '').replace(/\n\s*/g, '\n').split('\n');
  return lines.map((line, i) => (i < lines.length - 1 ? line.trimEnd() : line)).join(' ');
}

// Terminal colour and cursor codes, which programs print and a pane cannot use.
export function stripAnsi(text) {
  return String(text ?? '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[ -/]*[0-Z\\-~]/g, '');
}

// A model's id as the person reads it: "claude-haiku-4-5-20251001" is "haiku-4-5". (An id
// is written "…-20251001" or "…@20251001"; one with the long context window ends "[1m]".)
export function modelName(id) {
  return String(id ?? '')
    .replace(/^claude-/, '')
    .replace(/\[1m\]$/, '')
    .replace(/[@-]\d{8}$/, '');
}

// A path's last part ("/a/b/" is "b").
export function baseName(path) {
  if (!path) return '';
  // (The slashes at its end are cut by hand, as `endTrimmed` cuts line breaks.)
  const text = String(path);
  let end = text.length;
  while (end > 0 && text[end - 1] === '/') end -= 1;
  const whole = text.slice(0, end);
  const at = whole.lastIndexOf('/');
  return at < 0 ? whole : whole.slice(at + 1);
}

// The home folder a path lies under, told by the path's shape: for a path of a machine
// whose home nobody said (a Mac's /Users, a Linux /home, a cloudtop's, root's).
const HOMES =
  /^(\/(?:Users|home)\/[^/]+|\/usr\/local\/google\/home\/[^/]+|\/root)(?=\/|$)/;
export function homeOf(path) {
  return HOMES.exec(String(path ?? ''))?.[1] ?? null;
}

// A path as the person reads it: relative under the session's folder, "~/…" under the home
// of the machine the path is on. `home` is that machine's home when it is known (the
// daemon says it); a path is never shortened with the home of the computer the app runs on.
export function shortPath(path, cwd, home) {
  if (!path || typeof path !== 'string') return '';
  if (cwd && path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1);
  const under = typeof home === 'string' && home ? home : homeOf(path);
  return under && path.startsWith(`${under}/`)
    ? `~${path.slice(under.length)}`
    : path;
}

// Characters that do not show, or that change the order the others are drawn in: the
// controls, the marks of text direction (after a right-to-left override "txt.exe" reads
// "exe.txt"), joiners and spaces of no width, soft hyphens, fillers, the invisible "tag"
// letters, a carriage return that ends no line. (Not the selector that makes a sign an
// emoji: it hides nothing, and every check mark would be written out.)
const HIDDEN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0D\uFEFF\uFFA0\uFFF9-\uFFFB]|\r(?!\n)|\uDB40[\uDC00-\uDFFF]/g;

// A text with each of those written out as what it is ("\u{202E}"): what a card asks a
// yes for reads as it would run.
export function unhidden(text) {
  return String(text ?? '').replace(
    HIDDEN,
    found => `\\u{${found.codePointAt(0).toString(16).toUpperCase()}}`
  );
}

// The first such character in any string of a value, however deep, written out; null
// when there is none.
export function hiddenIn(value) {
  if (typeof value === 'string') {
    HIDDEN.lastIndex = 0;
    const found = HIDDEN.exec(value);
    HIDDEN.lastIndex = 0;
    return found ? unhidden(found[0]) : null;
  }
  if (!value || typeof value !== 'object') return null;
  for (const [key, inner] of Object.entries(value)) {
    const found = hiddenIn(key) ?? hiddenIn(inner);
    if (found) return found;
  }
  return null;
}

// A path with its "." and ".." taken out, by the names alone (no link is followed).
function resolved(path) {
  const out = [];
  for (const part of String(path).split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return `/${out.join('/')}`;
}

// Whether a path is one of the folders or lies in one: true, false, or null where that
// cannot be told (the path is not a whole one, no folder is known).
export function inFolders(path, folders) {
  const known = (folders ?? []).filter(dir => typeof dir === 'string' && dir.startsWith('/'));
  if (typeof path !== 'string' || !path.startsWith('/') || !known.length) return null;
  const at = resolved(path);
  return known.some(dir => {
    const folder = resolved(dir);
    return at === folder || folder === '/' || at.startsWith(`${folder}/`);
  });
}
