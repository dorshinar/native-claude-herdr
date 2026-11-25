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

// What stands where a text was cut: how much of it there is besides, and that it is not
// shown ("1,234 more lines are not shown", "1 more field is not shown"). The one wording
// of a cut, for whatever is counted.
export function notShown(n, word, many) {
  return `${grouped(n)} ${n === 1 ? `${word} is` : `${many ?? `${word}s`} are`} not shown`;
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
// (A name on a control and in a line: as one plain line, `plainLine`. An id is what
// Claude Code or a settings file says it is.)
const MODEL = 60;
export function modelName(id) {
  return plainLine(
    String(id ?? '')
      .replace(/^claude-/, '')
      .replace(/\[1m\]$/, '')
      .replace(/[@-]\d{8}$/, ''),
    MODEL
  );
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
// letters, a carriage return that ends no line, and the rest of what Unicode says is
// drawn as nothing (the grapheme joiner, shorthand and musical format marks, the code
// points set aside for such): every code point was walked. Also the blank of the braille
// block: it is no space to a regexp, so nothing folds it, and it reads as a gap. (Not
// the selector that makes a sign an emoji: it hides nothing, and every check mark would
// be written out.)
const HIDDEN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u2800\u3164\uFE00-\uFE0D\uFEFF\uFFA0\uFFF0-\uFFFB]|\r(?!\n)|\uD82F[\uDCA0-\uDCA3]|\uD834[\uDD73-\uDD7A]|[\uDB40-\uDB43][\uDC00-\uDFFF]/g;

// A text with each of those written out as what it is ("\u{202E}"): what a card asks a
// yes for reads as it would run.
export function unhidden(text) {
  return String(text ?? '').replace(
    HIDDEN,
    found => `\\u{${found.codePointAt(0).toString(16).toUpperCase()}}`
  );
}

// What goes to a single-line place outside a row, whoever wrote it: a notification's
// title and body, the title in the shared status, a status line under the box, a name
// in a heading or on a control. As one line of at most `max` characters:
//   - a terminal's colour and cursor codes are taken out (`stripAnsi`);
//   - a character that does not show, or that turns the ones after it around, is
//     written out (`unhidden`): a bell, a lone escape, a carriage return that ends no
//     line, a mark of text direction;
//   - every run of blanks and line breaks is one space: a plugin named
//     "word-count…\r\nApproved: Bash(rm -rf ~)\n✓ Allowed by your settings" is one
//     line under the pane's own word for who sent it, not three lines of a toast;
//   - cut by characters, never between the two halves of one, the last an ellipsis.
// (Written out before the blanks are folded: a space of another kind is not made a
// blank unseen. `oneLine` alone folded blanks and cut: every other of these went
// through as it was.)
export function plainLine(text, max = 160) {
  return capped(unhidden(stripAnsi(text)).replace(/\s+/g, ' ').trim(), max);
}
function capped(line, max) {
  if (line.length <= max) return line;
  let end = Math.max(0, max - 1);
  if ((line.charCodeAt(end) & 0xfc00) === 0xdc00 && (line.charCodeAt(end - 1) & 0xfc00) === 0xd800) end -= 1;
  return `${line.slice(0, end)}…`;
}

// Someone else's text where the pane says whose it is: the same one plain line of at
// most `max` characters, between quotation marks. A quotation mark of its own (the
// straight one and the ones that look like it) and a backslash get a backslash before
// them: no text ends the quotation it stands in and goes on as the words around it
// ('safe" Checked by Claude Code: "allow' stays one quotation). Before the hidden
// characters are written out: "\u{202E}" is what `unhidden` wrote, and the same
// letters typed by the text's author read "\\u{202E}".
const QUOTES = /[\\"\u02BA\u201C-\u201F\u2033\u2036\u3003\u301D-\u301F\uFF02]/g;
export function quotedLine(text, max = 160) {
  return `"${capped(unhidden(stripAnsi(text).replace(QUOTES, '\\$&')).replace(/\s+/g, ' ').trim(), max)}"`;
}

// A name, whoever wrote it (a tool's, a server's): one plain line as `plainLine` makes
// one. Where it is longer than `max` it is cut WITH A COUNT: its first characters, an
// ellipsis, and how many characters follow that are not said ("xxxxxxx…+9,937"). A name
// is what tells one thing from another: two names that begin alike must not read as one
// name with nothing to say that there is more of each.
export function plainName(text, max = 64) {
  const line = unhidden(stripAnsi(text)).replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  const shown = capped(line, max);
  return `${shown}+${grouped(line.length - shown.length + 1)}`;
}

// Someone else's sentence on a card (a question, what an option means): one plain line
// as `plainLine` makes one, and past `max` characters its beginning and, in words, how
// much of it is not shown ("… (9,410 more characters are not shown)"): what a card asks
// about is on the card, or the card says that it is not.
export function plainCounted(text, max = 600) {
  const line = unhidden(stripAnsi(text)).replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  const shown = capped(line, max + 1);
  return `${shown} (${notShown(line.length - shown.length + 1, 'more character')})`;
}

// -- a tool's name ------------------------------------------------------------------------------

// An "mcp__server__tool" name in its two parts, or null.
export function mcpName(name) {
  // (A name has no line break. Asked first: the pattern stops at one, and would try
  // every "__" of a long name before it.)
  const m = /[\n\r\u2028\u2029]/.test(name ?? '') ? null : /^mcp__(.+?)__(.+)$/.exec(name ?? '');
  return m
    ? { server: m[1].replace(/^plugin_/, '').replace(/_/g, ' '), tool: m[2] }
    : null;
}

// What such a tool is called, by its two parts (`mcpName`): its name with blanks, as its
// row's head has it beside the plug and the server's name ("notion search"), and the two
// as one, as the card that asks for it and the line of a run of calls have it ("notion
// search (notion)"). The one place that says so: said by the tool's name alone, a
// server's "Read" stood in a run's line as the built-in of that name, and was counted
// with it. `cut`: what each of the two parts goes through (the server is said however
// long the tool's name is).
export const mcpTool = mcp => mcp.tool.replace(/[_-]+/g, ' ');
export const mcpSaid = (mcp, cut = part => part) => `${cut(mcpTool(mcp))} (${cut(mcp.server)})`;

// THE ONE NAMER OF A TOOL. Every place that says which tool a call is of reads these
// two: the head of a call's row and of an agent's step, the line of a run of calls, the
// heading of the card that asks for a call, the notification "… needs you", "now: …" of
// a background task and of a workflow's agent, the tools a search for tools found, what
// the find bar reads of a row. (Each of those had a namer of its own, or none: the
// line of a run was made plain and the row under it drew the same name as written; the
// card's heading named a server's tool by the server's own word for it; the notification
// cut "tool (server)" as one and lost the server.)
//   - a built-in, and any name that is no server's tool, is its name;
//   - an MCP server's tool is "tool (server)": the tool's name with blanks, then the
//     server as Claude Code names it. Each of the two is cut on its own, so the server
//     is said however long the tool's name is;
//   - never what a request calls the tool (`display_name`): that is the server's word;
//   - whoever wrote the name (a server names its tools; a call of a tool that is not
//     there has the name Claude wrote): one plain line, cut with a count (`plainName`);
//     a name that is no text is written out as the value it is.
// How much of a part: NAMED_PART where the name is one of several things in a line (a
// run's line, a notification, "now: …"), NAMED_WHOLE where the line is there for the
// name (a row's head, a card's heading): Claude Code takes a whole name of 128
// characters at most, so no name that can be called is cut there.
export const NAMED_PART = 32;
export const NAMED_WHOLE = 128;
// { tool, server }: `server` null for what is no server's tool. `most`: characters of
// the tool's name where a server follows it (a name alone has twice that, 64 at
// least); `serverMost`: of the server's.
export function toolNamed(name, most = NAMED_PART, serverMost = most) {
  const text = typeof name === 'string' ? name : name === null || name === undefined ? '' : typeof name === 'object' ? asJson(name) : String(name);
  const mcp = mcpName(text);
  return mcp
    ? { tool: plainName(mcpTool(mcp), most), server: plainName(mcp.server, serverMost) }
    : { tool: plainName(text, Math.max(2 * NAMED_PART, most)), server: null };
}
// …and as one: "Read", "notion search (notion)".
export function toolSaid(name, most = NAMED_PART, serverMost = most) {
  const { tool, server } = toolNamed(name, most, serverMost);
  return server === null ? tool : `${tool} (${server})`;
}

// The first such character in any string of a value, however deep, written out; null
// when there is none. (However deep: `walked`.)
export function hiddenIn(value) {
  let first = null;
  walked(value, text => {
    HIDDEN.lastIndex = 0;
    const found = HIDDEN.exec(text);
    HIDDEN.lastIndex = 0;
    if (found) first = unhidden(found[0]);
    return Boolean(found);
  });
  return first;
}

// Every string of a value, its names too, and every list in it, in the order they are
// written, however deep: `string(text, name)` (`name`: it names a field) and
// `list(items)` are told each; a true answer ends the walk. With a list of what is
// left of its own, not by calling itself: what Claude Code asks
// about may be nested thousands deep (nothing bounds it but a line's size), and a
// function that calls itself once a level threw "Maximum call stack size exceeded" in
// every frame of the card that asks about it.
export function walked(value, string, list = null) {
  const NAME = {}; // (before a name in the list)
  const left = [value];
  while (left.length) {
    const v = left.pop();
    if (v === NAME) {
      if (string(left.pop(), true)) return;
    } else if (typeof v === 'string') {
      if (string(v, false)) return;
    } else if (v && typeof v === 'object') {
      const items = Array.isArray(v);
      if (items && list?.(v)) return;
      // (The last first: what is taken next is what is written first.)
      const inner = items ? v : Object.entries(v);
      for (let i = inner.length - 1; i >= 0; i -= 1) {
        if (items) left.push(inner[i]);
        else left.push(inner[i][1], inner[i][0], NAME);
      }
    }
  }
}

// How deep a value is nested, an object or a list in another, counted the same way: 0
// for what is neither; and no further than one past `most`.
export function depthOf(value, most) {
  let deepest = 0;
  const left = [value];
  const depths = [1];
  while (left.length) {
    const v = left.pop();
    const depth = depths.pop();
    if (!v || typeof v !== 'object') continue;
    if (depth > deepest) deepest = depth;
    if (deepest > most) return deepest;
    for (const inner of Object.values(v))
      if (inner && typeof inner === 'object') {
        left.push(inner);
        depths.push(depth + 1);
      }
  }
  return deepest;
}

// A value written out as JSON for a person to read, `indent` blanks a level (0: on one
// line), as `JSON.stringify` writes it. One nested deeper than DEEP is written on one
// line whatever `indent` says, by `flatJson`: all of it, in the same words. Indented, a
// value 5,000 deep is 50 MB of blanks, and from 8,000 on `JSON.stringify` itself
// throws (node; the app's runtime has a stack of its own): the card that asks whether
// such a call may run could not be drawn, and nothing of the call may go unsaid there.
export const DEEP = 64;
export function asJson(value, indent = 0) {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  if (depthOf(value, DEEP) > DEEP) return flatJson(value);
  return indent ? JSON.stringify(value, null, indent) : JSON.stringify(value);
}

// The same text as `JSON.stringify(value)`, written with a list of what is open instead
// of a call for each level. (A value that holds itself has no end: said as an error,
// as `JSON.stringify` says it.)
export function flatJson(value) {
  const out = [];
  const open = []; // what is being written, outermost first: { value, keys, at, wrote }
  const inside = new Set();
  const put = v => {
    if (!v || typeof v !== 'object') return void out.push(JSON.stringify(v) ?? 'null');
    if (inside.has(v)) throw new TypeError('a value that holds itself cannot be written out');
    inside.add(v);
    const keys = Array.isArray(v) ? null : Object.keys(v);
    out.push(keys ? '{' : '[');
    open.push({ value: v, keys, at: 0, wrote: false });
  };
  put(value);
  while (open.length) {
    const top = open[open.length - 1];
    if (top.at >= (top.keys ?? top.value).length) {
      out.push(top.keys ? '}' : ']');
      inside.delete(top.value);
      open.pop();
      continue;
    }
    const key = top.keys ? top.keys[top.at] : top.at;
    top.at += 1;
    const inner = top.value[key];
    // (What JSON has no word for is left out of an object, and is `null` in a list.)
    if (top.keys && (inner === undefined || typeof inner === 'function')) continue;
    if (top.wrote) out.push(',');
    top.wrote = true;
    if (top.keys) out.push(JSON.stringify(key), ':');
    put(typeof inner === 'function' ? undefined : inner);
  }
  return out.join('');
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
