// Finding text: in a conversation's rows (Ctrl+F) and among the prompts typed before
// (Ctrl+R). Pure: no host calls, so it runs under node for the tests.
//
// A row is searched by what it would show, part by part: a tool call's title and detail
// show at once, its output only once the call is unfolded, the lines past "show more" only
// once that is opened too, as many pages down as the line is. rowparts.js says what those
// parts are and what has to be open for each to be seen: the same list the transcript
// draws from.
import { endTrimmed } from './format.js';
import { pagesFor, pagesUpTo, rowTexts } from './rowparts.js';

const lower = text => String(text ?? '').toLowerCase();

// Text drawn from markdown is found by what shows of it: without the marks of emphasis and
// code, a line break counting as a space. The query loses the same, so nothing that would
// match as typed is missed.
const shown = text => lower(text).replace(/[*`]/g, '').replace(/\s+/g, ' ');

// Which line of `text` the character at `at` is on, from 0.
function lineOf(text, at) {
  let line = 0;
  for (
    let i = text.indexOf('\n');
    i >= 0 && i < at;
    i = text.indexOf('\n', i + 1)
  )
    line += 1;
  return line;
}

// One text of a row (see rowparts.js) as what is looked through: { part, hay, md, open,
// more }. Nothing to read, null.
// `within`: the text is one of a long answer's parts, which page as a block's lines do
// ({ more, at }: how they page, and the part's place among them).
function searchable({ name, text, md, open, more, within = null }) {
  if (md) {
    const said = shown(text);
    return said.trim() ? { part: name, hay: said, md, open, more: null, within } : null;
  }
  const said = endTrimmed(text);
  if (!said.trim()) return null;
  return { part: name, hay: lower(said), md, open, more, within };
}

// What can be found in one row: { parts, nested }. `nested`: the rows inside it (an
// agent's steps) and what must be open for them to show. `depth`: how deep inside agents
// the row is.
export function partsOf(
  row,
  { key = '', cwd = null, home = null, footer = null } = {},
  depth = 0
) {
  const { texts, nested } = rowTexts(row, { key, cwd, home, depth, footer });
  return { parts: texts.map(searchable).filter(Boolean), nested };
}

// Keeps what each row can be found by until the row changes (`row.rev`), so a new query, or
// the same one after more rows came, reads only the rows that are new or different.
export function createFinder({ key = '', cwd = null, home = null, footer = null } = {}) {
  return { key, cwd, home, footer, index: new WeakMap() };
}

function entryOf(finder, row, depth) {
  const had = finder.index.get(row);
  if (had && had.rev === row.rev) return had;
  let found;
  try {
    found = partsOf(row, finder, depth);
  } catch {
    // A row this cannot read is a row nothing is found in.
    found = { parts: [], nested: null };
  }
  const entry = { rev: row.rev, parts: found.parts, nested: found.nested };
  finder.index.set(row, entry);
  return entry;
}

// One row of a search: what is found in it goes to `out`, and the rows inside it (an
// agent's steps) come back to be read next, each with what must be open for it to
// show: [[row, outer, depth]].
function walk(finder, row, needle, outer, top, index, out, depth = 0) {
  const entry = entryOf(finder, row, depth);
  for (const p of entry.parts) {
    const wanted = p.md ? needle.md : needle.plain;
    const at = wanted ? p.hay.indexOf(wanted) : -1;
    if (at < 0) continue;
    const open = [...outer, ...p.open];
    // Past what shows folded: "show more" as well, and how many pages of it: at least so
    // many, and at most so many (with more, a long block folds its first lines away).
    const line = p.more ? lineOf(p.hay, at) : 0;
    const pages = p.more ? pagesFor(p.more, line) : 0;
    const most = p.more ? pagesUpTo(p.more, line) : Infinity;
    if (pages) open.push(p.more.id);
    const far = pages || Number.isFinite(most) ? { [p.more.id]: [pages, most] } : {};
    // One of a long answer's parts: the page of the answer it is on, the same way.
    if (p.within) {
      const least = pagesFor(p.within.more, p.within.at);
      if (least) open.push(p.within.more.id);
      far[p.within.more.id] = [least, pagesUpTo(p.within.more, p.within.at)];
    }
    out.push({
      row: top,
      index,
      in: row.id,
      part: p.part,
      open,
      pages: far,
    });
  }
  if (!entry.nested) return [];
  // An agent's steps: all but the last ones are behind "earlier steps" as well.
  const { rows, open, steps, last } = entry.nested;
  const inside = [...outer, open];
  const earlier = [...inside, steps];
  return rows.map((kid, i) => [kid, i < rows.length - last ? earlier : inside, depth + 1]);
}

// Where `query` is in the conversation, top to bottom, whatever its case:
// [{ row, index, in, part, open, pages }]. `row` and `index` are the top-level row and its
// place in `rows` (what the view can bring into sight); `in` is the row that holds the
// text, which is another one inside an agent's call; `part` says where in it; `open` lists
// what must be unfolded for the text to show, and `pages` how many pages of a long block's
// "show more", by its name: [at least, at most].
export function search(finder, rows, query) {
  const scan = startSearch(finder, rows, query);
  searchSome(scan);
  return scan.matches;
}

// The same search in pieces, for a conversation long enough that reading every row for the
// first time would hold up the pane. Rows are read from the newest up: where the view
// goes first is near the end. { next, back, matches }: `back` holds what was found so far,
// one list per row, newest row first; `matches` is all of it once every row was read.
// `todo`, `one`: the row a piece ended in, see `searchSome`.
export function startSearch(finder, rows, query) {
  const typed = String(query ?? '');
  return {
    finder,
    rows,
    needle: typed ? { plain: lower(typed), md: shown(typed) } : null,
    next: typed ? rows.length - 1 : -1,
    todo: null,
    one: null,
    back: [],
    matches: null,
  };
}

// Reads rows for about `ms`; true once the search is complete. The clock is looked at
// after every row read, a row inside an agent's too: an agent's row holds every step of
// the agent, and read in one go it was one piece (84 ms for 500 steps of 20 KB, 800 ms
// for 5,000). So a piece may end inside a row, and the next goes on there: `todo` holds
// the rows of it still to read (the next one last), `one` what was found in it so far,
// which counts (`back`) once the whole row was read. (A row that is no longer the one at
// its place when the next piece comes, the conversation having lost a row meanwhile, is
// let go: the row that stands there now is read from its start.)
export function searchSome(scan, ms = Infinity) {
  const until = ms === Infinity ? Infinity : Date.now() + ms;
  let late = false;
  while (scan.next >= 0 && !late) {
    const row = scan.rows[scan.next];
    if (!scan.todo || scan.todo.of !== row) {
      scan.todo = row ? [[row, [], 0]] : [];
      scan.todo.of = row;
      scan.one = [];
    }
    while (scan.todo.length && !late) {
      const [at, outer, depth] = scan.todo.pop();
      const kids = walk(scan.finder, at, scan.needle, outer, row.id, scan.next, scan.one, depth);
      for (let i = kids.length - 1; i >= 0; i -= 1) scan.todo.push(kids[i]);
      late = Date.now() >= until;
    }
    if (scan.todo.length) break;
    if (scan.one.length) scan.back.push(scan.one);
    scan.todo = null;
    scan.one = null;
    scan.next -= 1;
  }
  if (scan.next < 0 && !scan.matches) {
    scan.matches = [];
    for (let i = scan.back.length - 1; i >= 0; i -= 1)
      for (const m of scan.back[i]) scan.matches.push(m);
  }
  return scan.next < 0;
}

// The places a search stops at: one per top-level row, since a row is what can be brought
// into sight and marked. [{ row, index, parts, open, pages }]: `open` is everything that
// has to be unfolded for all of the row's matches to show, `pages` how far each long block
// among them.
export function stops(matches) {
  const out = [];
  for (const m of matches) {
    let stop = out[out.length - 1];
    if (!stop || stop.index !== m.index) {
      stop = { row: m.row, index: m.index, parts: [], open: [], pages: {} };
      out.push(stop);
    }
    stop.parts.push(m.part);
    for (const id of m.open) if (!stop.open.includes(id)) stop.open.push(id);
    for (const [id, range] of Object.entries(m.pages ?? {}))
      if (!stop.pages[id] || range[0] > stop.pages[id][0]) stop.pages[id] = range;
  }
  return out;
}

// Which stop a search stands on first: the one at row `anchor` or the nearest above it,
// else the first below. The view is at the conversation's end most of the time, so this is
// the latest place the text was said.
export function standAt(found, anchor) {
  let at = -1;
  for (let i = 0; i < found.length && found[i].index <= anchor; i += 1) at = i;
  return at >= 0 ? at : found.length ? 0 : -1;
}

// The earlier prompts that hold `query`, whatever its case, in the order given (newest
// first). No query: all of them.
export function promptsWith(prompts, query) {
  const wanted = lower(query);
  if (!wanted) return prompts;
  return prompts.filter(p => lower(p).includes(wanted));
}
