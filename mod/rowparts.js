// What each row of the transcript shows, part by part, and what has to be unfolded for a
// part to show. Pure: no host calls.
//
// transcript.js draws from this and find.js searches from it, so that what a find stops
// at is what is there to see. The caps ("show more" after so many lines), the names of the
// things a click opens and the rules for what a row shows at all are written here, once.
//
// A tool call's body is a list of parts (`bodyParts`): each says how it is drawn (`type`,
// with what that kind of drawing needs) and what of it can be read (`texts`). A text that
// can be read: { name, text, md, open, more }. `md`: drawn from markdown. `open`: what has
// to be unfolded for it to show, besides the row itself. `more`: { id, after, page, window },
// lines from `after` on show only once `id` is open, `page` more of them for each time
// "show more" was asked (the pane keeps that count under `id`: see `pagesOpen`), and at
// most `window` of them at once: paging further folds the first ones away (`shownRange`).
import { baseName, duration, joined, modelName, oneLine, plural, stripAnsi, tokens } from './format.js';
import { segments } from './markdown.js';
import { diagram, diagramCost, sourceSize } from './mermaid-layout.js';
import { scene } from './mermaid-scenes.js';
import { errorHelp } from './states.js';
import { taskRuns } from './tasks.js';
import {
  deniedReason,
  describe,
  diffLines,
  errorText,
  resultImages,
  resultText,
} from './tools.js';

export const CAPS = {
  output: 10, // lines of a tool's output before "show more"
  command: 6, // of a long command
  input: 12, // of a call's input, shown as JSON
  diff: 28,
  code: 40, // of a file that was read, and of a fenced block in an answer
  page: 100, // lines each "show more" adds: a long block is never drawn whole at one click
  // Lines of one block drawn at once, past the ones that show folded (a view that takes
  // over 50 ms is not drawn at all): coloured ones a page, by what they cost (45 to 60
  // calls a line: 200 of them with the folded ones were 12,000 to 14,000 calls for one
  // drawing, and a page is what a row pays for when asked, `rowAsked`), and plain ones
  // (1,000 take 7 ms).
  window: 100,
  windowPlain: 1000,
  // What a row draws without being asked, all its blocks together, in calls of the kit
  // (a frame can take about 12,000, and a row being written is drawn again at every
  // piece): a block past it shows no line, only how many there are to show. And what a
  // line costs of that, counted for a line of a dozen words: a plain one, a coloured
  // one, one with its number, one of a diff; and a search result. What shows of a block
  // or a step whatever is left is paid first: a block's frame with the line that pages
  // it, a step's own line.
  row: 6000,
  // And what a row draws besides because the person asked for it (a block paged, a call
  // unfolded by hand), all of that together: a page of the costliest lines (so that one
  // block alone is never held back).
  rowAsked: 6000,
  plainLine: 3,
  codeLine: 45,
  numberedLine: 55,
  diffLine: 60,
  figureLine: 28, // one of a text figure: a few coloured runs
  // A diagram that takes more calls than this to draw (mermaid-layout.js `diagramCost`:
  // some fifty nodes of a flowchart) shows as its source until it is asked for.
  diagram: 3000,
  link: 12,
  frame: 60,
  head: 65,
  // The parts of an answer (words, a fenced block, words…) drawn before "show more", and
  // what each "show more" adds: every part has a line of its own whatever the budget (the
  // words; the line that shows a block), and an answer of 165 blocks was more than a
  // frame takes. `part`: what such a line costs of the row's budget, where parts page.
  parts: 100,
  partsPage: 50,
  part: 14,
  links: 10, // search results before "show more"
  linksPage: 50, // and what each "show more" adds
  steps: 15, // steps of an agent shown before "N earlier steps"
  // What "Background work" draws of an agent's steps, in calls of the kit. The sheet is
  // drawn with every frame of the pane (a row is drawn when it changed), so it is held to
  // this whatever is unfolded in it: `sheet` for what shows by itself, `sheetAsked` for
  // the blocks the person paged. (The steps' heads are 2,200 calls more at the worst:
  // with these sums the sheet's costliest drawing stays under 6,000.)
  sheet: 1800,
  sheetAsked: 1800,
  userLong: 16, // a message of the person with more lines than this is folded
  userHead: 12, // to this many
  notice: 40, // lines of a plugin's note
  card: 24, // lines of what a permission card asks about, before "show more"
  cardLine: 240, // characters of one line on a card: a longer line counts as several
  cardDiff: 18, // and of a diff on one
  // Lines an opened card draws at a time, the others by "before" and "more": the pane
  // describes the card at every frame (a key on it, output arriving behind it), and a
  // page of 100 coloured lines took 6,000 to 8,000 of a frame's 12,000 calls.
  cardPage: 50,
  cardPieces: 750, // coloured pieces a card draws in a frame: a page with more is plain
};

// The names of what a click opens (`v.open` in the pane) and of the rows' elements.
export const ids = {
  tool: (key, row) => `${key}-tool-${row.id}`,
  thinking: (key, row) => `${key}-think-${row.id}`,
  userAll: (key, row) => `${key}-user-all-${row.id}`,
  md: (key, row, index) => `${key}-md-${row.id}-${index}`,
  parts: (key, row) => `${key}-parts-${row.id}`, // the parts of a long answer, paged
  row: (key, row) => `${key}-${row.id}`, // a summary of a compaction, a `!` command, a note
  all: id => `${id}:all`, // the "show more" of the block named `id`
  prompt: id => `${id}:prompt`, // an agent's prompt
  steps: id => `${id}:steps`, // an agent's earlier steps
  script: id => `${id}:script`, // a workflow's script
  // One agent of a workflow, as "Background work" lists it once it was opened from the
  // run's row: by the run's task and the agent's own id.
  flowAgent: (task, agent) => `${task}:agent:${agent}`,
  stepsBack: id => `${id}:steps:back`, // and how far back "Background work" shows them
};

const lines = (name, text, more = null, open = []) => ({
  name,
  text: String(text ?? ''),
  md: false,
  open,
  more,
});
const prose = (name, text, open = []) => ({
  name,
  text: String(text ?? ''),
  md: true,
  open,
  more: null,
});
const fold = (id, after, window = CAPS.window) => ({
  id: ids.all(id),
  after,
  page: CAPS.page,
  window,
});

// How the parts of an answer page, when it has more of them than show at once (each
// part counts as a line of a block does), or null. Two pages are drawn at once: paged on
// as it is written (transcript.js `tailOpen`), an answer keeps a page of parts over the
// newest when the ones before fold away.
export const partsFold = (key, row, count) =>
  count > CAPS.parts
    ? {
        id: ids.all(ids.parts(key, row)),
        after: CAPS.parts,
        page: CAPS.partsPage,
        window: 2 * CAPS.partsPage,
      }
    : null;

// How many pages of a block are open, from what the pane keeps under the block's "show
// more": none while it is folded, one for a plain "open" (a scripted command), else the
// number of times more was asked for.
export const pagesOpen = kept =>
  kept === true ? 1 : typeof kept === 'number' && kept > 0 ? Math.floor(kept) : 0;

// How far down a block's lines show with that many pages open.
export const linesShown = (more, pages) =>
  pages > 0 ? more.after + pages * more.page : more.after;

// How many pages of a block are drawn at once.
const pagesKept = more =>
  Number.isFinite(more.window) ? Math.max(1, Math.floor(more.window / more.page)) : Infinity;

// The lines of a block that show with that many pages open: { start, end }, from line
// `start` up to but not `end`. The first lines fold away once more pages are open than
// are drawn at once.
export function shownRange(more, pages) {
  const kept = pagesKept(more);
  return {
    start: pages > kept ? more.after + (pages - kept) * more.page : 0,
    end: linesShown(more, pages),
  };
}

// How many pages have to be open for the line `line` (from 0) to show.
export const pagesFor = (more, line) =>
  line < more.after
    ? 0
    : more.page === Infinity
      ? 1
      : Math.ceil((line + 1 - more.after) / more.page);

// And how many at most: with more than that, the line has folded away above.
export const pagesUpTo = (more, line) => Math.max(pagesFor(more, line), 1) + pagesKept(more) - 1;

// Whether the lines of a text stand in columns (what `docker ps` prints, a table drawn
// with bars): most of them begin a field at the same two places or more, after a gap of
// two spaces or at a bar. Such lines are kept whole and scroll sideways (wrapped, their
// columns are lost); any other text wraps at the edge. Told by its first 200 lines.
const GAP = /(?<=\S) {2,}(?=\S)|[|│┃]/g;
export function inColumns(text) {
  const places = new Map();
  let lines = 0;
  let from = 0;
  for (let n = 0; n < 200 && from <= text.length; n += 1) {
    const end = text.indexOf('\n', from);
    const line = end < 0 ? text.slice(from) : text.slice(from, end);
    from = end < 0 ? text.length + 1 : end + 1;
    if (!line.trim()) continue;
    lines += 1;
    for (const gap of line.matchAll(GAP)) {
      // Where the field after the gap begins; a bar, where it stands.
      const at = gap.index + (gap[0].length > 1 ? gap[0].length : 0);
      places.set(at, (places.get(at) ?? 0) + 1);
    }
  }
  if (lines < 3) return false;
  let shared = 0;
  for (const count of places.values()) if (count * 5 >= lines * 3) shared += 1;
  return shared >= 2;
}

// -- the parts of a tool call's body -----------------------------------------------------------

// Plain lines in the code font, folded after `cap` lines.
const pre = (name, id, text, { tone = 'muted', cap = CAPS.output } = {}) => ({
  type: 'pre',
  name,
  id,
  text,
  tone,
  cap,
  texts: () => [lines(name, text, fold(id, cap, CAPS.windowPlain))],
});

// Markdown in a box: "quiet" for what a tool answered, "plan" for a plan to approve.
const box = (name, id, text, look = 'quiet') => ({
  type: 'box',
  id,
  text,
  look,
  texts: () => [prose(name, text)],
});

// The steps of an agent that show: the last ones, or all once "earlier steps" is open.
export function shownSteps(every, all) {
  return all || every.length <= CAPS.steps ? every : every.slice(-CAPS.steps);
}

// The steps of an agent that "Background work" shows: the last ones, and a page of the
// ones before for each time they were asked for (`pages`), never more than two pages at
// once: paged further back, the newest fold away. { from, to }: the steps from `from` up
// to but not `to`; `pages`: how many pages back that is, at most as many as there are.
const STEPS_BACK = { after: CAPS.steps, page: CAPS.steps, window: CAPS.steps };
export function stepsBack(count, asked) {
  const pages = Math.min(pagesOpen(asked), pagesFor(STEPS_BACK, count - 1));
  const { start, end } = shownRange(STEPS_BACK, pages);
  return { pages, from: Math.max(0, count - end), to: Math.max(0, count - start) };
}

// Whether an agent's last words, already among its rows, are its report.
function saidLast(kids, report) {
  for (let i = kids.length - 1; i >= 0; i -= 1)
    if (kids[i].kind === 'text')
      return String(kids[i].text ?? '').trim() === String(report).trim();
  return false;
}

// What a to-do line says: what is being done while it is, else what is to do.
export const todoText = todo =>
  todo.status === 'in_progress' && todo.activeForm
    ? todo.activeForm
    : (todo.content ?? '');

// A review's finding as the row shows it. Read while still being typed: every field may be
// missing or half there.
function findingOf(raw) {
  const f = {};
  for (const [key, value] of Object.entries(raw ?? {}))
    f[key] = typeof value === 'object' ? '' : String(value ?? '');
  const state = f.outcome || f.verdict || '';
  return {
    file: f.file ?? '',
    line: f.line ?? '',
    where: `${f.file ?? ''}${f.line ? `:${f.line}` : ''}`,
    short: f.short_summary ?? '',
    summary: f.summary ?? '',
    state,
    label: [f.category, state.toLowerCase().replace(/_/g, ' ')]
      .filter(Boolean)
      .join(' · '),
    risk: f.failure_scenario ? `Goes wrong when: ${f.failure_scenario}` : '',
  };
}

// -- a workflow ----------------------------------------------------------------------------------

// What a run's file and the wire say is checked where it is read: a word, an amount.
const word = value => (typeof value === 'string' && value.trim() ? value : '');
const amount = value => (Number.isFinite(value) && value > 0 ? value : 0);
// An id that names a file on Claude's machine (an agent's, a run's): a plain name or none.
// (The helper checks again, where the file is opened: bridge.py `agent_file`.)
const AGENT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const RUN_ID = /^[\w.-]{1,120}$/;
const named = (value, rule) => (typeof value === 'string' && rule.test(value) ? value : '');
export const runNamed = value => (/^\.+$/.test(value) ? '' : named(value, RUN_ID));

// How one agent of a workflow stands. The wire has four words for it (`state`: start,
// progress, done, error) and says the rest in what rides with them; the terminal tells
// seven states apart (2.1.328 `$t`), and so does this, the one place that does: the
// drawing, find and Copy read its answer. `live`: the run still runs.
//   done     it answered (`cached`: with what an earlier run got)
//   skipped  the person skipped it; blocked: what it needed failed
//   stopped  it ended because the run did (`endedWithRun`, or the sentence Claude Code
//            writes as its error then), or the run is over and never said how it ended
//   failed   any other error
//   queued   it waits for a free place (`queuedAt`, and no `startedAt` yet); else running
// (The terminal calls an agent that ended with its run "failed" while the run still
// runs: here it is "stopped" from the moment it is said.)
const ENDED_WITH_RUN = new Set([
  'Stopped because the workflow was stopped',
  'Stopped because the workflow failed',
  'Stopped because the workflow finished without waiting for it',
]);
export function agentState(a, live) {
  if (a?.state === 'done') return 'done';
  // ("failed": an earlier Claude Code's word for it.)
  if (a?.state === 'error' || a?.state === 'failed') {
    if (a.skipped === true) return 'skipped';
    if (a.blocked === true) return 'blocked';
    if (a.endedWithRun != null || ENDED_WITH_RUN.has(a.error)) return 'stopped';
    return 'failed';
  }
  if (!live) return 'stopped';
  return a?.queuedAt != null && a.startedAt == null ? 'queued' : 'running';
}

// Each state as a person reads it, and the tone of its dot (a colour of the theme).
export const AGENT_STATES = {
  queued: { word: 'queued', tone: 'dim' },
  running: { word: 'running', tone: 'accent' },
  done: { word: 'done', tone: 'ok' },
  failed: { word: 'failed', tone: 'bad' },
  skipped: { word: 'skipped', tone: 'dim' },
  blocked: { word: 'blocked', tone: 'warn' },
  stopped: { word: 'stopped', tone: 'dim' },
};

// Why an agent was started again, as the terminal says it.
const AGAIN = { stalled: 'stalled', throttled: 'throttled', 'user-retry': 'you retried' };

// One agent of a workflow as its lines say it, each a line of its own however long the
// label or the summary:
//   label, and beside it `right`: its state in a word (not for one that is done) and how
//     long it took; `since`: when one that runs began, for a clock in the place of that;
//   facts: its kind, its model (→ the one it fell back to), which try this is and why,
//     whether its answer is an earlier run's, what it used;
//   what: what it does now (its last call), or why it failed (`bad`);
//   result: what it answered, cut short;
//   agent: its own id, where it has one that names its file (it began: one that waits
//     has none yet): what a click on the line opens its steps by.
// `held`: the run is paused: an agent at work stands as "running", and no clock counts.
function agentLine(a, live, held = false) {
  const state = agentState(a, live);
  const model = modelName(word(a.model));
  const fallback = modelName(word(a.fallbackModel));
  const tries = amount(a.attempt);
  const why = AGAIN[a.lastAttemptReason] ?? '';
  const facts = [
    word(a.agentType),
    fallback && fallback !== model ? [model, fallback].filter(Boolean).join(' → ') : model,
    word(a.isolation),
    tries > 1 ? `attempt ${tries}${why ? ` (${why})` : ''}` : '',
    a.cached === true ? 'from an earlier run' : '',
    amount(a.tokens) ? `${tokens(a.tokens)} tokens` : '',
    amount(a.toolCalls) ? plural(a.toolCalls, 'tool use') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const call = word(a.lastToolName);
  const about = oneLine(word(a.lastToolSummary), 100);
  const bad = state === 'failed' || state === 'blocked';
  const took = amount(a.durationMs) ? duration(a.durationMs) : '';
  return {
    index: a.index,
    state,
    tone: AGENT_STATES[state].tone,
    label: oneLine(word(a.label) || word(a.promptPreview) || `agent ${a.index}`, 120),
    right: [state === 'done' ? '' : AGENT_STATES[state].word, took].filter(Boolean).join(' · '),
    since: state === 'running' && !held && amount(a.startedAt) ? a.startedAt : null,
    facts,
    what: bad
      ? oneLine(word(a.error), 200)
      : state === 'running' && call
        ? `now: ${call}${about ? `(${about})` : ''}`
        : '',
    bad,
    result: oneLine(word(a.resultPreview), 80),
    agent: named(a.agentId, AGENT_ID),
  };
}

// One agent of a workflow as "Background work" lists it and opens it (the terminal's
// /workflows shows the same of one agent: what it was told, what it did step by step, how
// it ended). `task`: the run's task as the store keeps it; `run`: the run's own id (the
// call's answer has it: tools.js); `agent`: the agent's id. Null where the run does not
// have such an agent or the ids are no plain names.
//   label, state, running; status: as a task's is said (completed, failed, stopped), for
//     what asks how a task ended; the word it shows is its state's (`AGENT_STATES`)
//   kind: what the entry says it is; usage, startedAt: as a task's
//   preview: what it was told, cut at 400 by Claude Code (its file has it whole)
//   error: why it failed, for its row
export function flowAgent(task, run, agent) {
  const rows = Array.isArray(task?.workflow) ? task.workflow : [];
  const a = rows.find(
    row => row && typeof row === 'object' && row.type === 'workflow_agent' && row.agentId === agent
  );
  if (!a || !named(agent, AGENT_ID) || !runNamed(run) || !task?.id) return null;
  const live = taskRuns(task.status);
  const line = agentLine(a, live);
  const running = line.state === 'running' || line.state === 'queued';
  return {
    id: ids.flowAgent(task.id, agent),
    task: task.id,
    run,
    agent,
    label: line.label,
    state: line.state,
    running,
    status: running
      ? 'running'
      : line.state === 'done'
        ? 'completed'
        : line.bad
          ? 'failed'
          : 'stopped',
    kind: [word(a.phaseTitle), 'workflow agent'].filter(Boolean).join(' · '),
    usage: { tool_uses: amount(a.toolCalls), total_tokens: amount(a.tokens) },
    startedAt: amount(a.startedAt) || null,
    preview: word(a.promptPreview),
    error: line.bad ? word(a.error) : '',
  };
}

// What a workflow's agent was told, from the messages its file begins with (bridge.py
// `agent_told`). Claude Code frames them (seen live, 2.1.330; the wire's row says so:
// `promptFramed`): first the person's own request as the harness relays it, the same for
// every agent of the run, then the task the script worked out for this agent, under a
// line that says so, each line of it two blanks in:
//   [Workflow harness — computed task] … The computed task text follows:
//     Reply with the single word ok and use no tools.
// The task is the agent's prompt, shown as the script wrote it. Where no message has that
// frame (another Claude Code's wording), everything it was told, as it stands; with
// nothing read, what the wire said of it (`preview`, cut at 400).
// A run that a schedule or an outside event started relays no request: its one message
// begins with the harness's line about the trigger, then the same frame.
const TASK_FRAME =
  /^(?:\[Workflow harness — automated trigger\][^\n]*\n)?\[Workflow harness — computed task\][^\n]*\n/;
export function flowPrompt(told, preview = '') {
  const texts = (Array.isArray(told) ? told : []).filter(t => typeof t === 'string' && t.trim());
  if (!texts.length) return word(preview);
  for (const text of texts) {
    const frame = TASK_FRAME.exec(text);
    const lines = frame ? text.slice(frame[0].length).split('\n') : null;
    if (lines?.every(line => line.startsWith('  ') || !line.trim()))
      return lines.map(line => line.slice(2)).join('\n');
  }
  return texts.join('\n\n');
}

// The agents of a run that its row lists, of all of them: a run of hundreds is more lines
// than a frame draws. Past this many, the ones that are not done come first (what runs,
// what waits, what failed), then done ones while there is room; a phase says how many of
// its agents it does not list.
const AGENTS = 60;

// A workflow's phases in order, each with its agents; phases not started yet are listed
// too, so the whole plan shows from the start. Each phase: { title, says, agents, more },
// `says`: how many of its agents are done, how many failed; `more`: the line for the
// agents it does not list. `live`: the run still runs.
function workflowGroups(d) {
  const live = Boolean(d.running);
  const titles = new Map((d.phases ?? []).map(p => [p.index, word(p.title)]));
  const groups = new Map();
  for (const a of d.agents ?? []) {
    const key = Number.isFinite(a.phaseIndex) ? a.phaseIndex : 0;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  for (const p of d.phases ?? [])
    if (!groups.has(p.index)) groups.set(p.index, []);
  const every = [...groups.values()].flat();
  let others = AGENTS;
  let done = Math.max(0, AGENTS - every.filter(a => agentState(a, live) !== 'done').length);
  return [...groups.keys()]
    .sort((a, b) => a - b)
    .map(key => {
      // (The counts and the choice by each agent's state alone; its lines are made only
      // for the ones listed: a run of 2,000 made 2,000 of them a second to show 60.)
      const all = groups.get(key);
      const states = all.map(a => agentState(a, live));
      const ended = states.filter(state => state === 'done').length;
      // (Each by its own word: "2 failed" of one that failed and one that was blocked by it
      // was no count of anything.)
      const failed = states.filter(state => state === 'failed').length;
      const blocked = states.filter(state => state === 'blocked').length;
      const agents = all
        .filter((_, i) => (states[i] === 'done' ? (done -= 1) >= 0 : (others -= 1) >= 0))
        .map(a => agentLine(a, live, Boolean(d.paused)));
      const left = all.length - agents.length;
      return {
        title: titles.get(key) || word(groups.get(key)[0]?.phaseTitle) || 'Agents',
        says: all.length
          ? [`${ended}/${all.length} done`, failed ? `${failed} failed` : '', blocked ? `${blocked} blocked` : '']
              .filter(Boolean)
              .join(' · ')
          : live
            ? 'not started yet'
            : 'no agents',
        agents,
        more: left ? `${plural(left, 'more agent')} not listed` : '',
      };
    });
}

// What a run's row says of all of it, for its line (tools.js): which phase it is in (the
// last one that has an agent, of all the phases said so far), and how many of its
// agents are done and failed. `live`: the run still runs.
export function workflowCounts(phases, agents, live) {
  const states = agents.map(a => agentState(a, live));
  const begun = new Set(agents.map(a => a.phaseIndex).filter(Number.isFinite));
  const order = [...new Set([...phases.map(p => p.index), ...begun])].sort((a, b) => a - b);
  const at = order.filter(key => begun.has(key)).pop();
  return {
    total: agents.length,
    done: states.filter(s => s === 'done').length,
    failed: states.filter(s => s === 'failed').length,
    blocked: states.filter(s => s === 'blocked').length,
    phase: at === undefined ? 0 : order.indexOf(at) + 1,
    phases: order.length,
  };
}

// What the end of a run says, from the report Claude was given of it (store.js keeps its
// parts on the task): how its agents ended, by Claude Code's own count, and why the run
// failed, a line each; what failed in it, as it was written.
function workflowOutcome(d) {
  const c = d.counts ?? {};
  const counted = [
    amount(c.done) ? `${c.done} done` : '',
    // (Claude Code's count of errors: an agent that ended with its run is one too.)
    amount(c.failed) ? `${c.failed} with an error` : '',
    amount(c.skipped) ? `${c.skipped} skipped` : '',
    amount(c.empty) ? `${c.empty} with an empty result` : '',
  ].filter(Boolean);
  return {
    counts: counted.length ? `${plural(amount(c.total), 'agent')}: ${counted.join(' · ')}` : '',
    error: oneLine(word(d.error), 300),
    failures: word(d.failures).trim(),
  };
}

// What a workflow returned, as Claude was told it: JSON as text. A text it returned shows
// as the text it is (a report in words); any other value as its JSON, a field a line; one
// that cannot be read as JSON (cut at its end where it is long) as it stands.
function workflowResult(report) {
  const text = word(report).trim();
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    if (typeof value === 'string') return value.trim() ? { text: value, md: true } : null;
    if (value === null) return null;
    return { text: JSON.stringify(value, null, 2), md: false };
  } catch {
    return { text, md: false };
  }
}

// What unfolding a tool call shows: { parts, stacked }. `d` is what tools.js says of the
// call, `id` its name (`ids.tool`). `stacked`: the body is a column of parts, even of one.
// `depth`: how deep inside agents the call is; `allSteps`: an agent's earlier steps are
// open. Each part: { type, … , texts() }.
export function bodyParts(row, d, id, { depth = 0, allSteps = false } = {}) {
  const err = row.state === 'error' ? errorText(row) : '';
  const failed = () => [pre('error', `${id}-err`, err, { tone: 'bad' })];
  const one = parts => ({ parts, stacked: false });
  const column = parts => ({ parts, stacked: true });
  switch (d.body) {
    case 'output': {
      const parts = [];
      if (d.command && (d.command.includes('\n') || d.command.length > 90))
        parts.push(
          pre('command', `${id}-cmd`, `$ ${d.command}`, {
            tone: 'foreground',
            cap: CAPS.command,
          })
        );
      const out = err || d.output;
      if (out && out.trim())
        parts.push(
          pre(err ? 'error' : 'output', `${id}-out`, out, {
            tone: err ? 'bad' : 'muted',
          })
        );
      else if (row.result && !d.background)
        parts.push({ type: 'note', text: '(no output)' });
      if (d.background && d.taskId)
        parts.push({
          type: 'background',
          id: `${id}-bg-out`,
          taskId: d.taskId,
          running: d.running,
        });
      return column(parts);
    }
    case 'diff':
      if (err) return one(failed());
      return one([
        {
          type: 'diff',
          id,
          texts: () => [
            lines(
              'diff',
              diffLines(row)
                .map(line => line.text)
                .join('\n'),
              fold(id, CAPS.diff)
            ),
          ],
        },
      ]);
    case 'code':
      if (err) return one(failed());
      if (!d.code) return one([]);
      return one([
        {
          type: 'code',
          id,
          code: d.code,
          path: d.path,
          startLine: d.startLine ?? 1,
          endLine: d.endLine ?? null,
          texts: () => [lines('code', d.code, fold(id, CAPS.code))],
        },
      ]);
    case 'workflow': {
      // A run from its start to its end: the phases with their agents; once it ended,
      // how it ended and what it returned; its script, folded. Each a part where there
      // is something of it.
      const groups = workflowGroups(d);
      const parts = [];
      if (groups.length)
        parts.push({
          type: 'workflow',
          id,
          groups,
          // (What a click on an agent's line opens it by: the run's task and its own id.)
          task: d.taskId && d.runId ? d.taskId : '',
          // (What the row draws, line by line: found as it shows.)
          texts: () => [
            lines(
              'workflow',
              groups
                .flatMap(g => [
                  g.title,
                  g.says,
                  ...g.agents.flatMap(a => [
                    a.label,
                    a.right,
                    a.facts,
                    a.what,
                    a.result,
                  ]),
                  g.more,
                ])
                .filter(Boolean)
                .join('\n')
            ),
          ],
        });
      if (err) parts.push(...failed());
      const outcome = workflowOutcome(d);
      const result = d.running ? null : workflowResult(d.report);
      if (!d.running && (outcome.counts || outcome.error || outcome.failures || result)) {
        parts.push({
          type: 'outcome',
          id: `${id}-end`,
          ...outcome,
          texts: () => [
            lines('result', ['Result', outcome.counts, outcome.error].filter(Boolean).join('\n')),
          ],
        });
        if (outcome.failures)
          parts.push(pre('failures', `${id}-failures`, outcome.failures, { tone: 'bad' }));
        if (result)
          parts.push(
            result.md
              ? box('result', `${id}-result`, result.text)
              : pre('result', `${id}-result`, result.text)
          );
      }
      if (d.script || d.args) {
        const code = `${id}-script`;
        parts.push({
          type: 'script',
          id: ids.script(id),
          code: d.script ?? '',
          codeId: code,
          path: 'workflow.js',
          size: d.script ? plural(d.script.split('\n').length, 'line') : '',
          args: d.args ?? '',
          argsId: `${id}-args`,
          texts: () => [
            lines('script', d.script ?? '', fold(code, CAPS.code), [ids.script(id)]),
            lines('args', d.args ?? '', fold(`${id}-args`, CAPS.input, CAPS.windowPlain), [
              ids.script(id),
            ]),
          ],
        });
      }
      return column(parts);
    }
    case 'list':
      if (err) return one(failed());
      if (!d.list?.length) return one([]);
      return one([
        pre(
          'list',
          `${id}-list`,
          d.list
            .map(x => (typeof x === 'string' ? x : JSON.stringify(x)))
            .join('\n')
        ),
      ]);
    case 'links': {
      // Search results, two lines each for a find (what it is called, where it is), and
      // under them what the search itself answered.
      const links = d.links ?? [];
      const said = d.text && d.text.trim() ? d.text : '';
      return one([
        {
          type: 'links',
          id,
          links,
          count: links.length,
          said,
          saidId: `${id}-said`,
          texts: () => [
            lines(
              'links',
              links
                .map(link => `${joined(link.title)}\n${joined(link.url)}`)
                .join('\n'),
              {
                id: ids.all(id),
                after: CAPS.links * 2,
                page: CAPS.linksPage * 2,
                window: Infinity,
              }
            ),
            prose('answer', said),
          ],
        },
      ]);
    }
    case 'findings': {
      const findings = (d.findings ?? []).map(findingOf);
      return one([
        {
          type: 'findings',
          id,
          findings,
          texts: () => [
            lines(
              'findings',
              findings
                .flatMap(f => [
                  f.where,
                  f.short || f.summary,
                  f.label,
                  f.short && f.summary ? f.summary : '',
                  f.risk,
                ])
                .filter(Boolean)
                .map(joined)
                .join('\n')
            ),
          ],
        },
      ]);
    }
    case 'none':
      return one(err ? failed() : []);
    case 'todos': {
      const todos = d.todos ?? [];
      return one([
        {
          type: 'todos',
          id,
          todos,
          texts: () => [
            lines('todos', todos.map(todoText).map(joined).join('\n')),
          ],
        },
      ]);
    }
    case 'question': {
      const answers = d.answers ?? {};
      const questions = (d.questions ?? []).map(q => ({
        question: q.question ?? '',
        answer: answers[q.question]
          ? [answers[q.question]].flat().join(', ')
          : '',
      }));
      return one([
        {
          type: 'question',
          id,
          questions,
          // (A call cut short has no result either, and nobody is asked any more.)
          answered: Boolean(row.result) || row.state === 'interrupted',
          texts: () => [
            lines(
              'question',
              questions
                .map(q => `${joined(q.question)}\n${joined(q.answer)}`)
                .join('\n')
            ),
          ],
        },
      ]);
    }
    case 'plan':
      return one(d.plan ? [box('plan', `${id}-plan`, d.plan, 'plan')] : []);
    case 'agent': {
      // What the agent did is its own rows, each drawn and searched as a row.
      const every = row.children ?? [];
      const parts = [];
      if (d.prompt)
        parts.push({
          type: 'prompt',
          id: ids.prompt(id),
          text: d.prompt,
          texts: () => [prose('prompt', d.prompt, [ids.prompt(id)])],
        });
      if (every.length)
        parts.push({ type: 'steps', id: ids.steps(id), rows: every });
      if (err) parts.push(...failed());
      if (
        d.report &&
        row.state === 'done' &&
        depth === 0 &&
        !saidLast(shownSteps(every, allSteps), d.report)
      )
        parts.push(box('report', `${id}-report`, d.report));
      return column(parts);
    }
    case 'images': {
      const images = resultImages(row.result);
      if (!images.length) return one(err ? failed() : []);
      return one([{ type: 'images', images }]);
    }
    case 'text': {
      // What the description made of the answer, where it made anything, be it nothing: a
      // search that found no link and said no word unfolded to the words Claude Code
      // wrote for the model ("REMINDER: You MUST include the sources…").
      const said = err || (d.text ?? resultText(row.result));
      if (!said || !said.trim()) return one([]);
      return one(err ? failed() : [box('output', `${id}-text`, said)]);
    }
    default: {
      const input = JSON.stringify(row.input ?? {}, null, 2);
      const said = err || resultText(row.result);
      const parts = [];
      if (input !== '{}')
        parts.push(pre('input', `${id}-in`, input, { cap: CAPS.input }));
      if (said && said.trim())
        parts.push(
          pre(err ? 'error' : 'output', `${id}-out`, said, {
            tone: err ? 'bad' : 'muted',
          })
        );
      return column(parts);
    }
  }
}

// What a tool call's row says under its line, whether it is unfolded or not: the person's
// words when they refused it, else who refused it.
export function headNotes(row) {
  const denied = row.state === 'denied';
  return {
    said: denied && row.feedback ? `You said: ${row.feedback}` : '',
    refused: denied && !row.feedback ? deniedReason(row) : '',
  };
}

// -- the other rows ----------------------------------------------------------------------------

// A message of the person: a long one (a pasted log, say) shows its head until opened.
export function userLines(row, whole) {
  const every = String(row.text ?? '').split('\n');
  const long = every.length > CAPS.userLong;
  return {
    every,
    long,
    lines: long && !whole ? every.slice(0, CAPS.userHead) : every,
  };
}

export const textShows = row => Boolean(row.text?.trim());
export const thinkingShows = row =>
  Boolean(row.text || row.streaming || row.redacted);

// An answer cut into what is drawn differently (markdown.js), each part with its name.
export function textParts(row, key) {
  return segments(row.text).map((part, index) => ({
    ...part,
    id: ids.md(key, row, index),
  }));
}

// What the line that ends a turn shows: "failure" (why it failed), "footer" (how long it
// took, what it cost), or nothing: a slash command's turn, the echo of an error the
// conversation already shows as a row, an interrupted turn, one with nothing to say.
export function turnShows(row) {
  if (row.local || row.echo) return null;
  if (row.failed) return 'failure';
  if (row.interrupted) return null;
  return row.ms || row.cost ? 'footer' : null;
}

export function failureTitle(row) {
  switch (row.subtype) {
    case 'error_max_turns':
      return 'Stopped: reached the turn limit';
    case 'error_max_budget_usd':
      return 'Stopped: reached the budget';
    case 'error_during_execution':
      return 'The turn failed';
    case 'error_max_structured_output_retries':
      return 'Stopped: could not produce the required output';
    default:
      return 'The turn failed';
  }
}

// The words under a failed turn's title, when they say more than its kind.
export const failureWords = row =>
  row.error && row.error !== row.subtype ? String(row.error) : '';

// A plugin's note is plain lines, the first of them.
export const noticeLines = row =>
  String(row.text).split('\n').slice(0, CAPS.notice);

// What a `!` command printed.
export const bashOutput = row =>
  [row.stdout, row.stderr]
    .map(x => stripAnsi(x ?? ''))
    .filter(x => x.trim())
    .join('\n');

// What a fenced block of a text figure shows: its lines without the {tone:…} marks.
const figureText = text => text.replace(/\{[a-z]+:([^{}]*)\}/g, '$1');

// The words on a diagram that is drawn as a picture, one a line (mod/mermaid.js draws
// them from the same fields); null for one that shows as its source: it cannot be laid
// out, or is large.
const WORDS = new Set([
  'title',
  'lines',
  'rows',
  'label',
  'word',
  'text',
  'name',
  'xLabel',
  'yLabel',
]);
export function diagramWords(source) {
  // (A large one shows as its source too, until it is asked for, and a long one is not
  // even laid out: mermaid.js.)
  if (sourceSize(source).large) return null;
  const d = diagram(source) ?? scene(source);
  if (!d || diagramCost(d) > CAPS.diagram) return null;
  const words = [];
  const walk = (value, key) => {
    if (typeof value === 'string') {
      if (WORDS.has(key) && value.trim()) words.push(value);
    } else if (Array.isArray(value)) value.forEach(item => walk(item, key));
    else if (value && typeof value === 'object')
      for (const [k, item] of Object.entries(value)) walk(item, k);
  };
  walk(d, '');
  return words;
}

// -- what can be read in a row -----------------------------------------------------------------

// Everything a find can stop at in one row: { texts, nested }. `nested`: the rows inside
// it (an agent's steps), { rows, open, steps, last }: they show once `open` is unfolded,
// and all but the `last` ones only once `steps` is open too. `footer`: what the pane
// writes under a turn that ended well (its words are made where the numbers are
// formatted, mod/transcript.js `turnFooter`); without it no footer is read.
export function rowTexts(
  row,
  { key = '', cwd = null, home = null, depth = 0, footer = null } = {}
) {
  const only = texts => ({ texts, nested: null });
  switch (row.kind) {
    case 'user': {
      const { long } = userLines(row, true);
      return only([
        // A long message pages as what a command printed does (transcript.js `userPaged`).
        lines(
          'text',
          row.text,
          long ? fold(ids.userAll(key, row), CAPS.userHead, CAPS.windowPlain) : null
        ),
        lines(
          'file',
          (row.files ?? []).map(baseName).join('\n')
        ),
      ]);
    }
    case 'text': {
      if (!textShows(row)) return only([]);
      const parts = textParts(row, key);
      // An answer of very many parts shows a page of them: `within` says which page a
      // part is on (the part's place among them, as a line's in a block).
      const paged = partsFold(key, row, parts.length);
      const said = part => {
        if (part.type === 'md') return prose('text', part.raw);
        if (part.type === 'alert') return prose('text', part.text);
        if (part.type === 'figure')
          return lines('text', figureText(part.text), fold(part.id, CAPS.code));
        // A diagram is a picture: the words on it. (Its source, one click away, says
        // the same words.) While it is being written, and when it cannot be laid out,
        // it shows as the fenced block it is.
        const words =
          part.type === 'mermaid' && !(part.open && row.streaming)
            ? diagramWords(part.text)
            : null;
        if (words) return lines('diagram', words.join('\n'));
        return lines('block', part.text, fold(part.id, CAPS.code));
      };
      return only(
        paged ? parts.map((part, at) => ({ ...said(part), within: { more: paged, at } })) : parts.map(said)
      );
    }
    case 'thinking':
      if (!thinkingShows(row)) return only([]);
      return only([prose('thinking', row.text, [ids.thinking(key, row)])]);
    case 'tool': {
      const d = describe(row, cwd, home);
      const id = ids.tool(key, row);
      const { said, refused } = headNotes(row);
      const texts = [
        lines(
          'title',
          [d.title, d.detail, d.under, said, refused].filter(Boolean).join('\n')
        ),
      ];
      let nested = null;
      for (const part of bodyParts(row, d, id, { depth }).parts) {
        for (const text of part.texts?.() ?? [])
          texts.push({ ...text, open: [id, ...text.open] });
        if (part.type === 'steps')
          nested = {
            rows: part.rows,
            open: id,
            steps: part.id,
            last: CAPS.steps,
          };
      }
      return { texts, nested };
    }
    case 'notice':
      return only([
        row.plugin
          ? lines('text', noticeLines(row).join('\n'))
          : prose('text', row.text),
      ]);
    case 'compact':
      return only([
        lines('text', 'Conversation compacted'),
        prose('summary', row.summary, [ids.row(key, row)]),
      ]);
    case 'bash':
      if (row.running) return only([]);
      return only([
        lines('output', bashOutput(row), fold(ids.row(key, row), CAPS.output, CAPS.windowPlain)),
      ]);
    case 'error':
      return only([
        lines('text', row.text),
        lines('help', errorHelp(row.code, row.text) ?? ''),
      ]);
    case 'turn':
      if (turnShows(row) === 'footer')
        return only(footer ? [lines('text', footer(row))] : []);
      if (turnShows(row) !== 'failure') return only([]);
      return only([
        lines('text', `${failureTitle(row)}\n${failureWords(row)}`),
      ]);
    default:
      return only([]);
  }
}
