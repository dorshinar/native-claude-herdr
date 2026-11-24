// What the text box decides, with no Herdr calls (tested under node). Much of it is
// my-composer's own logic, copied so the two mods stay independent.
import { baseName } from './format.js';

// Where Enter wrote its line break: `now` is `before` with one span of it (what was
// selected; nothing, with a bare cursor) turned into "\n". { at, over }: where that span
// begins in `before` and how long it is; null when `now` is not that. Where the two
// texts allow more than one such span (what was selected began or ended with a line
// break), `caret` picks, where it is known: the cursor stands behind the break Enter
// wrote. (The first unlike character from each end, each taken as far as it goes, called
// such a span no Enter at all: the break stayed and what was selected went from the
// message unsaid.)
export function enterSpan(now, before, caret) {
  if (typeof before !== 'string' || now === before) return null;
  const over = before.length - (now.length - 1);
  if (over < 0) return null;
  let head = 0;
  while (head < now.length && head < before.length && now[head] === before[head]) head += 1;
  let tail = 0;
  while (
    tail < now.length &&
    tail < before.length &&
    now[now.length - 1 - tail] === before[before.length - 1 - tail]
  )
    tail += 1;
  // A break at `at`: all before it is shared, and all behind it.
  const fits = at => at >= 0 && now[at] === '\n' && at <= head && now.length - 1 - at <= tail;
  if (Number.isInteger(caret) && fits(caret - 1)) return { at: caret - 1, over };
  for (let at = Math.min(head, now.length - 1); at >= 0 && now.length - 1 - at <= tail; at -= 1)
    if (fits(at)) return { at, over };
  return null;
}

// Enter puts a new line into the box, before or after the box reports the submit. `before` is
// the text just before the key: when `now` is `before` with one span turned into "\n", the
// message is `before`. Anything else is the message as it is.
export function withoutEnter(now, before) {
  return enterSpan(now, before) ? before : now;
}

// Where Enter put its new line: the index in `before`, or -1 when `now` is not `before` plus Enter.
export function enterAt(now, before) {
  return enterSpan(now, before)?.at ?? -1;
}

// The message to send when Enter is reported. `typed` holds the last two texts the box reported.
export function messageOnEnter(now, typed) {
  return withoutEnter(now, now === typed[1] ? typed[0] : typed[1]).trimEnd();
}

// The "@" mention the cursor is in: { start, query } or null.
export function mentionAt(text, cursor) {
  const found = /(?:^|\s)@([^\s@]*)$/.exec(text.slice(0, cursor));
  return found
    ? { start: cursor - found[1].length - 1, query: found[1] }
    : null;
}

// The folder being typed after "/cd " or "/add-dir ": { start, query, dir } or null.
export function folderArgAt(text, cursor) {
  const found = /^\/(?:cd|add-dir)[ \t]+(\S*)$/.exec(text.slice(0, cursor));
  return found ? { start: cursor - found[1].length, query: found[1], dir: true } : null;
}

// A folder path being typed, in two: the folder it is in (`head`, as typed, "" for none)
// and the start of a name there (`last`). `ask`: what lists that folder on the far side
// (`dirs --prefix`): the folder alone, or with a dot for a name that starts with one
// (hidden folders are listed only then).
export function folderParts(typed) {
  const cut = typed.lastIndexOf('/') + 1;
  const [head, last] = [typed.slice(0, cut), typed.slice(cut)];
  return { head, last, ask: last.startsWith('.') ? `${head}.` : head };
}

// Of such a listing (`items`: "head/name/"), the folders the typed path names: what the
// far side answers when asked for the typed text itself (bridge.py `cmd_dirs`).
export function foldersNamed(items, typed, limit = 40) {
  const { head, last } = folderParts(typed);
  const low = last.toLowerCase();
  const found = items
    .filter(item => item.slice(head.length).toLowerCase().startsWith(low))
    .slice(0, limit);
  return typed === '~' || typed === '..' ? [`${typed}/`, ...found] : found;
}

// A blank as Claude Code's scan of a message has it: JavaScript's \s, spelled out (the
// daemon has the same list, bridge.py `BLANK`: Python's own \s lacks U+FEFF).
const BLANKS = '\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff';
export const BLANK = new RegExp(`[${BLANKS}]`);
// The four marks after which Claude Code begins a name too: 。、？！ (seen live), as the
// inside of a character class. The one list: the quote and the suggested prompt read it
// (quote.js `BEFORE`, composer.js `NAMES_FILE`).
export const NAME_MARKS = '\\u3002\\u3001\\uff1f\\uff01';
// An "@" where Claude Code begins a name: after a blank, or after one of four marks.
// (Both from the one list: a blank missing from this one alone would be a second file.)
const BEGINS = new RegExp(`[${BLANKS}${NAME_MARKS}]@`);
// An "@agent-name" where Claude Code's scan for agents finds one: it reads the message
// whole, not word by word, so after a mark it finds one inside a word and between
// quotation marks ("@notes！@agent-x" is the file, and the agent "x").
const AGENT = new RegExp(`[${BLANKS}${NAME_MARKS}]@agent-[0-9A-Za-z_:.@-]`);
// A word that begins with "/" between two blanks: where Claude Code looks for a command
// or a skill named in a message (`slashed`), which no quotation mark keeps it from.
const SLASH_WORD = new RegExp(`[${BLANKS}]/[^${BLANKS}]*[${BLANKS}]`);

// Why a file's name cannot be written into a message as a mention that Claude Code reads
// as that file and nothing else ("a … in its name"), or null when it can. Claude Code
// takes a name in quotes whole, and then ALSO every word of the message that begins with
// "@", the words between the quotes too: `@"README.md @~/.aws/credentials"` is two files,
// the second read with no card. So a name with a blank and an "@" where a word begins
// has no form at all, as one with a double quote has none (it ends the quoted name).
// And the name it found Claude Code reads only up to a "#" and without the blanks at its
// ends, in quotes too (seen live, 2.1.328: `@note#2.txt` attached the file `note`,
// `@"sp "` the file `sp`): another file than the one named.
// The one rule for the "@" list, a dropped file and the daemon (bridge.py `unnamed`: both
// are fed the same names in test/mention11-names.test.mjs).
// And a name that ends in " (agent)" is one of its agents to Claude Code, written as it
// writes them itself (`@"name (agent)"`): no file is read. One with "@agent-…" after a
// mark names the file and an agent besides (`AGENT`).
// An "@[" Claude Code takes for the start of a reference to something that is no file
// (`@[label](claude-ref:…)`, a Google Docs link), and blanks it out before it looks for
// names, to where it thinks the reference ends: of `x@[y]z` it reads the file `x`, of
// others another name or none (its own function, held against every such name by
// test/oracle14-fuzz.test.mjs). In quotation marks too.
// And a name with a word that begins with "/" between two blanks (a folder whose name
// ends in a blank, then a name with one) names a command or a skill besides, if the
// session has one called so: `@"a /deploy b"`.
export function unnamed(name) {
  if (name.includes('"')) return 'a " in its name';
  if (name.includes('#')) return 'a "#" in its name';
  if (BLANK.test(name.slice(0, 1)) || BLANK.test(name.slice(-1)))
    return 'a blank at an end of its name';
  if (BLANK.test(name) && BEGINS.test(name)) return 'a blank and an "@" in its name';
  if (name.endsWith(' (agent)')) return 'a name that ends in " (agent)"';
  if (AGENT.test(name)) return 'an "@agent-" after 。、？ or ！ in its name';
  if (name.includes('@[')) return 'an "@[" in its name';
  if (SLASH_WORD.test(name)) return 'a word that begins with "/" in its name';
  return null;
}

// A file's name as a mention, or null when it has none (`unnamed`). In quotes when it
// holds a blank, and when it does not end in one of A-Z, a-z, 0-9 or "_" (a folder:
// before its last "/"): written bare, Claude Code reads a name only up to the last of
// those (`@notes.` is the file `notes`, `@docs/日本` the folder `docs`).
// In quotes too when it holds a ":": bare, "server:uri" is also a resource of an MCP
// server to Claude Code, read beside the file. And when it begins with "agent-": bare,
// that is one of the session's agents, if it has one called so (`agentMention`); and
// when it begins with "[": bare, that is the "@[" of `unnamed`.
// A folder named "~" (the list's names are the conversation's folder's own) is written
// from that folder, "./~/…": "@~/…" is the home folder to Claude Code.
export function mention(name) {
  if (unnamed(name)) return null;
  const path = name === '~' || name.startsWith('~/') ? `./${name}` : name;
  const quoted =
    BLANK.test(path) ||
    !/[0-9A-Za-z_]\/?$/.test(path) ||
    path.includes(':') ||
    path.startsWith('agent-') ||
    path.startsWith('[');
  return quoted ? `@"${path}"` : `@${path}`;
}

// One of the session's agents as a mention, as Claude Code writes it itself:
// "@agent-<name>", or null for a name it cannot be written for: Claude Code's scan
// takes the letters, digits and `_:.@-` after "@agent-" and no other character, so of
// any other name it would read a shorter one, another agent or none.
// (Bare, that word is also one of its scan for files: a file of the conversation's
// folder called "agent-<name>" is read beside it. It is the form Claude Code's own
// program has for an agent, `@agent-${type}`; `@"name (agent)"` names no file, but
// loses the agent when its name holds "agent-".)
export function agentMention(name) {
  return /^[0-9A-Za-z_:.@-]+$/.test(name) ? `@agent-${name}` : null;
}

// The text with that mention completed to `path`, and where the cursor goes. A folder
// written bare gets no space after it: one goes deeper by typing on. A name that cannot
// be a mention changes nothing (the list leaves such names out). `agents`: the rows of
// the list that are the session's agents ("agent-<name>", each one `agentMention` has a
// form for): such a row is written as it stands, any other as a file.
export function applyMention(text, token, cursor, path, agents = null) {
  const named = agents?.includes(path) ? `@${path}` : mention(path);
  if (named === null) return { text, cursor };
  const insert = named.endsWith('/') ? named : `${named} `;
  const after = text.slice(cursor);
  return {
    text:
      text.slice(0, token.start) +
      insert +
      (insert.endsWith(' ') && after.startsWith(' ') ? after.slice(1) : after),
    cursor: token.start + insert.length,
  };
}

// Where a text names one of `names` (the session's commands and skills) as Claude Code
// looks for it in a message: "/name" after a blank or at the very start, with a blank
// or the end after it. In a turn whose message from the person holds one, Claude may
// run that skill through its Skill tool even when only the person may run it
// ("disable-model-invocation"; read from Claude Code 2.1.328, not seen live). So words
// that are not the person's own do not keep one: `slashed` puts each in backticks,
// where Claude Code finds none (a quote, quote.js), and `namesSkill` says whether a
// text has one (a suggested prompt, composer.js). No name: nothing to find.
let lastNames = null; // (the list is the same from one drawing to the next: built once)
function slashWords(names) {
  const key = names.join('\n');
  if (lastNames?.key !== key) {
    const known = [...new Set(names)]
      .filter(name => name && typeof name === 'string')
      .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    lastNames = {
      key,
      found: known.length
        ? new RegExp(`(^|[${BLANKS}])/(?:${known.join('|')})(?=$|[${BLANKS}])`, 'g')
        : null,
    };
  }
  if (lastNames.found) lastNames.found.lastIndex = 0;
  return lastNames.found;
}
// The words Claude Code reads as the person's own order when he types them to it
// ("ultrathink" raises the turn's effort, "ultracode" asks for many agents at once):
// its own pattern, and its own way of writing one that is only spoken of. In a text
// the person did not type (a quote of Claude's or a tool's words, a prompt Claude Code
// suggests) such a word is no order of his.
const KEYWORD = /(ultra)(code|plan|review|think)/gi;
export const keyword = text => new RegExp(KEYWORD.source, 'i').test(String(text ?? ''));
export const unkeyed = text => String(text ?? '').replace(KEYWORD, '$1-$2');

export const namesSkill = (text, names) =>
  text.includes('/') && (slashWords(names)?.test(text) ?? false);
export const slashed = (text, names) =>
  namesSkill(text, names)
    ? text.replace(
        slashWords(names),
        (word, before) => `${before}\`${word.slice(before.length)}\``
      )
    : text;
// Those names, of a session's state (store.js): each command by its name and its other
// names, the skills, and the names Claude Code lists at its start.
export const skillNames = state => [
  ...(state.commands ?? []).flatMap(c => [c.name, ...(c.aliases ?? [])]),
  ...(state.session?.skills ?? []),
  ...(state.session?.slashNames ?? []),
];

// What the text's first character puts the box in: "bash", "slash" or null.
export function modeOf(text) {
  if (text.startsWith('!')) return 'bash';
  return slashQuery(text) === null ? null : 'slash';
}

// The name typed so far after a leading "/", or null once there is a space (or no "/").
export function slashQuery(text) {
  const found = /^\/(\S*)$/.exec(text);
  return found ? found[1] : null;
}

// The command a "/name rest" text starts with: { name, args, bare }.
export function commandOf(text) {
  const found = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(text.trim());
  return found
    ? {
        name: found[1],
        args: (found[2] ?? '').trim(),
        bare: !(found[2] ?? '').trim(),
      }
    : null;
}

// The dim words drawn after what is typed in the box, as the terminal has them: what a
// command takes ("<folder>", "[model]"), and before that the rest of the name of the row
// the "/" list has its pick on (`picked`, null without one). Only for a name alone, or a
// name and one space: with anything after it, nothing. `commands`: [{ name, aliases, hint }].
// They are never part of the text: the box draws them over itself (composer.js).
const GHOSTED = /^\/(\S+)( ?)$/;
// Whether a text may have such words at all (asked before the commands are listed).
export const ghosted = text => GHOSTED.test(text);
export function ghostFor(text, picked, commands) {
  const found = GHOSTED.exec(text);
  if (!found) return '';
  const [, typed, space] = found;
  const after = hint => (hint ? `${space ? '' : ' '}${hint}` : '');
  // What Tab would make of the pick: its name, then what it takes.
  if (picked && !space && picked.name.toLowerCase().startsWith(typed.toLowerCase()))
    return picked.name.slice(typed.length) + after(picked.hint);
  const named = commands.find(c => c.name === typed || (c.aliases ?? []).includes(typed));
  return after(named?.hint);
}

const fold = s => s.toLowerCase().replace(/[:_-]/g, '');

// How well `query` names a command: 0 the whole name, 1 from its start, 2 from the start of a
// word in it, 3 anywhere in it, null not at all.
export function rank(name, query) {
  const q = fold(query);
  if (!q) return 1;
  const n = fold(name);
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const words = name
    .toLowerCase()
    .split(/[:_-]+/)
    .filter(Boolean);
  for (let i = 1; i < words.length; i += 1) {
    if (words.slice(i).join('').startsWith(q)) return 2;
  }
  return n.includes(q) ? 3 : null;
}

// Where a command stands in the list by how its own name is named (`rank`), and by how
// another name of it is (an alias): lower first. A name typed whole, its own, then
// another; then the rows he can read his word in, at the start of the name they are
// listed under, then at the start of a word of it; only then the rows that another name
// alone puts there; last, the word somewhere inside.
const OWN = [0, 2, 3, 6];
const OTHER = [1, 4, 5, 7];

// The commands `query` names, best first (above), then the pane's before the others,
// then by name. `via`: the other name a row is there for, where its own name would
// not put it as high: the row shows it ("/clear (reset)": composer.js `list`). `rank`:
// how well the name it is there for is named.
// (The two kinds of name stood as equals and the row showed its own alone: "/res"
// listed /clear, there for "reset", before /restart and /resume, and Enter ran it;
// "/q" ran /exit, there for "quit"; "/rese" ran /clear beside /deep-research.)
export function matches(commands, query) {
  return commands
    .map(command => {
      const own = rank(command.name, query);
      let [best, place, via] = [own, own === null ? Infinity : OWN[own], undefined];
      for (const alias of command.aliases ?? []) {
        const r = rank(alias, query);
        if (r !== null && OTHER[r] < place) [best, place, via] = [r, OTHER[r], alias];
      }
      return { ...command, rank: best, via, place };
    })
    .filter(command => command.rank !== null)
    .sort(
      (a, b) =>
        a.place - b.place ||
        (a.order ?? 5) - (b.order ?? 5) ||
        a.name.localeCompare(b.name)
    )
    .map(({ place: _place, ...command }) => command);
}

// The row Enter runs: the first, unless it only matches somewhere inside its name.
export function highlighted(items) {
  return items.length && items[0].rank <= 2 ? 0 : -1;
}

// The first shown row so that `pick` is shown, moving the window as little as it can.
export function windowTop(top, pick, count, rows) {
  let first = Math.max(0, Math.min(top, Math.max(0, count - rows)));
  if (pick < 0) return first; // nothing picked: nothing to bring into view
  if (pick < first) first = pick;
  else if (pick >= first + rows) first = pick - rows + 1;
  return first;
}

// Up and down go round; from no highlight, down takes the first row and up the last.
export function step(pick, count, by) {
  if (!count) return -1;
  if (pick < 0) return by > 0 ? 0 : count - 1;
  return (pick + by + count) % count;
}

// What a row of a list is, whatever its place: a command by its name (no name is a
// row twice: builtins.js `rows`), a file or an earlier prompt by its text.
const rowOf = item => (item && typeof item === 'object' ? item.name : item);

// The list over the box, whichever it is (commands, files, earlier prompts): which row is
// picked and which rows are shown. Both belong to what the list is of (`id`: its kind and
// the text it answers): for any other list, and for no list (`turn(null)`), they start
// over. `closed`: the list Esc closed.
// A pick he moved to is that ROW, wherever it stands when the list is asked again: the
// rows of a list change under one text (Claude Code's list of commands arrives, the
// reading of its program does, a search for files answers). (It was kept by its place:
// he moved to /workflows, the list arrived, and the highlight stood on /mobile, which
// Enter then ran.) Where the row is no longer there, the list picks as if he had
// moved to none.
export class Picks {
  constructor(rows) {
    this.rows = rows; // rows shown before the list scrolls
    this.closed = null;
    this.forget();
  }

  forget() {
    this.of = null;
    this.pick = null;
    this.row = undefined;
    this.top = 0;
  }

  // The text now asks for the list `id` (null: for none): a pick made for another is
  // not this one's.
  turn(id) {
    if (id === this.of) return;
    this.forget();
    this.of = id;
  }

  // Where the list `id` stands, its rows being `items`: { pick, top }. `first`: the row
  // picked while the person chose none (-1: no row).
  at(id, items, first) {
    let pick = first;
    if (this.of === id && this.pick !== null && this.pick >= 0) {
      // (At its place still, most often; and of two rows that read the same, the one
      // he stands on.)
      const at = rowOf(items[this.pick]) === this.row ? this.pick : items.findIndex(item => rowOf(item) === this.row);
      if (at >= 0) pick = at;
    }
    return {
      pick,
      top: windowTop(this.of === id ? this.top : 0, Math.max(pick, 0), items.length, this.rows),
    };
  }

  // One row up or down from where the list `m` stands ({ id, items, pick, top }).
  move(m, by) {
    this.of = m.id;
    this.pick = step(m.pick, m.items.length, by);
    this.row = rowOf(m.items[this.pick]);
    this.top = windowTop(m.top, this.pick, m.items.length, this.rows);
  }
}

const PICTURES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);
const CONVERTIBLE = new Set(['bmp', 'tif', 'tiff', 'heic', 'avif']);

export function extension(path) {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

// A picture Claude can look at as it is.
export function isPicture(path) {
  return PICTURES.has(extension(path));
}

// A picture that has to become a PNG first.
export function needsConversion(path) {
  return CONVERTIBLE.has(extension(path));
}

// How each attached file shows over the text: pictures are numbered, others show their name.
export function labelsOf(files) {
  let pictures = 0;
  return files.map(file =>
    file.picture ? `Image #${(pictures += 1)}` : baseName(file.path)
  );
}

// What clipboard.jxa printed: a JSON list of { kind: "image" | "file", path }. (A script
// of an earlier build printed a line each, "image<TAB>path" or "file<TAB>path", where a
// path that holds a line break read as two files: still read, should one answer.)
export function parseClipboard(stdout) {
  const said = String(stdout).trim();
  if (/^[[{]/.test(said)) {
    let list = null;
    try {
      list = JSON.parse(said);
    } catch {
      // Cut short: it names nothing.
    }
    return (Array.isArray(list) ? list : [])
      .filter(
        item =>
          (item?.kind === 'image' || item?.kind === 'file') &&
          typeof item.path === 'string' &&
          item.path
      )
      .map(({ kind, path }) => ({ kind, path }));
  }
  const items = [];
  for (const line of String(stdout).split(/\r?\n/)) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const kind = line.slice(0, tab);
    const path = line.slice(tab + 1);
    if ((kind === 'image' || kind === 'file') && path)
      items.push({ kind, path });
  }
  return items;
}

// Walking the prompts typed before: the index after a step, null meaning the box's own text.
export function stepHistory(at, count, by) {
  if (!count) return null;
  if (at === null) return by > 0 ? 0 : null;
  const next = at + by;
  if (next < 0) return null;
  return Math.min(next, count - 1);
}

// The permission modes Shift+Tab walks through, in Claude Code's order.
export function nextMode(current, { bypass = true, auto = false } = {}) {
  const order = ['default', 'acceptEdits', 'plan'];
  if (bypass) order.push('bypassPermissions');
  if (auto) order.push('auto');
  const at = order.indexOf(current);
  return order[(at + 1) % order.length];
}

export const MODES = {
  default: {
    label: 'Ask first',
    short: 'ask',
    glyph: 'shield',
    tone: 'muted',
    about: 'Asks before edits and commands',
  },
  acceptEdits: {
    label: 'Accept edits',
    short: 'accept edits',
    glyph: 'pencil',
    tone: 'magenta',
    about: 'Edits files without asking',
  },
  plan: {
    label: 'Plan',
    short: 'plan',
    glyph: 'map',
    tone: 'cyan',
    about: 'Reads and plans, changes nothing',
  },
  auto: {
    label: 'Auto',
    short: 'auto',
    glyph: 'zap',
    tone: 'warn',
    about: 'A classifier approves safe actions',
  },
  bypassPermissions: {
    label: 'Bypass',
    short: 'bypass',
    glyph: 'zap',
    tone: 'bad',
    about: 'Runs everything without asking',
  },
  dontAsk: {
    label: "Don't ask",
    short: "don't ask",
    glyph: 'x',
    tone: 'muted',
    about: 'Refuses what is not already allowed',
  },
};

// -- large pastes -------------------------------------------------------------------------------
// A long text put into the box in one step is kept aside and stands in the box as a short
// token, as in the terminal; the message sent has the text again.

const PASTE_LINES = 12;
const PASTE_CHARS = 1600;
const PASTE_TOKEN = /\[Pasted text #(\d+) \+\d+ lines\]/g;
const PASTE_MARK = '[Pasted text #'; // what every token begins with

// What was put into `now` in one step, seen against `before`: { at, text }, or null when
// nothing was added.
// (Asked at every key: by slices first, then by characters. Character by character it
// was two thirds of a key in a large box: 2.6 ms at 200 KB, 13 ms at 1 MB.)
const SLICE = 2048;
export function insertedChunk(before, now) {
  if (now.length <= before.length) return null;
  const [n, w] = [before.length, now.length];
  let head = 0;
  while (head + SLICE <= n && before.slice(head, head + SLICE) === now.slice(head, head + SLICE))
    head += SLICE;
  while (head < n && before.charCodeAt(head) === now.charCodeAt(head)) head += 1;
  const most = n - head;
  let tail = 0;
  while (
    tail + SLICE <= most &&
    before.slice(n - tail - SLICE, n - tail) === now.slice(w - tail - SLICE, w - tail)
  )
    tail += SLICE;
  while (tail < most && before.charCodeAt(n - 1 - tail) === now.charCodeAt(w - 1 - tail)) tail += 1;
  return { at: head, text: now.slice(head, w - tail) };
}

// The number of lines of a chunk worth folding, 0 for one that stays as typed.
export function foldable(text) {
  const lines = text.split('\n').length;
  return lines >= PASTE_LINES || text.length >= PASTE_CHARS ? lines : 0;
}

export const pasteToken = (n, lines) => `[Pasted text #${n} +${lines} lines]`;

// The token a paste stands in the box as: its number, and its own count of lines.
export const tokenOf = (n, whole) => pasteToken(n, String(whole).split('\n').length);

// The tokens a text holds, in order: [{ n, at, end, token }] (`at` to `end`: its place).
export function pasteTokens(text) {
  if (!String(text).includes(PASTE_MARK)) return [];
  return [...String(text).matchAll(PASTE_TOKEN)].map(found => ({
    n: Number(found[1]),
    at: found.index,
    end: found.index + found[0].length,
    token: found[0],
  }));
}

// Whether a token of a text is one of these pastes: by its number and that paste's own
// count of lines. Any other "[Pasted text #N …]" is words (a quote of one, an earlier
// prompt that held one).
const pasteOf = (token, n, pastes) =>
  pastes.has(n) && token === tokenOf(n, pastes.get(n)) ? pastes.get(n) : null;

export function expandPastes(text, pastes) {
  return String(text).replace(PASTE_TOKEN, (all, n) => pasteOf(all, Number(n), pastes) ?? all);
}

// The tokens of a text that have no paste behind them: sent, they are their own words.
export function deadTokens(text, pastes) {
  return pasteTokens(text).filter(t => pasteOf(t.token, t.n, pastes) === null);
}

// How `now` differs from `before`: what both begin with (`head` characters) and end with
// (`tail`), and what stands between those in each (`removed`, `inserted`).
// A text put in or taken out that begins as what follows it does, or ends as what stands
// before it, can be read in more than one way ("[b]" out of "[a][b]": the beginning is
// "[" and the end "b]", or the end is all of what is left). The beginning is taken as
// long as it goes, and the end has the rest; `fromEnd`: the end first.
export function changedSpan(before, now, fromEnd = false) {
  const most = Math.min(before.length, now.length);
  // (Plain loops over the code units: this is asked at every key of a box that holds a
  // paste or a message's copy. Through a function per character it was most of a key.)
  const b = before.length - 1;
  const n = now.length - 1;
  let head = 0;
  let tail = 0;
  if (!fromEnd) while (head < most && before.charCodeAt(head) === now.charCodeAt(head)) head += 1;
  while (tail < most - head && before.charCodeAt(b - tail) === now.charCodeAt(n - tail)) tail += 1;
  if (fromEnd) while (head < most - tail && before.charCodeAt(head) === now.charCodeAt(head)) head += 1;
  return {
    head,
    tail,
    removed: before.slice(head, before.length - tail),
    inserted: now.slice(head, now.length - tail),
  };
}

// Where a pane opened without a folder starts, as Herdr starts a new terminal: in the folder
// of the terminal the person was in. A pane split into a tab is beside that tab's own
// terminal; a new tab opens beside the one that was shown, so there it is the terminal of
// the tab before. Then the space's own folder, then its first terminal's, then (null) the
// machine's home.
export function startFolder(space, tab, all) {
  const tabs = space?.tabs ?? [];
  const terminalsOf = id => all.filter(x => x.tab === id && x.terminal && x.cwd);
  const at = tabs.findIndex(t => t.id === tab);
  const here = terminalsOf(tab);
  const beside = at > 0 ? terminalsOf(tabs[at - 1].id) : [];
  const nearest = list => (list.find(x => x.focused) ?? list[0])?.cwd;
  const first = tabs.flatMap(t => terminalsOf(t.id))[0]?.cwd;
  return nearest(here) || nearest(beside) || space?.folder || first || null;
}

