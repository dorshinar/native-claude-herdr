// The walk over the folding of tool calls (test/fold24-walk.test.mjs): the log's acts and
// the person's at random from a seed, against the real pane (test/drive.mjs), judged by
// what a person expects of the screen and by nothing the code says of itself. The oracle
// keeps the conversation as a person knows it (`known`: what each row is and how it
// ended, from the walk's own acts, or in the stream kind from the notes of the log's
// lines) and what he did (`said`: the runs he unfolded or folded by their lines; `all`:
// Ctrl+O; `hand`: the calls and thoughts he unfolded by their own lines; `open`: the look
// "/tools open"), and holds the screen to it:
//   O1  a call that runs, asks, failed, was denied or cut short, and a thought being
//       thought, has a row of its own in sight
//   O2  his words and Claude's are in sight; a row out of sight has its run's line; one
//       stretch of calls has one line, and the line says the calls that ended among the
//       rows it stands for, and how many of them failed, were denied, were interrupted
//   O3  what he unfolded by a run's line is in sight until he folds it
//   O4  a call or a thought he unfolded by its own line is in sight, in either look
//   O5  (rows that come through the store) the runs found by reading what the log
//       changed are the runs that reading every row finds
//   O6  the line he clicked is still there after the click, the rows over it the rows
//       that were; unfolded, the run's rows stand under it, from the run's first where
//       the line stood at the run's start; folded from a later page of the run, the
//       line is the page's first child still
//   O7  a line stands over a stretch only from three rows that are done with, two of
//       them calls (25W7: one call keeps its row, with its command), and then on
//       every page that draws a row of the stretch
//   O8  with everything unfolded (Ctrl+O) every row of a run is in sight, but for a run
//       he folded since
//   O9  under a folded run's line stands nothing that is done with and that he did not
//       unfold himself
//   P1  a click on "Show earlier" or "Show later" brings rows that were not drawn,
//       from that side
//   P2  what the two lines count is the LINES a click can bring: what the rows the
//       page does not hold are, drawn (a row that shows is one, one behind its run's
//       folded line is none, every run among them whose line the page does not draw
//       is one more: its line), counted
//       from the log by what he knows of each row (25W3: the two numbers were rows,
//       "Show earlier (1917 more)" over forty lines)
//   E0  (the stream kind) every message of his is a row, every call has one
//   E5  (the stream kind, with no act of his) the same log read anew, every line at
//       once, and read back as history gives the same runs and the same screen
// (O7 to O9 and the line's words where every call folds; in the look before, O2's "a row
// out of sight has a line" and O3 by what his click brought in sight.)
// The rows the pager holds back ("Show earlier (N more)", "Show later (N newer)") are a
// click away by its own line and are not asked for; a run's line is, on every page of
// the run. How many lines the pane SAYS it holds back is held to the log (P2: it was
// taken as said, and "Show later (30 newer)" over thirty calls behind the line drawn,
// or a line whose click brings nothing, lived every walk), and so is each click (P1).
// The page itself is the rows it draws, by nothing the pane says.
// O2 holds the line's kinds too, each with its number, to a count of the log's calls
// ("Bash ×4" over three calls lived: the line was held to its first words).
// The acts are the log's (a call comes, ends, a thought, words, an answer of no word, a
// message, a call gets steps of its own, a burst of calls) and his (a click on a run's
// line, on a call's or a thought's own line, "/tools open" and back, Ctrl+O, the pager's
// two lines). The kinds: the lens' own acts; `kids`: calls get steps; `wide`: his other
// acts; `log`: the rows come through the store; `long`: bursts of calls and the pager;
// `stream`: a conversation's log in Claude Code's own stream shapes (`streamed`), line
// by line through the store, with his acts between the lines or (`quiet`) without.
// Every walk closes its pane (a pane that is not closed is held by the app's list of its
// panes' Agents: agentabsent.js `copies`).
//
// Run by itself it prints one line of JSON: node test/stubs/fold24-walk.mjs from=1
// seeds=150 kids=1 wide=0 log=0 long=0 stream=0 quiet=0 [acts=40] [only=P1,P2: the
// oracle's sentences that count]. FOLD24_PLANT names a fault to plant in mod/ before the
// pane is loaded (PLANTS): a test runs it so to see that the oracle finds the fault.
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

import { call, kids, lineSays, person, thought, words } from './fold24.mjs';

// Each: [what stands once in mod/transcript.js, what is put there]; a third names
// another file of mod/. Or several of these.
export const PLANTS = {
  // 24C3 itself: a call is of a run by its steps too, so one that gets steps leaves its
  // run, and the run's second half folds again under a new name.
  steps: [
    "row.kind === 'thinking' || runCall(row) || (within && blank(row)),",
    "row.kind === 'thinking' || plainCall(row) || (within && blank(row)),",
  ],
  // A call that failed, was refused or cut short goes behind the line.
  failed: [
    "const settled = row => row.state === 'done' && !row.children?.length;",
    "const settled = row => !['running', 'asking', 'pending'].includes(row.state) && !row.children?.length;",
  ],
  // What he unfolded himself goes behind its run's line.
  hand: [
    'const handed = (hand, row) => hand[row.kind]?.has(row.id) === true;',
    'const handed = () => false;',
  ],
  // Ctrl+O unfolds no run.
  ctrlo: [
    'unfolded: of => Boolean(isOpen(v, of.id, look.live && v.allOpen === true)),',
    'unfolded: of => Boolean(isOpen(v, of.id, false)),',
  ],
  // Two calls fold to a line.
  fromtwo: ['const FOLD_FROM = 3;', 'const FOLD_FROM = 2;'],
  // 25W7 as it was: a run with one call folds ("1 tool call: Bash").
  onecall: ['const CALLS_FROM = 2;', 'const CALLS_FROM = 1;'],
  // 25W3 as it was: the pager's two lines count rows.
  rowcount: ['      const n = view.lines(a, b);', '      const n = b - a;', 'main.js'],
  // The count of the lines above the page is kept whatever the log changed there.
  stale: [
    '(had.serial === entry.serial || (had.serial + 1 === entry.serial && entry.fresh >= had.b))',
    'true',
  ],
  // …and whatever he unfolded or folded.
  unturned: ["['first', 'a', 'look', 'all', 'turns', 'loose']", "['first', 'a', 'look', 'loose']"],
  // …and though a call that ended under the page made a run of the rows above it.
  edgeless: ['        had.over === runSaid(runs, had.b - 1) &&\n', ''],
  // …and where the page moved on, the run it had ended inside has its line twice.
  twice: ['now.raw = had.raw + walked(had.b, upTo) - (inside && inside.end >= had.b ? 1 : 0);', 'now.raw = had.raw + walked(had.b, upTo);'],
  // The line of a run with a failed call does not say so.
  nofail: [
    'if (how) oneMore(ends, how);',
    "if (how && how !== 'failed') oneMore(ends, how);",
  ],
  // 25B1 as it was: a run's line is drawn only where the run begins.
  pushed: [
    'if (over && over.start < from) line(over, unfolded(over), from, true);',
    'if (over && over.start < from) void over;',
  ],
  // 25B1 as it was: a click on a run's line leaves the window the conversation's last rows.
  stay: [
    '.on_click((_e, cx) => turnRun(v, run, open, cx))',
    '.on_click((_e, cx) => fold(v, run.id, !open, cx))',
  ],
  // 24C3b as it was: in the look before a run is named by its own first row.
  open: [
    'const id = `fold:${(kin ? rows[stretch] : look.first(rows, start, end)).id}`;',
    'const id = `fold:${(kin ? rows[start] : look.first(rows, start, end)).id}`;',
  ],
  // (Pass 25's second wave, 25T1: the tests lens' three, each 0 of the suite's walks.)
  // A kind's number is one too many: "Bash ×4" over three calls.
  kinds: [
    'said.push(n > 1 ? `${kind} ×${grouped(n)}` : kind);',
    'said.push(n > 1 ? `${kind} ×${grouped(n + 1)}` : kind);',
  ],
  // A click on "Show later" turns no page.
  later: [
    '      const end = this.held(count - this.skip, WINDOW, count).until;',
    '      const end = count - this.skip;',
    'scroll.js',
  ],
  // A run folded from a later page of it: nothing keeps the window at its line with
  // the end in view, and the end's rows come over the line he clicked. (scroll26: it
  // was "the window stays inside the folded run": a folded run a window begins inside
  // is its line now, wherever the window begins.)
  inside: [
    "    if (over === 'line') this.floor = row;",
    "    if (over === 'line') void row;",
    'scroll.js',
  ],
  // What "Show later" counts is not held to what the frame holds: the calls that come
  // into a folded run behind the line drawn are "newer".
  newer: [
    '      this.skip = Math.max(0, Math.min(this.skip, this.count - until));',
    '      void until;',
    'scroll.js',
  ],
  // 25C1 as it was: the window is counted by rows, whatever they are as a frame's
  // children: "Show earlier", "Show later", what the two count, the rows that come.
  byrows: [
    [
      '    const { until } = this.held(this.start, this.limit, count);',
      '    const until = Math.min(count, this.start + this.limit);',
      'scroll.js',
    ],
    [
      '      const more = this.back(this.start, WINDOW);',
      '      const more = { n: Math.min(WINDOW, this.start), from: Math.max(0, this.start - WINDOW) };',
      'scroll.js',
    ],
    [
      '      const end = this.held(count - this.skip, WINDOW, count).until;',
      '      const end = Math.min(count, count - this.skip + WINDOW);',
      'scroll.js',
    ],
    [
      '      this.skip = Math.max(0, Math.min(this.skip, this.count - until));',
      '      void until;',
      'scroll.js',
    ],
  ],
};

const planted = process.env.FOLD24_PLANT ?? '';
if (planted) {
  const plant = PLANTS[planted];
  const sources = new Map(); // a file of mod/, by its address → its text with the fault
  for (const [old, put, name = 'transcript.js'] of Array.isArray(plant[0])
    ? plant
    : [plant]) {
    const file = new URL(`../../mod/${name}`, import.meta.url);
    const source = sources.get(file.href) ?? fs.readFileSync(file, 'utf8');
    if (source.split(old).length !== 2)
      throw new Error(`not once in ${name}: ${old}`);
    sources.set(file.href, source.replace(old, put));
  }
  registerHooks({
    load(url, context, next) {
      if (!sources.has(url)) return next(url, context);
      return {
        format: 'module',
        source: sources.get(url),
        shortCircuit: true,
      };
    },
  });
}
const { drive } = await import('../drive.mjs');
const { apply } = await import('../../mod/store.js');
const { foldRuns } = await import('../../mod/transcript.js');

const TOOLS = ['Bash', 'Read', 'Edit', 'Skill', 'mcp__notion__notion-search'];
const ENDS = ['done', 'done', 'done', 'done', 'error', 'denied', 'interrupted'];
const FROM = 3; // a run folds from so many rows that are done with
const CALLS = 2; // …of them calls
// Rows over a line that stay whatever its click does to the window: a screen of them.
// (Rows further up may leave: where the frame had no room under the line, and where the
// run folded brings the conversation's end in view, which is followed again, by a window
// of forty.)
const NEAR = 20;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// -- what a person knows of the conversation ------------------------------------------------------

// An answer of which no word came shows nothing and ends no run.
const wordless = row => row.kind === 'text' && !String(row.text ?? '').trim();
const ENDED_AS = {
  done: 'done',
  error: 'failed',
  denied: 'denied',
  interrupted: 'interrupted',
};
const grouped = n => n.toLocaleString('en-US');
// What a run's line calls a tool: its name; a server's tool by its two parts.
const SAID = { 'mcp__notion__notion-search': 'notion search (notion)' };

// The conversation as the oracle goes by it, in order: [{ id, i, what, st, steps }].
//   what  'break' (his words, Claude's, a turn's end: no run of calls goes across one),
//         'call', 'thought'
//   st    of a call: 'open' (it runs, waits its turn or asks him), 'done', 'failed',
//         'denied', 'interrupted'; of a thought: 'thinking', 'thought', and in the
//         stream kind 'ending' (the line with the whole thought came, the one that ends
//         its block has not: it may be taken either way)
//   i     its place among the rows; -1 where no row is asked for
//   name  of a call: the tool
// From the rows the walk's own acts made (what it wrote there is what the log did); in
// the stream kind from the notes of the log's lines (`w.model`), never a row's state.
function known(w, rows, flags) {
  if (w.model) return fromModel(w.model, rows, flags);
  const items = [];
  rows.forEach((row, i) => {
    if (row.kind === 'user' || (row.kind === 'text' && !wordless(row)))
      items.push({ id: row.id, i, what: 'break' });
    else if (row.kind === 'tool')
      items.push({
        id: row.id,
        i,
        what: 'call',
        name: row.name,
        st: ENDED_AS[row.state] ?? 'open',
        steps: Boolean(row.children?.length),
      });
    else if (row.kind === 'thinking')
      items.push({
        id: row.id,
        i,
        what: 'thought',
        st: row.streaming ? 'thinking' : 'thought',
      });
  });
  return items;
}

// The same from the notes of the lines: his messages, Claude's words and thoughts are
// the rows of their kind in the order they came, a call's row is named by the call.
function fromModel(model, rows, flags) {
  const of = holds =>
    rows.map((row, i) => ({ row, i })).filter(({ row }) => holds(row));
  const users = of(row => row.kind === 'user');
  const texts = of(row => row.kind === 'text' && !wordless(row));
  const thoughts = of(row => row.kind === 'thinking');
  const where = new Map(rows.map((row, i) => [row.id, i]));
  const persons = model.filter(m => m.what === 'person').length;
  if (users.length !== persons)
    flags.push(`E0 ${users.length} rows of his for ${persons} messages`);
  const next = { person: 0, words: 0, thought: 0 };
  const from = (list, m) => {
    const at = list[next[m.what]];
    next[m.what] += 1;
    return { id: at?.row.id ?? m.id, i: at?.i ?? -1 };
  };
  return model.map(m => {
    if (m.what === 'person') return { ...from(users, m), what: 'break' };
    if (m.what === 'words') return { ...from(texts, m), what: 'break' };
    if (m.what === 'break') return { id: m.id, i: -1, what: 'break' };
    if (m.what === 'thought')
      return { ...from(thoughts, m), what: 'thought', st: m.st };
    const id = `tool:${m.id}`;
    if (!where.has(id)) flags.push(`E0 ${id} has no row`);
    return {
      id,
      i: where.get(id) ?? -1,
      what: 'call',
      name: m.name,
      st: m.st === 'asking' ? 'open' : m.st,
      steps: false,
    };
  });
}

// Whether a row goes behind its run's folded line: a call that ended well and has no
// steps of its own, a thought that was thought.
const doneWith = x =>
  x.what === 'call' ? x.st === 'done' && !x.steps : x.st === 'thought';

// The rows around the row `id` with none of his words or Claude's between them and it.
function stretchOf(rows, id) {
  const at = rows.findIndex(row => row.id === id);
  if (at < 0) return new Set();
  const of = row =>
    row.kind === 'tool' || row.kind === 'thinking' || wordless(row);
  let a = at;
  let b = at;
  while (a > 0 && of(rows[a - 1])) a -= 1;
  while (b < rows.length - 1 && of(rows[b + 1])) b += 1;
  return new Set(rows.slice(a, b + 1).map(row => row.id));
}

// What is wrong with the screen, as sentences. `w`: the walk (its pane, what is his).
function judge(w) {
  const { d } = w;
  const rows = d.state.items;
  const seen = kids(d);
  const at = new Set(seen);
  const flags = w.late.splice(0);
  const items = known(w, rows, flags);
  const folded = !w.open;
  // One stretch of calls and thoughts, with none of his words or Claude's between: the
  // lines drawn that are called by a row of it, and whether it is unfolded, as he left
  // it (else as Ctrl+O has it).
  const stretches = new Map(); // a row of a stretch → { lines, open }
  {
    let S = [];
    const close = () => {
      if (!S.length) return;
      // (A line is called by a row of its stretch: "fold:ROW", and in the look before,
      // where a run does not begin its stretch, "fold:ROW+ITS FIRST ROW".)
      const named = new Set(S.map(x => `fold:${x.id}`));
      const lines = seen.filter(
        id => id.startsWith('fold:') && named.has(id.split('+')[0])
      );
      const first = S.find(x => x.what === 'call');
      const of = {
        S,
        lines,
        open: (first ? w.said.get(`fold:${first.id}`) : undefined) ?? w.all,
      };
      for (const x of S) stretches.set(x, of);
      S = [];
    };
    for (const x of items) {
      if (x.what !== 'break') S.push(x);
      else close();
    }
    close();
  }
  // Whether the row at `j` stands behind a line the page draws, as a person knows it: a
  // row of a folded stretch whose line is drawn, done with, that he did not unfold
  // himself. 'maybe' where the log does not tell (a thought whose block has not ended;
  // a row that shows nothing, which is no child wherever it stands).
  const itemAt = new Map(items.filter(x => x.i >= 0).map(x => [x.i, x]));
  const behind = j => {
    const x = itemAt.get(j);
    if (!x) return wordless(rows[j]) ? 'maybe' : 'no';
    const of = stretches.get(x);
    if (!of || !of.lines.length || of.open || w.hand.has(x.id)) return 'no';
    if (x.st === 'ending') return 'maybe';
    return doneWith(x) ? 'yes' : 'no';
  };
  // The rows the pager holds back ("Show earlier (N more)", "Show later (N newer)") are
  // a click away by its own line: not asked for. The page holds the rows it draws,
  // from the first to the last, and (where every call folds) the rows right before and
  // after them that stand behind a line it draws: by the rows drawn, and by nothing
  // the pane says. An answer of no word between them is no edge: it shows nothing
  // wherever it stands. (A page that draws no row, a run's line alone, somewhere in
  // the run: where it stands is not on screen, and nothing is asked of its edges.)
  const where = new Map(rows.map((row, i) => [row.id, i]));
  const drawn = seen.map(id => where.get(id)).filter(i => i !== undefined);
  let low = 0;
  let high = drawn.length ? rows.length : 0;
  if (drawn.length) {
    low = drawn[0];
    high = drawn[drawn.length - 1] + 1;
  }
  // (`lowest`, `highest`: as far as the page may reach where the log does not tell
  // whether a row is behind the line: a thought whose block has not ended.)
  let lowest = low;
  let highest = high;
  if (folded && drawn.length) {
    const held = j => behind(j) === 'yes' || (!itemAt.has(j) && wordless(rows[j]));
    // (Only as far as a row that IS behind the line: a row of no word before the
    // page's first row is no part of the page by itself.)
    for (let j = low - 1; j >= 0 && held(j); j -= 1) if (behind(j) === 'yes') low = j;
    for (let j = high; j < rows.length && held(j); j += 1) if (behind(j) === 'yes') high = j + 1;
    lowest = low;
    highest = high;
    for (let j = low - 1; j >= 0 && behind(j) !== 'no'; j -= 1) lowest = j;
    for (let j = high; j < rows.length && behind(j) !== 'no'; j += 1) highest = j + 1;
  }
  // How many LINES the pane says it holds back on each side is held to the log (P2,
  // where every call folds: which rows fold in the look before is that look's own).
  // What the rows from `lo` up to `hi` are as lines, as he would count them: [the
  // least, the most] (two numbers where the log does not tell: a thought whose block
  // has not ended may be behind its line or not, and may be the row that makes a run
  // fold; a row the walk's notes do not name may show or not).
  const linesIn = (lo, hi) => {
    let least = 0;
    let most = 0;
    const parts = new Map(); // a stretch → its rows among these
    for (let j = lo; j < hi; j += 1) {
      const x = itemAt.get(j);
      if (!x) {
        // (An answer of no word shows nothing.)
        if (!wordless(rows[j])) most += 1;
        if (!wordless(rows[j]) && !w.model) least += 1;
      } else if (x.what === 'break') {
        least += 1;
        most += 1;
      } else {
        const of = stretches.get(x);
        parts.set(of, [...(parts.get(of) ?? []), x]);
      }
    }
    for (const [of, here] of parts) {
      const calls = of.S.filter(x => x.what === 'call');
      const well = calls.filter(doneWith).length;
      const sure = of.S.filter(doneWith).length;
      const maybe = sure + of.S.filter(x => x.st === 'ending').length;
      const folds = well >= CALLS && sure >= FROM;
      const may = well >= CALLS && maybe >= FROM;
      // As a run: its line, where the page does not draw it already, and each row
      // that does not go behind it.
      let runLeast = of.lines.length ? 0 : 1;
      let runMost = runLeast;
      for (const x of here) {
        const goes = !of.open && !w.hand.has(x.id);
        if (!goes || (!doneWith(x) && x.st !== 'ending')) runLeast += 1;
        if (!goes || !doneWith(x)) runMost += 1;
      }
      // (As no run: a row each.)
      least += folds ? runLeast : may ? Math.min(runLeast, here.length) : here.length;
      most += folds ? runMost : may ? Math.max(runMost, here.length) : here.length;
    }
    return [least, most];
  };
  if (folded && drawn.length) {
    for (const [way, said, lo, hi, least, word] of [
      ['earlier', d.seen.earlier, 0, low, linesIn(0, lowest)[0], 'more'],
      ['later', d.seen.later, high, rows.length, linesIn(highest, rows.length)[0], 'newer'],
    ]) {
      const [, most] = linesIn(lo, hi);
      // (A frame its time cut short says no number.)
      if (said === Infinity || (said >= least && said <= most)) continue;
      const lines = least === most ? `${least}` : `${least} to ${most}`;
      // (The rows nearest the page on that side, for whoever reads the flag.)
      const near = (way === 'earlier' ? rows.slice(Math.max(lo, hi - 6), hi) : rows.slice(lo, lo + 6))
        .map(row => row.id)
        .join(' ');
      flags.push(
        said === 0
          ? `P2 no "Show ${way}" where the rows the page does not hold are ${lines} lines (${near})`
          : `P2 "Show ${way} (${said} ${word})" where the rows the page does not hold are ${lines} lines (${near})`
      );
    }
  }
  const reach = x => x.i >= low && x.i < high;
  for (const x of items) {
    if (!reach(x) || at.has(x.id)) continue;
    if (x.what === 'break')
      flags.push(`O2 ${x.id} (his words or Claude's) is not in sight`);
    else if (x.what === 'call' && x.st !== 'done')
      flags.push(`O1 ${x.id} (${x.st}) is not in sight`);
    else if (x.what === 'thought' && x.st === 'thinking')
      flags.push(`O1 ${x.id} (thinking) is not in sight`);
    else if (x.steps) flags.push(`O2 ${x.id} has steps and is not in sight`);
    else if (w.hand.has(x.id))
      flags.push(`O4 ${x.id} was unfolded by its own line and is not in sight`);
  }
  for (const [id, line] of w.mine) {
    const x = items.find(item => item.id === id);
    if (x && reach(x) && !at.has(id))
      flags.push(`O3 ${id} was in sight by his click on ${line} and is gone`);
  }
  // One stretch of calls and thoughts, with none of his words or Claude's between.
  const stretch = S => {
    const { lines } = stretches.get(S[0]);
    const hidden = S.filter(x => reach(x) && !at.has(x.id));
    if (!folded) {
      // (Which rows fold in the look before is that look's own: quiet steps of the
      // turns before his last message.)
      if (hidden.length && !lines.length)
        flags.push(
          `O2 ${hidden[0].id} is not in sight and no line stands for it`
        );
      return;
    }
    const calls = S.filter(x => x.what === 'call');
    const well = calls.filter(doneWith).length;
    const sure = S.filter(doneWith).length;
    const maybe = sure + S.filter(x => x.st === 'ending').length;
    if (lines.length > 1)
      return void flags.push(
        `O2 two lines over one stretch: ${lines.join(' ')}`
      );
    if (lines.length && !(well >= CALLS && maybe >= FROM))
      return void flags.push(
        `O7 ${lines[0]} stands over ${sure} rows that are done with, ${well} of them calls: a run folds from ${FROM}, ${CALLS} of them calls`
      );
    if (!lines.length) {
      if (well >= CALLS && sure >= FROM && S.some(reach))
        flags.push(
          `O7 ${sure} rows from ${S[0].id} on are done with and no line stands on this page`
        );
      else if (hidden.length)
        flags.push(
          `O2 ${hidden[0].id} is not in sight and no line stands for it`
        );
      return;
    }
    // What the line says: the calls that ended, and how.
    const [line] = lines;
    const ended = calls.filter(x => x.st !== 'open');
    const notes = ['failed', 'denied', 'interrupted']
      .map(how => [how, ended.filter(x => x.st === how).length])
      .filter(([, n]) => n > 0)
      .map(([how, n]) => `, ${grouped(n)} ${how}`)
      .join('');
    // And their kinds, in the order each first ended, with how many of each.
    const tally = new Map();
    for (const x of ended) tally.set(x.name, (tally.get(x.name) ?? 0) + 1);
    const kinds = [...tally]
      .map(([name, n]) =>
        n > 1 ? `${SAID[name] ?? name} ×${grouped(n)}` : (SAID[name] ?? name)
      )
      .join(', ');
    const want = `${grouped(ended.length)} tool call${ended.length === 1 ? '' : 's'}${notes}: ${kinds}`;
    const says = lineSays(d, line) ?? '';
    if (says !== want)
      flags.push(
        `O2 ${line} says "${says.slice(0, 120)}" where it is "${want.slice(0, 120)}"`
      );
    // Unfolded or folded, as he left it.
    const key = `fold:${calls[0].id}`;
    const his = w.said.get(key);
    const open = his ?? w.all;
    for (const x of S) {
      if (!reach(x)) continue;
      const here = at.has(x.id);
      if (open && !here)
        flags.push(
          his
            ? `O3 ${x.id} is not in sight: he unfolded its run by ${line}`
            : `O8 ${x.id} is not in sight with everything unfolded (Ctrl+O)`
        );
      if (!open && here && doneWith(x) && !w.hand.has(x.id))
        flags.push(`O9 ${x.id} is done with and stands under the folded ${line}`);
    }
  };
  for (const of of new Set(stretches.values())) stretch(of.S);
  if (w.log) {
    const open = d.v.toolsOpen === true;
    const quick = foldRuns(rows, d.state, open);
    const whole = foldRuns(
      rows.map(row => ({ ...row })),
      null,
      open
    );
    if (JSON.stringify(quick) !== JSON.stringify(whole))
      flags.push(
        `O5 the runs read from the log ${JSON.stringify(quick)} are not the runs of every row ${JSON.stringify(whole)}`
      );
  }
  return { flags, screen: seen.join(' ') };
}

// -- the log's lines, as the daemon writes them (rows that come through the store) ----------------

const line = (state, k, d) =>
  apply(state, { s: state.seq + 1, t: 1_700_000_000_000, k, d });
export const LOG = {
  person(state, n) {
    line(state, 'u', {
      type: 'user',
      uuid: `u${n}`,
      text: `question ${n}`,
      images: [],
      files: [],
    });
    line(state, 'c', {
      type: 'user',
      uuid: `u${n}`,
      message: { role: 'user', content: `question ${n}` },
    });
  },
  // Calls made at once, `parent`: as steps of that call.
  asked(state, names, n, parent = null) {
    line(state, 'c', {
      type: 'assistant',
      parent_tool_use_id: parent,
      message: {
        id: `msg_c${n}`,
        role: 'assistant',
        content: names.map((name, i) => ({
          type: 'tool_use',
          id: `c${n}${i ? `-${i}` : ''}`,
          name,
          input:
            name === 'Bash'
              ? { command: `echo ${n}` }
              : name === 'Skill'
                ? { skill: `s${n}` }
                : { file_path: `/w/f${n}.ts`, pattern: `p${n}` },
        })),
      },
    });
  },
  answered(state, id, bad, parent = null) {
    line(state, 'c', {
      type: 'user',
      parent_tool_use_id: parent,
      message: {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: id,
            content: `printed ${id}`,
            is_error: bad,
          },
        ],
      },
    });
  },
  thought(state, n) {
    line(state, 'c', {
      type: 'assistant',
      message: {
        id: `msg_h${n}`,
        role: 'assistant',
        content: [{ type: 'thinking', thinking: `pondering ${n}` }],
      },
    });
  },
  words(state, n, text) {
    line(state, 'c', {
      type: 'assistant',
      message: {
        id: `msg_x${n}`,
        role: 'assistant',
        content: [{ type: 'text', text }],
      },
    });
  },
};

// -- the acts ------------------------------------------------------------------------------------

// The lens' own choice of acts (pass 24, 24C: its seeds are these walks): `kids` adds "a
// call gets steps of its own".
function lensAct(w, rand, pick) {
  const rows = w.d.state.items;
  const roll = rand();
  const running = rows.filter(r => r.kind === 'tool' && r.state === 'running');
  const thinking = rows.filter(r => r.kind === 'thinking' && r.streaming);
  const lines = kids(w.d).filter(id => id.startsWith('fold:'));
  if (roll < 0.34)
    return ['call', pick(TOOLS), rand() < 0.5 ? 'running' : pick(ENDS)];
  if (roll < 0.5 && running.length)
    return ['end', pick(running).id, pick(ENDS)];
  if (roll < 0.58) return ['thought', rand() < 0.3];
  if (roll < 0.64 && thinking.length)
    return ['thought-over', pick(thinking).id];
  if (roll < 0.7) return ['words'];
  if (roll < 0.73) return ['person'];
  if (roll < 0.9 && lines.length) return ['click', pick(lines)];
  if (w.kids && roll < 0.97) {
    const plain = rows.filter(
      r => r.kind === 'tool' && r.name === 'Skill' && !r.children?.length
    );
    return plain.length ? ['steps', pick(plain).id] : ['words'];
  }
  return ['call', pick(TOOLS), 'done'];
}

// The wider choice: his clicks on a call's or a thought's own line, the two looks,
// Ctrl+O, a call that asks, an answer of no word. Steps come to a call of the turn under
// way (where a forked skill's would).
function wideAct(w, rand, pick) {
  const rows = w.d.state.items;
  const roll = rand();
  const open = rows.filter(
    r => r.kind === 'tool' && ['running', 'asking'].includes(r.state)
  );
  const thinking = rows.filter(r => r.kind === 'thinking' && r.streaming);
  const seen = kids(w.d);
  const lines = seen.filter(id => id.startsWith('fold:'));
  const heads = seen.filter(id => /^(tool|think):/.test(id));
  if (roll < 0.28) {
    const how = rand();
    return [
      'call',
      pick(TOOLS),
      how < 0.42 ? 'running' : how < 0.5 ? 'asking' : pick(ENDS),
    ];
  }
  if (roll < 0.42 && open.length) return ['end', pick(open).id, pick(ENDS)];
  if (roll < 0.49) return ['thought', rand() < 0.3];
  if (roll < 0.54 && thinking.length)
    return ['thought-over', pick(thinking).id];
  if (roll < 0.6) return [rand() < 0.2 ? 'no-words' : 'words'];
  if (roll < 0.63) return ['person'];
  if (roll < 0.74 && lines.length) return ['click', pick(lines)];
  if (roll < 0.85 && heads.length) return ['head', pick(heads)];
  if (roll < 0.9) return ['look'];
  if (roll < 0.93) return ['ctrl+o'];
  if (w.kids && roll < 0.98) {
    let last = rows.length - 1;
    while (last > 0 && rows[last].kind !== 'user') last -= 1;
    const plain = rows.filter(
      (r, i) =>
        i > last &&
        r.kind === 'tool' &&
        r.name === 'Skill' &&
        !r.children?.length
    );
    return plain.length ? ['steps', pick(plain).id] : ['words'];
  }
  return ['call', pick(TOOLS), 'done'];
}

// Long turns: bursts of calls (a run of more rows than a frame draws), the pager's two
// lines, clicks on the runs' lines; else the wider choice.
function longAct(w, rand, pick) {
  const roll = rand();
  const lines = kids(w.d).filter(id => id.startsWith('fold:'));
  if (roll < 0.1) return ['burst', 20 + Math.floor(rand() * 100), rand()];
  if (roll < 0.17 && w.d.seen.earlier > 0) return ['page', 'earlier'];
  if (roll < 0.26 && w.d.seen.later > 0) return ['page', 'later'];
  if (roll < 0.48 && lines.length) return ['click', pick(lines)];
  return wideAct(w, rand, pick);
}

// What the store can be told by plain lines: a call runs, then ends well or fails.
function logAct(w, rand, pick) {
  const rows = w.d.state.items;
  const roll = rand();
  const running = rows.filter(
    r => r.kind === 'tool' && r.state !== 'done' && r.state !== 'error'
  );
  const seen = kids(w.d);
  const lines = seen.filter(id => id.startsWith('fold:'));
  const heads = seen.filter(id => /^tool:/.test(id));
  if (roll < 0.3)
    return [
      'asked',
      Array.from({ length: 1 + Math.floor(rand() * 3) }, () => pick(TOOLS)),
    ];
  if (roll < 0.56 && running.length)
    return ['answered', pick(running).toolId, rand() < 0.15];
  if (roll < 0.62) return ['thought'];
  if (roll < 0.68) return [rand() < 0.25 ? 'no-words' : 'words'];
  if (roll < 0.71) return ['person'];
  if (roll < 0.83 && lines.length) return ['click', pick(lines)];
  if (roll < 0.89 && heads.length) return ['head', pick(heads)];
  if (w.wide && roll < 0.92) return ['look'];
  if (w.kids && roll < 0.98) {
    const skills = rows.filter(r => r.kind === 'tool' && r.name === 'Skill');
    return skills.length ? ['step', pick(skills).toolId] : ['thought'];
  }
  return ['asked', [pick(TOOLS)]];
}

// The clock moves on until the pane asks for no more frames (a page turned, a fold
// clicked: the layout's sizes, the frames a cut one asks for).
function settle(d) {
  d.run(300);
  return d.draw();
}

// One act carried out, the screen drawn after it.
function carry(w, act, n) {
  const { d } = w;
  const rows = d.state.items;
  const [what, a, b] = act;
  const bump = () => {
    d.state.rev += 1;
    d.v.changed();
    d.draw();
  };
  const row = () => rows.find(r => r.id === a);
  switch (what) {
    case 'call':
      rows.push(
        call(n, a, b === 'asking' ? { state: b, result: null } : { state: b })
      );
      return bump();
    case 'burst':
      for (let i = 0; i < a; i += 1)
        rows.push(
          call(`${n}b${i}`, TOOLS[i % 3], {
            state: (i * 7 + n) % 23 === 0 && b < 0.5 ? 'error' : 'done',
          })
        );
      return bump();
    case 'end':
      row().state = b;
      row().rev += 1;
      return bump();
    case 'thought':
      rows.push(thought(n, { streaming: a }));
      return bump();
    case 'thought-over':
      row().streaming = false;
      row().rev += 1;
      return bump();
    case 'words':
      if (w.log) LOG.words(d.state, n, `Answer ${n}.`);
      else rows.push(words(n));
      break;
    case 'no-words':
      if (w.log) LOG.words(d.state, n, '');
      else rows.push({ ...words(n, '\n\n'), streaming: false });
      break;
    case 'person':
      if (w.log) LOG.person(d.state, n);
      else rows.push(person(n));
      break;
    case 'steps':
      row().children = [call(1000 + n, 'Read', { parent: row().toolId })];
      row().rev += 1;
      return bump();
    // (Through the store:)
    case 'asked':
      LOG.asked(d.state, a, n);
      break;
    case 'answered':
      LOG.answered(d.state, a, b);
      break;
    case 'step':
      LOG.asked(d.state, ['Read'], 1000 + n, a);
      LOG.answered(d.state, `c${1000 + n}`, false, a);
      break;
    // (His:)
    case 'click': {
      // The run is unfolded by it, or folded: the other of what it was (as he left it;
      // else as Ctrl+O has it, where every call folds). What the click brought in sight
      // of the line's own stretch is his, row by row, until a click on that run's line
      // (by what the run's fold is kept under: "fold:ROW", the line's name up to a
      // "+"). And the line stays where it is (O6).
      const before = kids(d);
      const [run] = a.split('+');
      const was = w.said.get(run) ?? (w.open ? false : w.all);
      d.click(a);
      settle(d);
      w.said.set(run, !was);
      const after = kids(d);
      const still = after.find(
        id => id.startsWith('fold:') && id.split('+')[0] === run
      );
      if (still && !w.open) {
        // What stands under the line. Unfolded: a row of its run, the run's first where
        // the line stood at the run's start (a line that is the page's first child may
        // stand over a later page of its run). Folded from a later page of the run (the
        // line the page's first child, over a row of the run that is not its first):
        // the page begins at the line still.
        const whole = stretchOf(rows, run.slice('fold:'.length));
        const begins = rows.find(r => whole.has(r.id) && !wordless(r))?.id;
        const under = after[after.indexOf(still) + 1] ?? null;
        const led = before[0] === a;
        if (!was && !whole.has(under))
          w.late.push(
            `O6 unfolded by his click on ${a}, and under the line stands ${under}: no row of its run`
          );
        else if (!was && !led && under !== begins)
          w.late.push(
            `O6 unfolded by his click on ${a}, and under the line stands ${under}: the run begins at ${begins}`
          );
        else if (
          was &&
          led &&
          whole.has(before[1]) &&
          before[1] !== begins &&
          after[0] !== still
        )
          w.late.push(
            `O6 folded from a later page of the run by his click on ${a}: the page begins at ${after[0]}, not at the line`
          );
      }
      if (!still) w.late.push(`O6 the line he clicked (${a}) is gone`);
      else if (!w.open) {
        // (The rows: a line over them stands over the oldest one drawn, and another
        // row of its run may have come under it. More rows may have come before them,
        // and the first of them may have left, a screen and more over the line: NEAR
        // of them are still there.)
        const row = id => !id.startsWith('fold:');
        const over = before.slice(0, before.indexOf(a)).filter(row);
        const now = after.slice(0, after.indexOf(still)).filter(row);
        const both = Math.min(over.length, now.length);
        const was = over.slice(over.length - both);
        const is = now.slice(now.length - both);
        const odd = was.findIndex((id, i) => id !== is[i]);
        if (odd >= 0 || both < Math.min(over.length, NEAR))
          w.late.push(
            `O6 the rows over the line he clicked (${a}) are not the rows that were: ${over.length} before, ${now.length} now${odd >= 0 ? `, ${was[odd]} is ${is[odd]}` : ''}`
          );
      }
      // (What a click that folds the run brings in sight is not brought by him: rows
      // that the window has room for again.)
      const here = new Set(before);
      const own = stretchOf(rows, run.slice('fold:'.length));
      for (const [id, of] of [...w.mine]) if (of === run) w.mine.delete(id);
      if (!was)
        for (const id of after)
          if (!here.has(id) && own.has(id)) w.mine.set(id, run);
      return null;
    }
    case 'head': {
      const [kind] = a.split(':');
      const name = `${d.v.key}-${kind === 'tool' ? 'tool' : 'think'}-${a}`;
      d.clickOn(name);
      if (d.v.open.get(name) === true) w.hand.add(a);
      else w.hand.delete(a);
      return null;
    }
    case 'look':
      w.open = !w.open;
      d.v.showTools(w.open, d.cx);
      // (Another look has other runs and other lines: what a line of this one showed
      // is his to unfold there.)
      w.mine.clear();
      return d.draw();
    case 'ctrl+o':
      w.all = !w.all;
      d.v.toggleDetails(d.cx);
      return d.draw();
    case 'page': {
      // The page turns: rows that were not drawn come, from that side (P1).
      const before = kids(d);
      const where = new Map(rows.map((r, i) => [r.id, i]));
      const placed = list =>
        list.map(id => where.get(id)).filter(i => i !== undefined);
      d.click(a);
      settle(d);
      const had = new Set(before);
      const fresh = kids(d).filter(id => !had.has(id));
      const was = placed(before);
      const came = placed(fresh);
      const wrong =
        a === 'later'
          ? came.find(i => i < was[was.length - 1])
          : came.find(i => i > was[0]);
      if (!fresh.length)
        w.late.push(`P1 a click on "Show ${a}" changed nothing on screen`);
      else if (wrong !== undefined)
        w.late.push(
          `P1 a click on "Show ${a}" brought ${rows[wrong].id} from the other side`
        );
      return null;
    }
    default:
      throw new Error(`no such act: ${what}`);
  }
  if (w.log) {
    d.v.changed();
    return d.draw();
  }
  return bump();
}

// What is his in a walk: the runs he unfolded or folded by their lines (`said`: what a
// run's fold is kept under → unfolded), Ctrl+O (`all`), the look (`open`: "/tools
// open"), the rows a line's click brought in sight (`mine`), the calls and thoughts he
// unfolded by their own lines (`hand`); `late`: what an act itself found wrong.
const his = () => ({
  said: new Map(),
  all: false,
  open: false,
  mine: new Map(),
  hand: new Set(),
  late: [],
});

// One walk: null where the oracle has nothing to say, else { seed, step, acts, flags,
// screen }. `kids`: calls get steps of their own; `wide`: the wider acts; `log`: the
// rows come through the store, line by line (the runs are then brought up from what the
// log changed, not read anew); `long`: bursts of calls and the pager; `stream`: a log
// in Claude Code's stream shapes (`quiet`: with no act of his).
export function walk(seed, how = {}) {
  if (how.stream) return streamWalk(seed, how);
  const {
    acts: count = 40,
    kids = false,
    wide = false,
    log = false,
    long = false,
    only = null,
  } = how;
  const rand = rng(seed);
  const pick = list => list[Math.floor(rand() * list.length)];
  const d = drive(log ? [] : [person(0)]);
  const w = { d, kids, wide, log, ...his() };
  try {
    if (log) {
      LOG.person(d.state, 0);
      d.v.changed();
      d.draw();
    }
    const acts = [];
    const choose = log ? logAct : long ? longAct : wide ? wideAct : lensAct;
    for (let step = 0; step < count; step += 1) {
      const act = choose(w, rand, pick);
      acts.push(act);
      carry(w, act, step + 1);
      const { flags: all, screen } = judge(w);
      // (`only`: the oracle's sentences that count, by their names.)
      const flags = only
        ? all.filter(flag => only.includes(flag.split(' ')[0]))
        : all;
      if (flags.length) return { seed, step, acts, flags, screen };
    }
    return null;
  } finally {
    void d.v.close(d.cx);
  }
}

// -- a conversation's log in Claude Code's own stream shapes --------------------------------------

const STREAM_TOOLS = [
  'Bash',
  'Read',
  'Edit',
  'Grep',
  'Skill',
  'mcp__notion__notion-search',
  'Write',
];

// A conversation's log from a seed, as Claude Code and the pane's daemon write it (the
// shapes of fixtures/permission.jsonl: `stream_event` lines for a message's start, each
// block's start, pieces and stop, the whole block as an `assistant` line before its
// stop; a `control_request` and the person's answer for a call that asks; a
// `tool_result` in a `user` line for each call's end; a `result` line for a turn's), and
// beside every line what a PERSON knows from it. Returns [{ env, m }]; `m`: [what, id,
// more], of 'person', 'thought' (it begins), 'thought-over' (it is whole),
// 'thought-done' (its block ended), 'words', 'call', 'asks', 'ended' (more: 'done',
// 'failed', 'denied', 'interrupted'), 'break' (a turn's end, a compaction).
export function streamed(seed, { turns = 3, compact = true } = {}) {
  const rand = rng(seed);
  const pick = list => list[Math.floor(rand() * list.length)];
  const out = [];
  let s = 0;
  let t = 1_700_000_000_000;
  let n = 0;
  const put = (k, d, m = null) => {
    s += 1;
    t += 7;
    out.push({ env: { s, t, k, d }, m });
  };
  const c = (d, m) => put('c', d, m);
  const ev = (event, m) =>
    c(
      { type: 'stream_event', event, parent_tool_use_id: null, session_id: 'S' },
      m
    );
  const inputOf = (name, id) =>
    name === 'Bash'
      ? { command: `echo ${id}`, description: `Say ${id}` }
      : name === 'Skill'
        ? { skill: `skill-${id}` }
        : name === 'Edit'
          ? { file_path: `/w/${id}.ts`, old_string: 'a', new_string: 'b' }
          : name === 'Write'
            ? { file_path: `/w/${id}.ts`, content: 'x\ny\n' }
            : { file_path: `/w/${id}.ts`, pattern: `p${id}`, query: id };
  put('b', { version: 1, pid: 1, cwd: '/w', type: 'bridge' });
  c({
    type: 'system',
    subtype: 'init',
    cwd: '/w',
    session_id: 'S',
    tools: STREAM_TOOLS,
    model: 'haiku',
  });
  for (let turn = 0; turn < turns; turn += 1) {
    n += 1;
    const uu = `u${seed}-${n}`;
    put(
      'u',
      {
        type: 'user',
        uuid: uu,
        text: `question ${n}`,
        images: [],
        files: [],
        local: null,
      },
      ['person', uu]
    );
    c({
      type: 'user',
      message: {
        role: 'user',
        content: [{ type: 'text', text: `question ${n}` }],
      },
      session_id: 'S',
      parent_tool_use_id: null,
      uuid: uu,
      isReplay: true,
    });
    const messages = 1 + Math.floor(rand() * 7);
    let cut = false; // the person stopped the turn
    for (let mi = 0; mi < messages && !cut; mi += 1) {
      n += 1;
      const msg = `msg_${seed}_${n}`;
      const blocks = [];
      if (rand() < 0.35) blocks.push('thinking');
      const say = rand();
      if (say < 0.18) blocks.push('text');
      else if (say < 0.32) blocks.push('blank');
      const last = mi === messages - 1;
      const calls = last && rand() < 0.7 ? 0 : 1 + Math.floor(rand() * 3);
      for (let i = 0; i < calls; i += 1) blocks.push('tool');
      if (!blocks.length || (last && !blocks.includes('text') && calls === 0))
        blocks.push('text');
      ev({
        type: 'message_start',
        message: {
          model: 'claude-haiku',
          id: msg,
          type: 'message',
          role: 'assistant',
          content: [],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      });
      const made = [];
      blocks.forEach((kind, index) => {
        n += 1;
        const head = {
          model: 'claude-haiku',
          id: msg,
          type: 'message',
          role: 'assistant',
          stop_reason: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        };
        const whole = (content, m) =>
          c(
            {
              type: 'assistant',
              message: { ...head, content: [content] },
              parent_tool_use_id: null,
              session_id: 'S',
              uuid: `a${n}`,
            },
            m
          );
        if (kind === 'thinking') {
          const tid = `th${n}`;
          ev(
            {
              type: 'content_block_start',
              index,
              content_block: { type: 'thinking', thinking: '', signature: '' },
            },
            ['thought', tid]
          );
          ev({
            type: 'content_block_delta',
            index,
            delta: { type: 'thinking_delta', thinking: 'Let me ' },
          });
          ev({
            type: 'content_block_delta',
            index,
            delta: { type: 'thinking_delta', thinking: `think ${n}` },
          });
          whole(
            { type: 'thinking', thinking: `Let me think ${n}`, signature: 'x' },
            ['thought-over', tid]
          );
          ev({ type: 'content_block_stop', index }, ['thought-done', tid]);
        } else if (kind === 'text' || kind === 'blank') {
          const text =
            kind === 'text' ? `Answer ${n} it is.` : pick(['', '\n\n', '\n']);
          const wid = `w${n}`;
          const m = kind === 'text' ? ['words', wid] : null;
          ev({
            type: 'content_block_start',
            index,
            content_block: { type: 'text', text: '' },
          });
          if (text) {
            ev(
              {
                type: 'content_block_delta',
                index,
                delta: { type: 'text_delta', text: text.slice(0, 3) },
              },
              m
            );
            ev({
              type: 'content_block_delta',
              index,
              delta: { type: 'text_delta', text: text.slice(3) },
            });
          }
          whole({ type: 'text', text }, m);
          ev({ type: 'content_block_stop', index });
        } else {
          const id = `c${seed}x${n}`;
          const name = pick(STREAM_TOOLS);
          const input = inputOf(name, id);
          const json = JSON.stringify(input);
          ev(
            {
              type: 'content_block_start',
              index,
              content_block: { type: 'tool_use', id, name, input: {} },
            },
            ['call', id, name]
          );
          for (const piece of ['', json.slice(0, 9), json.slice(9)])
            ev({
              type: 'content_block_delta',
              index,
              delta: { type: 'input_json_delta', partial_json: piece },
            });
          whole({ type: 'tool_use', id, name, input });
          ev({ type: 'content_block_stop', index });
          made.push({ id, name, input });
        }
      });
      ev({
        type: 'message_delta',
        delta: { stop_reason: made.length ? 'tool_use' : 'end_turn' },
        usage: { output_tokens: 5 },
      });
      ev({ type: 'message_stop' });
      // The calls' ends, in an order of the seed's; some ask first.
      const order = made.slice().sort(() => rand() - 0.5);
      for (const made of order) {
        n += 1;
        const how = rand();
        let refused = false;
        if (how < 0.16) {
          const rid = `req${n}`;
          c(
            {
              type: 'control_request',
              request_id: rid,
              request: {
                subtype: 'can_use_tool',
                tool_name: made.name,
                display_name: made.name,
                input: made.input,
                tool_use_id: made.id,
              },
            },
            ['asks', made.id]
          );
          refused = rand() < 0.4;
          put('u', {
            type: 'control_response',
            response: {
              subtype: 'success',
              request_id: rid,
              response: refused
                ? { behavior: 'deny', message: 'no' }
                : { behavior: 'allow', updatedInput: made.input },
            },
          });
        }
        const end = refused
          ? 'denied'
          : how > 0.97
            ? 'interrupted'
            : how > 0.85
              ? 'failed'
              : 'done';
        const content =
          end === 'denied'
            ? "The user doesn't want to proceed with this tool use. The tool use was rejected."
            : end === 'interrupted'
              ? '[Request interrupted by user for tool use]'
              : end === 'failed'
                ? `it broke at ${made.id}`
                : `printed ${made.id}`;
        c(
          {
            type: 'user',
            message: {
              role: 'user',
              content: [
                {
                  tool_use_id: made.id,
                  type: 'tool_result',
                  content,
                  is_error: end !== 'done',
                },
              ],
            },
            parent_tool_use_id: null,
            session_id: 'S',
            uuid: `r${n}`,
          },
          ['ended', made.id, end]
        );
        if (end === 'interrupted') cut = true;
      }
      if (compact && !cut && rand() < 0.04) {
        n += 1;
        c(
          {
            type: 'system',
            subtype: 'compact_boundary',
            compact_metadata: { trigger: 'auto', pre_tokens: 150000 },
            uuid: `k${n}`,
            session_id: 'S',
          },
          ['break', `k${n}`]
        );
      }
    }
    n += 1;
    c(
      {
        type: 'result',
        subtype: 'success',
        is_error: false,
        duration_ms: 900,
        duration_api_ms: 800,
        num_turns: 1,
        result: '',
        stop_reason: 'end_turn',
        session_id: 'S',
        total_cost_usd: 0.01,
        usage: { input_tokens: 1, output_tokens: 1 },
        uuid: `e${n}`,
      },
      ['break', `e${n}`]
    );
  }
  return out;
}

// What a line's note tells the person, kept in the walk's model.
function noted(model, m) {
  if (!m) return;
  const [what, id, more] = m;
  const item = model.find(i => i.id === id);
  if (what === 'thought') model.push({ what, id, st: 'thinking' });
  else if (what === 'thought-over') item.st = 'ending';
  else if (what === 'thought-done') item.st = 'thought';
  else if (what === 'call') model.push({ what, id, st: 'open', name: more });
  else if (what === 'asks') item.st = 'asking';
  else if (what === 'ended') item.st = more;
  else if (!item) model.push({ what, id });
}

// The runs of a conversation and what its screen shows of calls, runs and his messages.
const runsBy = (rows, at) =>
  foldRuns(rows, at, false).map(
    r => `${rows[r.start].id}..${rows[r.end].id} ${r.id} ${r.count} ${r.what}`
  );
const screenOf = d =>
  kids(d)
    .filter(id => /^(tool:|fold:|user:)/.test(id))
    .join(' ');

// A log's lines as the session file gives them back (store.js `fromHistory`; the shapes
// of fixtures/background.jsonl's "h" lines): the assistant's and the user's lines and
// the compactions, with none of the stream's own fields.
const asHistory = lines =>
  lines
    .filter(
      env =>
        env.k === 'c' &&
        (['assistant', 'user'].includes(env.d.type) ||
          env.d.subtype === 'compact_boundary')
    )
    .map(env => {
      const {
        isReplay: _isReplay,
        session_id: _session,
        parent_tool_use_id: _parent,
        compact_metadata: compacted,
        ...d
      } = env.d;
      if (compacted) d.compactMetadata = compacted;
      return { s: env.s, t: env.t, k: 'h', d: { ...d, isSidechain: false } };
    });

// One walk of a streamed log: the lines one by one through the store, a frame after
// some of them, his acts between (`quiet`: none; then the log is also read anew, E5).
function streamWalk(seed, { quiet = false } = {}) {
  const lines = streamed(seed);
  const rand = rng(seed * 7919 + 13);
  const pick = list => list[Math.floor(rand() * list.length)];
  const d = drive([]);
  const w = { d, model: [], ...his() };
  const acts = [];
  const failed = (step, flags, screen) => ({
    seed,
    step,
    acts: acts.slice(-14),
    flags,
    screen,
  });
  const others = [];
  try {
    for (const [index, { env, m }] of lines.entries()) {
      apply(d.state, env);
      noted(w.model, m);
      if (rand() >= 0.45 && index !== lines.length - 1) continue;
      d.v.changed();
      d.draw();
      acts.push(`L${env.s}`);
      const first = judge(w);
      if (first.flags.length) return failed(env.s, first.flags, first.screen);
      if (quiet || rand() >= 0.2) continue;
      const seen = kids(d);
      const roll = rand();
      const foldLines = seen.filter(id => id.startsWith('fold:'));
      const heads = seen.filter(id => /^tool:/.test(id));
      const act =
        roll < 0.45 && foldLines.length
          ? ['click', pick(foldLines)]
          : roll < 0.75 && heads.length
            ? ['head', pick(heads)]
            : roll < 0.87
              ? ['look']
              : ['ctrl+o'];
      acts.push(act);
      carry(w, act, index);
      const second = judge(w);
      if (second.flags.length)
        return failed(env.s, second.flags, second.screen);
    }
    if (!quiet) return null;
    // E5: read anew, every line at once, and read back as history.
    const flags = [];
    const live = runsBy(d.state.items, d.state);
    const whole = lines.map(l => l.env);
    for (const [name, given] of [
      ['every line at once', whole],
      ['history', asHistory(whole)],
    ]) {
      const other = drive([]);
      others.push(other);
      for (const env of given) apply(other.state, env);
      other.v.changed();
      other.draw();
      other.run(200);
      other.draw();
      const theirs = runsBy(other.state.items, null);
      if (JSON.stringify(theirs) !== JSON.stringify(live))
        flags.push(
          `E5 runs live ${JSON.stringify(live)} / ${name} ${JSON.stringify(theirs)}`
        );
      else if (
        d.seen.earlier === 0 &&
        other.seen.earlier === 0 &&
        screenOf(d) !== screenOf(other)
      )
        flags.push(
          `E5 screen live [${screenOf(d)}] / ${name} [${screenOf(other)}]`
        );
    }
    return flags.length ? failed('end', flags, '') : null;
  } finally {
    for (const pane of [d, ...others]) void pane.v.close(pane.cx);
  }
}

// Many walks: { ran, failures: [{ seed, step, acts, flags, screen }], kinds: how many
// walks each of the oracle's sentences flagged ("O3": 19) }.
export function walks(from, seeds, how = {}) {
  const failures = [];
  for (let seed = from; seed < from + seeds; seed += 1) {
    const f = walk(seed, how);
    if (f) failures.push(f);
  }
  return { ran: seeds, failures, kinds: kindsOf(failures) };
}

function kindsOf(failures) {
  const kinds = {};
  for (const f of failures)
    for (const kind of new Set(f.flags.map(flag => flag.split(' ')[0])))
      kinds[kind] = (kinds[kind] ?? 0) + 1;
  return kinds;
}

// The same, each walk a job of its own: for a long run by hand. (Walks in a row are
// ONE job of the engine, and what a WeakRef was made of in a job is held until that job
// ends: stubs/ends.mjs notes every session by one. 300 long walks kept every pane
// they had made, 900 MB: 26T9. A test's 25 walks are let go when the test ends.)
export async function walksApart(from, seeds, how = {}) {
  const failures = [];
  for (let seed = from; seed < from + seeds; seed += 1) {
    const f = walk(seed, how);
    if (f) failures.push(f);
    await new Promise(done => setImmediate(done));
  }
  return { ran: seeds, failures, kinds: kindsOf(failures) };
}

// What a test says of walks that failed: the seeds, and the first of each kind whole.
export function told(result) {
  const out = [
    `${result.failures.length} of ${result.ran} walks flagged: seeds ${result.failures
      .slice(0, 12)
      .map(f => f.seed)
      .join(', ')}`,
  ];
  const first = new Set();
  for (const f of result.failures) {
    const kind = f.flags[0].split(' ')[0];
    if (first.has(kind)) continue;
    first.add(kind);
    out.push(
      `seed ${f.seed}, act ${f.step}: ${f.flags.slice(0, 3).join('; ')}`,
      `  acts: ${JSON.stringify(f.acts)}`,
      `  screen: ${f.screen}`
    );
  }
  return out.join('\n');
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const said = Object.fromEntries(
    process.argv.slice(2).map(word => word.split('='))
  );
  const result = await walksApart(Number(said.from ?? 1), Number(said.seeds ?? 100), {
    acts: Number(said.acts ?? 40),
    kids: said.kids === '1',
    wide: said.wide === '1',
    log: said.log === '1',
    long: said.long === '1',
    stream: said.stream === '1',
    quiet: said.quiet === '1',
    only: said.only ? said.only.split(',') : null,
  });
  const firsts = {};
  for (const f of result.failures) firsts[f.flags[0].split(' ')[0]] ??= f;
  console.log(
    JSON.stringify({
      ran: result.ran,
      flagged: result.failures.length,
      kinds: result.kinds,
      seeds: result.failures.map(f => f.seed),
      firsts: said.whole === '1' ? firsts : undefined,
    })
  );
}
