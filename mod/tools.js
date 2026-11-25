// What each tool call says on its row: an icon, a title, a detail, and what its body shows.
// Pure: the view turns these descriptions into elements.
import {
  NAMED_PART,
  NAMED_WHOLE,
  asJson,
  duration,
  endTrimmed,
  notShown,
  oneLine,
  plainLine,
  plural,
  quotedLine,
  shortPath,
  span,
  stripAnsi,
  tokens,
  toolNamed,
  toolSaid,
} from './format.js';
import { endWord, taskRuns, taskSince, taskTook } from './tasks.js';
import { runNamed, taskWaits, waitSays, waitStands, workflowCounts } from './workflow.js';

// The objects of what should be a list of them (a tool's input is drawn half typed).
const objects = value => (Array.isArray(value) ? value.filter(x => x && typeof x === 'object') : []);

// The to-do a list is at: the one being done, else the first that is not done.
export const currentTodo = todos =>
  todos.find(t => t.status === 'in_progress') ?? todos.find(t => t.status !== 'completed');

// A value of any kind as text to show: nothing for none, JSON for a list or an object.
// Every field of a call that is a word or a line is read through this: a call is drawn
// as its model wrote it, before Claude Code refused it for a record where a word stands
// (which read "[object Object]", and with a `toString` key of its own threw).
export const asText = value =>
  value === null || value === undefined ? '' : typeof value === 'object' ? asJson(value) : String(value);

// A count that a line says: the number where it is one, else `or`.
const numberOr = (value, or = 0) => (Number.isFinite(value) ? value : or);

// Which to-dos of a list show where only `most` do (the checklist over the box, open):
// those around the one the list is at, a few of the ones before it and the ones that
// come next; of a list that is all done, its last ones. { from, to }: from `from` up to
// but not `to`.
export function todosShown(todos, most) {
  if (todos.length <= most) return { from: 0, to: todos.length };
  const current = currentTodo(todos);
  const at = current ? todos.indexOf(current) : todos.length - 1;
  const from = Math.max(0, Math.min(at - (most >> 2), todos.length - most));
  return { from, to: from + most };
}

// What a to-do line says: what is being done while it is, else what is to do.
export const todoText = todo =>
  asText(todo.status === 'in_progress' && todo.activeForm ? todo.activeForm : todo.content);

// What was answered to a question, as text: several answers in a line, '' for none.
// `answers`: a call's, by the question's words.
export function answerTo(answers, question) {
  const a = answers && typeof answers === 'object' ? answers[asText(question)] : null;
  return Array.isArray(a) ? a.map(asText).join(', ') : asText(a);
}

// How a task ended, in a word (tasks.js `endWord`); null while it runs (or when nothing
// is known of it). ("paused" is such a word: tasks.js.)
function taskEnded(task) {
  const status = task?.status;
  return taskRuns(status) ? null : endWord(status);
}

export function resultText(result) {
  if (!result) return '';
  const c = result.content;
  if (typeof c === 'string') return stripAnsi(c);
  if (Array.isArray(c))
    return stripAnsi(
      c
        .filter(b => b?.type === 'text')
        .map(b => asText(b.text))
        .join('\n')
    );
  return '';
}

export function resultImages(result) {
  const c = result?.content;
  if (!Array.isArray(c)) return [];
  return c
    .filter(b => b?.type === 'image')
    .map(b => ({
      path: b.source?.path ?? null,
      media: b.source?.media_type ?? null,
      bytes: b.source?.bytes ?? 0,
    }));
}

// How the message begins in which a skill tells Claude what it is, behind its call: a
// skill of a folder, and (Claude Code 2.1.330) one an MCP server serves, whose first
// line says where it is served and how its files are read. (store.js keeps the message
// with the call's row; `describeCall` takes the first line off.)
export const SKILL_SAYS = ['Base directory for this skill: ', 'This skill is served by MCP server "'];

// A tool's name as the pane says it, in every place that says one: format.js `toolNamed`
// and `toolSaid`, THE ONE NAMER (it stands there because workflow.js says a tool too,
// and this file reads that one). What reads a name through this file finds it here.
export { mcpName, mcpSaid, mcpTool, toolNamed, toolSaid } from './format.js';

// The calls that are no plain tool call: an agent with its steps, a workflow's run, and
// what Claude asks of the person in a call's clothes (a question, a plan to approve). The
// conversation shows these as it always did. Every other call is of a run of calls, which
// folds into one line (transcript.js `foldRuns`): `runCall`, told by the call's name
// alone, which never changes, so a row is of a run or not for as long as it is there.
// (Told by its steps too, a call that got steps of its own left its run: the run split,
// its second half had a new name, and what the person had unfolded there folded again.)
// `plainCall`: such a call with no steps of its own, which is one line until it is
// unfolded (transcript.js `toolRow`). One with steps shows as it did, and stays in sight
// under its run's line (transcript.js `settled`).
const APART = new Set(['Task', 'Agent', 'Workflow', 'AskUserQuestion', 'ExitPlanMode']);
export const runCall = row => row.kind === 'tool' && !APART.has(row.name);
export const plainCall = row => runCall(row) && !row.children?.length;

// What a kind of call is called in the line of such a run: the tool's name; an MCP
// server's tool with its server, as the card that asks for it says it (`mcpSaid`: the
// row has the plug and the server's name beside the tool's, the line has neither).
// Whoever wrote the name (a server names its tools, and a call of a tool that is not
// there has the name Claude wrote), it is one plain line of a bounded length there
// (format.js `plainLine`: a line break, an escape, a mark that turns the text around
// stood in the line as written, and 300 names of 10,000 characters were a line of 3 MB
// handed to the kit at every frame).
// (By the one namer: 64 characters of a name, 32 of each part of a server's tool, cut
// with a count.)
export const callKind = name => toolSaid(name, NAMED_PART);

// What stands in a long list where the log cut its middle out (bridge.py `lists_cut`: a
// line of the log has a bound, and a patch of 150,000 lines is cut to its ends).
export const ITEMS_CUT = /^… \[(\d+) items cut\] …$/;

// The log's copy of a long string (bridge.py `shrink`) is the string's first half-a-limit
// characters, a line that says how many went, and its last half-a-limit. The limits:
// 16,000 for a conversation read back, an agent's earlier steps and every string of a
// line over 1 MB (`Log.line`); 60,000 for what is said live; 500,000 for the words of a
// message (`Said`). (Not here, and counted by nobody: 2,000 for what an agent's step
// shows under its call, 30,000 for what a "!" line printed.)
// Where that line stands in `text` and how much went: [{ at, to, lacks }], nothing for a
// text that is whole. A mark counts only where `shrink` leaves one, with exactly half a
// limit on each side: a text that quotes the line (a helper's log pasted into a message,
// an answer about the cut, a file that holds it) lacks nothing, however long it is. The
// halves are counted as the daemon counts them: python's characters, of which an emoji
// is one where a string here has two units.
// `joined`: the text may be several of the log's strings, each on lines of its own (the
// box, where messages given back stand a line each): a side ends at a line's end too.
const CUT_HALVES = [8000, 30000, 250000];
const CUT_LINE = /\n… \[(\d+) characters cut\] …\n/g;
export function cutMarks(text, joined = false) {
  if (typeof text !== 'string' || text.length <= 2 * CUT_HALVES[0]) return [];
  if (!text.includes(' characters cut] …\n')) return [];
  // Where each character begins, and which one begins at a place (a line begins one).
  const starts = new Uint32Array(text.length + 1);
  let count = 0;
  for (let at = 0; at < text.length; count += 1) {
    starts[count] = at;
    const unit = text.charCodeAt(at);
    at += unit >= 0xd800 && unit <= 0xdbff && (text.charCodeAt(at + 1) & 0xfc00) === 0xdc00 ? 2 : 1;
  }
  starts[count] = text.length;
  const nth = place => {
    let low = 0;
    for (let high = count; low < high; ) {
      const mid = (low + high) >> 1;
      if (starts[mid] < place) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  const begins = n => n === 0 || (joined && n > 0 && text[starts[n] - 1] === '\n');
  const ends = n => n === count || (joined && n < count && text[starts[n]] === '\n');
  const found = [];
  for (const mark of text.matchAll(CUT_LINE)) {
    const at = mark.index;
    const to = at + mark[0].length;
    const lacks = Number(mark[1]);
    const [first, last] = [nth(at), nth(to)];
    if (lacks > 0 && CUT_HALVES.some(half => begins(first - half) && ends(last + half)))
      found.push({ at, to, lacks });
  }
  return found;
}

// The numbers of the lines of a file that was read: what stands beside the line at a
// place in `code` (0 is its first line, which is line `from` of the file), null for a
// line that has none. `last`: the number of the last line read, where the answer says
// how many there were.
// The log's copy of a long file is cut in its middle (`cutMarks`): the lines before the
// cut count on from `from`, the line that says how much went has no number, and those
// behind it are counted back from the last line read (the two the cut went through are
// each the part of a line that is left). Where nobody says what the last line was, or
// what is said cannot be, the lines behind the cut have no number rather than a wrong one.
export function lineNumbers(code, from, last) {
  const [cut] = cutMarks(code);
  if (!cut) return index => from + index;
  const breaks = (at, to) => {
    let n = 0;
    for (let i = code.indexOf('\n', at); i >= 0 && i < to; i = code.indexOf('\n', i + 1)) n += 1;
    return n;
  };
  const gap = breaks(0, cut.at) + 1;
  const end = gap + 1 + breaks(cut.to, code.length);
  const behind = Number.isInteger(last) && last - (end - gap - 1) >= from + gap - 1;
  return index => (index < gap ? from + index : index > gap && behind ? last - (end - index) : null);
}

// Which line of `code` says how much the log cut out of it (0 is the first), -1 in a
// text that is whole: that line is none of the file's.
function cutLine(code) {
  const [cut] = cutMarks(code);
  if (!cut) return -1;
  let line = 1;
  for (let i = code.indexOf('\n'); i >= 0 && i < cut.at; i = code.indexOf('\n', i + 1)) line += 1;
  return line;
}

// A Write over a file that held those very lines: Claude Code answers an update with
// an empty patch and the file as it was. (An empty patch with no file is another
// thing: over 10 MB it computes none, and the lines written are all there is to show.)
// It was drawn as every line added to a file that did not change.
// (The file as it was IS what was written: an empty patch beside another old file is
// Claude Code's differ giving up, after 5 s or 2^28 steps: 5,000 lines written over
// 80,000 read "no change", closed, for a file that was replaced.)
const patchless = s => s?.type === 'update' && Array.isArray(s.structuredPatch) && !s.structuredPatch.length;
// (`input`: the call's, where the answer does not repeat what was written.)
const unchanged = (s, input) =>
  patchless(s) && typeof s.originalFile === 'string' && s.originalFile === asText(s.content ?? input?.content);
// …and otherwise nobody says what changed (a file over 10 MB; a row of Claude Code's
// session file kept without the old file; a differ that gave up): the lines that were
// written, none of them said to be added. ("+N −0", all green, over a file that held
// them.)
const unknown = (s, input) => patchless(s) && !unchanged(s, input);

// How many lines a text has (one more than its line breaks).
function lineCount(text) {
  let n = 1;
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) n += 1;
  return n;
}

// How many lines of diffs were made so far, by everything that asked (`diffOf`'s
// `lines`): what a test of a long patch counts, where a clock says nothing sure.
export const diffTally = { made: 0 };

// A diff put together from its parts, each { count, added, removed, more, make(from, to,
// out), words(out) }: the hunks of a patch, the lines of a file that was written, one
// edit of a call's own.
function diffFrom(parts) {
  const starts = [];
  let count = 0;
  let added = 0;
  let removed = 0;
  let more = false;
  for (const part of parts) {
    starts.push(count);
    count += part.count;
    added += part.added;
    removed += part.removed;
    more ||= part.more;
  }
  return {
    count,
    stats: more ? { added, removed, more } : { added, removed },
    lines(from = 0, to = count) {
      const out = [];
      const end = Math.min(to, count);
      if (!(from < end)) return out;
      // The last part that begins at `from` or before it.
      let at = 0;
      for (let high = parts.length - 1; at < high; ) {
        const mid = (at + high + 1) >> 1;
        if (starts[mid] <= from) at = mid;
        else high = mid - 1;
      }
      for (; at < parts.length && starts[at] < end; at += 1)
        parts[at].make(Math.max(0, from - starts[at]), Math.min(parts[at].count, end - starts[at]), out);
      diffTally.made += out.length;
      return out;
    },
    text() {
      const out = [];
      for (const part of parts) part.words(out);
      return out.join('\n');
    },
  };
}

// One line whatever it holds: the log's copy of a very long line has two line breaks
// around the words that say how much of it went (bridge.py `shrink`), and every reader
// of these lines takes each for one (transcript.js `diffRuns`, find).
const lineWords = raw => (raw.includes('\n') ? raw.slice(1).replace(/\n/g, ' ') : raw.slice(1));

// What the lines cut out of a hunk's middle were, as far as the hunk says: it names how
// many lines it has on each side (`oldLines`: those that stay and those taken out;
// `newLines`: those that stay and those added), and the mark how many items went. So
// { added, removed } of the cut, or { uncounted: true } where the hunk does not say (then
// the count of what is left is all there is). A "\ No newline" note among what went is
// counted as a line: one too many on each side, in a hunk that ends a file without one.
// `lines`, `plus`, `minus`, `notes`: how many lines the hunk has left, and of each kind.
function cutHeld(hunk, lines, plus, minus, notes, went) {
  const stay = lines - plus - minus - notes - 1; // (without the mark itself)
  const added = went - (hunk.oldLines - stay - minus);
  const removed = went - (hunk.newLines - stay - plus);
  const whole = Number.isInteger(added) && Number.isInteger(removed);
  return whole && added >= 0 && removed >= 0 && added + removed <= went ? { added, removed } : { uncounted: true };
}

// The hunks of a patch, each with the gap before it. Counted once by their lines' first
// characters, with nothing made for a line nor for a hunk (a `replace_all` across a long
// file is thousands of hunks): a hunk's lines are made from its first one up to the last
// asked for, the numbers counted on the way.
const [PLUS, MINUS, NOTE, CUT] = ['+', '-', '\\', '…'].map(mark => mark.charCodeAt(0));
const NO_LINES = [];
const hunkLines = hunk => (Array.isArray(hunk?.lines) ? hunk.lines : NO_LINES);
const rawLine = raw => (typeof raw === 'string' ? raw : asText(raw));
const cutMark = (raw, mark) => mark === CUT && ITEMS_CUT.test(raw);
// (A long list of hunks is cut as a hunk's lines are: the mark stands for hunks.)
const hunksCut = hunk => typeof hunk === 'string' && ITEMS_CUT.test(hunk);
function patchPart(patch) {
  const starts = new Int32Array(patch.length + 1); // where each hunk begins among the lines
  const pluses = new Int32Array(patch.length);
  const minuses = new Int32Array(patch.length);
  const notes = new Int32Array(patch.length);
  const cuts = new Map(); // a hunk with lines cut out of it → what each cut held
  let added = 0;
  let removed = 0;
  let more = false;
  // The gap before a hunk: none before the first, nor behind the mark of hunks cut out
  // (the mark is the gap between the hunks around it), which is a gap of its own kind
  // (2: behind it there is more than is counted).
  const gapKind = index => (hunksCut(patch[index]) ? 2 : index > 0 && !hunksCut(patch[index - 1]) ? 1 : 0);
  for (let index = 0; index < patch.length; index += 1) {
    const all = hunkLines(patch[index]);
    let plus = 0;
    let minus = 0;
    let note = 0;
    let went = null;
    for (let at = 0; at < all.length; at += 1) {
      const raw = rawLine(all[at]);
      const mark = raw.charCodeAt(0);
      if (mark === PLUS) plus += 1;
      else if (mark === MINUS) minus += 1;
      else if (mark === NOTE) note += 1;
      else if (cutMark(raw, mark)) (went ??= []).push(Number(ITEMS_CUT.exec(raw)[1]));
    }
    pluses[index] = plus;
    minuses[index] = minus;
    notes[index] = note;
    const gap = gapKind(index);
    starts[index + 1] = starts[index] + (gap ? 1 : 0) + all.length - note;
    added += plus;
    removed += minus;
    if (gap === 2) more = true;
    if (went) {
      const held = went.map(n => cutHeld(patch[index], all.length, plus, minus, note, n));
      cuts.set(index, held);
      for (const cut of held) {
        added += cut.added ?? 0;
        removed += cut.removed ?? 0;
        more ||= Boolean(cut.uncounted);
      }
    }
  }
  // The lines of the hunk `index` from its line `from` up to but not `to` (its gap is
  // its first).
  function make(index, from, to, out) {
    const hunk = patch[index];
    const all = hunkLines(hunk);
    const gap = gapKind(index);
    let n = 0;
    if (gap) {
      if (from <= 0 && to > 0) out.push(gap === 2 ? { type: 'gap', text: '', uncounted: true } : { type: 'gap', text: '' });
      n = 1;
    }
    let oldAt = hunk?.oldStart;
    let newAt = hunk?.newStart;
    // (Of the lines read so far.)
    let plus = 0;
    let minus = 0;
    let note = 0;
    let cut = 0;
    for (let at = 0; at < all.length && n < to; at += 1) {
      const raw = rawLine(all[at]);
      const mark = raw.charCodeAt(0);
      if (cutMark(raw, mark)) {
        // The middle of a long patch, cut out: a gap, and behind it the numbers the
        // file has, by the hunk's own lengths and the lines that are left.
        const left = all.length - at - 1 - (notes[index] - note);
        oldAt = hunk.oldStart + hunk.oldLines - (left - (pluses[index] - plus));
        newAt = hunk.newStart + hunk.newLines - (left - (minuses[index] - minus));
        if (n >= from) out.push({ type: 'gap', text: '', ...cuts.get(index)[cut] });
        cut += 1;
        n += 1;
        continue;
      }
      if (mark === NOTE) {
        note += 1;
        continue;
      }
      const asked = n >= from;
      if (mark === PLUS) {
        if (asked) out.push({ type: 'add', text: lineWords(raw), old: null, new: newAt });
        newAt += 1;
        plus += 1;
      } else if (mark === MINUS) {
        if (asked) out.push({ type: 'del', text: lineWords(raw), old: oldAt, new: null });
        oldAt += 1;
        minus += 1;
      } else {
        if (asked) out.push({ type: 'ctx', text: lineWords(raw), old: oldAt, new: newAt });
        oldAt += 1;
        newAt += 1;
      }
      n += 1;
    }
  }
  return {
    count: starts[patch.length],
    added,
    removed,
    more,
    make(from, to, out) {
      // The last hunk that begins at `from` or before it.
      let index = 0;
      for (let high = patch.length - 1; index < high; ) {
        const mid = (index + high + 1) >> 1;
        if (starts[mid] <= from) index = mid;
        else high = mid - 1;
      }
      for (; index < patch.length && starts[index] < to; index += 1)
        make(index, Math.max(0, from - starts[index]), to - starts[index], out);
    },
    words(out) {
      for (let index = 0; index < patch.length; index += 1) {
        if (gapKind(index)) out.push('');
        const all = hunkLines(patch[index]);
        for (let at = 0; at < all.length; at += 1) {
          const raw = rawLine(all[at]);
          const mark = raw.charCodeAt(0);
          if (mark !== NOTE) out.push(cutMark(raw, mark) ? '' : lineWords(raw));
        }
      }
    },
  };
}

// The lines of a file that was written, none of them made until asked for: counted by
// their line breaks, and cut out of the text from the last place asked on.
function writtenPart(content, type) {
  // (Numbered as a file that was read is: none behind the log's cut of a long one,
  // where nobody says how many lines went.)
  const number = lineNumbers(content, 1, null);
  // The cut's own line is no line that was written: a gap that says so in its words,
  // behind which more was added than is counted (`uncounted`).
  const cut = cutLine(content);
  const count = lineCount(content);
  const reached = { line: 0, at: 0 }; // where a line asked for before begins
  return {
    count,
    added: type === 'add' ? count - (cut >= 0 ? 1 : 0) : 0,
    removed: 0,
    more: cut >= 0,
    make(from, to, out) {
      let [line, at] = reached.line <= from ? [reached.line, reached.at] : [0, 0];
      for (; line < from; line += 1) at = content.indexOf('\n', at) + 1;
      reached.line = line;
      reached.at = at;
      for (; line < to; line += 1) {
        const end = content.indexOf('\n', at);
        const text = end < 0 ? content.slice(at) : content.slice(at, end);
        out.push(
          line === cut
            ? { type: 'gap', text, uncounted: true, old: null, new: null }
            : { type, text, old: null, new: number(line) }
        );
        at = end + 1;
      }
    },
    words(out) {
      out.push(content);
    },
  };
}

// One edit of a call's own (what was there, what stands there now): the lines both
// begin and end with are left out but for three around, the rest taken out and added.
// The two texts are cut into their lines once; a line of the diff is made when asked for.
function editPart(edit, index) {
  // Nothing on a side is no lines, not one empty line (a cell added or deleted).
  const linesOf = text => (text === '' ? [] : text.split('\n'));
  const before = linesOf(asText(edit?.old_string));
  const after = linesOf(asText(edit?.new_string));
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head += 1;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail += 1;
  const gap = index > 0 ? 1 : 0;
  const lead = Math.min(3, head);
  const dels = before.length - tail - head;
  const adds = after.length - tail - head;
  const trail = Math.min(3, tail);
  // The words of the line at a place among the edit's own, and its kind.
  const at = k =>
    k < lead
      ? ['ctx', before[head - lead + k]]
      : k < lead + dels
        ? ['del', before[head + k - lead]]
        : k < lead + dels + adds
          ? ['add', after[head + k - lead - dels]]
          : ['ctx', before[before.length - tail + k - lead - dels - adds]];
  const count = gap + lead + dels + adds + trail;
  return {
    count,
    added: adds,
    removed: dels,
    more: false,
    make(from, to, out) {
      for (let n = from; n < to; n += 1) {
        if (n < gap) out.push({ type: 'gap', text: '' });
        else {
          const [type, text] = at(n - gap);
          out.push({ type, text, old: null, new: null });
        }
      }
    },
    words(out) {
      if (gap) out.push('');
      for (let k = 0; k < count - gap; k += 1) out.push(at(k)[1]);
    },
  };
}

// The diff of an edit, its lines made as they are asked for: { count, stats, lines, text }.
//   count            how many lines it has
//   stats            how many it adds and takes out: what `diffStats` says of all of them
//   lines(from, to)  the lines from `from` up to but not `to` (all of them, with neither):
//                    [{ type: "add" | "del" | "ctx" | "gap", text, old, new }]
//   text()           the words of every line, a line each: what a find reads
// Counting reads each line's first character and makes nothing. (Every line of a patch
// was made as an object before the first 28 showed: once for the row's "+N −M", once
// for its body, once more for a find. A patch of 50,000 lines was 140 ms inside the
// frame that first drew its row.)
// A gap where the log cut lines out says what they were (`cutHeld`); one where it cut
// whole hunks out says only that there is more than is counted (`uncounted`: a name of
// its own, `more` is a card's for a row that goes on with the one before).
// A call's diff is asked for by its row's head ("+N −M"), by its body and by a find: the
// one made last for the same call and answer is kept (the store puts a new record in
// their place when either changes, and never writes into one).
const DIFFS = new WeakMap(); // a call's answer, or its input where there is none → its diff
export function diffOf(row) {
  const s = row.result?.structured;
  const key = s && typeof s === 'object' ? s : row.input && typeof row.input === 'object' ? row.input : null;
  const had = key ? DIFFS.get(key) : null;
  if (had && had.name === row.name && had.input === row.input) return had.diff;
  const diff = diffNow(row);
  if (key) DIFFS.set(key, { name: row.name, input: row.input, diff });
  return diff;
}

function diffNow(row) {
  const s = row.result?.structured;
  if (unchanged(s, row.input)) return diffFrom([]);
  const patch = s && typeof s === 'object' ? s.structuredPatch : null;
  if (Array.isArray(patch) && patch.length) return diffFrom([patchPart(patch)]);
  const input = row.input ?? {};
  if (row.name === 'Write' || (s && s.type === 'create'))
    return diffFrom([writtenPart(asText(input.content ?? s?.content), unknown(s, input) ? 'ctx' : 'add')]);
  const edits =
    row.name === 'NotebookEdit'
      ? [
          {
            old_string: s?.old_source,
            new_string: input.edit_mode === 'delete' ? '' : (input.new_source ?? s?.new_source ?? ''),
          },
        ]
      : Array.isArray(input.edits)
        ? input.edits
        : input.old_string !== undefined || input.new_string !== undefined
          ? [input]
          : [];
  return diffFrom(edits.map(editPart));
}

// Every line of an edit's diff at once (a card's, which has caps of its own: asks.js).
export const diffLines = row => diffOf(row).lines();

// How many lines a diff adds and takes out: { added, removed }. What the log cut out of
// a long patch is counted where the patch says what it was (the gap has it: `diffLines`);
// `more`: it does not, and the counts are of the lines that are left.
export function diffStats(lines) {
  let added = 0;
  let removed = 0;
  let more = false;
  for (const line of lines) {
    if (line.type === 'add') added += 1;
    else if (line.type === 'del') removed += 1;
    else if (line.type === 'gap') {
      added += line.added ?? 0;
      removed += line.removed ?? 0;
      more ||= Boolean(line.uncounted);
    }
  }
  return more ? { added, removed, more } : { added, removed };
}
// …as a row's head says it.
export const AND_MORE = 'and more';
const counted = stats => `+${stats.added} −${stats.removed}${stats.more ? ` ${AND_MORE}` : ''}`;

// The icon of each tool's row.
const ICONS = {
  Bash: 'terminal',
  Read: 'file',
  Write: 'file-plus',
  Edit: 'pencil',
  MultiEdit: 'pencil',
  NotebookEdit: 'pencil',
  Glob: 'search',
  Grep: 'search',
  LS: 'folder',
  WebFetch: 'globe',
  WebSearch: 'globe',
  Task: 'bot',
  Agent: 'bot',
  TodoWrite: 'checklist',
  TaskCreate: 'checklist',
  TaskUpdate: 'checklist',
  TaskList: 'checklist',
  TaskGet: 'checklist',
  Skill: 'book',
  AskUserQuestion: 'help',
  ExitPlanMode: 'map',
  EnterPlanMode: 'map',
  ToolSearch: 'wrench',
  KillShell: 'x',
  TaskStop: 'x',
  BashOutput: 'terminal',
  TaskOutput: 'terminal',
  SendMessage: 'message',
  ListAgents: 'layers',
  Monitor: 'eye',
  Workflow: 'layers',
  ScheduleWakeup: 'clock',
  CronCreate: 'clock',
  CronDelete: 'clock',
  CronList: 'clock',
  EnterWorktree: 'branch',
  ExitWorktree: 'branch',
  ReportFindings: 'note',
};

// { icon, title, detail, mono, meta, body, open }
//   title: what it is; detail: what it acts on (mono: draw it in the code font);
//   meta: a short fact at the row's end; under: a line of facts under the row's own, folded
//   or not (`since`: with a clock at its end that counts from then);
//   body: what expanding shows ("diff", "output",
//   "code", "text", "json", "todos", "agent", "question", "plan", "images", "list",
//   "links", "findings", "workflow", or "none" when the line says it all);
//   open: the body shows without a click.
// `home`: the home folder on Claude's machine, when the daemon said it (paths under it
// show as "~/…").
export function describe(row, cwd, home) {
  let d;
  try {
    d = describeCall(row, cwd, home);
  } catch {
    // Values of the wrong kind (a call is drawn before anything has checked it): its name
    // and its JSON are what there is to show.
    d = {
      icon: iconOf(row.name),
      title: toolNamed(row.name, NAMED_WHOLE).tool,
      detail: '',
      mono: false,
      meta: '',
      body: 'json',
      open: false,
      text: resultText(row.result),
    };
  }
  if (steppedAside(row)) d.meta = 'the result comes in a later turn';
  for (const key of ['title', 'detail', 'meta'])
    d[key] = typeof d[key] === 'string' ? d[key] : oneLine(asText(d[key]), 200);
  // What the head says a call IS, and the fact at its end: one plain line each, whoever
  // wrote it (format.js `plainLine`). A tool's name comes plain from the one namer;
  // the others are Claude's own words (a command's description, an agent's type, whom a
  // message is to, a server Claude named): a line break in one drew a second line in the
  // head, a mark that turns the text around turned the rest of the row.
  d.title = plainLine(d.title, HEAD_MOST);
  d.meta = plainLine(d.meta, HEAD_MOST);
  // What unfolding it reads as text is text: a call refused for a value of the wrong kind
  // then shows the refusal, not a row that could not be drawn.
  for (const key of ['command', 'output', 'text', 'code', 'plan', 'prompt', 'report'])
    if (key in d && typeof d[key] !== 'string') d[key] = asText(d[key]);
  // A refused call ran nothing: its line says so. What was refused stays in view only where
  // that is the point (the plan, the edit).
  if (row.state === 'denied' && d.body !== 'plan' && d.body !== 'diff') d.open = false;
  return d;
}

const HEAD_MOST = 300; // characters of a head's title, of the fact at its end
// (A name that is no text threw here, in the fallback too: the row could not be drawn.
// One that every object has, "constructor", was a function for an icon.)
const iconOf = name => (typeof name === 'string' && Object.hasOwn(ICONS, name) ? ICONS[name] : 'wrench');

// A call that stepped aside for a message the person sent now (today a search or a
// fetch): it is answered at once with a note for Claude, `detachedToolCall` in the place
// of what the tool found, and goes on; its result reaches Claude in a later turn. The
// row says so and shows the note: there is nothing else to read an answer from. (It does
// not say "still running": live, nothing tells the pane when the result came. Read back
// from the session's file, the result is there and becomes the row's answer: store.js.)
const steppedAside = row => row.result?.structured?.detachedToolCall === true;

// How many a search found, as its line says it. Not all of them listed (`cut`): "100 of
// 342 files" when the whole count is known (`over`: it is at least that), else "first 100
// files". `timedOut`: the search stopped at its time limit, there may be more.
// What a search says to Claude around its results (all an agent's call shows of them): a
// sentence on a line of its own before them when it ran out of time, a note in brackets
// after them when only a page is listed. Neither is a result: { text, timedOut, paged }.
const OUT_OF_TIME = /^The search stopped before it finished[^\n]*(?:\n+|$)/;
const PAGE_NOTE = '[Showing results with pagination = ';
// Where that note begins at a text's end, with the blanks before it; -1 without one.
// (Looked for from the end, by hand: a pattern that begins with "any blanks" tries every
// blank of the text, and gives each run of them up at its end.)
function pageNoteAt(text) {
  const end = text.trimEnd();
  if (!end.endsWith(']')) return -1;
  // The note has no "]" and no line break inside: it begins after the last of those.
  const before = Math.max(end.lastIndexOf(']', end.length - 2), end.lastIndexOf('\n'));
  const at = end.indexOf(PAGE_NOTE, before + 1);
  return at < 0 ? -1 : end.slice(0, at).trimEnd().length;
}
function searchSaid(text) {
  const rest = text.replace(OUT_OF_TIME, '');
  const note = pageNoteAt(rest);
  return { text: note < 0 ? rest : rest.slice(0, note), timedOut: rest !== text, paged: note >= 0 };
}

// What a web search answers Claude in words, where that is all there is of it (read back:
// the result that came in a later turn, an agent's step): a first line with the query;
// then, for each search the model made, its hits on one line as JSON ("Links: [{title,
// url}, …]") or "No links found.", with what it wrote about them between; a reminder for
// Claude at the end. { links, text, unread }: the hits, and the words between them; null
// for any other text. A line that is not such a list (cut in its middle by the log, say)
// stays in the words as it is written (`unread`: there was one). Read line by line: no
// pattern runs over the text.
const SEARCH_HEAD = 'Web search results for query: ';
const SEARCH_LINKS = 'Links: ';
const SEARCH_NONE = 'No links found.';
const SEARCH_REMINDER = 'REMINDER: You MUST include the sources above';
function searchAnswer(text) {
  if (typeof text !== 'string' || !text.startsWith(SEARCH_HEAD)) return null;
  const links = [];
  const kept = [];
  let unread = false;
  for (const line of text.split('\n').slice(1)) {
    if (line.startsWith(SEARCH_LINKS)) {
      let hits = null;
      try {
        hits = JSON.parse(line.slice(SEARCH_LINKS.length));
      } catch {
        hits = null;
      }
      if (Array.isArray(hits) && hits.every(hit => typeof hit?.url === 'string' && hit.url)) {
        for (const hit of hits)
          links.push({ title: typeof hit.title === 'string' && hit.title ? hit.title : hit.url, url: hit.url });
        continue;
      }
      unread = true;
    }
    if (line === SEARCH_NONE || line.startsWith(SEARCH_REMINDER)) continue;
    // (One empty line between what is left, as there was between the parts.)
    if (!line.trim() && !(kept.at(-1) ?? '').trim()) continue;
    kept.push(line);
  }
  return { links, text: kept.join('\n').trim(), unread };
}

function foundCount(count, word, many, { cut, total, over, timedOut } = {}) {
  const all = plural(count, word, many);
  const said = !cut
    ? all
    : Number.isFinite(total) && total > count
      ? `${count} of ${over ? 'over ' : ''}${plural(total, word, many)}`
      : `first ${all}`;
  return timedOut ? `${said} · timed out` : said;
}

function describeCall(row, cwd, home) {
  // (A path that is no text, a record where a word stands, says the record's word on
  // one line, as every other field of a call does, `asText`: it said nothing, and the
  // row of a Read that Claude Code refused named no file at all.)
  const short = path =>
    typeof path === 'string' || path === null || path === undefined
      ? shortPath(path, cwd, home)
      : oneLine(asText(path), 200);
  const input = row.input && typeof row.input === 'object' ? row.input : {};
  const aside = steppedAside(row);
  const s =
    row.result?.structured && typeof row.result.structured === 'object' && !aside
      ? row.result.structured
      : null;
  const text = resultText(row.result);
  // (A tool the pane has no words of its own for is named by the one namer: the head
  // has room for the name whole, and the server stands at the row's end among its
  // facts. The row drew the name as written: three lines, a mark that turns the text
  // around, 10,000 characters handed to the kit.)
  const named = toolNamed(row.name, NAMED_WHOLE, NAMED_PART);
  const base = {
    icon: iconOf(row.name),
    title: named.tool,
    detail: '',
    mono: false,
    meta: '',
    body: 'json',
    open: false,
  };
  const failed = row.state === 'error';
  // Answered with what was asked for (not an error, not a refusal): only then is the text
  // of an answer that has no structured form (an agent's own calls) read for what it says.
  const ran = row.state === 'done' && Boolean(row.result) && !row.result.isError && !aside;
  switch (row.name) {
    case 'Bash': {
      const out = s
        ? stripAnsi([s.stdout, s.stderr].filter(Boolean).map(asText).join('\n'))
        : text;
      const lines = out ? endTrimmed(out).split('\n').length : 0;
      const task = row.task;
      const background = Boolean(
        input.run_in_background || s?.backgroundTaskId || task?.background
      );
      const ended = taskEnded(task);
      return {
        ...base,
        title: asText(input.description) || 'Bash',
        detail: oneLine(asText(input.command), 300),
        mono: true,
        body: 'output',
        open: failed || Boolean(out && out.trim()),
        command: input.command ?? '',
        output: out,
        meta: background
          ? ['background', ended].filter(Boolean).join(' · ')
          : lines > 12
            ? plural(lines, 'line')
            : '',
        background,
        taskId: s?.backgroundTaskId ?? task?.id ?? null,
        running: background && Boolean(task) && !ended,
      };
    }
    // Tools of older versions (2.1.326 has neither): a conversation from then can hold them.
    case 'BashOutput':
    case 'TaskOutput': {
      const task = s?.task && typeof s.task === 'object' ? s.task : null;
      const out = stripAnsi(
        asText(task?.output ?? ([s?.stdout, s?.stderr].filter(Boolean).map(asText).join('\n') || text))
      );
      const status = asText(task?.status ?? s?.status);
      const lines = out ? endTrimmed(out).split('\n').length : 0;
      return {
        ...base,
        title: 'Output',
        detail: oneLine(
          asText(task?.description ?? s?.command ?? input.bash_id ?? input.shell_id ?? input.task_id),
          160
        ),
        mono: true,
        meta: [endWord(status), lines > 12 ? plural(lines, 'line') : '']
          .filter(Boolean)
          .join(' · '),
        body: 'output',
        output: out,
        open: false,
      };
    }
    case 'KillShell':
    case 'TaskStop': {
      const kind = { local_bash: 'command', local_agent: 'agent', local_workflow: 'workflow' };
      // The answer is JSON as text inside a subagent, an object at the top.
      const told = s ?? (ran ? jsonObject(text) : null);
      return {
        ...base,
        title: 'Stop task',
        detail: oneLine(
          asText(told?.command ?? told?.description ?? input.shell_id ?? input.task_id),
          160
        ),
        mono: true,
        meta: kind[asText(told?.task_type)] ?? '',
        body: 'text',
        text: told?.message ?? text,
      };
    }
    case 'Read': {
      const file = s?.file;
      const positive = value => (Number.isInteger(value) && value > 0 ? value : undefined);
      // Inside a subagent the answer is only what Claude reads: the lines, numbered.
      const numbered = !file && ran ? text.split('\n').filter(l => NUMBERED.test(l)) : [];
      const from =
        positive(file?.startLine) ??
        (numbered.length ? parseInt(numbered[0], 10) : positive(input.offset)) ??
        1;
      // The lines that were read; before there is an answer, the ones asked for.
      const count = file ? positive(file.numLines) : numbered.length || positive(input.limit);
      const all =
        from === 1 &&
        (positive(file?.totalLines) ? count >= file.totalLines : !(input.offset || input.limit));
      const range = !count
        ? from > 1
          ? `from line ${from}`
          : ''
        : all
          ? plural(count, 'line')
          : `lines ${from}–${from + count - 1}`;
      const images = s?.type === 'image' || resultImages(row.result).length > 0;
      return {
        ...base,
        title: 'Read',
        detail: short(input.file_path),
        mono: true,
        meta: images ? 'image' : range,
        body: images ? 'images' : 'code',
        path: input.file_path,
        code: file?.content ?? stripNumbers(text),
        startLine: from,
        // (The last line read, where the answer counts them: `lineNumbers`.)
        endLine: file && count ? from + count - 1 : null,
      };
    }
    case 'Write': {
      // The log's copy of a long file is cut in its middle: the lines that are left are
      // fewer than were written ("over"), and the cut's own line is none of them.
      const content = asText(input.content);
      const cut = cutLine(content) >= 0;
      const lines = lineCount(content) - (cut ? 1 : 0);
      const update = s?.type === 'update';
      const same = unchanged(s, input);
      // (No counts for a Write that changed nothing or says nothing of what changed:
      // the row draws them in place of the words beside it.)
      const stats = update && !same && !unknown(s, input) ? diffOf(row).stats : null;
      return {
        ...base,
        title: update ? 'Update' : 'Write',
        detail: short(input.file_path),
        mono: true,
        meta: same
          ? 'no change'
          : stats
            ? counted(stats)
            : `${cut ? 'over ' : ''}${plural(lines, 'line')}${unknown(s, input) ? ' written' : ''}`,
        body: same ? 'none' : 'diff',
        open: !same,
        path: input.file_path,
        stats,
      };
    }
    case 'Edit':
    case 'MultiEdit': {
      const { stats } = diffOf(row);
      return {
        ...base,
        title: 'Edit',
        detail: short(input.file_path),
        mono: true,
        meta: counted(stats),
        body: 'diff',
        open: true,
        path: input.file_path,
        stats,
      };
    }
    case 'NotebookEdit': {
      const { stats } = diffOf(row);
      const mode = input.edit_mode ?? s?.edit_mode ?? 'replace';
      const cell = asText(input.cell_id ?? s?.cell_id);
      const kind = input.cell_type ?? s?.cell_type ?? 'code';
      return {
        ...base,
        title: mode === 'insert' ? 'Add cell' : mode === 'delete' ? 'Delete cell' : 'Edit cell',
        detail: `${short(input.notebook_path)}${cell ? ` · ${cell}` : ''}`,
        mono: true,
        meta: counted(stats),
        body: 'diff',
        open: true,
        path: input.notebook_path,
        langPath: kind === 'markdown' ? 'cell.md' : `cell.${s?.language === 'python' || !s?.language ? 'py' : asText(s.language)}`,
        stats,
      };
    }
    case 'CronCreate':
      return {
        ...base,
        title: 'Schedule',
        detail: oneLine(
          [s?.humanSchedule ?? input.cron, input.prompt].filter(Boolean).map(asText).join(': '),
          160
        ),
        meta: (s?.recurring ?? input.recurring) === false ? 'once' : row.result ? 'recurring' : '',
        body: 'text',
        text,
      };
    case 'CronList': {
      const jobs = objects(s?.jobs);
      return {
        ...base,
        title: 'Scheduled jobs',
        meta: row.result && s ? plural(jobs.length, 'job') : '',
        body: jobs.length ? 'list' : 'text',
        list: jobs.map(j => `${asText(j.humanSchedule ?? j.cron)}: ${oneLine(asText(j.prompt), 120)}`),
        text,
      };
    }
    case 'CronDelete':
      return {
        ...base,
        title: 'Cancel schedule',
        detail: input.id ?? '',
        mono: true,
        body: 'text',
        text,
      };
    case 'Glob': {
      // Inside a subagent the answer is only what Claude reads: the paths, or a sentence in
      // their place, and a note in brackets when not all are listed.
      const heard = searchSaid(text);
      const lines = !s && ran && heard.text !== NO_FILES ? heard.text.split('\n').filter(Boolean) : [];
      const files = s ? (Array.isArray(s.filenames) ? s.filenames : []) : lines;
      const notes = lines.filter(l => /^\((?:Results are truncated\.|Showing) .*\)$/.test(l));
      // The note may say how many there are in all, or at least.
      const inAll = /^\(Showing \d+ of (\d+) matching files/.exec(notes[0] ?? '');
      const atLeast = /there are more than (\d+) matches/.exec(notes[0] ?? '');
      return {
        ...base,
        title: 'Glob',
        detail:
          asText(input.pattern) + (input.path ? ` in ${short(input.path)}` : ''),
        mono: true,
        meta:
          s || ran
            ? foundCount(numberOr(s?.numFiles, files.length - notes.length), 'file', undefined, {
                cut: s ? s.truncated === true : notes.length > 0,
                total: s ? s.totalMatches : Number((inAll ?? atLeast)?.[1]),
                over: s ? s.countIsComplete === false : Boolean(atLeast),
                timedOut: s ? s.timedOut === true : heard.timedOut,
              })
            : '',
        body: 'list',
        list: files.map(f => short(f) || asText(f)),
      };
    }
    case 'Grep': {
      const mode = s?.mode ?? input.output_mode ?? 'files_with_matches';
      // Inside a subagent the answer is only what Claude reads: "Found 2 files" and their
      // paths, the matching lines, the counts and their total, or a sentence saying there
      // is nothing. Words of another shape are shown as they are, and nothing is counted.
      const heard = searchSaid(text);
      const said = !s && ran ? heard.text : null;
      const found = said === null ? null : /^Found (\d+) files?[^\n]*\n([\s\S]*)$/.exec(said);
      const total =
        said === null ? null : /\nFound (\d+) total occurrences? across \d+ files?\.[^\n]*$/.exec(said);
      const nothing = said !== null && /^(?:No (?:files|matches) found$|No entries at this offset)/.test(said);
      const files = s
        ? Array.isArray(s.filenames)
          ? s.filenames
          : []
        : found
          ? found[2].split('\n').filter(Boolean)
          : [];
      // How many lines, matches or files; null when not answered, or in words that do not say.
      const matched = s
        ? mode === 'content'
          ? numberOr(s.numLines, text.split('\n').length)
          : mode === 'count'
            ? numberOr(s.numMatches)
            : numberOr(s.numFiles, files.length)
        : said === null
          ? null
          : mode === 'content'
            ? nothing
              ? 0
              : said.split('\n').length
            : mode === 'count'
              ? total && Number(total[1])
              : found
                ? Number(found[1])
                : said === NO_FILES
                  ? 0
                  : null;
      const where = [
        input.path ? short(input.path) : null,
        asText(input.glob),
        input.type ? `*.${asText(input.type)}` : null,
      ]
        .filter(Boolean)
        .join(' ');
      // Not all listed when a limit was applied; the whole count is said for lines and files.
      const part = {
        cut: s ? Number.isFinite(s.appliedLimit) : heard.paged,
        total: mode === 'content' ? s?.totalLines : mode === 'count' ? undefined : s?.totalFiles,
        timedOut: s ? s.timedOut === true : heard.timedOut,
      };
      const meta =
        matched === null
          ? ''
          : mode === 'content'
            ? foundCount(matched, 'line', undefined, part)
            : mode === 'count'
              ? foundCount(matched, 'match', 'matches', part)
              : foundCount(matched, 'file', undefined, part);
      return {
        ...base,
        title: 'Grep',
        detail: `${asText(input.pattern)}${where ? `  in ${where}` : ''}`,
        mono: true,
        meta,
        // The files that match are a list; lines, and counts by file, are the answer's text.
        body: mode === 'files_with_matches' && (said === null || matched !== null) ? 'list' : 'output',
        output: s?.content ?? said ?? text,
        list: files.map(f => short(f) || asText(f)),
      };
    }
    case 'LS':
      return {
        ...base,
        title: 'List',
        detail: short(input.path),
        mono: true,
        body: 'output',
        output: text,
      };
    case 'WebFetch':
      return {
        ...base,
        title: 'Fetch',
        detail: input.url ?? '',
        meta: s?.code ? asText(s.code) : '',
        body: 'text',
        text: s?.result ?? text,
        link: asText(input.url),
        prompt: input.prompt,
      };
    case 'WebSearch': {
      // `results` mixes groups of hits with what the searching model wrote about them (and
      // with "Web search error: …" when a search failed).
      const hits = [];
      const said = [];
      for (const r of Array.isArray(s?.results) ? s.results : []) {
        if (typeof r === 'string') said.push(r);
        else
          for (const hit of objects(r?.content))
            if (hit.url) hits.push({ title: asText(hit.title) || asText(hit.url), url: asText(hit.url) });
      }
      // With no such answer, the words Claude was given say the same: read from them.
      const heard = s ? null : searchAnswer(text);
      if (heard) hits.push(...heard.links);
      return {
        ...base,
        title: 'Search',
        detail: input.query ?? s?.query ?? '',
        meta: hits.length
          ? plural(hits.length, 'result')
          : row.result && (s || (heard && !heard.unread))
            ? 'no results'
            : '',
        body: hits.length ? 'links' : 'text',
        links: hits,
        text: s ? said.join('\n\n') : heard ? heard.text : text,
      };
    }
    case 'Task':
    case 'Agent': {
      const task = row.task;
      // An agent started in the background answers at once with a note for Claude; its
      // report comes with the task's end.
      const detached = Boolean(s?.isAsync);
      const ended = taskEnded(task);
      const uses = numberOr(
        s?.totalToolUseCount ?? task?.usage?.tool_uses,
        (row.children ?? []).filter(c => c.kind === 'tool').length
      );
      const parts = [];
      if (detached && !ended) parts.push('background');
      // (One Claude waits for says how it ended by its row's own mark, once its call has
      // its answer. Until then its task's word says it, whichever it is, as "Background
      // work" has it: store.js `agentEntry`. A pause brings no answer at all.)
      else if (ended && ended !== 'finished' && (detached || !row.result)) parts.push(ended);
      if (uses) parts.push(plural(uses, 'tool use'));
      const used = numberOr(s?.totalTokens ?? task?.usage?.total_tokens);
      if (used) parts.push(`${Math.round(used / 100) / 10}k tokens`);
      return {
        ...base,
        title:
          input.subagent_type && input.subagent_type !== 'general-purpose'
            ? input.subagent_type
            : 'Agent',
        detail: [input.name, input.description].filter(Boolean).map(asText).join(': '),
        meta: parts.join(' · '),
        body: 'agent',
        prompt: input.prompt ?? '',
        report: detached
          ? (task?.report ?? '')
          : Array.isArray(s?.content)
            ? s.content
                .filter(b => b?.type === 'text')
                .map(b => asText(b.text))
                .join('\n')
            : text,
        background: Boolean(
          input.run_in_background || task?.background || detached
        ),
        taskId: task?.id ?? s?.agentId ?? null,
        // (Read back from the session's file, one that never reported has no task: unknown.)
        running: detached && Boolean(task) && !ended,
        ms: s?.totalDurationMs ?? task?.usage?.duration_ms ?? null,
      };
    }
    case 'TodoWrite': {
      const todos = objects(input.todos ?? s?.newTodos);
      const done = todos.filter(t => t.status === 'completed').length;
      const current = currentTodo(todos);
      return {
        ...base,
        title: 'Todos',
        detail: oneLine(current ? todoText(current) : '', 120),
        meta: `${done}/${todos.length}`,
        body: 'todos',
        todos,
      };
    }
    case 'TaskCreate': {
      const id = asText(s?.task?.id);
      return {
        ...base,
        title: 'Add task',
        detail: [id ? `#${id}` : '', asText(input.subject ?? s?.task?.subject)].filter(Boolean).join(' '),
        body: 'text',
        text: input.description ?? s?.task?.description ?? '',
      };
    }
    case 'TaskUpdate': {
      const id = asText(input.taskId ?? s?.taskId);
      // The call names a task by its number; its subject comes from the list (`row.subject`).
      const subject = asText(input.subject ?? row.subject);
      const to = input.status ?? s?.statusChange?.to;
      const others = (Array.isArray(s?.updatedFields) ? s.updatedFields : Object.keys(input))
        .filter(f => !['status', 'deleted', 'taskId'].includes(f))
        .map(f => (f === 'subject' ? 'renamed' : f === 'activeForm' ? null : asText(f)))
        .filter(Boolean);
      return {
        ...base,
        title:
          to === 'completed'
            ? 'Task done'
            : to === 'in_progress'
              ? 'Task started'
              : to === 'deleted'
                ? 'Task removed'
                : to === 'pending'
                  ? 'Task reopened'
                  : 'Task updated',
        detail: [id ? `#${id}` : '', subject].filter(Boolean).join(' '),
        meta: s?.success === false ? 'not changed' : others.join(', '),
        // The line says it all, unless the task was given new words.
        body: input.description ? 'text' : 'none',
        text: input.description ?? '',
      };
    }
    case 'TaskList': {
      const tasks = objects(s?.tasks);
      const done = tasks.filter(t => t.status === 'completed').length;
      return {
        ...base,
        title: 'Tasks',
        meta: row.result && s ? (tasks.length ? `${done}/${tasks.length} done` : 'none') : '',
        body: tasks.length ? 'todos' : 'text',
        todos: tasks.map(t => ({
          content: `#${asText(t.id)} ${asText(t.subject)}${
            Array.isArray(t.blockedBy) && t.blockedBy.length
              ? ` (after ${t.blockedBy.map(b => `#${asText(b)}`).join(', ')})`
              : ''
          }`,
          status: t.status,
        })),
        text,
      };
    }
    case 'TaskGet': {
      const task = s?.task && typeof s.task === 'object' ? s.task : null;
      const id = asText(input.taskId ?? task?.id);
      const refs = (label, ids) =>
        Array.isArray(ids) && ids.length ? `${label} ${ids.map(b => `#${asText(b)}`).join(', ')}` : '';
      return {
        ...base,
        title: 'Task',
        detail: [id ? `#${id}` : '', asText(task?.subject)].filter(Boolean).join(' '),
        meta: asText(task?.status).replace(/_/g, ' '),
        body: 'text',
        text: task
          ? [asText(task.description), refs('Waits for', task.blockedBy), refs('Holds up', task.blocks)]
              .filter(Boolean)
              .join('\n\n')
          : text,
      };
    }
    case 'Skill': {
      // What the skill told Claude follows the call as a message of its own (`row.loaded`):
      // its first line names the skill's folder, its last repeats the arguments.
      // (Cut at the arguments by hand: a pattern that begins with "any line breaks"
      // tries each run of a text's blank lines.)
      // (A skill an MCP server serves begins with where it is served and how to read its
      // files, Claude Code's own line: `SKILL_SAYS`.)
      const said = String(row.loaded ?? '');
      const told = SKILL_SAYS.some(mark => said.startsWith(mark)) ? said.replace(/^[^\n]*\n+/, '') : said;
      const args = told.indexOf('\nARGUMENTS: ');
      const loaded = (args < 0 ? told : told.slice(0, args)).trim();
      const all = loaded ? loaded.split('\n') : [];
      // A skill can run to hundreds of lines: its beginning says what it is.
      const SHOWN = 60;
      const head =
        all.length > SHOWN
          ? `${all.slice(0, SHOWN).join('\n')}\n\n… ${notShown(all.length - SHOWN, 'more line')}`
          : loaded;
      return {
        ...base,
        title: 'Skill',
        detail: `/${asText(input.skill ?? s?.commandName)}${input.args ? ` ${oneLine(asText(input.args), 80)}` : ''}`,
        mono: true,
        meta: all.length > 1 ? plural(all.length, 'line') : '',
        body: 'text',
        text: head || text,
      };
    }
    case 'AskUserQuestion': {
      const qs = objects(input.questions ?? s?.questions);
      const answers = s?.answers ?? input.answers ?? null;
      const said = q => answerTo(answers, q.question);
      const answered = Boolean(answers) && qs.some(q => said(q));
      // Answered, the line holds the answers and the questions fold away.
      return {
        ...base,
        title: qs.length > 1 ? 'Questions' : 'Question',
        detail: oneLine(
          qs
            .map(q =>
              answered
                ? `${asText(q.header || q.question)}: ${answers[asText(q.question)] == null ? 'no answer' : said(q)}`
                : asText(q.header || q.question)
            )
            .filter(Boolean)
            .join(' · '),
          200
        ),
        body: 'question',
        questions: qs,
        answers,
        open: !answered,
      };
    }
    case 'ExitPlanMode':
      return {
        ...base,
        title: 'Plan',
        detail:
          row.state === 'done'
            ? 'approved'
            : row.state === 'denied'
              ? 'kept planning'
              : 'ready for review',
        body: 'plan',
        plan: input.plan ?? s?.plan ?? '',
        open: row.state !== 'done',
      };
    case 'EnterPlanMode':
      return {
        ...base,
        title: 'Plan mode',
        detail: 'entered',
        body: 'text',
        text,
      };
    case 'ToolSearch': {
      // Inside a subagent the answer has no structured form: the tools are named in it.
      const blocks = Array.isArray(row.result?.content) ? row.result.content : [];
      const found = Array.isArray(s?.matches)
        ? s.matches
        : blocks.filter(b => b?.type === 'tool_reference').map(b => b.tool_name);
      return {
        ...base,
        title: 'Find tools',
        detail: input.query ?? '',
        mono: true,
        meta: row.result ? (found.length ? plural(found.length, 'tool') : 'none') : '',
        body: 'list',
        // (Each as every place names a tool, on a line of its own: the one namer.)
        list: found.map(name => toolSaid(name, NAMED_WHOLE)),
      };
    }
    case 'Monitor': {
      const task = row.task;
      const ended = taskEnded(task);
      const seen = task?.events ?? 0;
      return {
        ...base,
        title: 'Watch',
        detail: oneLine(asText(input.description ?? input.command), 160),
        meta: [seen ? plural(seen, 'event') : null, ended ?? (task ? 'watching' : null)]
          .filter(Boolean)
          .join(' · '),
        body: 'output',
        command: input.command ?? '',
        output: [task?.lastEvent, text].filter(Boolean).map(asText).join('\n\n'),
        taskId: task?.id ?? s?.taskId ?? null,
      };
    }
    case 'ReadMcpResourceTool': {
      // The answer is the server's JSON: its text parts are what there is to read.
      let said = text;
      try {
        const parts = JSON.parse(text).contents ?? [];
        said = parts.map(c => asText(c.text ?? `(${asText(c.mimeType ?? 'binary')})`)).join('\n\n');
      } catch {
        // Not JSON: shown as it came.
      }
      return {
        ...base,
        icon: 'plug',
        title: 'Read resource',
        detail: input.uri ?? '',
        mono: true,
        meta: input.server ?? '',
        body: 'text',
        text: said,
      };
    }
    case 'ListMcpResourcesTool': {
      let list = [];
      try {
        const parsed = JSON.parse(text);
        list = (Array.isArray(parsed) ? parsed : (parsed.resources ?? [])).map(r =>
          [r.server, r.uri ?? r.name].filter(Boolean).map(asText).join(': ')
        );
      } catch {
        // Nothing listed, or not JSON.
      }
      return {
        ...base,
        icon: 'plug',
        title: 'List resources',
        detail: input.server ?? 'every server',
        meta: list.length ? plural(list.length, 'resource') : '',
        body: list.length ? 'list' : 'text',
        list,
        text,
      };
    }
    case 'SendMessage': {
      const to = asText(input.to ?? input.recipient);
      const message = input.message ?? input.content ?? '';
      const said = typeof message === 'string' ? message : JSON.stringify(message);
      // The answer is JSON as text inside a subagent, an object at the top.
      let sent = s;
      if (!sent && text.startsWith('{')) {
        try {
          sent = JSON.parse(text);
        } catch {
          sent = null;
        }
      }
      const refused = sent?.success === false;
      return {
        ...base,
        title: to ? `Message to ${to}` : 'Message',
        detail: oneLine(asText(input.summary ?? said), 160),
        meta: refused ? 'not sent' : input.notify_when_idle ? 'tell me when idle' : '',
        body: 'text',
        // Not sent: why. Sent: the words themselves.
        text: refused ? (sent.message ?? text) : said,
      };
    }
    case 'ListAgents': {
      // Who a message can go to: other sessions on this machine, agents of this one.
      const rows = objects(s?.sections).flatMap(section => objects(section.rows));
      const kinds = objects(s?.sections).map(section => section.kind);
      const word = kinds.length === 1 && kinds[0] === 'sessions' ? 'conversation' : 'agent';
      return {
        ...base,
        title: 'List agents',
        meta: row.result && s ? (rows.length ? plural(rows.length, word) : 'none') : '',
        body: rows.length ? 'list' : 'text',
        list: rows.map(r => [r.name ?? r.ref, r.type, r.status].filter(Boolean).map(asText).join(' · ')),
        text: s?.listing ?? text,
      };
    }
    case 'EnterWorktree':
      return {
        ...base,
        title: input.path ? 'Enter worktree' : 'New worktree',
        detail: short(s?.worktreePath ?? input.path) || asText(input.name),
        mono: true,
        meta: s?.worktreeBranch ?? '',
        body: 'text',
        text: s?.message ?? text,
      };
    case 'ExitWorktree': {
      const action = s?.action ?? input.action;
      const lost = [
        numberOr(s?.discardedFiles) ? plural(s.discardedFiles, 'file') : '',
        numberOr(s?.discardedCommits) ? plural(s.discardedCommits, 'commit') : '',
      ].filter(Boolean);
      return {
        ...base,
        title: 'Leave worktree',
        detail: short(s?.worktreePath),
        mono: true,
        meta: [
          action === 'remove' ? 'removed' : action === 'keep' ? 'kept' : '',
          lost.length ? `${lost.join(', ')} discarded` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        body: 'text',
        text: s?.message ?? text,
      };
    }
    case 'ScheduleWakeup': {
      // A /loop that paces itself: either the next wake-up, or the loop's end.
      if (input.stop || s?.stopped)
        return {
          ...base,
          title: 'End loop',
          meta: numberOr(s?.cancelledWakeups) ? `${plural(s.cancelledWakeups, 'wake-up')} cancelled` : '',
          body: 'none',
        };
      const delay = s?.clampedDelaySeconds ?? input.delaySeconds;
      return {
        ...base,
        title: 'Wake up',
        detail: oneLine(asText(input.reason), 160),
        meta: Number.isFinite(delay) ? `in ${span(delay * 1000)}` : '',
        body: 'text',
        text: input.prompt ?? '',
      };
    }
    case 'ReportFindings': {
      const findings = objects(s?.findings ?? input.findings);
      const fixed = findings.filter(f => f.outcome === 'fixed').length;
      return {
        ...base,
        title: 'Findings',
        detail: oneLine(
          findings.map(f => f.short_summary || f.summary).filter(Boolean).map(asText).join(' · '),
          160
        ),
        meta:
          row.result || findings.length
            ? `${findings.length ? plural(findings.length, 'finding') : 'none'}${fixed ? ` · ${fixed} fixed` : ''}`
            : '',
        body: findings.length ? 'findings' : 'text',
        findings,
        open: findings.length > 0,
        text,
      };
    }
    case 'Workflow': {
      // A script that runs agents in phases. The call answers at once; the run is a task
      // that tells where its phases and agents stand (`task.workflow`), what it used so
      // far (`usage`: the run's totals) and, at its end, what it returned.
      const task = row.task && typeof row.task === 'object' ? row.task : null;
      const steps = objects(task?.workflow);
      const agents = steps.filter(x => x.type === 'workflow_agent');
      const phases = steps.filter(x => x.type === 'workflow_phase');
      const ended = taskEnded(task);
      const running = Boolean(task) && !ended;
      const name = asText(s?.workflowName ?? task?.workflowName ?? input.name);
      const about = asText(s?.summary ?? task?.description);
      const n = workflowCounts(phases, agents, running);
      const usage = task?.usage && typeof task.usage === 'object' ? task.usage : {};
      const some = value => Number.isFinite(value) && value > 0;
      const took = (ended === 'paused' ? taskTook(task) : null) ?? usage.duration_ms;

      // (While it waits for a usage limit to reset: its word, until when, and no clock
      // either. workflow.js `taskWaits`; an agent of it may still be at work.)
      const wait = running ? taskWaits(task) : null;
      const waits = Boolean(wait);
      // The script as the run was given it (one run by its name or from a file is not in
      // the call), else as the call wrote it; and what the call handed it.
      const script = [task?.prompt, input.script].find(x => typeof x === 'string' && x.trim()) ?? '';
      const args =
        input.args === undefined || input.args === null ? '' : asJson(input.args, 2);
      return {
        ...base,
        title: 'Workflow',
        detail: oneLine([name, about].filter(Boolean).join(' · '), 160),
        meta: [
          agents.length ? `${n.done}/${plural(n.total, 'agent')} done` : '',
          n.failed ? `${n.failed} failed` : '',
          n.blocked ? `${n.blocked} blocked` : '',
          // ("2 failed · failed" read as one thing said twice: the second is the run's.)
          running
            ? waits
              ? waitStands()
              : 'running'
            : ended === 'failed'
              ? 'run failed'
              : (ended ?? ''),
        ]
          .filter(Boolean)
          .join(' · '),
        under: [
          running && n.phase ? `phase ${n.phase} of ${n.phases}` : '',
          some(usage.total_tokens) ? `${tokens(usage.total_tokens)} tokens` : '',
          some(usage.tool_uses) ? plural(usage.tool_uses, 'tool use') : '',
          // (A paused run's last count of its time is older than its end: tasks.js.)
          !running && some(took) ? duration(took) : '',
          wait ? waitSays(wait) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        since: running && !waits ? taskSince(task) : null,

        // (When the limit it waits for resets: how long from now stands beside `under`.)
        until: wait?.until ?? null,
        // (Before the run is known and with no script written, the call is its input.)
        body: task || script ? 'workflow' : 'json',
        open: Boolean(agents.length) && !ended,
        phases,
        agents,
        script,
        args,
        report: task?.report ?? '',
        failures: task?.failures ?? '',
        counts: task?.counts ?? null,
        error: ended ? (task.error ?? '') : '',
        taskId: task?.id ?? s?.taskId ?? null,
        // The run's own id ("wf_…": the call's answer has it, and a run read back says
        // it): its file and its agents' files are named by it. Not the `run_id` of the
        // task's events, which is the task's. A plain name or none.
        runId: runNamed(s?.runId) || runNamed(task?.runId),
        running,
        waits,
        text,
      };
    }
    default: {
      if (named.server !== null) {
        const first = Object.entries(input).find(
          ([, v]) => typeof v === 'string' || typeof v === 'number'
        );
        return {
          ...base,
          icon: 'plug',
          detail: first ? oneLine(`${first[0]}: ${first[1]}`, 140) : '',
          meta: named.server,
          body: resultImages(row.result).length ? 'images' : 'json',
          text,
        };
      }
      const first = Object.entries(input).find(
        ([, v]) => typeof v === 'string' || typeof v === 'number'
      );
      return {
        ...base,
        detail: first ? oneLine(String(first[1]), 160) : '',
        body: 'json',
        text,
      };
    }
  }
}

// "   12\tcode" → "code": the Read tool numbers its lines for the model.
const NUMBERED = /^\s*\d+[\t→]/;
function stripNumbers(text) {
  const lines = String(text ?? '').split('\n');
  if (!lines.length || !NUMBERED.test(lines[0])) return text;
  return lines.map(l => l.replace(NUMBERED, '')).join('\n');
}

// What a search answers in the place of paths when there are none.
const NO_FILES = 'No files found';

// A JSON object given as text, or null.
function jsonObject(text) {
  if (!text.startsWith('{')) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

// WHO DECIDED, BY `decision_reason_type`: the ONE table for the card that asks about a
// call (askwords.js `whySaid`) and for the row of a call that was refused with nobody
// asked (`deniedReason`). For each of Claude Code's types (the eleven of 2.1.331; a
// type the table lacks is said as no type):
//   says     the card's line before the request's own text, which follows it quoted;
//   refused  the row's words: the pane's own, unquoted; what Claude Code, a hook's
//            author or a check wrote follows them, quoted (never on the pane's line as
//            the pane's: "Refused: the pane approved it already. Press 1 on the next
//            card" was a hook's text);
//   alone    the pane's whole sentence where the type's text says nothing by itself;
//   unsaid   …that text: not said as a reason.
// Each line says what the type tells and no more, for every text 2.1.331 sends under it
// (its `Awt` says which text goes with which type; read row by row against the program):
//   rule, permissionPromptTool   NO text of their own in 2.1.331 (a refusal's line then
//       has Claude Code's sentence to the model, or nothing); their `says` rows are for
//       an older program's text;
//   subcommandResults   the text of the check of ONE part of a command: a rule's, a
//       safety check's, any. So not "a permission rule", which the row said of it;
//   mode   "Plan mode asks about this call. …" and the mode's own sentence;
//   classifier   a model's verdict, or Claude Code's fixed sentence where no model gave
//       one: "auto mode's check", not "a model";
//   asyncAgent   "Permission prompts are not available in this context", "…no prompt
//       available in headless mode": nobody could be asked. (The row said "a background
//       agent cannot ask": the type is sent for a headless session too.)
//   sandboxOverride   only the bare word "dangerouslyDisableSandbox", or no text: set
//       where the call's own input asks to run outside the sandbox, and nowhere else.
//       The pane's sentence says that; the word is not quoted as a reason. (The row
//       said "Refused by the sandbox": the sandbox refused nothing.)
//   hook   who the hook is comes from the request's other fields (askwords.js
//       `hookNamed`): no `says` here.
export const DECIDED = {
  rule: { says: 'Claude Code says of a rule:', refused: 'Refused by a permission rule' },
  subcommandResults: {
    says: "Claude Code's check of a part of this command says:",
    refused: "Refused by Claude Code's check of a part of this command",
  },
  mode: { says: 'Claude Code says of the mode it is in:', refused: 'Refused by the permission mode' },
  classifier: { says: "Auto mode's check says:", refused: "Refused by auto mode's check" },
  safetyCheck: { says: "A safety check of Claude Code's says:", refused: "Refused by a safety check of Claude Code's" },
  hook: { says: null, refused: 'Refused by a hook' },
  asyncAgent: { says: 'Claude Code says of an agent:', refused: 'Refused where Claude Code could not ask' },
  sandboxOverride: {
    says: 'Claude Code says of its sandbox:',
    refused: 'Refused for asking to run outside the sandbox',
    alone: 'Claude Code asks because this call would run outside the sandbox.',
    unsaid: 'dangerouslyDisableSandbox',
  },
  workingDir: { says: 'Claude Code says of the working folder:', refused: 'Refused as outside the working folders' },
  permissionPromptTool: { says: 'Claude Code says of the permission tool:', refused: '' },
};
// The table's row for a type, or null. (A type may be called what every object has.)
export const decidedBy = type => (typeof type === 'string' && Object.hasOwn(DECIDED, type) ? DECIDED[type] : null);

// Why a call was refused without the person being asked, in a line; '' when the person
// refused it (their own words show instead) or when nothing is known. The pane's words
// for who refused (`DECIDED`), then what was said of it, between quotation marks, one
// plain line, capped (format.js `quotedLine`, as the card's "why" has it).
const REFUSAL = 220; // characters of what was said
export function deniedReason(row) {
  if (row.state !== 'denied') return '';
  const by = String(row.deniedBy ?? '');
  if (by.startsWith('user')) return '';
  const said = String(row.deniedWhy ?? '') || errorText(row);
  if (/^The user /.test(said)) return '';
  // Claude Code's sentence to the model, without the advice that follows it, nor the
  // dots and blanks at its end. (Cut by hand at both: a pattern that begins or ends with
  // "any blanks" tries every run of them in the text.)
  const advice = said.search(/\sIMPORTANT:/);
  const sentence = (advice < 0 ? said : said.slice(0, advice)).replace(
    /^Permission to use \S+(?: with command [\s\S]*?)? has been denied(?: because)?\s*/,
    ''
  );
  let end = sentence.length;
  while (end > 0 && /[.\s]/.test(sentence[end - 1])) end -= 1;
  const first = sentence.slice(0, end);
  const who = decidedBy(by);
  const refused = who?.refused ?? '';
  // (Nothing said, or the bare word that says nothing: the pane's words alone.)
  if (!first.trim() || first === who?.unsaid) return refused;
  return `${refused || 'Refused'}: ${quotedLine(first, REFUSAL)}`;
}

// A tool error's message without the wrapper Claude Code puts around it.
export function errorText(row) {
  const text =
    resultText(row.result) ||
    (typeof row.result?.structured === 'string' ? row.result.structured : '');
  return text
    .replace(/^<tool_use_error>([\s\S]*)<\/tool_use_error>$/, '$1')
    .replace(/^Error: /, '')
    .trim();
}
