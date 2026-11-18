// Finding text: in a conversation's rows (Ctrl+F) and among the prompts typed before
// (Ctrl+R). Pure: no host calls, so it runs under node for the tests.
//
// A row is searched by what it would show, part by part: a tool call's title and detail
// show at once, its output only once the call is unfolded, the lines past "show more" only
// once that is opened too. Each part therefore says what has to be open for it to be seen.
// The names of those things are made here the way transcript.js makes them.
import { describe, diffLines, errorText, resultText } from './tools.js';

const MAX_LINES = 400; // what "show more" stops at in transcript.js: nothing past it shows

const lower = text => String(text ?? '').toLowerCase();

// Text drawn from markdown is found by what shows of it: without the marks of emphasis and
// code, a line break counting as a space. The query loses the same, so nothing that would
// match as typed is missed.
const shown = text => lower(text).replace(/[*`]/g, '').replace(/\s+/g, ' ');

// The first `lines` lines of a text.
function firstLines(text, lines) {
  let at = -1;
  for (let n = 0; n < lines; n += 1) {
    at = text.indexOf('\n', at + 1);
    if (at < 0) return text;
  }
  return text.slice(0, at);
}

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

// One searchable part. `open`: what must be unfolded for it to show. `more`: { id, after },
// lines from `after` on show only once `id` is open, and none past `limit`. `md`: drawn
// from markdown.
function plain(part, text, open = [], more = null, limit = MAX_LINES) {
  const said = String(text ?? '').replace(/\n+$/, '');
  if (!said.trim()) return null;
  return {
    part,
    hay: lower(more ? firstLines(said, limit) : said),
    md: false,
    open,
    more,
  };
}

function prose(part, text, open = []) {
  const said = shown(text);
  return said.trim() ? { part, hay: said, md: true, open, more: null } : null;
}

const toolKey = (key, row) => `${key}-tool-${row.id}`;

function toolParts(row, key, cwd) {
  const d = describe(row, cwd);
  const id = toolKey(key, row);
  const inside = [id];
  const err = row.state === 'error' ? errorText(row) : '';
  const fail = name =>
    plain('error', err, inside, { id: `${id}-${name}:all`, after: 10 });
  const parts = [
    plain(
      'title',
      [
        d.title,
        d.detail,
        row.state === 'denied' && row.feedback
          ? `You said: ${row.feedback}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    ),
  ];
  switch (d.body) {
    case 'output': {
      if (d.command && (d.command.includes('\n') || d.command.length > 90))
        parts.push(
          plain('command', `$ ${d.command}`, inside, {
            id: `${id}-cmd:all`,
            after: 6,
          })
        );
      parts.push(
        plain(err ? 'error' : 'output', err || d.output, inside, {
          id: `${id}-out:all`,
          after: 10,
        })
      );
      break;
    }
    case 'diff':
      parts.push(
        err
          ? fail('err')
          : plain(
              'diff',
              diffLines(row)
                .map(line => line.text)
                .join('\n'),
              inside,
              { id: `${id}:all`, after: 28 }
            )
      );
      break;
    case 'code':
      parts.push(
        err
          ? fail('err')
          : plain('code', d.code, inside, { id: `${id}:all`, after: 40 })
      );
      break;
    case 'workflow':
      parts.push(
        plain(
          'workflow',
          [
            ...(d.phases ?? []).map(p => p.title),
            ...(d.agents ?? []).flatMap(a => [
              a.label ?? a.promptPreview,
              a.resultPreview,
            ]),
          ]
            .filter(Boolean)
            .join('\n'),
          inside
        )
      );
      break;
    case 'list':
      parts.push(
        err
          ? fail('err')
          : plain(
              'list',
              (d.list ?? [])
                .map(x => (typeof x === 'string' ? x : JSON.stringify(x)))
                .join('\n'),
              inside,
              { id: `${id}-list:all`, after: 10 }
            )
      );
      break;
    case 'links':
      parts.push(
        plain(
          'links',
          (d.links ?? [])
            .slice(0, 12)
            .map(link => `${link.title}\n${link.url}`)
            .join('\n'),
          inside
        )
      );
      break;
    case 'todos':
      parts.push(
        plain(
          'todos',
          (d.todos ?? [])
            .map(todo => `${todo.content ?? ''}\n${todo.activeForm ?? ''}`)
            .join('\n'),
          inside
        )
      );
      break;
    case 'question': {
      const answers = d.answers ?? {};
      parts.push(
        plain(
          'question',
          (d.questions ?? [])
            .map(
              q =>
                `${q.question}\n${[answers[q.question] ?? ''].flat().join(', ')}`
            )
            .join('\n'),
          inside
        )
      );
      break;
    }
    case 'plan':
      parts.push(prose('plan', d.plan, inside));
      break;
    case 'agent':
      // What the agent did is its own rows (`children`), searched one by one.
      parts.push(prose('prompt', d.prompt, [id, `${id}:prompt`]));
      if (err) parts.push(fail('err'));
      if (row.state === 'done') parts.push(prose('report', d.report, inside));
      break;
    case 'images':
      if (err) parts.push(fail('err'));
      break;
    case 'text': {
      const said = err || d.text || resultText(row.result);
      parts.push(err ? fail('err') : prose('output', said, inside));
      break;
    }
    default: {
      const input = JSON.stringify(row.input ?? {}, null, 2);
      if (input !== '{}')
        parts.push(
          plain('input', input, inside, { id: `${id}-in:all`, after: 12 })
        );
      parts.push(
        plain(err ? 'error' : 'output', err || resultText(row.result), inside, {
          id: `${id}-out:all`,
          after: 10,
        })
      );
    }
  }
  return {
    parts: parts.filter(Boolean),
    nested: d.body === 'agent' ? id : null,
  };
}

// What can be found in one row: { parts, nested }. `nested` names what must be open for the
// rows inside it (an agent's) to show.
export function partsOf(row, { key = '', cwd = null } = {}) {
  let parts = [];
  switch (row.kind) {
    case 'user': {
      const text = String(row.text ?? '');
      const long = text.split('\n').length > 16;
      parts = [
        // A long message shows whole once it is opened: no limit.
        plain(
          'text',
          text,
          [],
          long ? { id: `${key}-user-all-${row.id}`, after: 12 } : null,
          Infinity
        ),
        plain(
          'file',
          (row.files ?? []).map(f => f.slice(f.lastIndexOf('/') + 1)).join('\n')
        ),
      ];
      break;
    }
    case 'text':
      parts = [prose('text', row.text)];
      break;
    case 'thinking':
      parts = [prose('thinking', row.text, [`${key}-think-${row.id}`])];
      break;
    case 'tool':
      return toolParts(row, key, cwd);
    case 'notice':
      parts = [prose('text', row.text)];
      break;
    case 'compact':
      parts = [
        plain('text', 'Conversation compacted'),
        prose('summary', row.summary, [`${key}-${row.id}`]),
      ];
      break;
    case 'bash':
      parts = [
        plain(
          'output',
          [row.stdout, row.stderr].filter(x => x && x.trim()).join('\n'),
          [],
          { id: `${key}-${row.id}:all`, after: 10 }
        ),
      ];
      break;
    case 'error':
      parts = [plain('text', row.text)];
      break;
    case 'turn':
      if (row.failed && row.error) parts = [plain('text', row.error)];
      break;
    default:
      parts = [];
  }
  return { parts: parts.filter(Boolean), nested: null };
}

// Keeps what each row can be found by until the row changes (`row.rev`), so a new query, or
// the same one after more rows came, reads only the rows that are new or different.
export function createFinder({ key = '', cwd = null } = {}) {
  return { key, cwd, index: new WeakMap() };
}

function entryOf(finder, row) {
  const had = finder.index.get(row);
  if (had && had.rev === row.rev) return had;
  let found;
  try {
    found = partsOf(row, finder);
  } catch {
    // A row this cannot read is a row nothing is found in.
    found = { parts: [], nested: null };
  }
  const entry = { rev: row.rev, parts: found.parts, nested: found.nested };
  finder.index.set(row, entry);
  return entry;
}

function walk(finder, row, needle, outer, top, index, out) {
  const entry = entryOf(finder, row);
  for (const p of entry.parts) {
    const wanted = p.md ? needle.md : needle.plain;
    const at = wanted ? p.hay.indexOf(wanted) : -1;
    if (at < 0) continue;
    const open = [...outer, ...p.open];
    if (p.more && lineOf(p.hay, at) >= p.more.after) open.push(p.more.id);
    out.push({ row: top, index, in: row.id, part: p.part, open });
  }
  if (entry.nested && row.children?.length) {
    const inside = [...outer, entry.nested];
    for (const kid of row.children)
      walk(finder, kid, needle, inside, top, index, out);
  }
}

// Where `query` is in the conversation, top to bottom, whatever its case:
// [{ row, index, in, part, open }]. `row` and `index` are the top-level row and its place
// in `rows` (what the view can bring into sight); `in` is the row that holds the text,
// which is another one inside an agent's call; `part` says where in it; `open` lists what
// must be unfolded for the text to show.
export function search(finder, rows, query) {
  const scan = startSearch(finder, rows, query);
  searchSome(scan);
  return scan.matches;
}

// The same search in pieces, for a conversation long enough that reading every row for the
// first time would hold up the pane. Rows are read from the newest up: where the view
// goes first is near the end. { next, back, matches }: `back` holds what was found so far,
// one list per row, newest row first; `matches` is all of it once every row was read.
export function startSearch(finder, rows, query) {
  const typed = String(query ?? '');
  return {
    finder,
    rows,
    needle: typed ? { plain: lower(typed), md: shown(typed) } : null,
    next: typed ? rows.length - 1 : -1,
    back: [],
    matches: null,
  };
}

// Reads rows for about `ms`; true once the search is complete.
export function searchSome(scan, ms = Infinity) {
  const until = ms === Infinity ? Infinity : Date.now() + ms;
  while (scan.next >= 0) {
    const row = scan.rows[scan.next];
    const one = [];
    if (row) walk(scan.finder, row, scan.needle, [], row.id, scan.next, one);
    if (one.length) scan.back.push(one);
    scan.next -= 1;
    if (Date.now() >= until) break;
  }
  if (scan.next < 0 && !scan.matches) {
    scan.matches = [];
    for (let i = scan.back.length - 1; i >= 0; i -= 1)
      for (const m of scan.back[i]) scan.matches.push(m);
  }
  return scan.next < 0;
}

// The places a search stops at: one per top-level row, since a row is what can be brought
// into sight and marked. [{ row, index, parts, open, inner }]: `inner` are the rows inside
// it that hold the text.
export function stops(matches) {
  const out = [];
  for (const m of matches) {
    let stop = out[out.length - 1];
    if (!stop || stop.index !== m.index) {
      stop = { row: m.row, index: m.index, parts: [], open: [], inner: [] };
      out.push(stop);
    }
    stop.parts.push(m.part);
    for (const id of m.open) if (!stop.open.includes(id)) stop.open.push(id);
    if (m.in !== m.row && !stop.inner.includes(m.in)) stop.inner.push(m.in);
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
