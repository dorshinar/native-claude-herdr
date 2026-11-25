// What the pane knows about a session, built from the bridge's log lines. Pure: no host
// calls, so it runs under node for the tests. `apply(state, envelope)` takes one log line
// ({ s, t, k, d }) and changes `state` in place; every change bumps `state.rev`, and each row
// carries its own `rev` so the view can keep what it derived from a row (parsed markdown,
// diff lines) until that row changes.
//
// Envelope kinds: "c" a message from Claude Code (stream-json), "u" what the pane sent,
// "b" a note of the bridge itself, "h" a line of the session's transcript file (history).

import { plural, tokens, unhidden } from './format.js';
import { limitNote, retryCause } from './states.js';
import { endDid, taskPaused, taskRuns } from './tasks.js';
import { SKILL_SAYS, asText, cutMarks } from './tools.js';

export function createState() {
  return {
    rev: 0,
    seq: 0,
    items: [], // the transcript, top to bottom
    byId: new Map(),
    tools: new Map(), // tool_use id → its row (top level and inside subagents)
    open: new Set(), // Claude's own calls that had no answer when last looked at (`unanswered`: a turn's end walks these, not every call of the conversation)
    queue: [], // messages sent while Claude works, not started yet
    asks: [], // prompts Claude is blocked on: permission, question, plan
    copied: false, // the conversation was started over as a copy (/fork): said when the copy's Claude Code starts
    askTools: new Map(), // ask id → the tool call it is about
    answered: new Map(), // ask id → when its answer was said here, until the log says when (`closeAsk`)
    // The asks Claude Code still waits on, as the log says: an answer given in the pane
    // takes the card away at once, its echo in the log takes the id out of here.
    waiting: new Set(),
    session: {
      id: null,
      cwd: null,
      home: null, // the home folder on Claude's machine, as its daemon said it
      model: null,
      mode: null,
      title: null,
      version: null,
      outputStyle: null,
      tools: [],
      skills: [],
      agents: [],
      plugins: [],
      mcp: [],
      apiKeySource: null,
      capabilities: [],
      effort: null,
      fastMode: null,
      memoryPaths: null,
      account: null,
    },
    commands: [],
    commandsOld: false, // the list is of a Claude Code before the one that runs (`spawn`)
    models: [],
    agentsInfo: [], // the session's agents with what each is for
    outputStyles: [],
    run: {
      state: 'starting', // starting | idle | running | requires_action | exited | stopped
      status: null, // requesting | compacting | null
      since: 0, // when the current turn started (ms)
      // What the pane presumes of this run until Claude Code speaks of it: 'queue' (a turn
      // ended with a message typed ahead behind it, which has not begun yet), or the uuid
      // of the message the pane began the run for on its own word. Any word of Claude
      // Code's takes it: `started`, `running`, the turn's end.
      presumed: null,
      tokens: 0, // output tokens of the turn so far
      thinkingTokens: 0,
      retry: null, // { attempt, max, delayMs, error }
      hook: null, // the hook running now, by name
      exit: null,
      streaming: false,
      said: null, // Claude Code's own last word of its state (session_state_changed)
      stoppingBy: null, // the request that last asked for a Stop (its refusal takes `stopping` back)
      handedOff: null, // where the conversation went on ("terminal"), until it is started here again
      daemonEnded: false, // the daemon wrote its last line: nothing follows in this log
      cut: false, // the daemon ended without a word while a turn was under way
    },
    usage: {
      cost: 0,
      turnCost: 0,
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      context: 0,
      compacted: false, // compacted since a turn last counted the context: Claude Code's count stands
      window: 0,
      turns: 0,
      apiMs: 0,
    },
    tasks: new Map(), // background and subagent tasks by id
    todos: null, // the latest checklist: [{ content, status, activeForm }]
    suggestion: null,
    rateLimit: null,
    auth: null,
    pluginStatus: new Map(), // plugin → pinned status line
    toasts: [],
    returned: [], // queued messages that were cancelled, in order: the box takes them out
    // The rows the last lines of the log changed, for a reader that keeps something it
    // worked out from every row (transcript.js `foldRuns`) and would otherwise read them
    // all at each line. `rows` is a ring, `n` counts every row ever put in it, `at` is
    // `rev` after the last line applied: `rev` moved on any other way leaves `at` behind,
    // and says that this list does not tell everything.
    touched: { n: 0, rows: new Array(256), at: 0 },
    background: [], // the process's background work (whole set each time it changes)
    requests: new Map(), // request id → subtype of what was asked (answers are read by it)
    closed: new Map(), // id of a question of Claude Code's → how the log closed it: 'allow' | 'deny' | 'error' (an answer), 'withdrawn'
    filled: new Map(), // id of a form among them → the answer the log shows for it, as the daemon wrote it to Claude Code: { action, content } (asks.js `wordsBack`)
    wanted: new Map(), // request id → the mode or model that request asked for
    published: new Set(), // changes Claude published that were said already (their address)
    settled: {}, // { mode, model }: the daemon's id of the newest request whose answer was read
    limitsSaid: {}, // rate limit window → the status last announced for it
    toastsCut: 0, // toasts dropped from the front of `toasts` (a reader counts from here)
    skillCall: null, // the Skill call whose result came last: its words follow
    wokenBy: null, // the prompt a wake-up began with (its uuid): Claude Code says it again
    goal: null, // /goal while one is set: { condition, checks, reason }
    aside: null, // a question on the side (/btw) whose request is being tried again
    history: { loading: false, count: 0, of: null }, // `of`: the conversation that was read back from its file, once it was (`readBack`)
    stderr: [],
    live: new Map(), // parent tool id ("" for the main thread) → { messageId, blocks: Map(index → row) }
    blockCount: new Map(), // message id → blocks finished so far
    cuts: 0,
    unknown: new Map(),
    settings: null, // what the pane draws with: spinnerVerbs, effort
  };
}

// What a new conversation in the same pane keeps. `returned`: a message typed ahead that
// the conversation before gave back as it ended (/clear, /resume, a rewind) is for the
// box, which takes it at its next frame: both may come in one read, with no frame between.
const KEPT = new Set([
  'rev',
  'seq',
  'commands',
  'models',
  'outputStyles',
  'settings',
  'agentsInfo',
  'returned',
]);

export function reset(state) {
  const fresh = createState();
  for (const key of Object.keys(fresh)) {
    if (KEPT.has(key)) continue;
    state[key] = fresh[key];
  }
  state.rev += 1;
}

// What a log that started over has said so far of the conversation it goes on with, for
// whoever holds messages of the log before it (transport.js `ashore`). null: nothing
// yet. A daemon writes its first line, then the conversation from its file, then
// starts Claude Code, and a reader comes between any two. Otherwise `id`: the
// conversation that was read back (null: none was, Claude Code started without), and
// `whole`: whether to its end as the file has it (the daemon reads the last six hundred
// entries: `history_cut`). A message of the same conversation that a whole reading does
// not have, Claude Code never took: a daemon ends the Claude Code the one before left
// running before it reads the file (bridge.py `end_leftover`).
export function readBack(state) {
  const { history, run } = state;
  if (history.loading) return null;
  if (history.of) return { id: history.of, whole: !state.byId.has('history-cut') };
  return run.spawnedAt !== undefined || run.untrusted ? { id: null, whole: false } : null;
}

// Whether the log speaks of a message, by its name: it has a row, it waits behind a
// turn, or the log gave it back and no box took it yet. The one place that says so, for
// whoever holds a message and asks what became of it (transport.js `settle`, `ashore`).
export function spoken(state, uuid) {
  if (!uuid) return false;
  return (
    state.byId.has(`user:${uuid}`) ||
    state.queue.some(q => q.uuid === uuid) ||
    state.returned.some(r => r.uuid === uuid)
  );
}

// Applies a block of log text (whole lines). Returns how many lines it took.
export function applyLines(state, text) {
  let count = 0;
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    if (end > start) {
      let env = null;
      try {
        env = JSON.parse(text.slice(start, end));
      } catch {
        env = null;
      }
      if (env) {
        apply(state, env);
        count += 1;
      }
    }
    start = end + 1;
  }
  return count;
}

// What went wrong where a line of the log could not be read (`faultSays`: "it" is the
// line) or a part of the pane could not be drawn (`drawSays`: a part is no line of a
// shape, and what is off is what it shows), as the line in its place says it: the kind
// of fault, in a person's words, with "my-claude" as the one that could not. Never the JS message ("Cannot read properties of null (reading 'content')" is
// nothing to act on, and it can quote what the line held): that is kept where whoever
// debugs looks (a row's `fault`, the status sheet's "Not understood", the pane's `faults`).
export const OWN_FAULT = 'my-claude ran into a fault of its own';
export function faultSays(e, what = 'it') {
  if (e instanceof RangeError) return `${what} is too large or nested too deep`;
  if (e instanceof TypeError) return `${what} has a shape my-claude does not know`;
  return OWN_FAULT;
}
export const drawSays = e => faultSays(e, 'what it shows');

// What every line of a part, a row or an agent that could not be drawn ends with: where
// the fault itself is to be read (sheets.js `faultFacts`), which is the one thing a
// person can do about such a line.
export const FAULT_LISTED = '/status lists the fault.';

// The pane's note of what could not be drawn (main.js `faults`), by a name ("card",
// "row 12"): the first fault of that name (its trace, 2,000 characters: a frame drawn
// again throws the same) and how often it threw. FAULTS_MOST names at most: one over
// that is not kept, one that is kept goes on counting. The one writer, for a part
// (main.js `part`), a row (transcript.js `rowOrError`) and an agent (`agentBody`):
// the three disagreed on which fault was kept, on the count and on the cap.
// (What was thrown may be anything, a thing with no words for itself too.)
// Answers whether the fault is kept under its name: only then does the line in its
// place say that "/status" lists it (FAULT_LISTED). The forty-first name's line said
// so too, and /status had no word of it.
export const FAULTS_MOST = 40;
export function faultNoted(faults, name, e) {
  if (!faults) return false;
  const had = faults.get(name);
  if (had) {
    had.times += 1;
    return true;
  }
  if (faults.size >= FAULTS_MOST) return false;
  let fault;
  try {
    fault = String(e?.stack ?? e);
  } catch {
    fault = 'a fault with no words';
  }
  faults.set(name, { fault: fault.slice(0, 2000), times: 1 });
  return true;
}

// A name the protocol or the store gives a thing (a line's type, a row's kind, a tool),
// where it is a plain word: such a line says it as it is. Any other is not said at all:
// it may be content, and no line of this kind quotes any.
export const plainWord = value => (typeof value === 'string' && /^[\w.-]{1,40}$/.test(value) ? value : null);

// Which kind of line of the log one is, for the line that says it could not be read:
// whose it is (`whose`) and its type, with the word under that where it has one
// ("system/task_started": `type`). Nothing of what it holds. (Only a line of one of the
// four writers is read at all: `apply`.)
const WHOSE = { c: "Claude Code's", u: "the pane's own", b: "the pane's helper's", h: "the conversation file's" };
function lineKind(env, d) {
  const type = plainWord(d?.type);
  const under = plainWord(d?.subtype ?? d?.event?.type ?? d?.request?.subtype ?? d?.response?.subtype);
  return { whose: WHOSE[env.k], type: type ? `${type}${under ? `/${under}` : ''}` : 'unnamed' };
}

export function apply(state, env) {
  if (!env || typeof env !== 'object') return;
  if (typeof env.s === 'number') state.seq = env.s;
  const d = env.d ?? {};
  const at = env.t ?? 0;
  applying = state.touched;
  try {
    if (env.k === 'c') fromClaude(state, d, at);
    else if (env.k === 'u') fromPane(state, d, at);
    else if (env.k === 'b') fromBridge(state, d, at);
    else if (env.k === 'h') fromHistory(state, d, at);
  } catch (e) {
    // The row says which kind of line it was and the kind of fault (`faultSays`), not
    // the JS message. That is for whoever debugs: on the row (`fault`: no part of a
    // row draws it), and counted with the kinds of line the pane has no reading for,
    // which the status sheet lists ("Not understood").
    const { whose, type } = lineKind(env, d);
    const fault = String(e?.message ?? e).slice(0, 200);
    const counted = `could not read ${whose} ${type} line (${fault})`;
    state.unknown.set(counted, (state.unknown.get(counted) ?? 0) + 1);
    note(
      state,
      at,
      'error',
      `my-claude could not read one of ${whose} lines (${type}): ${faultSays(e)}. The lines after it are read.`,
      'store',
      { fault }
    );
  } finally {
    applying = null;
  }
  state.rev += 1;
  state.touched.at = state.rev;
}

// -- rows ---------------------------------------------------------------------------------------

// Where `touch` notes the rows it changes: the `touched` of the state a line is being
// applied to. A row changed at any other time (an ask answered in the pane) is counted
// in `loose`, for every state: whoever reads `touched` reads every row again after that.
let applying = null;
let loose = 0;
export const looseChanges = () => loose;

function touch(row) {
  row.rev = (row.rev ?? 0) + 1;
  if (applying) {
    applying.rows[applying.n % applying.rows.length] = row;
    applying.n += 1;
  } else loose += 1;
  return row;
}

function container(state, parent) {
  if (!parent) return state.items;
  const tool = state.tools.get(parent);
  if (!tool) return state.items;
  tool.children ??= [];
  touch(tool);
  return tool.children;
}

function add(state, row, parent) {
  row.rev = 1;
  row.parent = parent || null;
  if (state.byId.has(row.id)) return state.byId.get(row.id);
  container(state, parent).push(row);
  state.byId.set(row.id, row);
  return row;
}

function note(state, at, level, text, subtype, extra) {
  if (!text) return null;
  const id = `note:${state.seq}:${state.items.length}`;
  return add(state, {
    id,
    kind: 'notice',
    level,
    text: String(text),
    subtype: subtype ?? null,
    at,
    ...(extra ?? {}),
  });
}

// The line that says background work ended. Claude Code reports it twice (an event, and
// the message Claude is given): the two of one run are the same news (`nth`: the run's
// name, or where none is named the how-manieth of its kind).
function taskNote(state, at, id, nth, text, status) {
  if (!id) return note(state, at, 'info', text, 'task', { status });
  const key = `tasknote:${id}:${nth}`;
  const had = state.byId.get(key);
  if (had) return had;
  return add(state, {
    id: key,
    kind: 'notice',
    level: status === 'failed' ? 'error' : 'info',
    text: String(text),
    subtype: 'task',
    status: status ?? null,
    task: id,
    at,
  });
}

// The log's copy of a long string is cut in its middle (bridge.py `shrink`), with a line
// that says how much went. How many characters such a copy lacks; 0 for a text that is
// whole, whatever it quotes: the line counts only where the daemon's cut leaves one
// (tools.js `cutMarks`, the one rule; a card counts by it too).
const lacking = (text, joined = false) => cutMarks(text, joined).reduce((n, cut) => n + cut.lacks, 0);
// …for the box (composer.js, main.js), which holds what was given back a message a line,
// a draft under them.
export const cutOut = text => lacking(text, true);

// The words of a message are whole in the log (bridge.py `Said`), up to half a million
// characters. Where a row's words still come cut (a longer message; a log an older helper
// wrote, until a newer one reads the conversation back), a line under the row says so,
// once: how much went, and where all of it is. The row's text is what Copy, a quote and
// find take, and the line "characters cut" stands deep in a row that shows folded. (Not
// for an agent's own words under its call: those are cut short on purpose.)
function shownCut(state, row, at) {
  const lacks = row && !row.parent ? lacking(row.text) : 0;
  if (!lacks) return;
  add(state, {
    id: `cut:${row.id}`,
    kind: 'notice',
    level: 'warning',
    text: `This ${
      row.kind === 'user'
        ? 'message is shown cut'
        : 'answer is shown cut'
    }: about ${tokens(lacks)} characters are missing from its middle. ${
      row.kind === 'user'
        ? 'Claude has all of it: the arrow under the message, then "Restore conversation", brings it back whole.'
        : "The conversation's file on Claude's machine has all of it."
    }`,
    subtype: 'cut',
    at,
  });
}

// What a block's text is once the block ended: its own, unless that is the log's cut
// copy of the text the pane already holds whole from the stream (the pieces came one by
// one, none long enough to be cut): an answer over 60,000 characters lost its middle at
// its end. `had` is that whole text when the copy's two halves are its beginning and end.
function wholeText(had, said) {
  if (typeof said !== 'string') return had;
  // (The cut's own line: an answer about the cut quotes one before it.)
  const cut = had.length > said.length ? cutMarks(said)[0] : null;
  if (!cut) return said;
  const whole = had.startsWith(said.slice(0, cut.at)) && had.endsWith(said.slice(cut.to));
  return whole ? had : said;
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(b => b?.type === 'text' && typeof b.text === 'string')
    .map(b => b.text)
    .join('\n');
}

function imagesOf(content) {
  if (!Array.isArray(content)) return [];
  return content
    .filter(b => b?.type === 'image')
    .map(b => ({
      path: b.source?.path ?? null,
      media: b.source?.media_type ?? null,
      bytes: b.source?.bytes ?? null,
      url: b.source?.url ?? null,
    }));
}

// -- calls that wait for their turn --------------------------------------------------------------

// Claude Code runs the calls of one message one after another, unless it can run them
// side by side, and asks about each when its turn comes: a call behind one that still
// asks or runs has not been started. The wire has no word for that (2.1.328: the second
// call's request comes after the first one's result), so it is read from the calls
// before it: one that asks, one allowed on its card that still runs, one that is still
// being checked, one whose command is said to run (its task began, a few seconds in)
// while this one's is not. Reads and searches, which run side by side and have no task,
// hold up no row.
const inTheWay = row =>
  row.state === 'asking' ||
  row.state === 'running' ||
  (row.state === 'pending' &&
    (row.checking || (row.task?.status === 'running' && !row.task.background)));

// A call that waits: its row says so, with no spinner and nothing to move to the background.
export const waiting = row => row.state === 'pending' && Boolean(row.waits);

// Something changed for `row`: which of the calls around it wait is worked out again, and
// each row is told when that changed (its own view draws it again). `at`: when, for the
// call whose turn has come (how long it took is counted from there). Not told by a task
// that began: a command that ran beside the first all along is said to run a moment
// after it, and has run since it was written.
function inLine(state, row, at) {
  const rows = row.parent ? state.tools.get(row.parent)?.children : state.items;
  const here = rows?.lastIndexOf(row) ?? -1;
  if (here < 0) return;
  // The calls of its message, and what Claude said between them (a turn's earlier
  // messages are among them, all answered: fifty rows back is further than a message goes).
  const ours = r => r.kind === 'tool' || r.kind === 'text' || r.kind === 'thinking';
  let from = here;
  while (from > 0 && here - from < 50 && ours(rows[from - 1])) from -= 1;
  let ahead = false;
  for (let i = from; i < rows.length && ours(rows[i]); i += 1) {
    const r = rows[i];
    if (r.kind !== 'tool') continue;
    const waits = ahead && r.state === 'pending' && !r.task && !r.checking;
    if (waits !== Boolean(r.waits)) {
      r.waits = waits;
      if (!waits && r.state === 'pending' && at) r.startedAt = at;
      touch(r);
    }
    ahead ||= inTheWay(r);
  }
}

// -- messages of Claude Code --------------------------------------------------------------------

function fromClaude(state, d, at) {
  switch (d.type) {
    case 'stream_event':
      return stream(state, d, at);
    case 'assistant':
      return assistant(state, d.message, d.parent_tool_use_id, at, d);
    case 'user':
      return user(state, d, at, false);
    case 'system':
      return system(state, d, at);
    case 'result':
      // (As where Claude goes on: `assistant`.)
      state.skillCall = null;
      return result(state, d, at);
    case 'control_request':
      return ask(state, d, at);
    case 'control_cancel_request':
      return closeAsk(state, d.request_id, 'withdrawn', at);
    case 'control_response':
      return controlResponse(state, d.response ?? {});
    case 'command_lifecycle':
      return lifecycle(state, d, at);
    case 'tool_progress': {
      const tool = state.tools.get(d.tool_use_id);
      if (tool) {
        tool.elapsed = d.elapsed_time_seconds ?? tool.elapsed;
        touch(tool);
      }
      return;
    }
    case 'tool_use_summary':
      return void note(state, at, 'info', d.summary, 'tool_summary', {
        tools: d.preceding_tool_use_ids ?? [],
      });
    case 'prompt_suggestion':
      state.suggestion = d.suggestion ?? null;
      return;
    case 'rate_limit_event': {
      const info = d.rate_limit_info ?? d;
      // Compared with what was last said of the same window: two windows taking turns
      // (five hours, the week) are not news each time.
      const window = info.rateLimitType ?? 'any';
      const before = { status: state.limitsSaid[window], rateLimitType: info.rateLimitType };
      const news = limitNote(info, before, at);
      state.limitsSaid[window] = info.status;
      state.rateLimit = info;
      if (news) note(state, at, news.level, news.text, 'limit');
      return;
    }
    case 'auth_status': {
      // The person's own command for refreshing cloud credentials (awsAuthRefresh,
      // gcpAuthRefresh) or fetching a key (apiKeyHelper) runs: `output` is what it printed,
      // `error` its last words on stderr, which is where gcloud prints the page to open.
      // They are its failure only once it has ended.
      const failed = !d.isAuthenticating && d.error && !state.auth?.failed;
      state.auth = {
        authenticating: Boolean(d.isAuthenticating),
        output: Array.isArray(d.output) ? d.output : [],
        error: d.error ?? null,
        failed: Boolean(!d.isAuthenticating && d.error),
      };
      if (failed)
        note(
          state,
          at,
          'error',
          `Signing in failed: ${String(d.error).replace(/\s+/g, ' ').trim()} Run the login command in a terminal, then send the message again.`,
          'auth'
        );
      return;
    }
    case 'keep_alive':
      return;
    // (Its schema is a message like any other, with this shape. Claude Code writes it
    // only in a remote session today: a local one says nothing of /goal's checks.)
    case 'active_goal':
      return goal(state, d.value ?? null, at);
    case 'conversation_reset':
      return startedOver(state, d, at);
    default:
      state.unknown.set(d.type, (state.unknown.get(d.type) ?? 0) + 1);
  }
}

function liveOf(state, parent) {
  const key = parent || '';
  let live = state.live.get(key);
  if (!live) {
    live = { messageId: null, blocks: new Map() };
    state.live.set(key, live);
  }
  return live;
}

function stream(state, d, at) {
  const ev = d.event ?? {};
  const parent = d.parent_tool_use_id || null;
  if (orphan(state, parent)) return;
  const live = liveOf(state, parent);
  if (ev.type === 'message_start') {
    settle(state, parent, at);
    live.messageId = ev.message?.id ?? d.api_message_id ?? `m${state.seq}`;
    live.blocks = new Map();
    if (!parent) {
      begin(state, at);
      state.run.streaming = true;
      state.run.retry = null;
      const u = ev.message?.usage;
      if (u) {
        state.usage.context =
          (u.input_tokens ?? 0) +
          (u.cache_read_input_tokens ?? 0) +
          (u.cache_creation_input_tokens ?? 0);
        state.usage.compacted = false;
      }
    }
    return;
  }
  if (ev.type === 'content_block_start') {
    const block = ev.content_block ?? {};
    const id = `${live.messageId}:${ev.index}`;
    let row =
      state.byId.get(id) ?? (block.id ? state.tools.get(block.id) : null);
    if (!row) row = blockRow(state, id, block, parent, at, true);
    if (row) live.blocks.set(ev.index, row);
    return;
  }
  if (ev.type === 'content_block_delta') {
    const row = live.blocks.get(ev.index);
    const delta = ev.delta ?? {};
    if (!row || row.final) return;
    if (delta.type === 'text_delta' && row.kind === 'text')
      row.text += delta.text ?? '';
    else if (delta.type === 'thinking_delta' && row.kind === 'thinking')
      row.text += delta.thinking ?? '';
    else if (delta.type === 'input_json_delta' && row.kind === 'tool') {
      row.inputText = (row.inputText ?? '') + (delta.partial_json ?? '');
      // Read again once it grew by a twentieth (always while it is short): parsing a
      // 150 KB file at every piece of it cost seconds. The whole of it is read at its end.
      const size = row.inputText.length;
      // Until then nothing of the row changed: what was derived from it is kept.
      if (size >= 4000 && size - (row.parsedAt ?? 0) <= size / 20) return;
      row.parsedAt = size;
      const partial = partialJson(row.inputText);
      if (!partial || typeof partial !== 'object') return;
      row.input = partial;
    } else return;
    touch(row);
    if (parent) touch(state.tools.get(parent) ?? row);
    return;
  }
  if (ev.type === 'content_block_stop') {
    const row = live.blocks.get(ev.index);
    if (row && row.streaming) {
      row.streaming = false;
      if (row.kind === 'thinking' && !row.ms)
        row.ms = Math.max(0, at - (row.at ?? at));
      if (row.kind === 'tool' && row.state === 'streaming')
        row.state = 'pending';
      touch(row);
      if (row.kind === 'tool') inLine(state, row, at);
    }
    return;
  }
  if (ev.type === 'message_delta') {
    if (!parent && ev.usage?.output_tokens) {
      state.run.tokens = state.run.tokensBefore + ev.usage.output_tokens;
      state.usage.context += 0;
    }
    return;
  }
  if (ev.type === 'message_stop') {
    // Claude Code closed a response it stopped reading (its stream failed, stalled or
    // ended early) and says which blocks will get no message: what was drawn of them
    // leaves the transcript, or it would stand above the next try, which says it again.
    // Not after the person's own Stop: there no other try follows, and what was written
    // until then is what they were reading.
    const cut = d.abandoned_blocks;
    if (cut && !state.run.stopping) {
      const gone = new Set();
      for (const [index, row] of live.blocks)
        if (index >= (cut.from_block_index ?? 0) && !row.final) gone.add(row);
      takeOut(state, gone);
    }
    // (What stays of a response cut short is closed where it stands: no message follows.)
    if (cut) settle(state, parent, at);
    if (!parent) {
      state.run.streaming = false;
      state.run.tokensBefore = state.run.tokens;
      state.run.thinkingTokens = 0;
    }
    live.messageId = null;
    live.blocks = new Map();
  }
}

// The rows of a message still being written are closed where they stand: its stream broke
// off without saying so (a Stop, another try, the end of an agent or of the process).
// `parent`: whose message, an agent's call or none for Claude's own.
function settle(state, parent, at) {
  const live = state.live.get(parent || '');
  if (!live) return;
  const empty = new Set();
  for (const row of live.blocks.values()) {
    if (!row.streaming) continue;
    row.streaming = false;
    if (row.kind === 'thinking' && !row.ms) row.ms = Math.max(0, at - (row.at ?? at));
    // A call whose input never came whole was never made.
    if (row.kind === 'tool' && row.state === 'streaming') row.state = 'interrupted';
    // An answer that began and of which no word came (the stream broke off at once; or
    // a pane that opened later was given only where the block began): nothing to show.
    // (A thought is something without its words: they may be withheld.)
    if (row.kind === 'text' && !row.final && !row.text) empty.add(row);
    touch(row);
    if (parent) touch(state.tools.get(parent) ?? row);
  }
  live.blocks = new Map();
  takeOut(state, empty);
}

// The calls an agent had made that have no answer, its own agents' too: the agent was
// stopped or failed, and none will come. (An agent's calls arrive whole and stay as they
// are until their answer: such a step kept its spinner.)
function cutShort(call) {
  for (const row of call?.children ?? []) {
    if (row.kind !== 'tool') continue;
    cutShort(row);
    if (row.result || row.state === 'interrupted') continue;
    row.state = 'interrupted';
    touch(row);
    touch(call);
  }
}

// A turn of Claude's ended: so did every call of Claude's own that has no answer. A turn
// ends once each of its calls was answered or cut with it, so one that still waits for
// an answer gets none: it was cut and nothing was said of it, or its answer is a line
// the pane could not read (one too long to travel: the row under the call says so), and
// its row kept its spinner after the turn. It ends as it reads when the conversation is read back
// (`history_end`); an answer that does come later is taken as any other (`toolResult`).
// Not an agent's calls (one in the background works on after the turn; one Claude waited
// for ended with its call: `cutShort`), not a call that stepped aside (it was answered at
// once), and not one that waits for the person (its card says how that ends).
function unanswered(state) {
  for (const call of state.open) {
    // (Answered since, or taken out of the transcript: not looked at again. One that
    // waits for the person, or was cut, stays: it may wait for an answer again.)
    if (call.result || state.tools.get(call.toolId) !== call) {
      state.open.delete(call);
      continue;
    }
    if (call.state !== 'pending' && call.state !== 'running') continue;
    call.state = 'interrupted';
    cutShort(call);
    touch(call);
  }
}

// A turn begins: the clock for the working line.
function begin(state, at) {
  const run = state.run;
  if (!run.since) {
    run.since = at || 1;
    run.tokens = 0;
    run.tokensBefore = 0;
    run.verb = (state.seq * 7 + 3) % 1000;
    // (A retry said at rest is not this turn's.)
    run.retry = null;
    // A Stop that landed as the turn before ended is not asked of this one.
    run.stopping = false;
    // Nor is the prompt Claude Code suggested after the turn before this one's to offer.
    state.suggestion = null;
  }
  if (run.state !== 'requires_action') run.state = 'running';
}

function end(state) {
  const run = state.run;
  run.presumed = null;
  run.since = 0;
  run.status = null;
  run.streaming = false;
  run.retry = null;
  run.hook = null;
  run.thinkingTokens = 0;
  run.stopping = false;
  run.forMessage = false;
}

function blockRow(state, id, block, parent, at, streaming) {
  if (block.type === 'text') {
    return add(
      state,
      { id, kind: 'text', text: block.text ?? '', streaming, at },
      parent
    );
  }
  if (block.type === 'thinking' || block.type === 'redacted_thinking') {
    return add(
      state,
      {
        id,
        kind: 'thinking',
        text: block.thinking ?? '',
        redacted: block.type === 'redacted_thinking',
        streaming,
        at,
        ms: 0,
      },
      parent
    );
  }
  if (
    block.type === 'tool_use' ||
    block.type === 'server_tool_use' ||
    block.type === 'mcp_tool_use'
  ) {
    const row = add(
      state,
      {
        id: `tool:${block.id}`,
        kind: 'tool',
        toolId: block.id,
        name: block.name ?? 'tool',
        input: block.input ?? {},
        inputText: '',
        state: streaming ? 'streaming' : 'pending',
        streaming,
        result: null,
        at,
        children: null,
        server: block.type !== 'tool_use',
      },
      parent
    );
    state.tools.set(block.id, row);
    if (!row.parent && !row.result) state.open.add(row);
    return row;
  }
  if (block.type === 'tool_result' || block.type?.endsWith('_tool_result')) {
    // A server tool's result arrives as a block of the assistant's own message.
    toolResult(
      state,
      block.tool_use_id,
      block.content,
      Boolean(block.is_error),
      null,
      at
    );
    return null;
  }
  return add(
    state,
    {
      id,
      kind: 'notice',
      level: 'info',
      text: `[${block.type}]`,
      subtype: 'block',
      at,
    },
    parent
  );
}

const COLOR_SAID = /^Session color (?:set to: (\w+)|reset to default)/;

// An agent's step whose call has no row: of a long conversation the last entries are read
// back, and the call that started the agent may be before them. Such a step is no row
// (it stood among the conversation's own, under the last answer, as if Claude wrote it).
const orphan = (state, parent) => Boolean(parent) && !state.tools.has(parent);

// What is said where a turn was cut so that a new message is answered at once: by Claude
// Code itself (a quick follow-up) or by the person's Send now (the row of the cut).
export const STOPPED_FOR_MESSAGE = 'Stopped to answer your new message';

// One finished block of an assistant message (live), or a whole message (history).
function assistant(state, message, parent, at, wrapper) {
  // (A skill's words come right behind its call's answer: once Claude goes on, a call
  // that had none is no longer waited for, live and in a conversation read back. A
  // skill without files says no folder, and its call took the words of the next skill,
  // one the person typed.)
  if (!parent) state.skillCall = null;
  // (And a retry that was answered whole, with no stream, is over.)
  if (!parent && message && !wrapper?.error && !wrapper?.isApiErrorMessage) state.run.retry = null;
  if (!message || orphan(state, parent)) return;
  // After a refusal fallback, or a tool call that could not be read: this message stands
  // in for the ones it names.
  for (const uuid of wrapper?.supersedes ?? []) retract(state, uuid);
  if (wrapper?.error || wrapper?.isApiErrorMessage) {
    const text =
      textOf(message.content) || String(wrapper.error ?? 'API error');
    return void add(
      state,
      {
        id: `err:${message.id ?? state.seq}:${state.seq}`,
        kind: 'error',
        text,
        code: typeof wrapper.error === 'string' ? wrapper.error : null,
        at,
      },
      parent
    );
  }
  // What Claude Code writes in Claude's name where a turn had no answer (after a `!`
  // command, say), so that the API sees one: nothing anybody said.
  if (message.model === '<synthetic>' && textOf(message.content).trim() === 'No response requested.')
    return;
  // What one of Claude Code's own commands printed (/context, /color with a name). Live it
  // comes in Claude's name, marked as the command's; the session's file keeps it as the
  // command's output (system/local_command). A note with the same words both ways: it is
  // nothing Claude said.
  if (message.model === '<synthetic>' && (wrapper?.local_command_run || wrapper?.local_command_source)) {
    // (Without what a skill sent to the background appends for Claude Code's own use:
    // read back from the session's file the note has the words alone.)
    // (Found, not matched from every blank on: 8,000 tabs took a fifth of a second.)
    const whole = textOf(message.content).trim();
    const launch = whole.endsWith('</forked-skill-launch>') ? whole.indexOf('<forked-skill-launch>') : -1;
    const text = launch < 0 ? whole : whole.slice(0, launch).trim();
    // /color answers in words: the pane's header takes the colour from them.
    const said = COLOR_SAID.exec(text);
    if (said) state.session.color = said[1] && said[1] !== 'default' ? said[1] : null;
    // Claude Code's own word of what the command came to, beside the words
    // (`local_command_outcome.kind`: "unavailable_headless", "unknown", "failed",
    // "restart_required"; none for plain output): kept on the note (builtins.js `hint`).
    const outcome = wrapper.local_command_outcome?.kind;
    const kept = typeof outcome === 'string' && /^[a-z][a-z_]{0,39}$/.test(outcome) ? { outcome } : undefined;
    if (text) note(state, at, 'info', text, 'command_output', kept);
    return;
  }
  const mid = message.id ?? `m${state.seq}`;
  // How full the context is, from the whole message too: a pane that opens later is not
  // given the stream it was first counted from.
  const used = message.usage;
  if (!parent && used && message.model !== '<synthetic>') {
    const total =
      (used.input_tokens ?? 0) +
      (used.cache_read_input_tokens ?? 0) +
      (used.cache_creation_input_tokens ?? 0);
    if (total > 0) {
      state.usage.context = total;
      state.usage.compacted = false;
    }
  }
  for (const block of Array.isArray(message.content) ? message.content : []) {
    const index = state.blockCount.get(mid) ?? 0;
    state.blockCount.set(mid, index + 1);
    const id = `${mid}:${index}`;
    let row = state.byId.get(id);
    if (!row && block.id) row = state.tools.get(block.id);
    if (!row) {
      row = blockRow(state, id, block, parent, at, false);
      if (row) row.wire = wrapper?.uuid ?? null;
      if (row) row.final = true;
      if (row?.kind === 'text') shownCut(state, row, at);
      // Claude Code's own answer to a slash command, not the model's words.
      if (row && message.model === '<synthetic>') {
        row.synthetic = true;
        // /color answers in words: the pane's header takes the colour from them.
        const said = COLOR_SAID.exec(block.text ?? '');
        if (said) state.session.color = said[1] && said[1] !== 'default' ? said[1] : null;
      }
      if (row?.kind === 'tool') inLine(state, row, at);
      if (row?.kind === 'thinking' && wrapper?.thinkingDurationMs)
        row.ms = wrapper.thinkingDurationMs;
      continue;
    }
    row.final = true;
    row.streaming = false;
    row.wire = wrapper?.uuid ?? row.wire ?? null;
    if (row.kind === 'text') {
      row.text = wholeText(row.text, block.text);
      shownCut(state, row, at);
    } else if (row.kind === 'thinking') {
      row.text = wholeText(row.text, block.thinking);
      if (!row.ms) row.ms = Math.max(0, at - (row.at ?? at));
    } else if (row.kind === 'tool') {
      row.input = block.input ?? row.input;
      if (row.state === 'streaming') row.state = 'pending';
      inLine(state, row, at);
    }
    touch(row);
  }
  if (!parent && message.model && message.model !== '<synthetic>')
    state.session.modelUsed = message.model;
}

// A to-do as the checklist keeps it: its words are text (tools.js `asText`), whatever
// the call held in their place, and words that are not said are not kept. (The
// checklist over the box hands them to the kit as they are: a record where a word
// stands was handed on.)
function todoOf(todo) {
  for (const key of ['content', 'activeForm'])
    if (todo[key] === undefined || todo[key] === null) delete todo[key];
    else todo[key] = asText(todo[key]);
  return todo;
}

// What Claude is told when a call was refused, by the person or by a rule. The wire also
// says so in fields of its own, of which the session's file keeps who decided (2.1.328,
// `permissionDecision`: see `decidedBy`): read back from an older file, a refusal is
// known by these words alone.
const REFUSED =
  /^(The user doesn't want to proceed|The user doesn't want to take this action|The user wants to keep planning|Permission to use|Permission for this action)|denied by your permission settings/;

function toolResult(state, toolId, content, isError, structured, at, meta) {
  const row = state.tools.get(toolId);
  if (!row) return;
  row.result = {
    content: content ?? '',
    isError: Boolean(isError),
    structured: structured ?? null,
  };
  row.state = isError ? 'error' : 'done';
  // (Claude's own call: an agent's skill has its words inside the agent, and its call
  // took the next words of a skill at the top.)
  if (row.name === 'Skill' && !isError && !row.parent) state.skillCall = toolId;
  if (meta?.non_execution_kind) {
    row.denied = meta.non_execution_kind;
    row.state =
      meta.non_execution_kind === 'interrupted' ||
      meta.non_execution_kind === 'cancelled'
        ? 'interrupted'
        : 'denied';
    if (meta.user_feedback) row.feedback = meta.user_feedback;
  } else if (isError && (meta?.permission_decision?.decision === 'reject' || row.deniedBy)) {
    // Refused before it could run, by a rule (a Read of a denied path, say) or by what
    // `permission_denied` named a moment ago.
    row.state = 'denied';
  } else if (isError && typeof content === 'string') {
    if (REFUSED.test(content)) row.state = 'denied';
    else if (/\[Request interrupted by user/.test(content))
      row.state = 'interrupted';
  }
  // The words the person gave with a "no" come back in the refusal Claude is told: read
  // from there, they are still shown when the pane opens again.
  if (row.state === 'denied' && !row.feedback && typeof content === 'string') {
    const said = /[.,] [Tt]he user said:\n([\s\S]+)$/.exec(content);
    if (said) row.feedback = said[1].trim();
  }
  // Who refused it: "user_reject", or what stood in the way ("rule", "mode", "classifier").
  const decision = meta?.permission_decision;
  if (decision?.decision === 'reject')
    row.deniedBy ??= decision.reason_type ?? decision.source ?? null;
  row.streaming = false;
  row.endedAt = at;
  if (state.history.loading) timeReadBack(state, row, at, decision);
  touch(row);
  inLine(state, row, at);
  if (row.parent) touch(state.tools.get(row.parent) ?? row);
  taskListFrom(state, row);
}

// How a call's permission check ended, as the session's file keeps it with the answer,
// in the shape the wire says it in. (`reasonType`: what decided when nobody was asked.)
const decidedBy = kept =>
  kept ? { permission_decision: { ...kept, reason_type: kept.reasonType } } : null;

// A call read back from the session's file has the moment it was written and the moment
// it was answered. Where the person was asked, the card stood between the two for as long
// as they looked at it, and the file does not say when they answered: such a call is not
// said to have taken that long, only as long as its answer says itself, if it does (a
// search, a fetch, an agent). The calls behind it in its message waited for it, as their
// rows say live: they count from its answer.
function timeReadBack(state, row, at, decision) {
  if (decision?.decision !== 'accept' || decision.reason_type || !/^user_/.test(decision.source ?? ''))
    return;
  const said = row.result.structured;
  const took = said?.durationMs ?? said?.totalDurationMs ?? said?.durationSeconds * 1000;
  row.startedAt = at - (Number.isFinite(took) ? took : 0);
  const rows = row.parent ? state.tools.get(row.parent)?.children : state.items;
  const made = r => r.kind === 'tool' || r.kind === 'text' || r.kind === 'thinking';
  for (let i = (rows?.lastIndexOf(row) ?? -1) + 1; i > 0 && i < rows.length && made(rows[i]); i += 1)
    if (rows[i].kind === 'tool' && !rows[i].result) rows[i].startedAt = at;
}

// What a call's answer means for the pane beyond its row: the checklist. It is taken at
// an answer that is no error, never at the call: a list Claude Code refused (a to-do of
// the wrong shape: the call is answered with an error) stood over the box until the
// next one, and one whose call is still being checked shows the list before it meanwhile.
// TaskCreate / TaskUpdate / TaskList results carry the list as structured output; a
// TodoWrite's list is the call's own (an agent's call is answered in words alone).
function taskListFrom(state, row) {
  const s = row.result?.structured;
  if (row.name === 'TodoWrite') {
    const todos = row.input?.todos ?? s?.newTodos;
    if (row.result.isError || !Array.isArray(todos)) return;
    // (The list's records: a model's call is what it wrote, and an item that is none
    // threw here, the whole message with it. The checklist shows the rest.)
    state.todos = todos
      .filter(t => t && typeof t === 'object')
      .map(t => todoOf({ content: t.content, status: t.status, activeForm: t.activeForm }));
    return;
  }
  if (!s || typeof s !== 'object') return;
  if (row.name === 'TaskCreate' && s.task)
    upsertTodo(state, s.task.id, {
      content: s.task.subject ?? row.input?.subject,
      status: 'pending',
      activeForm: row.input?.activeForm,
    });
  else if (row.name === 'TaskUpdate' && (s.taskId || row.input?.taskId)) {
    const id = s.taskId ?? row.input.taskId;
    // The call names its task by number: its row says which task that is.
    row.subject =
      row.input?.subject ?? (state.todos ?? []).find(t => t.id === id)?.content ?? null;
    if (row.input?.status === 'deleted')
      state.todos = (state.todos ?? []).filter(t => t.id !== id);
    else
      upsertTodo(state, id, {
        status: row.input?.status ?? s.statusChange?.to,
        content: row.input?.subject,
        activeForm: row.input?.activeForm,
      });
  } else if (row.name === 'TaskList' && Array.isArray(s.tasks)) {
    // (Its records, as for `TodoWrite`.)
    state.todos = s.tasks
      .filter(t => t && typeof t === 'object')
      .map(t => todoOf({ id: t.id, content: t.subject, status: t.status }));
  }
}

function upsertTodo(state, id, patch) {
  state.todos ??= [];
  let todo = state.todos.find(t => t.id === id);
  if (!todo) {
    todo = { id, content: '', status: 'pending' };
    state.todos.push(todo);
  }
  for (const [k, v] of Object.entries(todoOf(patch)))
    if (v !== undefined && v !== null) todo[k] = v;
}

const WRAPPED = /^<([a-z][a-z-]*)>([\s\S]*?)<\/\1>/;

// What stands inside a tag of Claude Code's. A word or a line (an id, a status, a summary)
// ends at the tag's first closing. `whole`: the tag holds anything (what a command printed,
// a report, a command's arguments), a closing tag of its own kind too: to the last one.
function tag(text, name, whole = false) {
  const m = new RegExp(`<${name}>([\\s\\S]*${whole ? '' : '?'})</${name}>`).exec(text);
  return m ? m[1] : null;
}

// What Claude Code writes in the person's name inside a tag of its own (what a command
// printed, a `!` command, news of a background task) begins with that tag. A message that
// only mentions one, typed or pasted, is the person's: live and read back alike.
function wrapped(text, name) {
  return text.startsWith(`<${name}>`) ? tag(text, name, true) : null;
}

// What a command printed, as Claude Code writes it inside a tag of its own: `&`, `<` and
// `>` as entities (2.1.328 `nn`: the two parts of a "!" line, the words of a command that
// threw), read back as its own reader does (`R_`: the three, in one pass). The daemon
// writes a "!" line's parts so too (bridge.py `in_tags`). A text that holds one of the
// three bare was not written so, and is as it stands: a "!" line told by a daemon of an
// earlier build, raw (its `<a href="x?a=1&amp;b=2">` is what the command printed).
const ENTITY = /&(?:amp|lt|gt);/g;
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>' };
const BARE = /[<>]|&(?!(?:amp|lt|gt);)/;
function unescaped(text) {
  return BARE.test(text) ? text : text.replace(ENTITY, m => ENTITIES[m]);
}

// What a "!" line printed, as the daemon tells it to Claude and the session's file keeps
// it: `<bash-stdout>…</bash-stdout><bash-stderr>…</bash-stderr>` (bridge.py `shell`), of a
// text that begins so, as [stdout, stderr] the way they are written (see unescaped); null
// for any other shape. A daemon of an earlier build wrote the two raw: there either part
// holds anything, these tags too (`!grep -n bash-stderr mod/*` over this very code). The
// two part once, where the one closes and the other opens, at the last such place (what
// names the tags is what a command read, its stdout), and the second ends at the text's
// last closing tag. Read tag by tag, a piece of such a command's output came back as its
// errors, where the live row had it whole (`bash_done` carries the two apart, as they were).
const SHELL_PARTS = '</bash-stdout><bash-stderr>';
function shellSaid(text) {
  const at = text.lastIndexOf(SHELL_PARTS);
  const end = text.lastIndexOf('</bash-stderr>');
  if (at < 0 || end < at + SHELL_PARTS.length) return null;
  return [
    text.slice('<bash-stdout>'.length, at),
    text.slice(at + SHELL_PARTS.length, end),
  ];
}

// The tags of a task notification (what stands inside <task-notification>), each read
// where Claude Code puts it: one after another from the start, a name to what is in it.
// A report (<result>) and what a watch saw (<event>) hold anything, tags of the
// notification's own kind too (a review of this code quotes "<event>…</event>", a watch
// on a log shows a line with "<status>…</status>" in it): each goes to its last closing
// tag, and nothing in it is read as the notification's. (bridge.py `news_tags`: the same.)
const HOLDS_ANYTHING = new Set(['result', 'event']);
export function newsTags(told) {
  const tags = new Map();
  const opening = /<([a-z][a-z-]*)>/g;
  for (let m = opening.exec(told); m; m = opening.exec(told)) {
    const closing = `</${m[1]}>`;
    const from = opening.lastIndex;
    const to = HOLDS_ANYTHING.has(m[1]) ? told.lastIndexOf(closing) : told.indexOf(closing, from);
    if (to < from) continue; // (never closed: no tag, and what follows it is looked at)
    if (!tags.has(m[1])) tags.set(m[1], told.slice(from, to));
    opening.lastIndex = to + closing.length;
  }
  return tags;
}

// What the <usage> of a workflow's end counts (2.1.328: <agent_count>, <agents_done>,
// <agents_error>, <agents_skipped>, <agents_empty_result>, <subagent_tokens>, <tool_uses>,
// <duration_ms>, a number each): { counts, usage }, the second as a task's `usage` has
// the run's totals; null for any other task's (an agent's has no <agent_count>).
function flowUsage(text) {
  if (typeof text !== 'string' || !text.includes('<agent_count>')) return null;
  const n = {};
  for (const m of text.matchAll(/<([a-z_]+)>(\d+)<\/\1>/g)) n[m[1]] ??= Number(m[2]);
  return {
    counts: {
      total: n.agent_count ?? 0,
      done: n.agents_done ?? 0,
      failed: n.agents_error ?? 0,
      skipped: n.agents_skipped ?? 0,
      empty: n.agents_empty_result ?? 0,
    },
    usage: {
      total_tokens: n.subagent_tokens ?? 0,
      tool_uses: n.tool_uses ?? 0,
      duration_ms: n.duration_ms ?? 0,
    },
  };
}

// Whether a message is one of Claude Code's accounts of a command or of a "!" line and
// nothing else. A command's: its tags, each once, with only blanks between them, the
// arguments (which hold anything) to the text's end (the rule Claude Code reads its own
// by). What a "!" line or a command printed: from its opening tag to a closing one at
// the text's end.
const COMMAND_TAGS = new Set(['command-message', 'command-name', 'command-args', 'skill-format', 'command-contents']);
const PRINTED_ONLY =
  /^<(bash|local-command)-(?:input|stdout|stderr)>[\s\S]*<\/\1-(?:input|stdout|stderr|exit-code)>$/;
function wrapperOnly(text) {
  if (PRINTED_ONLY.test(text)) return true;
  const part = /<([a-z-]+)>[\s\S]*?<\/\1>\s*/y;
  const args = /<command-args>[\s\S]*<\/command-args>\s*$/y;
  const seen = new Set();
  let at = 0;
  while (at < text.length) {
    args.lastIndex = part.lastIndex = at;
    const rest = args.test(text);
    const name = rest ? 'command-args' : part.exec(text)?.[1];
    if (!COMMAND_TAGS.has(name) || seen.has(name)) return false;
    seen.add(name);
    at = rest ? text.length : part.lastIndex;
  }
  return true;
}

// Whether a message that begins with a tag is the person's own words (a pasted log, a
// question about a tag) and not something Claude Code wrote in their name.
// - The session's file, and Claude Code live, may say who wrote it (`origin`, `isMeta`).
// - What this pane sent has a line of its own in the log, with the person's words under
//   the same uuid: when those began with the tag, it is theirs. (A slash command or a `!`
//   command the pane sent comes back as Claude Code's account of it; its line does not
//   begin with a tag.)
// - Read back, or sent by another pane: neither the person's message nor a `!` or slash
//   wrapper is marked (no `isMeta`, no `origin` on either, as 2.1.327 writes them). They
//   differ in shape: Claude Code writes its own wrappers as one string, and what a client
//   sent keeps the list of parts it was sent as. A terminal stores what was typed there
//   as a string too: such a message is still read as Claude Code's.
// - The mark of a person says nothing of a message that is one of those wrappers from
//   end to end: Claude Code copies the mark a command went out with onto its own account
//   of it (2.1.328, a command that makes a prompt: live and in the session's file), and
//   the row read "<command-message>…" where "/name" was typed. Such a message is told
//   as an unmarked one is.
function ownWords(state, d, content, trimmed) {
  if (!trimmed.startsWith('<')) return false;
  if (d.isMeta || d.is_meta || d.isSynthetic || d.is_visible_in_transcript_only) return false;
  if (d.origin && !(d.origin.kind === 'human' && wrapperOnly(trimmed)))
    return d.origin.kind === 'human';
  const sent = d.uuid
    ? (state.byId.get(`user:${d.uuid}`) ?? state.queue.find(q => q.uuid === d.uuid))
    : null;
  if (sent) return String(sent.text ?? '').trimStart().startsWith('<');
  return Array.isArray(content);
}
// The same question for the other first words Claude Code uses when it writes in the
// person's name (a summary after compaction, "[Request interrupted…", what a skill or a
// local command tells Claude, a pasted picture's note): pasted into the box they are the
// person's. Asked before any of them is read as Claude Code's:
// - what this pane sent is theirs when the echo begins with the words it sent;
// - a summary read back from the session's file is theirs when it has the parts a
//   client sent (Claude Code writes its own as one string, and marks it).
const SUMMARY = /^This session is being continued from a previous conversation/;
function ownPaste(state, d, content, trimmed, historical) {
  if (d.isCompactSummary || d.is_compact_summary || d.isMeta || d.is_meta || d.isSynthetic) return false;
  if (d.is_visible_in_transcript_only) return false;
  const sent = d.uuid
    ? (state.byId.get(`user:${d.uuid}`) ?? state.queue.find(q => q.uuid === d.uuid))
    : null;
  const said = String(sent?.text ?? '').trim();
  if (said) return trimmed.startsWith(said.slice(0, 200));
  return Boolean(historical) && SUMMARY.test(trimmed) && Array.isArray(content);
}
// A slash command: its name, after its message in some versions.
const COMMAND = /^<command-(?:name|message)>/;

// A user message: typed text, tool results, or something the loop wrote in the user's name.
function user(state, d, at, historical) {
  const message = d.message ?? {};
  const parent = d.parent_tool_use_id || null;
  const content = message.content;
  const structured = d.tool_use_result ?? d.toolUseResult ?? null;
  let results = 0;
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block?.type !== 'tool_result') continue;
      results += 1;
      // (The session's file says who decided on the answer's own entry.)
      const meta = Array.isArray(d.tool_result_meta)
        ? d.tool_result_meta.find(m => m.id === block.tool_use_id)
        : decidedBy(d.permissionDecision);
      toolResult(
        state,
        block.tool_use_id,
        block.content,
        block.is_error,
        results === 1 ? structured : null,
        at,
        meta
      );
    }
  }
  const text = textOf(content);
  const images = imagesOf(content);
  if (!text && !images.length) return;
  const uuid = d.uuid ?? null;
  if (parent) {
    // The prompt a subagent was started with: its Task row shows it already.
    return;
  }
  // The prompt a wake-up began with: its line ("The loop woke up") shows already.
  if (uuid && uuid === state.wokenBy) {
    state.wokenBy = null;
    return;
  }
  // (Read back, the session's file marks that prompt itself: the same line for it. The
  // skill's text given with it has the mark too: nothing for that.)
  if (d.wakeupSource)
    return d.isMeta ? undefined : void note(state, at, 'info', wokeUp(d.wakeupSource), 'scheduled');
  const trimmed = text.trim();
  if (ownPaste(state, d, content, trimmed, historical))
    return void placeUser(state, { uuid, text, images, at, historical });
  if (d.isCompactSummary || d.is_compact_summary || SUMMARY.test(trimmed)) {
    const boundary = state.items[state.items.length - 1];
    if (boundary?.kind === 'compact' && !boundary.summary) {
      boundary.summary = text;
      touch(boundary);
      return;
    }
    return void add(state, {
      id: `compact-summary:${uuid ?? state.seq}`,
      kind: 'compact',
      summary: text,
      at,
    });
  }
  if (/^\[Request interrupted by user/.test(trimmed)) {
    return void add(state, {
      id: `int:${uuid ?? state.seq}`,
      kind: 'interrupted',
      text: trimmed.replace(/^\[|\]$/g, ''),
      at,
      // Claude Code cut the turn for a message sent now: no Stop of the person's.
      ...(state.run.forMessage ? { forMessage: true } : {}),
    });
  }
  if (ownWords(state, d, content, trimmed))
    return void placeUser(state, { uuid, text, images, at, historical });
  const stdout = wrapped(trimmed, 'local-command-stdout');
  if (stdout !== null) {
    const said = stdout.trim();
    if (/^Compacted\b/.test(said)) return;
    if (said) note(state, at, 'info', said, 'command_output');
    return;
  }
  // What a command said as its error is a note of its own kind (`command_error`), drawn
  // as plain lines and never as markup (rowparts.js `plainNotice`): an error carries a
  // server's or a file's words (an MCP error, a path), where what a command printed is
  // Claude Code's own.
  const stderr = wrapped(trimmed, 'local-command-stderr');
  if (stderr !== null) {
    if (stderr.trim())
      note(state, at, 'error', unescaped(stderr.trim()), 'command_error');
    return;
  }
  const command = COMMAND.test(trimmed) ? tag(text, 'command-name') : null;
  if (command !== null) {
    const args = tag(text, 'command-args', true) ?? '';
    return void placeUser(state, {
      uuid,
      text: `${command.startsWith('/') ? command : `/${command}`}${args ? ` ${args}` : ''}`,
      images: [],
      at,
      // A command Claude Code carried out itself (/compact, /color) is none to go back to.
      // One that sent Claude a prompt (a skill, a project command) began a turn as a
      // message does, with a checkpoint of the files: Claude Code's account of it carries
      // the mark its message went out with (2.1.328, live and in the session's file), and
      // "Go back" offers it as it offers a message (seen with 2.1.328: the files went
      // back, the conversation ended before it, "/name …" stood in the box again).
      slash: d.origin?.kind !== 'human',
    });
  }
  const bashIn = wrapped(trimmed, 'bash-input');
  if (bashIn !== null)
    return void placeUser(state, {
      uuid,
      text: `!${bashIn}`,
      images: [],
      at,
      bash: true,
    });
  const bashOut = wrapped(trimmed, 'bash-stdout');
  if (bashOut !== null) {
    const [stdout, stderr] = shellSaid(trimmed) ?? [
      bashOut,
      tag(text, 'bash-stderr', true) ?? '',
    ];
    return void add(state, {
      id: `bash:${uuid ?? state.seq}`,
      kind: 'bash',
      stdout: unescaped(stdout),
      stderr: unescaped(stderr),
      at,
    });
  }
  // An agent of this session (or another session) wrote to Claude: the turn it starts
  // would otherwise begin with nothing.
  if (d.origin?.kind === 'peer') {
    const who = d.origin.name ?? d.origin.from ?? 'another conversation';
    return void note(state, at, 'info', `Message from ${who}: ${d.origin.body ?? ''}`, 'peer');
  }
  // What a skill tells Claude follows its call: kept with that call's row.
  // (Claude Code's own message, by its mark: live it is synthetic, in the session's file
  // it is meta and names its call (`sourceToolUseID` there, `source_tool_use_id` on the
  // wire where it is sent). By its first words alone, a message of the person's
  // that began so, a skill's text pasted to ask about it, had no row when read back,
  // or stood under a Skill call as what that skill had told Claude.)
  if (
    (d.isMeta || d.is_meta || d.isSynthetic || d.sourceToolUseID || d.source_tool_use_id) &&
    SKILL_SAYS.some(start => trimmed.startsWith(start))
  ) {
    // The call it follows: named in the session's file; live, the Skill call whose result
    // came last (two calls in one message would otherwise swap their words).
    const call =
      state.tools.get(d.sourceToolUseID ?? d.source_tool_use_id) ?? state.tools.get(state.skillCall);
    state.skillCall = null;
    if (call) {
      call.loaded = text;
      touch(call);
    }
    return;
  }
  // (Claude Code also says where such a message comes from, live and in its file.)
  const told =
    d.origin?.kind === 'task-notification'
      ? tag(text, 'task-notification', true)
      : wrapped(trimmed, 'task-notification');
  if (told !== null) {
    // (Its own tags, not what a report or a watch's line quotes: `newsTags`.)
    const news = newsTags(told);
    const said = name => news.get(name) ?? null;
    // The late answer of a call that stepped aside for a message sent now (tools.js
    // `steppedAside`): Claude is told it as news of a task that names the call. It is
    // that call's answer, and no news. (2.1.328 writes it to the session's file and
    // sends nothing of it live: the row gets its answer when the file is read.)
    if (said('task-type') === 'tool_call') {
      const answer = said('result');
      if (answer !== null)
        toolResult(state, said('tool-use-id'), answer.trim(), said('status') === 'failed', null, at);
      return;
    }
    const id = said('task-id');
    // A watch that saw something: the task goes on, Claude is woken with what it saw.
    // The last thing it saw may ride on the news of its end (2.1.328, a command that
    // ends right after its last line: <status>, `Monitor "name" stream ended`, <event>):
    // shown and counted first, then the end.
    const event = said('event');
    const ended = said('status') !== null;
    if (event !== null) {
      const record = id ? (state.tasks.get(id) ?? {}) : {};
      if (id) task(state, id, { id, events: (record.events ?? 0) + 1, lastEvent: event });
      const summary = said('summary') ?? 'Monitor event';
      const about = ended
        ? (/^Monitor "(.*)" stream ended$/s.exec(summary)?.[1] ?? summary)
        : summary.replace(/^Monitor event: /, '');
      taskNote(
        state,
        at,
        id ? `${id}#event` : null,
        (record.events ?? 0) + 1,
        `${about.replace(/^"|"$/g, '')}: ${event.trim().replace(/^\[(.*)\]$/s, '$1')}`,
        'event'
      );
      if (!ended) return;
    }
    // A word of a task that goes on (2.1.330 `j1o`: a command in the background "appears
    // to be waiting for interactive input": a task's id, no <status>): shown, and the
    // task is as it was. Taken for an end it read "finished" over a command that still
    // waited, and the row of its real end was this one's.
    if (id && !ended) {
      const record = state.tasks.get(id) ?? {};
      const words = (record.words ?? 0) + 1;
      task(state, id, { id, words });
      const word = said('summary');
      return void taskNote(
        state,
        at,
        `${id}#word`,
        words,
        word === null ? 'A background task said something and still runs.' : unescaped(word),
        'event'
      );
    }
    if (id) {
      // In a conversation read back from its file this message is all there is of the
      // task: it ends the row of the call that started it.
      const before = state.tasks.get(id) ?? {};
      // A workflow's end says more (2.1.328 `tMo`): what failed in it (<failures>), and
      // in <usage> how its agents ended, by Claude Code's own count. Its words are
      // written with `&`, `<` and `>` as entities, what it returned too.
      const flow = flowUsage(said('usage'));
      // (A run that was stopped is "killed" there; "stopped" in every other word of it.)
      const how = said('status') === 'killed' ? 'stopped' : said('status');
      // Which end this message tells: Claude Code names the RUN (`origin.runId`; the
      // system's lines of that run carry the same `run_id`, and a task that is taken up
      // again keeps its id and gets a new run, whose id sorts behind the older ones).
      // `known`: the system's line said this run's end already (the task ended then, and
      // what it is now is another matter). `again`: the task is on a later run by now:
      // the message of its first end, read after its second start, ended the running
      // agent under the first run's report, and read after its second end put the
      // first's result under the second's status.
      // (Not every end has both: one Claude waited for has the line alone, and one whose
      // news began a turn of its own has no message. So the two are never paired by
      // counting them: three fixes in a row mended such a count. Where no run is named
      // (the daemon's lines of a workflow read back; a log older than 2.1.326) the
      // message tells the task's one end: known where the line said it, never "again".)
      const run = typeof d.origin?.runId === 'string' ? d.origin.runId : null;
      // (A later run than any heard of, where the messages are all there is of the
      // task, a conversation read back from its file: what the earlier end left is
      // that run's. The second run's status stood over the first run's report.)
      if (run !== null && typeof before.run === 'string' && run > before.run)
        for (const key of OF_AN_END) delete before[key];
      const known = run === null ? Boolean(before.endedAt) : Boolean(before.runs?.[run]);
      const again = run !== null && typeof before.run === 'string' && before.run > run;
      const result = flow && said('result') !== null ? unescaped(said('result')) : said('result');
      task(state, id, {
        id,
        toolId: before.toolId ?? said('tool-use-id'),
        status: known || again ? before.status : (how ?? 'completed'),
        report: before.report ?? (again ? null : result),
        told: (before.told ?? 0) + 1,
        run: laterRun(before.run, run),
        // (The row of this end's news is named by the run, as the row the system's line
        // of that run makes: whichever of the two comes first, one end is one row. A
        // message that names no run, of an end the line said, has that line's row:
        // work a Claude Code left behind when it ended is told so at the next start,
        // line and message both unnamed, and the counts of the two differ wherever an
        // earlier end had the line alone: "was stopped" and "didn't finish before the
        // previous session ended", two rows for the one end.)
        noteOf: run ?? (known && before.lineNote !== undefined ? before.lineNote : (before.told ?? 0) + 1),
        // (Of a first end as well, where the task runs again: its counts, failures
        // and usage are not the running task's.)
        ...(flow && !again
          ? {
              counts: flow.counts,
              failures: said('failures') === null ? null : unescaped(said('failures')),
              usage: before.usage ?? flow.usage,
              // (How it ended, in a sentence: the news of its end said the same live.)
              summary: known || again || said('summary') === null ? null : unescaped(said('summary')),
            }
          : {}),
      });
    }
    const record = id ? state.tasks.get(id) : null;
    // (Claude Code writes the sentence of an end with `&`, `<` and `>` as entities, of
    // every kind of task: 'Background command "make &amp;&amp; make test" completed'.)
    const line = said('summary');
    return void taskNote(
      state,
      at,
      id,
      record?.noteOf ?? 0,
      line === null ? 'A background task finished' : unescaped(line),
      said('status')
    );
  }
  if (
    d.isMeta ||
    d.is_meta ||
    d.isSynthetic ||
    d.is_visible_in_transcript_only
  ) {
    // Skill bodies, reminders, caveats: Claude's reading, not the person's words.
    return;
  }
  if (WRAPPED.test(trimmed) && !images.length) {
    const name = WRAPPED.exec(trimmed)[1];
    if (
      name === 'system-reminder' ||
      name === 'local-command-caveat' ||
      name === 'user-prompt-submit-hook'
    )
      return;
  }
  if (
    trimmed.startsWith(
      'Caveat: The messages below were generated by the user while running local commands'
    )
  )
    return;
  // The path Claude Code notes for a pasted picture: its reading, not the person's words.
  if (/^\[Image: source: [^\]]*\]$/.test(trimmed) && !images.length) return;
  placeUser(state, { uuid, text, images, at, historical });
}

// Puts a user message in the transcript, or matches it with the one the pane already shows.
function placeUser(state, m) {
  const queued = m.uuid ? state.queue.findIndex(q => q.uuid === m.uuid) : -1;
  let local = null;
  if (queued >= 0) local = state.queue.splice(queued, 1)[0];
  const id = `user:${m.uuid ?? `${state.seq}`}`;
  const had = state.byId.get(id);
  if (had) {
    had.delivery = 'delivered';
    // The pane sent "/name …": what comes back says it was a command, as its file will.
    if (m.slash) had.slash = true;
    if (m.images?.length && !had.images?.length) had.images = m.images;
    touch(had);
    return had;
  }
  const row = add(state, {
    id,
    kind: 'user',
    uuid: m.uuid ?? null,
    text: local?.text ?? m.text,
    images: local?.images?.length ? local.images : (m.images ?? []),
    files: local?.files ?? [],
    at: m.at,
    delivery: 'delivered',
    slash: Boolean(m.slash),
    bash: Boolean(m.bash),
  });
  shownCut(state, row, m.at);
  // Claude Code's file keeps "/compact" behind the compaction it asked for, with the time
  // it was typed: read back, the command stood under "Conversation compacted", and live
  // above it (the pane has the command's row from the moment it is sent).
  const above = state.items[state.items.length - 2];
  if (m.slash && above?.kind === 'compact' && m.at < above.at)
    state.items.splice(-2, 2, row, above);
  return row;
}

// What is said of a turn nobody typed, by what woke it.
const wokeUp = source =>
  source === 'loop_wakeup' ? 'The loop woke up' : 'A scheduled prompt started this turn';

function lifecycle(state, d, at) {
  const uuid = d.command_uuid;
  const q = state.queue.find(x => x.uuid === uuid);
  const row = state.byId.get(`user:${uuid}`);
  if (d.state === 'queued') {
    if (q) q.state = 'queued';
  } else if (d.state === 'started') {
    state.run.presumed = null;
    if (q) placeUser(state, { uuid, text: q.text, images: q.images, at });
    // One sent at rest has its row already: Claude Code took it, as it took one that
    // waited. Left "Sending…" until its echo (the prompt hooks run in between, and a
    // "/compact" the whole compaction), Claude Code's end or a Stop in that gap gave
    // it back as not sent: into the box again, to be sent a second time.
    else if (row?.kind === 'user' && row.delivery === 'sending') {
      row.delivery = 'delivered';
      touch(row);
    }
    // A turn nobody typed: a scheduled prompt (CronCreate, a missed-tasks notice) or the
    // wakeup of a /loop. Claude Code then says the prompt again under the same uuid, as
    // if the person had typed it (a loop's "/loop …"): the line here stands for it.
    if (d.wakeup_source) state.wokenBy = uuid ?? null;
    if (d.wakeup_source) note(state, at, 'info', wokeUp(d.wakeup_source), 'scheduled');
    begin(state, at);
  } else if (NOT_SENT.includes(d.state)) {
    const stood = undelivered(state, uuid, d.state, false, at);
    // Nothing is under way where it was the last of what the pane presumed this run for
    // (`presumed`): what stood behind a turn that has ended, or the message the pane
    // began a run for on its own word and those typed behind it. That run is none of
    // Claude Code's, and the pane said "working" until a later turn's end. (A turn
    // Claude Code named goes on, a wake-up's that began as the message went among them:
    // its `running` took the presumption.)
    const presumed = state.run.presumed;
    const onItsWay = presumed !== BEHIND && state.byId.get(`user:${presumed}`)?.delivery === 'sending';
    if (stood && presumed && !state.queue.length && !onItsWay) {
      end(state);
      if (state.run.state !== 'requires_action') state.run.state = 'idle';
    }
  } else if (d.state === 'completed' && row) {
    row.delivery = 'delivered';
    // "/effort high" ran: the level from here on. (Nothing else in a headless session's
    // stream names it; the pane's own pick is this same message: main.js `setEffort`.)
    const level = /^\/effort\s+(\S+)\s*$/.exec(row.text ?? '')?.[1];
    if (EFFORTS.has(level)) state.session.effort = level;
  }
}

const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
// `run.presumed` where the run is presumed for what waits behind a turn that ended.
const BEHIND = 'queue';

function system(state, d, at) {
  const s = state.session;
  const run = state.run;
  switch (d.subtype) {
    case 'init':
      s.id = d.session_id ?? s.id;
      s.cwd = d.cwd ?? s.cwd;
      s.model = d.model ?? s.model;
      s.mode = d.permissionMode ?? s.mode;
      s.version = d.claude_code_version ?? s.version;
      s.outputStyle = d.output_style ?? s.outputStyle;
      s.tools = d.tools ?? s.tools;
      s.skills = d.skills ?? s.skills;
      s.agents = d.agents ?? s.agents;
      s.plugins = d.plugins ?? s.plugins;
      s.mcp = d.mcp_servers ?? s.mcp;
      s.apiKeySource = d.apiKeySource ?? s.apiKeySource;
      s.capabilities = d.capabilities ?? s.capabilities;
      s.effort = d.effort ?? s.effort;
      s.fastMode = d.fast_mode_state ?? s.fastMode;
      s.memoryPaths = d.memory_paths ?? s.memoryPaths;
      s.dirs = d.additional_directories ?? s.dirs;
      s.slashNames = d.slash_commands ?? s.slashNames;
      if (run.state === 'starting') run.state = 'idle';
      return;
    case 'status':
      run.status = d.status ?? null;
      if (d.permissionMode) s.mode = d.permissionMode;
      if (d.status === 'requesting' || d.status === 'compacting')
        begin(state, at);
      if (d.compact_result === 'failed')
        note(
          state,
          at,
          'error',
          d.compact_error || 'Compaction failed',
          'compact'
        );
      return;
    case 'session_state_changed': {
      // Claude Code's own word of its state. It says `running` again once a question was
      // answered: with no turn under way that question was an agent's in the background
      // (asked after the turn's end), the agent goes on, and no turn begins: the pane
      // said "Working" for as long as the agent took.
      const was = run.said;
      run.said = d.state ?? was;
      if (d.state === 'running' && was === 'requires_action' && !run.since) {
        if (!state.asks.length) run.state = 'idle';
        return;
      }
      run.state = d.state ?? run.state;
      if (d.state === 'idle') end(state);
      else if (d.state === 'running') {
        begin(state, at);
        run.presumed = null;
      }
      return;
    }
    case 'session_title_changed':
      s.title = d.title ?? s.title;
      return;
    case 'commands_changed':
      state.commands = d.commands ?? state.commands;
      if (d.commands) state.commandsOld = false;
      return;
    case 'thinking_tokens':
      run.thinkingTokens = d.estimated_tokens ?? run.thinkingTokens;
      return;
    case 'thinking':
      return;
    case 'code_change_published': {
      // A pull request (or its like) Claude made, pushed to or merged, by `gh` or a push:
      // said once for each, with its address. That is text from a command's output:
      // shown as an address only when it is a web one.
      const url = /^https?:\/\/\S+$/.test(d.url ?? '') ? d.url : null;
      const what = [d.repo, d.identifier ? `#${d.identifier}` : null].filter(Boolean).join(' ');
      const key = url ?? what;
      if (!key || state.published.has(key)) return;
      state.published.add(key);
      return void note(state, at, 'info', `Published${what ? ` ${what}` : ''}${url ? `: ${url}` : ''}`, 'published');
    }
    case 'elicitation_complete':
      // An MCP server's form in the browser was filled in: its card is gone by then.
      return;
    case 'control_request_progress':
      // A request that takes long, which today is a question on the side (/btw): the API
      // is being asked again. `started` is a question under way, without that trouble.
      state.aside =
        d.status === 'api_retry'
          ? {
              attempt: d.attempt ?? null,
              max: d.max_retries ?? null,
              delayMs: d.retry_delay_ms ?? null,
              error: retryCause(null, d.error_status),
              at,
            }
          : null;
      return;
    case 'compact_boundary':
      // What the last answer counted is the context before this: until the next one
      // counts, how full it is is what Claude Code says when asked (`context`).
      state.usage.compacted = true;
      return void add(state, {
        id: `compact:${d.uuid ?? state.seq}`,
        kind: 'compact',
        trigger:
          d.compact_metadata?.trigger ?? d.compactMetadata?.trigger ?? null,
        preTokens:
          d.compact_metadata?.pre_tokens ??
          d.compactMetadata?.preTokens ??
          null,
        summary: null,
        at,
      });
    case 'local_command_output':
    case 'local_command': {
      const content = String(d.content ?? '').trim();
      // (A command that threw is stored under the other tag, its words with entities
      // (see unescaped); live, Claude Code sends the words of either as they are.)
      const threw = wrapped(content, 'local-command-stderr');
      const text = (
        wrapped(content, 'local-command-stdout') ??
        (threw === null ? content : unescaped(threw))
      ).trim();
      if (text && !COMMAND.test(text))
        note(state, at, 'info', text, threw === null ? 'command_output' : 'command_error');
      return;
    }
    case 'informational':
      return void note(
        state,
        at,
        d.level === 'error'
          ? 'error'
          : d.level === 'warning'
            ? 'warning'
            : 'info',
        d.content,
        'informational'
      );
    case 'notification':
      toast(state, {
        key: d.key ?? `n${state.seq}`,
        text: d.text,
        at,
        timeout: d.timeout_ms ?? 8000,
        priority: d.priority,
      });
      return;
    case 'api_retry':
      // (Of a retry the main thread said, `api_error` just before: it names the cause
      // in a word. Alone it is an AGENT's: 2.1.330 sends one every 30 s while an
      // agent's request waits for a usage limit, and the working line read "Retrying
      // (2/10)… rate limited" through all the agent's steps, until Claude's next
      // message began.)
      if (!run.retry) return;
      run.retry = {
        attempt: d.attempt,
        max: d.max_retries,
        delayMs: d.retry_delay_ms,
        error: retryCause(d.error, d.error_status),
        at,
      };
      return;
    case 'api_error':
      // In a conversation read back from its file this is a retry long over.
      if (state.history.loading) return;
      run.retry = {
        attempt: d.retry_attempt,
        max: d.max_retries,
        delayMs: d.retry_in_ms,
        error: d.error?.formatted ?? d.error?.message ?? 'API error',
        at,
      };
      return;
    case 'hook_started':
      run.hook = { id: d.hook_id, name: d.hook_name, event: d.hook_event, at };
      return;
    case 'hook_progress':
      return;
    case 'hook_response': {
      if (run.hook?.id === d.hook_id) run.hook = null;
      const failed = d.outcome && d.outcome !== 'success';
      const said =
        (d.stderr ?? '').trim() || (failed ? (d.output ?? '').trim() : '');
      if (failed || (d.exit_code && d.exit_code !== 0)) {
        note(
          state,
          at,
          'warning',
          `${d.hook_name} hook ${d.outcome ?? 'failed'}${said ? `: ${said}` : ''}`,
          'hook'
        );
      }
      return;
    }
    case 'stop_hook_summary':
      // prevented_continuation is a hook's `continue: false`: it ended the turn there.
      if (d.preventedContinuation || d.prevented_continuation) {
        const why = d.stop_reason ?? d.stopReason;
        note(state, at, 'warning', `A Stop hook stopped Claude${why ? `: ${why}` : ''}`, 'hook');
      }
      for (const err of d.hookErrors ?? d.hook_errors ?? [])
        note(
          state,
          at,
          'warning',
          `Stop hook: ${typeof err === 'string' ? err : JSON.stringify(err)}`,
          'hook'
        );
      return;
    case 'task_started': {
      // An ended task that starts again (an agent that was continued; one Claude took up
      // again after a Stop): what its first end left is that run's, and `task` clears
      // nothing. The row read "background" over the first run's report, and "failed"
      // over it when the second run failed.
      // (Ended: by the system's line; or this start names another run than the one the
      // task was on, or a run of a task that says it ended and names none: ended by a
      // message alone, in a conversation read back and then taken up live, or by a word
      // of its state alone. A start that names no run is the daemon's, of a workflow
      // read back behind its message: that message's counts are this run's.)
      const ended = state.tasks.get(d.task_id);
      const another =
        typeof d.run_id === 'string' &&
        d.run_id !== ended?.run &&
        (typeof ended?.run === 'string' || SAYS_ENDED.has(ended?.status));
      if (ended && (ended.endedAt || another)) for (const key of OF_AN_END) delete ended[key];
      task(state, d.task_id, {
        id: d.task_id,
        toolId: d.tool_use_id ?? null,
        description: d.description,
        type: d.subagent_type ?? d.task_type ?? null,
        kind: d.task_type ?? null,
        hidden: Boolean(d.skip_transcript),
        background: Boolean(d.is_backgrounded),
        status: 'running',
        startedAt: at,
        parent: d.parent_task_id ?? null,
        prompt: d.prompt ?? null,
        workflowName: d.workflow_name ?? null,
        // (A workflow read back: its run's own id, the daemon's word. bridge.py
        // `replay_workflows`; the `run_id` of a live task's events is another id.)
        runId: typeof d.workflow_run === 'string' ? d.workflow_run : null,
        // Which run of the task this is (Claude Code's `run_id`: a task taken up again
        // keeps its id; its runs' ids sort in the order they began).
        run: laterRun(ended?.run, d.run_id),
      });
      return;
    }
    case 'task_progress':
      task(state, d.task_id, {
        progress: d.description,
        last: d.last_tool_name ?? null,
        usage: d.usage ?? null,
        summary: d.summary ?? null,
        // A workflow says where each of its phases and agents stands, whole. Not every
        // time: while its agents only work on (`state: "progress"`), the list comes
        // every ten seconds, and the totals (`usage`) with every word. The last list
        // stands until the next. The daemon writes a task's first list whole and of each
        // one after it the rows that changed, under a key of their own: those are laid
        // over the list that stands. (The format, written once: bridge.py `on_task_progress`.)
        workflow: Array.isArray(d.workflow_progress)
          ? d.workflow_progress
          : Array.isArray(d.workflow_progress_delta)
            ? laidOver(state.tasks.get(d.task_id)?.workflow, d.workflow_progress_delta)
            : null,
        // While a workflow waits for a usage limit to reset, each word says so, and
        // until when (in a hold for a login that time is the old one: workflow.js);
        // the first without it says the run goes on.
        limitWait: wait(d.usage_limit_wait) ?? (state.tasks.get(d.task_id)?.limitWait ? 0 : null),
      });
      return;
    case 'task_updated': {
      const patch = { ...(d.patch ?? {}) };
      if (patch.is_backgrounded) patch.background = true;
      if (patch.status === 'killed') patch.status = 'stopped';
      // (A pause is an end that no news follows (tasks.js): this word is when it ended.)
      if (taskPaused(patch.status)) patch.endedAt = state.tasks.get(d.task_id)?.endedAt ?? at;
      task(state, d.task_id, patch);
      return;
    }
    case 'task_notification': {
      const before = state.tasks.get(d.task_id) ?? {};
      const agent = before.kind === 'local_agent' || Boolean(d.summary_is_report);
      task(state, d.task_id, {
        id: d.task_id,
        toolId: d.tool_use_id ?? null,
        status: d.status ?? 'completed',
        summary: d.summary ?? null,
        report: d.summary_is_report ? d.summary : null,
        usage: d.usage ?? null,
        endedAt: at,
        output: d.output_file ?? null,
        noted: (before.noted ?? 0) + 1,
        // (Which run ended, and that its end was said: the message to Claude of this
        // end names the run. And the name of the row this line makes, for a message
        // that names none: `noteOf`.)
        run: laterRun(before.run, d.run_id),
        lineNote: typeof d.run_id === 'string' ? d.run_id : (before.noted ?? 0) + 1,
        // (Added to in place: a copy at each end made a task taken up 3,000 times cost
        // seconds at every start.)
        ...(typeof d.run_id === 'string' ? { runs: Object.assign(before.runs ?? {}, { [d.run_id]: true }) } : {}),
        // A workflow's end may carry where its agents stood last (`workflow_progress`).
        workflow: endRows(before.workflow, d.workflow_progress),
        limitWait: before.limitWait ? 0 : null,
        // What a workflow returned, as the daemon read it from the run's file (bridge.py
        // `run_returned`; no word of Claude Code's). It stands whichever came first: the
        // message to Claude says the same in Claude Code's own cut, which may end inside
        // an entity, and comes before this line in a conversation read back and after
        // it live.
        ...(typeof d.workflow_result === 'string' ? { report: d.workflow_result } : {}),
      });
      // An agent that ended (stopped, say) is not writing any more.
      if (d.tool_use_id) settle(state, d.tool_use_id, at);
      if (d.tool_use_id && (d.status ?? 'completed') !== 'completed')
        cutShort(state.tools.get(d.tool_use_id));
      const now = state.tasks.get(d.task_id);
      // Work Claude waited for shows its end on its own row; background work gets a line.
      if (now?.background && !now.hidden) {
        const how = endDid(d.status);
        taskNote(
          state,
          at,
          d.task_id,
          typeof d.run_id === 'string' ? d.run_id : now.noted,
          agent
            ? `Agent "${now.description ?? 'task'}" ${how}`
            : d.summary && d.summary !== now.description
              ? d.summary
              : `Background command "${now.description ?? 'task'}" ${how}`,
          d.status ?? 'completed'
        );
      }
      return;
    }
    case 'background_tasks_changed':
      // (The list's records: one that is no list, or holds what is no task, was read by
      // every frame, which counts what runs for the pane's heading, and threw there.)
      state.background = Array.isArray(d.tasks) ? d.tasks.filter(task => task && typeof task === 'object') : [];
      return;
    case 'permission_denied': {
      const tool = state.tools.get(d.tool_use_id);
      if (tool) {
        tool.denied = d.decision_reason_type ?? 'denied';
        tool.deniedBy = d.decision_reason_type ?? null;
        tool.deniedWhy = d.decision_reason ?? d.message ?? null;
        // The refusal's result may have come first: it was an error until this said why.
        if (tool.state === 'error') tool.state = 'denied';
        touch(tool);
      }
      return;
    }
    case 'permission_check_status': {
      const tool = state.tools.get(d.tool_use_id);
      if (tool) {
        tool.checking = d.status !== 'done';
        touch(tool);
        inLine(state, tool, at);
      }
      return;
    }
    case 'model_fallback':
    case 'model_refusal_fallback':
    case 'model_refusal_no_fallback':
    case 'model_consent_fallback':
      // What the refusing model had begun to say is taken back: the answer comes again
      // from the other model.
      for (const uuid of d.retracted_message_uuids ?? []) retract(state, uuid);
      return void note(
        state,
        at,
        'warning',
        d.content ??
          `Model changed: ${d.original_model ?? '?'} → ${d.fallback_model ?? '?'}`,
        d.subtype
      );
    case 'memory_saved':
      return void note(
        state,
        at,
        'info',
        `${d.verb ?? 'Saved'} ${plural(d.written_paths?.length ?? 1, 'memory', 'memories')}`,
        'memory',
        { paths: d.written_paths ?? [] }
      );
    case 'memory_recall':
      return void note(
        state,
        at,
        'info',
        `Recalled ${plural(d.memories?.length ?? 0, 'memory', 'memories')}`,
        'memory',
        { memories: d.memories ?? [] }
      );
    case 'away_summary':
      return void note(state, at, 'info', d.content, 'away');
    case 'scheduled_task_fire':
      return void note(state, at, 'info', d.content, 'scheduled');
    case 'turn_duration':
      state.lastTurnMs = d.duration_ms ?? d.durationMs ?? null;
      if (state.history.loading && state.lastTurnMs)
        add(state, {
          id: `turn:${d.uuid ?? state.seq}`,
          kind: 'turn',
          ms: state.lastTurnMs,
          at,
        });
      return;
    case 'post_turn_summary':
      return;
    case 'task_summary':
      // A phrase for the work under way, as a desktop app shows it: the pane has its own.
      return;
    case 'feedback_draft_queued':
      // Claude wrote feedback down with its SendFeedback tool: a draft on Claude's
      // machine, which only the person sends, from Claude Code's own form.
      return void note(
        state,
        at,
        'info',
        `Claude drafted feedback for Anthropic${d.title ? `: ${d.title}` : ''}. It is a draft (~/.claude/feedback/drafts on Claude's machine): nothing was sent.`,
        'feedback'
      );
    case 'peer_message_hold':
      // Another session wrote to this one and the message is parked, not yet Claude's.
      if (d.state === 'held')
        note(
          state,
          at,
          'info',
          `A message from ${d.from_name || d.from || 'another conversation'} is waiting: Claude has not seen it yet`,
          'peer'
        );
      return;
    case 'files_persisted':
    case 'file_snapshot':
    case 'ui_invalidate':
    case 'ui_placed':
    case 'ui_focus':
    case 'ui_scroll':
    case 'ui_panes':
    case 'session_metadata':
    case 'dev_intent':
    case 'per_turn_effort_changed':
    case 'vcs_state_changed':
      if (d.subtype === 'vcs_state_changed') state.vcs = (state.vcs ?? 0) + 1;
      return;
    case 'ui_status':
      if (d.text) state.pluginStatus.set(d.plugin ?? 'plugin', d.text);
      else state.pluginStatus.delete(d.plugin ?? 'plugin');
      return;
    case 'ui_toast':
    case 'ui_notify': {
      // A notification with the same sender and key replaces the one before it.
      const from = d.source ?? d.plugin ?? null;
      if (d.key) for (const t of state.toasts) if (t.from === from && t.key === d.key) t.cancelled = true;
      toast(state, {
        key: d.key ?? `p${state.seq}`,
        from,
        text: d.title ? `${d.title}: ${d.text ?? ''}` : d.text,
        plugin: d.plugin,
        at,
        // One for later (ui_notify's delay_ms, or `at` on the clock) waits until then.
        due: d.delay_ms ? at + d.delay_ms : (d.at ?? 0),
        untilBack: Boolean(d.until_back),
        timeout: d.timeout_ms ?? 6000,
      });
      return;
    }
    case 'ui_notify_cancel':
      // Taken back: by key, or all of a plugin's when it is removed from the session.
      for (const t of state.toasts)
        if (t.from === (d.source ?? d.plugin ?? null) && (!d.key || t.key === d.key)) t.cancelled = true;
      return;
    case 'ui_log':
      return void note(state, at, 'info', d.text, 'plugin', {
        plugin: d.plugin ?? null,
      });
    case 'permission_retry':
      return void note(state, at, 'info', d.content, 'permission');
    case 'plugin_install':
      if (d.status === 'failed')
        note(
          state,
          at,
          'warning',
          `Plugin ${d.name ?? ''} failed to install${d.error ? `: ${d.error}` : ''}`,
          'plugin'
        );
      return;
    case 'agents_killed':
      return void note(
        state,
        at,
        'info',
        'Background agents were stopped',
        'agents'
      );
    case 'turn_preempted':
      return void note(
        state,
        at,
        'info',
        STOPPED_FOR_MESSAGE,
        'preempted'
      );
    case 'instruction_size_warning':
      return void note(
        state,
        at,
        'warning',
        `Instruction files are large (${d.total_chars} characters in ${plural(d.file_count, 'file')})`,
        'instructions'
      );
    case 'session_writes_lost':
      return void note(
        state,
        at,
        'error',
        'Claude Code could not save this conversation (disk full?)',
        'disk'
      );
    case 'history_cut':
      state.cuts = d.count ?? 0;
      return void add(state, {
        id: 'history-cut',
        kind: 'cut',
        count: d.count ?? 0,
        at,
      });
    default:
      state.unknown.set(
        `system/${d.subtype}`,
        (state.unknown.get(`system/${d.subtype}`) ?? 0) + 1
      );
  }
}

// Takes the rows of one message out of the transcript (top level only: a subagent's
// refusal stays with its own rows).
// What Claude Code says of a message it will not take, and what the message's row then
// says of how it went (`delivery`): taken back by a Stop, dropped, or not accepted.
// (The first two are nobody's verdict on the message: a Stop took it back, or Claude Code
// ended before it began. Their row goes when their words are taken or sent again.)
const WITHDRAWN = ['cancelled', 'discarded'];
const NOT_SENT = [...WITHDRAWN, 'refused'];
// Whether a message's row is of one that never reached Claude Code: it says "Not sent"
// (transcript.js `userBubble`), and nobody can go back to before it (sheets.js
// `rewindTargets`): the conversation's file does not hold it.
export const notSent = row => NOT_SENT.includes(row.delivery);

// A box took the words of a message that the person's own Stop took back: its "Not
// sent" row goes. The box has them, and the row said them a second time and stayed
// above the message when it was sent again. It stays where nobody took them: a log
// read as the past (the mod loaded again between a Stop and the reading of its line),
// another pane of the slot. And one that Claude Code refused stays: that is something
// Claude Code did, and the row is where it shows. So does one that Claude Code may have
// carried out after all (`maybeRan`): its row is what there is to see of that.
export function takenBack(state, uuid) {
  const row = uuid ? state.byId.get(`user:${uuid}`) : null;
  if (row?.kind !== 'user' || !WITHDRAWN.includes(row.delivery) || row.maybeRan) return;
  const gone = new Set([row]);
  withCut(state, row, gone);
  takeOut(state, gone);
  // (No line of the log did this: whoever keeps places by the rows' count is told.)
  state.rev += 1;
}

// The words of a message that did not go are sent again as they stood: the row that
// says "Not sent" goes, for every reader of the log alike. (`takenBack` is one pane's
// doing: a pane that read the log later, after the mod was loaded again or beside the
// first, showed each such message twice.) Only since the last message that did go: the
// same words further up are another time's. Not one that may have run after all.
function sentAgain(state, entry) {
  const paths = images => JSON.stringify((images ?? []).map(img => img.path));
  const files = JSON.stringify(entry.files);
  const gone = new Set();
  for (let i = state.items.length - 1; i >= 0; i -= 1) {
    const row = state.items[i];
    if (row.kind !== 'user') continue;
    if (!WITHDRAWN.includes(row.delivery)) {
      if (row.delivery === 'refused') continue;
      break;
    }
    if (
      !row.maybeRan &&
      row.text === entry.text &&
      paths(row.images) === paths(entry.images) &&
      JSON.stringify(row.files ?? []) === files
    )
      gone.add(row);
  }
  for (const row of gone) withCut(state, row, gone);
  takeOut(state, gone);
}

// (A row's "shown cut" line goes with it: `shownCut`.)
function withCut(state, row, gone) {
  const cut = state.byId.get(`cut:${row.id}`);
  if (cut) gone.add(cut);
}

// A message Claude Code will not take is over, wherever it stood: waiting behind a turn
// (the queue) or being sent (its row says so). The one place for both, and for both who
// say it: Claude Code's own word of the message (`lifecycle`) and its end (`gone`). The
// message goes back to the box it was typed in (`giveBack`), once; a row it has says how
// it went from here on (`reason`: one of NOT_SENT).
// `maybeRan`: nobody saw whether Claude Code took it after all (see `gone`).
// `at`: one that waited leaves a row too, of that time: the box that takes it may be
// gone before anyone sees it there, and a pane that reads this log later is given
// nothing for its box. (The row goes where a box did take the words: `takenBack`.)
// Answers where it stood: 'waiting', 'sending', or null for a message that is not here
// to give back (Claude Code took it, or it was given back before).
function undelivered(state, uuid, reason, maybeRan, at) {
  const q = state.queue.find(x => x.uuid === uuid);
  if (q) {
    state.queue = state.queue.filter(x => x !== q);
    const said = giveBack(state, q, reason, maybeRan);
    add(state, { id: `user:${q.uuid}`, kind: 'user', ...said, at, delivery: reason });
    return 'waiting';
  }
  const row = state.byId.get(`user:${uuid}`);
  if (row?.kind !== 'user' || row.delivery === 'delivered') return null;
  const sending = row.delivery === 'sending';
  if (sending) giveBack(state, row, reason, maybeRan);
  if (sending) row.maybeRan = maybeRan;
  row.delivery = reason;
  touch(row);
  return sending ? 'sending' : null;
}

// A message that will not be delivered goes back to the box it was typed in. Answers
// what it is, as the box is given it and as its row says it: written once, here.
// `maybeRan`: nobody saw whether Claude Code took it after all (see `gone`).
function giveBack(state, q, reason, maybeRan) {
  const said = {
    uuid: q.uuid ?? null, // whose it is: the pane that sent it takes it (see the session)
    text: q.text,
    images: q.images ?? [],
    files: q.files ?? [],
    maybeRan,
  };
  state.returned.push({ ...said, reason });
  if (state.returned.length > 20) state.returned.shift();
  return said;
}

// A notification for Herdr's toasts, Claude Code's own or a plugin's. The oldest go once
// there are many: a reader counts from `toastsCut`.
function toast(state, entry) {
  state.toasts.push(entry);
  if (state.toasts.length > 200) {
    state.toasts.splice(0, 100);
    state.toastsCut += 100;
  }
}

function retract(state, uuid) {
  if (!uuid) return;
  const gone = state.items.filter(row => row.wire === uuid);
  if (!gone.length) return;
  state.items = state.items.filter(row => row.wire !== uuid);
  for (const row of gone) {
    state.byId.delete(row.id);
    if (row.toolId) state.tools.delete(row.toolId);
  }
}

// Takes rows out of the transcript, wherever they are (Claude's own, or inside an agent's
// call).
function takeOut(state, gone) {
  if (!gone.size) return;
  state.items = state.items.filter(row => !gone.has(row));
  for (const row of gone) {
    state.byId.delete(row.id);
    if (row.toolId) state.tools.delete(row.toolId);
    const parent = row.parent ? state.tools.get(row.parent) : null;
    if (!parent?.children) continue;
    parent.children = parent.children.filter(child => !gone.has(child));
    touch(parent);
  }
}

// /goal: what Claude works towards, checked by a hook each time it would stop. Said when
// a check found it not met yet, and when it was met (the goal is then gone).
function goal(state, value, at) {
  const before = state.goal;
  if (!value) {
    state.goal = null;
    if (before) note(state, at, 'info', `Goal met: ${before.condition}`, 'goal');
    return;
  }
  state.goal = {
    condition: value.condition ?? '',
    checks: value.iterations ?? 0,
    reason: value.last_reason ?? null,
  };
  if (value.last_reason && state.goal.checks !== before?.checks)
    note(state, at, 'info', `Goal not met yet (check ${state.goal.checks}): ${value.last_reason}`, 'goal');
}

// What a conversation Claude Code itself starts over begins without. The process goes on:
// its facts, its turn, what it has in the background and what waits in its queue stay.
const OF_THE_CONVERSATION = [
  'items',
  'byId',
  'tools',
  'open',
  'live',
  'blockCount',
  'todos',
  'suggestion',
  'skillCall',
  'history',
  'cuts',
];
const STARTED_OVER = {
  clear: 'The conversation was cleared',
  plan_mode_exit: 'The plan was approved with a clear context: the conversation starts over here',
  fresh_session: 'A new conversation was started to carry out the plan',
};

// Claude Code started the conversation over by itself (a plan approved with a clear
// context, say): a fresh transcript under the new id, as its protocol asks of a surface.
function startedOver(state, d, at) {
  const fresh = createState();
  for (const key of OF_THE_CONVERSATION) state[key] = fresh[key];
  state.usage.context = 0;
  state.session.id = d.new_conversation_id ?? state.session.id;
  state.session.title = null;
  note(state, at, 'info', STARTED_OVER[d.trigger] ?? 'Claude Code started the conversation over', 'reset');
}

// A workflow's list with the rows that changed since (`changed`) laid over it: each takes
// the place of the row of its name (its `type` and `index`), whole (a row tried again no
// longer says why it failed), and one the list does not have stands behind the others.
// The daemon gives the rows alone only where that makes the list Claude Code said
// (the format, written once: bridge.py `on_task_progress`).
// Where each name stands in a list is kept with the list (`PLACES`), so laying k rows
// over a list of n names k rows and no more. It named every row of the list each time:
// a pane that opens on a run of 2,000 agents is given one whole list and then every
// line of changed rows, thousands of them in one stretch, and stood five seconds.
// The list that comes out is a new one, as before (what holds the old one sees no
// change in it); the places go on to it.
function laidOver(had, changed) {
  const rows = Array.isArray(had) ? had.slice() : [];
  const at = (Array.isArray(had) && PLACES.get(had)) || placesOf(rows);
  // (Of two changed rows of one name the later is the word; it stands where the first
  // was said.)
  const now = new Map(changed.map(row => [rowName(row), row]));
  for (const [name, row] of now) {
    const place = at.get(name);
    if (place === undefined) at.set(name, rows.push(row) - 1);
    else rows[place] = row;
  }
  // (The places are this list's now: the one they were worked out for has no such row
  // as those that were put behind the others.)
  if (Array.isArray(had)) PLACES.delete(had);
  PLACES.set(rows, at);
  return rows;
}

// What a row of a workflow's list goes by where a later word on it is laid over an
// earlier one: its `type` and its `index`. The one place here that names a row; the
// daemon names it the same way (bridge.py `row_named`).
const rowName = row => `${row?.type}:${row?.index}`;

// A list → where each name stands in it: the first row of that name (two rows of one
// name are no list the daemon lays rows over; the first is the one a later word takes
// the place of, as a walk from the front had it). Kept for a list `laidOver` made, and
// gone with the list.
const PLACES = new WeakMap();
function placesOf(rows) {
  const at = new Map();
  rows.forEach((row, place) => {
    const name = rowName(row);
    if (!at.has(name)) at.set(name, place);
  });
  return at;
}

// The rows of a workflow at its end, from the last list it gave (`had`) and the one that
// rides on the news of its end (`told`), or null without such a one. That one is cut
// where the run was large (2.1.328 `poa`, over 40 KB: an agent keeps its state, its
// counts and its error and loses its model and what it answered; rows may be left out):
// each row is laid over what the fuller list said of it, and a row it lacks stays.
function endRows(had, told) {
  if (!Array.isArray(told)) return null;
  const last = new Map(told.filter(row => row && typeof row === 'object').map(row => [rowName(row), row]));
  const rows = (Array.isArray(had) ? had : []).map(row => {
    const now = last.get(rowName(row));
    last.delete(rowName(row));
    return now ? { ...row, ...now } : row;
  });
  return [...rows, ...last.values()];
}

// Work that ran in Claude Code's process (a command or an agent in the background, a watch,
// a workflow) and never said it ended: it ended with the process.
function stopTasks(state, at) {
  for (const t of [...state.tasks.values()])
    if (taskRuns(t.status))
      task(state, t.id, { status: 'stopped', endedAt: at });
}

// A workflow's wait for a usage limit as a `task_progress` says it: until when, or just
// that it waits (true); null where the word names no wait.
const wait = said =>
  said && typeof said === 'object' ? (said.resets_at ?? true) : null;

// The later of two runs of one task (their ids sort in the order the runs began); a run
// that is not named is none.
function laterRun(a, b) {
  if (typeof b !== 'string') return typeof a === 'string' ? a : null;
  return typeof a === 'string' && a > b ? a : b;
}
const SAYS_ENDED = new Set(['completed', 'failed', 'stopped']);
// What a task's end leaves on it, and its next start takes off (`task_started`).
// (A workflow's counts and failures too: the second run's end showed "agent a: boom" of
// the first where its own message named no failure.)
const OF_AN_END = ['endedAt', 'report', 'summary', 'output', 'usage', 'counts', 'failures'];

function task(state, id, patch) {
  if (!id) return;
  const had = state.tasks.get(id) ?? { id };
  for (const [k, v] of Object.entries(patch))
    if (v !== undefined && v !== null) had[k] = v;
  state.tasks.set(id, had);
  const tool = had.toolId ? state.tools.get(had.toolId) : null;
  if (tool) {
    tool.task = had;
    touch(tool);
    inLine(state, tool);
  }
}

// What is said of a turn that auto mode ended by itself (see `result`).
const AUTO_ENDED =
  'Auto mode ended this turn by itself: it got no safety verdict. Send again, or choose another mode.';

function result(state, d, at) {
  const u = state.usage;
  const before = u.cost;
  // (Never less than it was: a Claude Code that could not start writes a zeroed result
  // before it leaves, and the session has cost what it has cost. The daemon keeps its
  // own number the same way.)
  // Claude Code's total is its own count, and a count can start again below what the
  // conversation had reached: a Claude Code that was killed left no cost in the session's
  // file, and the next one counts from nothing or from an older word of the file. What
  // each turn cost is the daemon's word, said through such a start too: the cost so far
  // and that, where it is more than the count says. (The header stood still otherwise
  // until the new count had passed the old one.) By a clear margin only: the count going
  // on is the cost to the digit.
  if (typeof d.total_cost_usd === 'number') {
    const sum = u.cost + (typeof d.turn_cost_usd === 'number' ? d.turn_cost_usd : 0);
    u.cost = sum > d.total_cost_usd + 1e-6 ? sum : Math.max(u.cost, d.total_cost_usd);
  }
  // What the turn cost is the daemon's word (`turn_cost_usd`, bridge.py `result`), said
  // when the turn ended and read back as it was said. Worked out here it was what the
  // session's cost grew by since the last number the pane had, which is another number
  // live than read back, and all the conversation's cost for the first turn read back.
  u.turnCost =
    typeof d.turn_cost_usd === 'number' ? d.turn_cost_usd : Math.max(0, u.cost - before);
  u.turns = d.num_turns ?? u.turns;
  u.apiMs = d.duration_api_ms ?? u.apiMs;
  const usage = d.usage ?? {};
  u.input = usage.input_tokens ?? u.input;
  u.output = usage.output_tokens ?? u.output;
  u.cacheRead = usage.cache_read_input_tokens ?? u.cacheRead;
  u.cacheWrite = usage.cache_creation_input_tokens ?? u.cacheWrite;
  // modelUsage covers every model the turn called (subagents, internal calls): the context
  // window is the session's own model's.
  const plain = id => String(id ?? '').replace(/\[1m\]$/, '').replace(/@/g, '-');
  const mine = plain(state.session.model);
  // Only where Claude Code has not said how much fits (the `context` note): that is the
  // size it compacts at, and the meter has one size.
  for (const [id, m] of Object.entries(d.modelUsage ?? {}))
    if (
      !u.window &&
      m?.contextWindow &&
      mine &&
      (plain(id) === mine || plain(id).startsWith(mine) || mine.startsWith(plain(id)))
    )
      u.window = m.contextWindow;
  let last = state.items[state.items.length - 1];
  // A permission check ended the turn by itself, and nobody asked for the stop: today
  // auto mode, after answers for which it got no usable safety verdict. The turn ends by
  // an abort, so everything else reads as the person's Stop, and a host may even call
  // it a success: this mark alone tells them apart (`stopped_by_permission_check`). Such
  // a turn failed, and the line that says "Interrupted" of a Stop does not stand above it.
  const checked = d.stopped_by_permission_check === true;
  if (checked && last?.kind === 'interrupted' && !last.forMessage) {
    takeOut(state, new Set([last]));
    last = state.items[state.items.length - 1];
  }
  const interrupted =
    !checked &&
    d.subtype === 'error_during_execution' &&
    (state.run.stopping || last?.kind === 'interrupted');
  state.run.stopping = false;
  const failed =
    !interrupted &&
    (checked || Boolean(d.is_error) || Boolean(d.subtype && d.subtype !== 'success'));
  const ms = d.duration_ms ?? (state.run.since ? at - state.run.since : 0);
  const why = !failed
    ? null
    : checked
      ? AUTO_ENDED
      : (typeof d.result === 'string' && d.result) || (d.errors ?? []).join('\n') || d.subtype;
  // A slash command answered by Claude Code itself: no model turn to report.
  const local = !failed && !interrupted && d.num_turns === 0 && !d.duration_api_ms;
  add(state, {
    id: `turn:${d.uuid ?? state.seq}`,
    kind: 'turn',
    interrupted,
    local,
    ms,
    cost: u.turnCost,
    tokens: usage.output_tokens ?? state.run.tokens,
    at,
    failed,
    subtype: d.subtype ?? null,
    reason: d.terminal_reason ?? d.stop_reason ?? null,
    error: why,
    // The API's error is on the row just above, in the same words: once is enough.
    echo: failed && last?.kind === 'error' && last.text === why,
    denials: d.permission_denials?.length ?? 0,
  });
  state.suggestion = null;
  settle(state, null, at);
  if (!local) unanswered(state);
  end(state);
  // A message typed ahead waits behind this turn: Claude Code starts on it at once and
  // says that it rests only after the last one. A read of the log that ends right here
  // must not show the pane at rest (its stand-in said "done" to Herdr, and the pane rang
  // and wrote "finished" a second later, under the turn that had begun).
  if (state.queue.length) {
    begin(state, at);
    state.run.presumed = BEHIND;
    return;
  }
  if (state.run.state !== 'requires_action') state.run.state = 'idle';
}

// -- prompts Claude waits on --------------------------------------------------------------------

function ask(state, d, at) {
  const req = d.request ?? {};
  let kind = req.subtype;
  if (req.subtype === 'can_use_tool') {
    kind =
      req.tool_name === 'AskUserQuestion'
        ? 'question'
        : req.tool_name === 'ExitPlanMode'
          ? 'plan'
          : 'permission';
  }
  if (req.subtype === 'hook_callback' || req.subtype === 'mcp_message') return; // not ours to answer
  if (state.asks.some(a => a.id === d.request_id)) return;
  if (req.tool_use_id) state.askTools.set(d.request_id, req.tool_use_id);
  state.waiting.add(d.request_id);
  state.asks.push({
    id: d.request_id,
    kind,
    request: req,
    toolId: req.tool_use_id ?? null,
    at,
  });
  const tool = req.tool_use_id ? state.tools.get(req.tool_use_id) : null;
  if (tool) {
    tool.state = 'asking';
    touch(tool);
    inLine(state, tool, at);
  }
  state.run.state = 'requires_action';
}

// An ask is over: answered here ("allow", "deny"), or taken back by Claude Code. Safe to
// call twice (the pane calls it when the person answers, the log's echo calls it again).
export function dropAsk(state, id, why, at) {
  state.asks = state.asks.filter(a => a.id !== id);
  const toolId = state.askTools.get(id);
  const tool = toolId ? state.tools.get(toolId) : null;
  if (tool && tool.state === 'asking') {
    state.answered.set(id, at);
    tool.state = why === 'allow' ? 'running' : 'pending';
    if (why === 'allow') tool.startedAt = at || tool.startedAt || null;
    touch(tool);
    inLine(state, tool, at);
  }
  // (With no turn under way the question was an agent's in the background, asked after
  // the turn: the agent goes on, and the conversation rests.)
  if (!state.asks.length && state.run.state === 'requires_action')
    state.run.state = state.run.since ? 'running' : 'idle';
}

// The log itself closed an ask: its answer was echoed, or Claude Code took it back.
// The pane's own answer came first and started the clock of the call (after a "no", of
// the calls that waited behind it) by the pane's time; a call's end is told by the log,
// in the time of Claude's machine, and the two clocks may be minutes apart (an approved
// call "took" that much more). The log's copy of the answer says when it came by the
// clock the end is told by: what the answer started counts from there.
function closeAsk(state, id, why, at) {
  state.waiting.delete(id);
  // (For a pane whose own answer failed meanwhile: whether an answer arrived, asks.js `respond`.)
  state.closed.set(id, why);
  if (state.closed.size > 200) state.closed.delete(state.closed.keys().next().value);
  dropAsk(state, id, why, at);
  const said = state.answered.get(id);
  state.answered.delete(id);
  const tool = state.tools.get(state.askTools.get(id));
  if (!tool || !said || !at || said === at) return;
  const rows = (tool.parent ? state.tools.get(tool.parent)?.children : state.items) ?? [];
  for (let i = Math.max(0, rows.lastIndexOf(tool)); i < rows.length; i += 1) {
    const row = rows[i];
    if (row.kind !== 'tool' || row.startedAt !== said || row.result) continue;
    row.startedAt = at;
    touch(row);
  }
}

// The pane's answer did not get through: the ask is open again, and true. Not when the log
// closed it meanwhile (the answer arrived all the same, Claude Code took the question back
// or ended): a card put back then would stay for good.
export function reopenAsk(state, ask) {
  if (!state.waiting.has(ask.id)) return false;
  if (!state.asks.some(a => a.id === ask.id)) state.asks.unshift(ask);
  const tool = ask.toolId ? state.tools.get(ask.toolId) : null;
  if (tool && !tool.result) {
    tool.state = 'asking';
    touch(tool);
    inLine(state, tool);
  }
  state.run.state = 'requires_action';
  return true;
}

// A mode or a model, asked for and then confirmed, when several requests are out at once
// (three quick presses of Shift+Tab) and each is read here twice: as the pane says it at
// once (`mine`: its own request; its answer names the daemon's id for the same request
// in `same_as`) and as the log brings the daemon's copy. What is shown is the last pick,
// until that pick's own answer: so the pending value is set by the pane's own request
// always, by another's (a second pane, the log read back) only when nothing is pending
// and nothing newer was answered; and it is cleared by the answer to the request that set
// it, no other. What is confirmed is the answer Claude Code gave last: the daemon numbers
// its requests in the order it wrote them ("mc-<start>-<n>"), and an answer read after a
// newer one, or a second time, changes nothing.
const PENDING = { mode: 'pendingMode', model: 'pendingModel' };
const numbered = id => {
  const m = /^mc-(\d+)-(\d+)$/.exec(id ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
};
// (An id of another make says nothing of the order: taken as newer, as it always was.)
function newer(id, than) {
  const a = numbered(id);
  const b = numbered(than);
  return !a || !b || a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
}

function asks(state, what, d, value) {
  const s = state.session;
  state.wanted.set(d.request_id, value);
  if (!d.mine && (s[PENDING[what]] != null || !newer(d.request_id, state.settled[what]))) return;
  s[PENDING[what]] = value;
  s[`${PENDING[what]}By`] = d.request_id;
}

// True when this answer is to be read: the first copy of the newest answer so far.
function answers(state, what, resp) {
  const s = state.session;
  state.wanted.delete(resp.request_id);
  if (s[`${PENDING[what]}By`] === resp.request_id) s[PENDING[what]] = s[`${PENDING[what]}By`] = null;
  const id = resp.same_as ?? resp.request_id;
  if (!newer(id, state.settled[what])) return false;
  if (numbered(id)) state.settled[what] = id;
  return true;
}

function controlResponse(state, resp) {
  const r = resp.response;
  const answered = resp.subtype === 'success' && r && typeof r === 'object';
  // Answers share field names across requests (`mode`, `agents`, `models`): only the
  // answers to these requests say something about the session itself. An answer whose
  // request was not seen (an older log) is taken for `initialize` when it looks like one.
  const asked =
    state.requests.get(resp.request_id) ??
    (answered && Array.isArray(r.commands) && r.models ? 'initialize' : null);
  state.requests.delete(resp.request_id);
  // A Stop that was refused, or that never got there (the pane says that of its own
  // request: main.js `stop`), is not under way: unless another was asked since.
  if (resp.subtype === 'error' && resp.request_id && resp.request_id === state.run.stoppingBy)
    state.run.stopping = false;
  // Send now's answer says what Claude Code did (read by what it says: the daemon logs
  // its request after it is sent, and the answer can be first). `stopped`: it cut the
  // running turn for the message, and the turn's end follows.
  if (answered && r.send_now === 'stopped') state.run.stopping = state.run.forMessage = true;
  // "Asked, then confirmed", here and nowhere else: a mode or a model asked for is pending
  // (and shown as such) until its answer. Then it is the session's, as Claude Code named
  // it (or as it was asked for, when the answer names none); a refusal takes it back and
  // the one before stands. The pane says its own request and what came of it through
  // `apply`, in the log's words, so this holds before the log's copy arrives too.
  if (asked === 'set_model') {
    const wanted = state.wanted.get(resp.request_id);
    if (!answers(state, 'model', resp)) return;
    // An answer that names no model leaves the one asked for; a failure can name the model
    // in force too ("set_model failed" can follow a switch that was applied).
    const model =
      resp.subtype === 'success'
        ? typeof r?.model === 'string'
          ? r.model
          : wanted
        : resp.subtype === 'error' && typeof resp.model === 'string'
          ? resp.model
          : null;
    if (model) {
      state.session.model = model;
      state.session.modelUsed = null;
    }
    // (The name it was picked by is the one a later start is told, as the daemon keeps it.)
    if (resp.subtype === 'success' && wanted) state.session.asked = wanted === 'default' ? null : wanted;
    return;
  }
  if (asked === 'set_permission_mode') {
    const wanted = state.wanted.get(resp.request_id);
    if (!answers(state, 'mode', resp)) return;
    if (resp.subtype !== 'success') {
      // Auto mode refused for what the session is (its model, its account, its settings):
      // kept with the model it was refused under, so that it is not offered again (`autoOff`).
      if (/^auto_mode/.test(resp.error_code ?? ''))
        state.session.autoRefused = { code: resp.error_code, model: state.session.model ?? null };
      return;
    }
    const mode = PERMISSION_MODES.has(r?.mode) ? r.mode : wanted;
    if (PERMISSION_MODES.has(mode)) state.session.mode = mode;
    if (mode === 'auto') state.session.autoRefused = null;
    return;
  }
  if (!answered) return;
  if (asked !== 'initialize' && asked !== 'reload_plugins') return;
  // A reload names its lists as they are now: they take the place of what was known. (Its
  // answer is not in the log: the pane says it, without the servers' configurations it
  // came with. See screens.js `reloadPlugins`.)
  const reloaded = asked === 'reload_plugins';
  if (reloaded && Array.isArray(r.plugins)) state.session.plugins = r.plugins;
  // (Its records: the model's name under the box and its list are drawn at every frame,
  // and one that is no record threw there.)
  if (Array.isArray(r.models)) state.models = r.models.filter(model => model && typeof model === 'object');
  // A hello's list is taken where none is known, or the one known is another Claude
  // Code's (`commandsOld`): not over what this one said later (`commands_changed`; a log
  // that starts over has both lines, each once).
  if (Array.isArray(r.commands) && (reloaded || !state.commands.length || state.commandsOld)) {
    state.commands = r.commands;
    state.commandsOld = false;
  }
  if (Array.isArray(r.available_output_styles))
    state.outputStyles = r.available_output_styles;
  if (r.account) state.session.account = r.account;
  // What `init` also says, but only once a turn has run: known from the start this way.
  if (Array.isArray(r.agents)) {
    state.agentsInfo = r.agents;
    if (reloaded || !state.session.agents?.length)
      state.session.agents = r.agents.map(a => a?.name ?? a).filter(Boolean);
  }
  if (r.claude_code_version && !state.session.version)
    state.session.version = r.claude_code_version;
  if (r.output_style) state.session.outputStyle = r.output_style;
  if (r.current_permission_mode && !state.session.mode)
    state.session.mode = r.current_permission_mode;
  if (r.claude_code_version) state.session.version = r.claude_code_version;
  if (r.session_state && state.run.state === 'starting')
    state.run.state = r.session_state === 'idle' ? 'idle' : state.run.state;
}

const PERMISSION_MODES = new Set([
  'default',
  'acceptEdits',
  'plan',
  'auto',
  'bypassPermissions',
  'dontAsk',
]);

// -- what the pane itself sent ------------------------------------------------------------------

function fromPane(state, d, at) {
  if (d.type === 'user') {
    if (!d.uuid) return;
    if (
      state.byId.has(`user:${d.uuid}`) ||
      state.queue.some(q => q.uuid === d.uuid)
    )
      return;
    const images = (d.images ?? []).map((path, i) => ({
      path,
      local: d.local?.images?.[i] ?? null,
    }));
    const entry = {
      uuid: d.uuid,
      text: d.text ?? '',
      images,
      files: d.files ?? [],
      state: 'sending',
      at,
    };
    sentAgain(state, entry);
    if (isBusy(state)) state.queue.push(entry);
    else {
      const row = add(state, {
        id: `user:${d.uuid}`,
        kind: 'user',
        uuid: d.uuid,
        text: entry.text,
        images,
        files: entry.files,
        at,
        delivery: 'sending',
      });
      shownCut(state, row, at);
      begin(state, at);
      state.run.presumed = d.uuid;
    }
    return;
  }
  if (d.type === 'bash') {
    // A "!" command of the person: its line, then its output when it is done.
    add(state, {
      id: `user:${d.uuid}`,
      kind: 'user',
      uuid: d.uuid,
      text: `!${d.command ?? ''}`,
      images: [],
      files: [],
      at,
      delivery: 'delivered',
      bash: true,
    });
    add(state, {
      id: `bash:${d.out}`,
      kind: 'bash',
      stdout: '',
      stderr: '',
      running: true,
      at,
    });
    return;
  }
  if (d.type === 'control_response') {
    const resp = d.response ?? {};
    const behavior = resp.response?.behavior;
    // (A form's answer, kept: a pane whose own answer to it failed asks whether this is it.)
    if (resp.response?.action) {
      state.filled.set(resp.request_id, resp.response);
      if (state.filled.size > 20) state.filled.delete(state.filled.keys().next().value);
    }
    closeAsk(
      state,
      resp.request_id,
      resp.subtype === 'error'
        ? 'error'
        : behavior === 'deny'
          ? 'deny'
          : 'allow',
      at
    );
    return;
  }
  if (d.type === 'control_request') {
    const req = d.request ?? {};
    // What was asked, so the answer is read for what it is.
    if (d.request_id && req.subtype) {
      state.requests.set(d.request_id, req.subtype);
      if (state.requests.size > 200) {
        const oldest = state.requests.keys().next().value;
        state.requests.delete(oldest);
        state.wanted.delete(oldest);
      }
    }
    // (The default model is asked for as no model at all.)
    if (req.subtype === 'set_model') asks(state, 'model', d, req.model ?? 'default');
    if (req.subtype === 'set_permission_mode') asks(state, 'mode', d, req.mode ?? null);
    // (Send now is no Stop: what it did to the turn is in its answer.)
    if (req.subtype === 'interrupt' && (req.send_now !== true || req.cancel_queued === true)) {
      state.run.stopping = true;
      state.run.stoppingBy = d.request_id ?? null;
    }
  }
}

// -- notes of the bridge ------------------------------------------------------------------------

// Claude Code's process is over, and so is whatever it had under way: nothing of it is shown
// as going on. What it wrote and ran so far stays.
// `unseen`: the daemon ended without a word of Claude Code's end (it was killed, its
// machine restarted). Claude Code, its input closed, goes on with what it was handed
// before it leaves, a queued message among it: what is given back then may have run.
function gone(state, at, unseen = false) {
  end(state);
  // What it never took goes back to the box: the queue, and a message still being sent.
  // A message that waited stays in the conversation too, as a row that says it was not
  // sent, as one still being sent does: the box that takes it may be gone before anyone
  // sees it there (a pane that is not drawn, an app that quits), and a pane that reads
  // this log later is given nothing for its box (transport.js `run`).
  // (`undelivered`.)
  const sending = state.items.filter(row => row.kind === 'user' && row.delivery === 'sending');
  let back = 0; // how many were given back
  // (In the order they were typed: the one being sent before those that waited behind it.)
  for (const m of [...sending, ...state.queue]) if (undelivered(state, m.uuid, 'discarded', unseen, at)) back += 1;
  state.queue = [];
  // Their rows say "Not sent", which nobody saw (`unseen`): said under them, for whoever
  // reads this log, now or later (the box's own line of it goes with its pane).
  if (unseen && back)
    note(
      state,
      at,
      'warning',
      'What says "Not sent" above was waiting when Claude Code was cut off, and may have run all the same: wake the conversation to see before you send it again.',
      'unsent'
    );
  state.asks = [];
  state.waiting.clear();
  // Nothing is pending for a process that is gone, and what it refused the next may take.
  state.session.pendingMode = state.session.pendingModeBy = null;
  state.session.pendingModel = state.session.pendingModelBy = null;
  state.session.autoRefused = null;
  for (const tool of state.tools.values()) {
    if (
      !tool.result &&
      (tool.state === 'pending' ||
        tool.state === 'running' ||
        tool.state === 'asking' ||
        tool.state === 'streaming')
    ) {
      tool.state = 'interrupted';
      touch(tool);
    }
  }
  for (const parent of [...state.live.keys()]) settle(state, parent, at);
  // Its background work, and a login command it ran.
  state.background = [];
  stopTasks(state, at);
  if (state.auth?.authenticating) state.auth = { ...state.auth, authenticating: false };
}

const COPIED = 'From here on you are in a copy of the conversation. The original stays in /resume.';

// The program's own word for a mode this pane knows by another name (2.1.331).
const MODE_WORDS = new Map([['manual', 'default']]);
// The options of a start that take the word behind them, whatever it looks like:
// Claude Code's own table as the daemon has it (bridge.py `TAKES_ONE`, by which its
// `mode_given` reads; held to it name by name in test/test_d26b_modes.py), without
// `--permission-mode`, which `modeGiven` reads itself.
const VALUED = new Set([
  '--add-dir',
  '--advisor',
  '--agent',
  '--agent-color',
  '--agent-id',
  '--agent-name',
  '--agent-type',
  '--agents',
  '--allowed-tools',
  '--allowedTools',
  '--append-subagent-system-prompt',
  '--append-subagent-system-prompt-file',
  '--append-system-prompt',
  '--append-system-prompt-file',
  '--attach-serve',
  '--autocompact',
  '--betas',
  '--channels',
  '--client-data-url',
  '--correlation-id',
  '--dangerously-load-development-channels',
  '--debug-file',
  '--deep-link-cwd-b64',
  '--deep-link-last-fetch',
  '--deep-link-repo',
  '--disallowed-tools',
  '--disallowedTools',
  '--effort',
  '--environment',
  '--exec',
  '--fallback-model',
  '--fast-mode',
  '--file',
  '--forward-home-settings',
  '--handle-uri',
  '--inherit-permission-mode',
  '--initialize-fields',
  '--input-format',
  '--json-schema',
  '--lead-verify-key',
  '--managed-settings',
  '--max-budget-usd',
  '--max-thinking-tokens',
  '--max-turns',
  '--mcp-config',
  '--messaging-socket-path',
  '--metadata',
  '--model',
  '--name',
  '--on-branch',
  '--output-format',
  '--parent-session-id',
  '--permission-prompt-tool',
  '--permission-prompts',
  '--plan-mode-instructions',
  '--plugin-dir',
  '--plugin-dir-no-mcp',
  '--plugin-url',
  '--pool',
  '--prefill',
  '--prefill-b64',
  '--proactivity',
  '--project-config-root',
  '--ref',
  '--remote-control-session-name-prefix',
  '--resume-drops-turn',
  '--resume-session-at',
  '--rewind-files',
  '--routine',
  '--runner-declares',
  '--sdk-url',
  '--session-began-as-copy',
  '--session-id',
  '--setting-sources',
  '--settings',
  '--system-prompt',
  '--system-prompt-file',
  '--system-prompt-snapshot',
  '--task-budget',
  '--team-name',
  '--teammate-mode',
  '--thinking',
  '--thinking-display',
  '--tools',
  '--watch-artifact',
  '--watch-artifact-no-autoreact',
  '--workload',
  '-m',
  '-n',
]);

// The mode Claude Code takes from the arguments its start's line names (`spawn`:
// bridge.py `argv`), or null: by the program's own rules, as the daemon reads them
// (bridge.py `mode_given`; the two are held to one table, test/d26-modes.json).
// `--dangerously-skip-permissions` is bypass and wins over any `--permission-mode`
// (the program tries the flag first: beside `--permission-mode plan` the box said
// "plan" over a conversation that ran in bypass); else the last `--permission-mode`,
// `manual` being the program's word for "default"; a value that is no mode, or none:
// the program does not start, and no mode is named; behind `--` is the prompt.
function modeGiven(argv) {
  if (!Array.isArray(argv)) return null;
  let given = null;
  let skips = false;
  for (let i = 0; i < argv.length; i += 1) {
    const word = argv[i];
    if (word === '--') break;
    if (word === '--dangerously-skip-permissions') skips = true;
    // (The flag written with a value is no option of the program's: it does not start.)
    else if (
      typeof word === 'string' &&
      (word.startsWith('--dangerously-skip-permissions=') ||
        word.startsWith('--allow-dangerously-skip-permissions='))
    )
      return null;
    else if (VALUED.has(word)) i += 1;
    else if (typeof word === 'string' && (word === '--permission-mode' || word.startsWith('--permission-mode='))) {
      let said;
      if (word !== '--permission-mode') said = word.slice(18);
      else if (i + 1 < argv.length) {
        i += 1;
        said = argv[i];
      } else return null;
      const mode = MODE_WORDS.get(said) ?? said;
      if (typeof mode !== 'string' || !PERMISSION_MODES.has(mode)) return null;
      given = mode;
    }
  }
  return skips ? 'bypassPermissions' : given;
}

// The state starts over for a log read from its beginning: at a new daemon's first
// line, and before it where the pane reads a log from its start (transport.js `run`).
// All but the mode the next start is given, where the pane said it while the
// conversation slept (`asleep`: the slot's own word). It stood under the box until
// then, and nothing named a mode again before Claude Code's answer to `initialize`,
// seconds later (the history is read back and the person's shell asked first): back
// from a terminal the box said "ask" over a conversation started in "accept edits",
// and Shift+Tab walked on from there. Only the pane's word, and only until a start's
// own line (`spawn` takes it): the mode a daemon that is gone had last was chosen in
// it, and its next start may be given another.
export function startOver(state) {
  const sleeps = state.session.sleeps;
  reset(state);
  if (!sleeps) return;
  state.session.sleeps = sleeps;
  state.session.startMode = sleeps.mode ?? null;
}

function fromBridge(state, d, at) {
  const run = state.run;
  switch (d.type) {
    case 'bridge':
      // A daemon started: what follows is the conversation from its beginning (its history
      // first, when it resumes one), so what was here before must not be shown twice.
      // (But for what the pane itself said this start is given: `startOver`.)
      startOver(state);
      // (`mode`: the one the start that follows is given, where the daemon's first line
      // names it, as its `reset` does. The daemon's word over the pane's own: the pane
      // says `asleep` only where it saw the conversation asleep, and a daemon that ended
      // under a connected pane and was woken showed "ask" while the history was read
      // back. A line that names none, an older daemon's too, leaves the pane's word.)
      if (typeof d.mode === 'string' && PERMISSION_MODES.has(d.mode)) state.session.startMode = d.mode;
      // (A copy that has not had its first turn is a copy still, and its daemon says so
      // again: the line that says it here went with the rows, and comes with the start.)
      state.copied = d.copy === true;
      return;
    case 'untrusted':
      // Claude Code was not started: the person has not said yet that this folder may be
      // worked in (the pane asks).
      end(state);
      run.state = 'stopped';
      run.untrusted = d.cwd ?? null;
      // The repository that folder is in, when a yes would cover all of it.
      run.untrustedRoot = d.root ?? null;
      return;
    case 'spawn':
      run.state = 'starting';
      run.said = null; // (another Claude Code: it has said nothing of its state yet)
      run.spawnedAt = at; // a sheet that waited for a running Claude Code asks again
      // The "/" list is the Claude Code's before this one until this one names its own
      // (/restart: skills and plugins are read anew).
      state.commandsOld = true;
      state.settled = {}; // (its daemon may count its requests from the start again)
      run.untrusted = null;
      run.untrustedRoot = null;
      run.handedOff = null;
      run.exit = null;
      state.asks = [];
      state.waiting.clear();
      state.stderr = [];
      state.session.cwd = d.cwd ?? state.session.cwd;
      // The home folder on Claude's machine: paths there are shortened with it.
      state.session.home = d.home ?? state.session.home ?? null;
      state.session.asked = d.model ?? null; // the model this start was told to use
      state.session.program = d.claude ?? null; // the program it started as Claude Code (builtins.js `scan`)
      // …and the mode: it stands until Claude Code names its own (`shownMode`). A start
      // given none leaves what stood (the pane's word from the conversation's sleep).
      state.session.startMode = modeGiven(d.argv) ?? state.session.startMode ?? null;
      state.session.sleeps = null;
      // /fork, "Fork from here": the pane goes on in a copy, and nothing on screen said
      // so (the rows and the header are the original's). Said once, under what was said
      // so far.
      if (state.copied) {
        state.copied = false;
        note(state, at, 'info', COPIED, 'copy');
      }
      return;
    case 'reset':
      reset(state);
      // (`mode`: the one the start that follows is given, where the daemon's line names
      // it. It stands as what a start's own line names does, until Claude Code says
      // another: the box said "ask" from here to that line, a second or more.)
      if (typeof d.mode === 'string' && PERMISSION_MODES.has(d.mode))
        state.session.startMode = d.mode;
      // (`copy`: the daemon's word that this start is a copy, whatever it was started
      // for: "Fork from here" in the Rewind sheet starts one for the reason "rewind".
      // An earlier build's daemon says it by the reason alone.)
      state.copied = d.copy === true || d.reason === 'fork';
      return;
    case 'handed_off':
      // The daemon ended so that the conversation goes on somewhere else (a terminal). It
      // stands in the log, after Claude Code's own end, for every pane that reads it: until
      // Claude Code is started here again (`spawn`, or the next daemon's `bridge`).
      run.handedOff = d.to ?? 'terminal';
      return;
    case 'taken_back':
      // A pane's own word, which no daemon writes (transport.js `takeBack`): the
      // conversation is being started here again. `spawn` says the same when it comes.
      run.handedOff = null;
      return;
    case 'asleep':
      // A pane's own word, which no daemon writes (transport.js `asleepWith`): the
      // conversation sleeps, and this is the mode its next start is given. None: Claude
      // Code starts in its own, which the settings name where they do. What the log
      // last said of the mode was chosen in the daemon that is gone.
      state.session.mode = d.mode ?? state.settings?.defaultMode ?? null;
      // (Not what the start that is gone was given. And kept for the next daemon's
      // first line, which starts this state over: `startOver`.)
      state.session.startMode = null;
      state.session.sleeps = { mode: state.session.mode };
      return;
    case 'history_begin':
      state.history = { loading: true, count: d.count ?? 0 };
      state.session.id = d.session_id ?? state.session.id;
      return;
    case 'history_end':
      state.history = { loading: false, count: state.history.count, of: d.session_id ?? state.session.id };
      if (d.title) state.session.title = d.title;
      // The colour the session's file last named (/color).
      if (d.color) state.session.color = d.color === 'default' ? null : d.color;
      // The file's word of the cost, written as a Claude Code left: more than the last
      // turn read back when it spent something after it; less when the Claude Code that
      // ran last was killed and wrote none (the word is the one before's).
      if (typeof d.cost === 'number') state.usage.cost = Math.max(state.usage.cost, d.cost);
      // Tools the old process never finished stay unanswered forever.
      for (const tool of state.tools.values()) {
        if (!tool.result && tool.state !== 'done') {
          tool.state = 'interrupted';
          touch(tool);
        }
      }
      stopTasks(state, at);
      return;
    case 'history':
      if (d.found === false) {
        note(
          state,
          at,
          'warning',
          "This conversation's file was not found: starting without its history.",
          'history'
        );
        // (What starts now is a new conversation, and no copy of the one that is gone.)
        state.copied = false;
      }
      return;
    case 'exit':
      gone(state, at);
      run.state = 'exited';
      run.exit = {
        code: d.code ?? null,
        error: d.error ?? null,
        stderr: state.stderr.slice(-12),
      };
      return;
    case 'stderr':
      state.stderr.push(d.text);
      if (state.stderr.length > 200) state.stderr.splice(0, 100);
      return;
    case 'stdout':
      return;
    case 'error':
      // (What a "!" line left running ended with Claude Code, as the line over the box
      // had said /exit would: a warning, no failure. One that could not be ended is.)
      return void note(state, at, d.left && !d.stayed ? 'warning' : 'error', d.text, 'bridge');
    case 'settings':
      state.settings = {
        spinnerVerbs: d.spinnerVerbs ?? null,
        effort: d.effort ?? null,
        outputStyle: d.outputStyle ?? null,
        defaultMode: d.defaultMode ?? null,
        model: d.model ?? null, // the one Claude Code will answer with, from the settings
      };
      if (d.effort && !state.session.effort) state.session.effort = d.effort;
      return;
    case 'branch':
      state.session.branch = d.name || null;
      return;
    case 'moved':
      state.session.cwd = d.cwd ?? state.session.cwd;
      // (Said anew by a log that started over: the row is behind its message already.)
      if (d.again) return;
      // (A folder's name is the repository's word, not the person's: a character that
      // does not show, or turns the ones after it around, is written out, as the header
      // and the folder question do.)
      return void note(
        state,
        at,
        'info',
        d.worktree
          ? `Working in the worktree ${unhidden(d.cwd)}`
          : `Working folder is now ${unhidden(d.cwd)}`,
        'folder'
      );
    case 'dirs':
      state.session.dirs = d.dirs ?? [];
      if (d.again) return;
      return void note(
        state,
        at,
        'info',
        `Added ${unhidden(d.added)} as a working folder`,
        'folder'
      );
    case 'context':
      // Asked when a conversation is picked up again and at each turn's end. How full it
      // is: a turn's own count is newer, unless the conversation was compacted since (a
      // turn compacted and then stopped or failed kept the count from before: the meter
      // stood at the size that had set the compaction off). How much fits is always
      // Claude Code's word here, the size it compacts at: a turn's end names the model's
      // own, which is another (the meter read "of 600k" until a turn had ended, and "of
      // 1M" after it).
      if ((!state.usage.turns || state.usage.compacted) && d.totalTokens)
        state.usage.context = d.totalTokens;
      if (d.maxTokens) state.usage.window = d.maxTokens;
      return;
    case 'bash_done': {
      // (Said again behind a command read back from the session's file, which has what
      // it printed and not how it ended: then without the output.)
      const row = state.byId.get(`bash:${d.out}`);
      if (row) {
        row.stdout = d.stdout ?? row.stdout ?? '';
        row.stderr = d.stderr ?? row.stderr ?? '';
        row.code = d.code ?? 0;
        row.ms = d.ms ?? 0;
        row.running = false;
        touch(row);
      }
      return;
    }
    case 'for_message': {
      // Claude Code cut a turn for a message sent now, no Stop of the person's: said by
      // the daemon behind the line that says "interrupted", for a conversation read back
      // from its file (live, the answer to Send now said so before the line came).
      const row = state.byId.get(`int:${d.uuid}`);
      if (row && !row.forMessage) {
        row.forMessage = true;
        touch(row);
      }
      return;
    }
    case 'reaped': {
      // Said whenever something ended with it. After a day nobody looked the daemon stops
      // whatever Claude Code is at (a question that waited, a turn), and background
      // commands, watches and schedules live in the process. A conversation at rest that
      // was put to sleep says nothing: the next message wakes it.
      const quiet = d.quiet_s ?? 0;
      const day = quiet >= 86400;
      const lost = d.background
        ? ` ${plural(d.background, 'background task')} ended with it.`
        : d.scheduled
          ? ' Its schedule ended with it.'
          : '';
      if (day || lost)
        note(
          state,
          at,
          'warning',
          `Claude Code was stopped: nobody had looked for ${
            day ? 'a day' : plural(Math.round(quiet / 60), 'minute')
          }.${lost}`,
          'asleep'
        );
      end(state);
      run.state = 'stopped';
      return;
    }
    case 'loop_lost':
      // A loop that paces itself goes on by its next wake-up, and the Claude Code that had
      // it is gone: no other takes it over. The daemon says so once, as that one ends (or
      // from the session's file, when it was not there to see it); the row stays behind
      // its message. (The loop's last row still reads "Wake up … in 20m".)
      return void note(state, at, 'warning', loopLost(d.prompt), 'loop');
    case 'bridge_exit': {
      // The daemon is over, Claude Code with it (said or not: a machine that restarted
      // says nothing), and so is a `!` command, which the daemon runs itself.
      // Over in the middle of a turn, with no word of Claude Code's end before it: both
      // were ended from outside (the machine took their terminal for its memory, or
      // restarted). The person did not stop anything, and is told so.
      const cut = run.state === 'running' || run.state === 'requires_action';
      // With no word of Claude Code's end either, a loop's next wake-up that was still
      // set went with it, and a daemon that was killed says nothing: said here, when the
      // pane learns of it, and not only by the daemon that starts next (which says it
      // from the session's file, in a conversation shown anew: this line is in no log).
      const loop = run.state === 'exited' ? null : loopLeft(state);
      gone(state, at, run.state !== 'exited');
      for (const row of state.items) {
        if (row.kind !== 'bash' || !row.running) continue;
        row.running = false;
        row.stderr = "The pane's helper stopped before this command ended: what it printed is not known. The command ended with the helper, or runs on if the helper was killed.";
        touch(row);
      }
      run.state = 'stopped';
      run.daemonEnded = true;
      run.cut = cut;
      if (loop) note(state, at, 'warning', loopLost(loop.prompt), 'loop');
      return;
    }
    default:
  }
}

// What the person lost with a loop that stopped, and the way back: its command sent
// again. Named when it is the loop's own line (Claude names it in each wake-up it sets:
// anything else sent again would run once and start no loop) and short enough for a row.
function loopLost(prompt) {
  const command =
    typeof prompt === 'string' &&
    /^\/loop(\s|$)/.test(prompt) &&
    prompt.length <= 200 &&
    !prompt.includes('\n')
      ? prompt
      : null;
  return `The loop stopped: its next wake-up was lost when Claude Code stopped or was restarted. To start it again, send${
    command ? `: ${unhidden(command)}` : ' its /loop command again.'
  }`;
}

// A loop's next wake-up as the conversation's rows leave it, { due, prompt }, or null:
// the daemon's own rules for a session's file read in order (bridge.py `loop_left`). The
// answer to a ScheduleWakeup call sets it or ends the loop; one that came, was cancelled
// or was said lost is over. And as the daemon's start has it: a wake-up the conversation
// went on past by ten minutes (WAKE_LATE_S) was lost at an earlier end, long ago.
const WAKE_LATE = 10 * 60000;
function loopLeft(state) {
  let left = null;
  let last = 0;
  for (const row of state.items) {
    if (row.kind === 'notice') {
      if (row.subtype === 'loop' || (row.subtype === 'scheduled' && row.text === wokeUp('loop_wakeup')))
        left = null;
      continue;
    }
    last = Math.max(last, row.at || 0);
    const said = row.kind === 'tool' ? row.result?.structured : null;
    if (!said || typeof said !== 'object') continue;
    if (row.name === 'ScheduleWakeup')
      left =
        said.stopped || !said.scheduledFor
          ? null
          : { due: said.scheduledFor, prompt: row.input?.prompt };
    else if (row.name === 'CronDelete' && said.endedLoopWakeup) left = null;
  }
  return left && last < left.due + WAKE_LATE ? left : null;
}

// -- transcript history -------------------------------------------------------------------------

function fromHistory(state, e, at) {
  const when = e.timestamp ? Date.parse(e.timestamp) || at : at;
  // (An agent's steps, read back from the agent's own file, name the call that started it.)
  if (e.type === 'assistant')
    return assistant(state, e.message, e.parent_tool_use_id || null, when, e);
  if (e.type === 'user')
    return user(
      state,
      { ...e, tool_use_result: e.toolUseResult, uuid: e.uuid },
      when,
      true
    );
  if (e.type === 'system') {
    return system(
      state,
      { ...e, compact_metadata: e.compactMetadata, duration_ms: e.durationMs },
      when
    );
  }
}

// -- small helpers ------------------------------------------------------------------------------

// A tool's input while its JSON is still being typed: the text is closed where it stops.
export function partialJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Not whole yet.
  }
  const stack = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') stack.push(c);
    else if (c === '}' || c === ']') stack.pop();
  }
  let closed = text;
  if (escaped) closed = closed.slice(0, -1);
  if (inString) closed += '"';
  closed = closed.replace(/[,:]\s*$/, m => (m.trim() === ':' ? ': null' : ''));
  for (let i = stack.length - 1; i >= 0; i -= 1)
    closed += stack[i] === '{' ? '}' : ']';
  try {
    return JSON.parse(closed);
  } catch {
    // A key cut in half, or a dangling key without a value: drop the last entry and retry.
    const cut = closed.lastIndexOf(',');
    if (cut > 0) {
      let again = closed.slice(0, cut);
      for (let i = stack.length - 1; i >= 0; i -= 1)
        again += stack[i] === '{' ? '}' : ']';
      try {
        return JSON.parse(again);
      } catch {
        return null;
      }
    }
    return null;
  }
}

// The transcript's last row of a kind, for the pane's "copy last answer".
export function lastOf(state, kind) {
  for (let i = state.items.length - 1; i >= 0; i -= 1)
    if (state.items[i].kind === kind) return state.items[i];
  return null;
}

// The background work that ends with Claude Code's process. An `ambient` task is part of
// the session's furniture and an `off_host` one works somewhere else: neither is counted
// (the daemon, which stays up for background work, counts the same way).
// Nor is a task that was paused: it has ended (tasks.js), and Claude Code names it in no
// later list; one that still does is a list not said again yet.
const pausedIn = (state, task) => taskPaused(state.tasks.get(task?.task_id)?.status);
// (The list as its readers take it: a state put together by hand may hold anything.)
const backgroundOf = state =>
  Array.isArray(state.background) ? state.background.filter(task => task && typeof task === 'object') : [];
export function ownBackground(state) {
  return backgroundOf(state).filter(
    task => !task.ambient && !task.off_host && !pausedIn(state, task)
  );
}

const AGENT_CALLS = new Set(['Agent', 'Task']);
const ENDED = 20; // of what ended, so many are listed: the newest

// Whether an agent's call has begun. One still being written, one that waits (for its
// turn, or for the person's word on its card), one that was refused and one that Claude
// Code says was not run (`denied`: cancelled, or interrupted before it began) did
// nothing yet: no work to list.
const begun = row =>
  row.state !== 'denied' &&
  !row.denied &&
  (Boolean(row.result) ||
    Boolean(row.task) ||
    !(row.state === 'streaming' || row.state === 'asking' || waiting(row)));

// An agent of the conversation as "Background work" lists it, from its call (`row`) and
// what Claude Code said of its task. Read back from the session's file there is no task:
// the call's own state and answer say how it ended.
function agentEntry(row, id) {
  const task = row.task ?? null;
  const answer = row.result?.structured ?? null;
  // One started in the background has its answer at once (a note for Claude): its task
  // says whether it still runs. One that Claude waits for runs until it answers.
  const detached = Boolean(answer?.isAsync);
  // (One whose task has ended has ended, whichever way it was started and by whatever
  // word: tasks.js `taskRuns`, the one rule. It asked of the pause alone, and an agent
  // whose task had failed or was stopped read "running" until its call answered.)
  const over = Boolean(task) && !taskRuns(task.status);
  const running = detached
    ? Boolean(task) && !over
    : !row.result && (row.state === 'running' || row.state === 'pending') && !over;
  // Cut short (its turn was stopped, or its process ended): "stopped" where something
  // shows that it ran, a task or a step of its own. With neither there is no telling
  // (the call may have been cut while it was written or waited): the word its row has.
  const ran = Boolean(task) || (row.children ?? []).length > 0;
  const ended =
    row.state === 'error'
      ? 'failed'
      : row.state === 'done'
        ? 'completed'
        : ran
          ? 'stopped'
          : 'interrupted';
  return {
    ...(task ?? {}),
    id,
    // (The call's own word for it is text, whatever the call holds there: `asText`.)
    description: task?.description ?? (asText(row.input?.description) || null),
    kind: 'local_agent',
    agent: row.input?.subagent_type ?? task?.type ?? null,
    live: false,
    running,
    status: running
      ? 'running'
      : over
        ? task.status
        : detached && !task
          ? null
          : ended,
    startedAt: task?.startedAt ?? row.startedAt ?? row.at ?? null,
    endedAt: task?.endedAt ?? row.endedAt ?? null,
    // (Read back, one started in the background says nothing of what it used: its
    // calls are counted.)
    usage: task?.usage ?? {
      tool_uses:
        answer?.totalToolUseCount ?? (row.children ?? []).filter(x => x.kind === 'tool').length,
      total_tokens: answer?.totalTokens ?? 0,
    },
    row,
  };
}

// What is background work, for everything that shows it: the list of "Background work",
// the count in the pane's header, the line of the Conversation sheet. Running first: what
// runs in the background (the conversation's own: `ownBackground`; then what works
// outside Claude Code, `elsewhere`: shown as running, as Claude Code asks of an
// `off_host` task, though nothing waits for it), then the agents
// Claude waits for; then what ended, newest first (background work of this session, and
// the conversation's agents). An agent's entry has the call that started it (`row`): the
// sheet shows the agent's steps from it. { list, unlisted, running }: `running`, the
// entries of the list that run; `unlisted`, how many older ones that ended are left out.
// Asked for at every frame (the header counts what runs), and working it out reads every
// tool call the conversation holds and sorts every task that ended (11.5 ms a frame at
// 100,000 calls): the answer is kept until the state changed, as transcript.js `folded`
// keeps its own. `rev` counts every line of the log; `loose`, the rows changed with no
// line (an ask answered in the pane). (The list of the background and the two counts:
// a state put together by hand, as tests do, says so by them.)
const shownOf = new WeakMap(); // a state → what was worked out last, and of what
export function tasksShown(state) {
  const had = shownOf.get(state);
  if (
    had &&
    had.rev === state.rev &&
    had.loose === loose &&
    had.background === state.background &&
    had.tools === state.tools.size &&
    had.tasks === state.tasks.size
  )
    return had.shown;
  const shown = tasksNow(state);
  shownOf.set(state, {
    rev: state.rev,
    loose,
    background: state.background,
    tools: state.tools.size,
    tasks: state.tasks.size,
    shown,
  });
  return shown;
}

function tasksNow(state) {
  const elsewhere = backgroundOf(state).filter(task => task.off_host && !task.ambient);
  const live = [...ownBackground(state), ...elsewhere].map(b => {
    const known = state.tasks.get(b.task_id) ?? {};
    return {
      ...known,
      id: b.task_id,
      description: b.description ?? known.description,
      kind: b.task_type ?? known.kind ?? null,
      agent: b.subagent_type ?? null,
      live: true,
      ...(b.off_host ? { elsewhere: true } : {}),
      row: (known.toolId && state.tools.get(known.toolId)) || null,
    };
  });
  // (What is in the background and not the conversation's own is not listed as an
  // agent's call or as ended either.)
  const seen = new Set(
    backgroundOf(state).filter(b => !pausedIn(state, b)).map(b => b.task_id)
  );

  const agents = [];
  for (const row of state.tools.values()) {
    if (!AGENT_CALLS.has(row.name) || !begun(row)) continue;
    // (An agent's id is a word: an answer that holds anything else there names none.)
    const named = row.result?.structured?.agentId;
    const id = row.task?.id ?? (typeof named === 'string' && named ? named : row.toolId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    agents.push(agentEntry(row, id));
  }
  const waited = agents
    .filter(x => x.running)
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const ended = [
    ...[...state.tasks.values()]
      // (A workflow is background work whatever its task says: Claude Code starts none
      // that Claude waits for, and says `is_backgrounded` of none.)
      .filter(x => x.id && (x.background || x.kind === 'local_workflow') && !seen.has(x.id) && !taskRuns(x.status))
      .map(x => ({ ...x, live: false })),
    ...agents.filter(x => !x.running),
  ].sort((a, b) => (b.endedAt ?? b.startedAt ?? 0) - (a.endedAt ?? a.startedAt ?? 0));
  const running = [...live, ...waited];
  return {
    list: [...running, ...ended.slice(0, ENDED)],
    unlisted: Math.max(0, ended.length - ENDED),
    running,
  };
}

// True when Claude Code refused auto mode for the session as it is now: the refusal stands
// while the model it was said under is the one in use.
export function autoOff(state) {
  const refused = state.session.autoRefused;
  return Boolean(refused) && refused.model === (state.session.model ?? null);
}

// The permission mode the controls show: the one asked for while its answer is out, else
// the one Claude Code confirmed; before it has named any, the one its start was given
// (`startMode`: the start's own line, or the pane's word of it over a new daemon's
// first line). Claude Code's word always stands over that one.
export function shownMode(state) {
  return state.session.pendingMode ?? state.session.mode ?? state.session.startMode ?? 'default';
}

// Whether a waiting message can be sent now: only by a Claude Code that says it knows
// the request. Any other would read it as a plain interrupt and stop the turn.
export function canSendNow(state) {
  return (state.session.capabilities ?? []).includes('interrupt_send_now_v1');
}

// A model's id in parts, to tell whether two ids are one model: it is written
// "…-20251001" or "…@20251001", with or without that date, and the long window's ends
// "[1m]".
function modelParts(id) {
  const text = String(id ?? '').replace(/@/g, '-');
  const long = text.endsWith('[1m]');
  return { name: (long ? text.slice(0, -4) : text).replace(/-\d{8}$/, ''), long };
}
// (`of` may be the shorter word for it: a row of the list names a family, the session
// the one it runs. "…-5-50" is not "…-5-5".)
const isModel = (id, of) => id.name === of.name || id.name.startsWith(`${of.name}-`);

// The model in use, for everything that names it or reads what it can do (the name under
// the box, the row the list marks, auto mode and effort): the
// one asked for while its answer is out, else the one the session runs, else the one the
// settings name, else, before any of those is known, the one this start was told to use
// (`asked`: the pane's own word for that, until the daemon says it).
//   entry  the model list's row for it: by its name there ("opus"), else by its id
//   id     its id where anything says it; "" when all there is is the word "default"
//   shown  what the control calls it: as it was asked for while the answer is out
// Of rows that are one model (the list's "default" is one of the others) the one with the
// same window is taken, then the one the session was told by name.
export function modelInUse(state, asked) {
  const s = state.session;
  const models = state.models ?? [];
  const told = s.asked ?? asked ?? 'default';
  // An answer names its model without the "[1m]" the session's own word for it has.
  const same = s.modelUsed && s.model && isModel(modelParts(s.modelUsed), modelParts(s.model));
  const named = s.pendingModel ?? (same ? s.model : (s.modelUsed ?? s.model)) ?? state.settings?.model ?? told;
  let entry = models.find(x => x?.value === named) ?? null;
  if (!entry) {
    const id = modelParts(named);
    let best = -1;
    for (const x of models) {
      const of = x?.resolvedModel ? modelParts(x.resolvedModel) : null;
      if (!of || !isModel(id, of)) continue;
      const fit = of.name.length * 4 + (of.long === id.long ? 2 : 0) + (x.value === told ? 1 : 0);
      if (fit > best) [best, entry] = [fit, x];
    }
  }
  const id = entry?.value === named && entry.resolvedModel ? entry.resolvedModel : named === 'default' ? '' : named;
  return { entry, id, shown: s.pendingModel ?? id };
}

export function isBusy(state) {
  const r = state.run;
  return (
    Boolean(r.since) || r.state === 'running' || r.state === 'requires_action'
  );
}
