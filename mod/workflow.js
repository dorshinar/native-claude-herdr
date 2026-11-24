// A workflow, as its row and "Background work" say it: how each agent of a run stands, an
// agent's lines, the phases with the agents they list, the counts, how the run ended and
// what it returned. Pure: no host calls. It reads format.js and tasks.js and nothing else
// of the pane, so tools.js (the row's line) and rowparts.js (the row's body) both read it
// and neither reads the other for it.
import { duration, modelName, oneLine, plural, span, tokens, toolSaid } from './format.js';
import { taskRuns } from './tasks.js';

// What a run's file and the wire say is checked where it is read: a word, an amount.
const word = value => (typeof value === 'string' && value.trim() ? value : '');
const amount = value => (Number.isFinite(value) && value > 0 ? value : 0);
// An id that names a file on Claude's machine (an agent's, a run's): a plain name or none.
// (The helper checks again, where the file is opened: bridge.py `agent_file`.)
const AGENT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const RUN_ID = /^[\w.-]{1,120}$/;
const named = (value, rule) => (typeof value === 'string' && rule.test(value) ? value : '');
export const runNamed = value => (/^\.+$/.test(value) ? '' : named(value, RUN_ID));

// A run that waits: Claude Code holds a workflow whose agents ran into the usage limit
// until the limit resets, and goes on with it by itself. It says so with every word of
// the run, about one a minute, and stops saying it when the run goes on (store.js
// `limitWait`: when the limit resets, in seconds since 1970 as Claude Code counts them:
// 2.1.328 writes `new Date(resetsAt * 1000)`; `true` where it names no time). Its
// status stays "running": the row says "waiting" and until when, no clock counts for
// it, and "Background work" says the same (tools.js, `workflowGroups`, sheets.js: all
// ask here). Its agents join the wait one by one, each as its own request is refused
// (2.1.328: `waitingAgents + 1`; the row of one that joined has no id and no start):
// one in a long call, or on a model whose limit is not the one hit, works on, and its
// row says so. Null where the run does not wait, or is over. Else:
//   login  it is held because the login changed (Claude Code's summary alone says so:
//          "Paused · login changed · continue it from the terminal", where the other
//          reads "Paused · continues after the usage limit resets at …"): no reset
//          brings it back, and the time it still names is the old one
//   until  when the limit resets, in ms; null where no time is named, or for a login.
//          (Whether that is still ahead is asked where it is said: `resetsIn`.)
const LOGIN_HOLD = /\blogin changed\b/i;
export function taskWaits(task) {
  if (!task?.limitWait || !taskRuns(task.status)) return null;
  const login = LOGIN_HOLD.test(word(task.summary));
  const at = Number.isFinite(task.limitWait) && task.limitWait !== true ? task.limitWait * 1000 : 0;
  return { login, until: !login && at > 0 ? at : null };
}

// "resets in 2h 5m", as every reset of a limit is said (states.js `limitNote`, the usage
// sheet); nothing once the moment is past, or for one further off than any limit's
// window is long (the longest is a week): a number that is no such time.
const WINDOW_MS = 8 * 86400 * 1000;
export function resetsIn(until, now = Date.now()) {
  const left = until - now;
  return left > 0 && left <= WINDOW_MS ? `resets in ${span(left)}` : '';
}

// The wait in words: the one place, in the three shapes it is said in, so that the
// run's row, each agent's line on it, "Background work" and the line of an earlier try
// say one thing. (It was worded in three files, and an agent of a run that waits read
// "running" on the row and "waiting" in "Background work".)
//   waitSays    under the run's line: why it waits. Where `until` is known, how long
//               that is from now stands beside it (`resetsIn`).
//   waitStands  where a clock would count, for the run and for an agent of it that
//               would be at work or waits its turn: "waiting"; with the wait, until
//               when, or that the login changed: no reset brings that one back (an
//               entry of "Background work" stands alone and says it; an agent's line
//               on the row stands under the run's, which does).
//   waitTells   of one agent of the run, as a sentence (`flowEarlier`).
export const waitSays = wait =>
  wait.login
    ? 'the login changed: continue it from the terminal'
    : wait.until
      ? 'waits for the usage limit'
      : 'waits for the usage limit to reset';
export function waitStands(wait = null, now = Date.now()) {
  if (wait?.login) return 'waiting · login changed';
  const until = wait?.until ? resetsIn(wait.until, now) : '';
  return until ? `waiting · ${until}` : 'waiting';
}
const waitTells = wait =>
  wait.login
    ? `The run is held because ${waitSays(wait)}.`
    : `The agent ${waitSays(wait)}, and is started again ${wait.until ? 'when the limit resets' : 'then'}.`;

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
// `held`: the run waits for the usage limit (`taskWaits`): an agent that has not begun,
// or began and joined the wait (Claude Code's row for it has no start either: queued),
// reads "waiting" (`waitStands`). One whose row still runs is at work: its word and its
// clock. Its `state` is as it was: the dot, and what counts the agents, go by that.
function agentLine(a, live, held = false) {
  const state = agentState(a, live);
  const waits = held && state === 'queued';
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
  // (The tool it is at, as every place names a tool: format.js `toolSaid`.)
  const call = toolSaid(word(a.lastToolName));
  const about = oneLine(word(a.lastToolSummary), 100);
  const bad = state === 'failed' || state === 'blocked';
  const took = amount(a.durationMs) ? duration(a.durationMs) : '';
  return {
    index: a.index,
    state,
    tone: AGENT_STATES[state].tone,
    label: oneLine(word(a.label) || word(a.promptPreview) || `agent ${a.index}`, 120),
    right: [state === 'done' ? '' : waits ? waitStands() : AGENT_STATES[state].word, took]
      .filter(Boolean)
      .join(' · '),
    since: state === 'running' && amount(a.startedAt) ? a.startedAt : null,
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

// The name of an agent's entry in "Background work", by the run's task and the agent's own
// id (rowparts.js `ids.flowAgent`: what a click on the agent's line opens).
export const flowAgentId = (task, agent) => `${task}:agent:${agent}`;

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
//   index: its place in the run, the same for every try of it (`flowEarlier`)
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
    id: flowAgentId(task.id, agent),
    task: task.id,
    run,
    agent,
    index: a.index,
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

// An agent that was opened, when the run's list names its id no more. Claude Code gives
// an agent a new id each time it starts it again (2.1.328 @45697182: every try, at the
// same `index`, under the label "… (retry 1)", "… (throttle-retry)" or "… (after usage
// limit)"), and while the run waits for the usage limit it puts a row with no id at all
// in the agent's place (@45708186: no `agentId`, no `startedAt`, no `attempt`; `state:
// "start"`, `queuedAt`), for up to a day. The id that was opened then names an earlier
// try of that agent: it does not run, and its file is still on Claude's machine.
// `was`: what `flowAgent` last answered for the id. The same entry, ended (one at work
// was cut short), with
//   earlier  { says, next }: that it is an earlier try and what became of the agent, in
//            words; the id of the try the list names now, or '': what a click opens
// Null while the list names the id, and where it has no row of that `index` (nothing is
// known of the agent then: a list cut short says nothing of the rows it lacks).
export function flowEarlier(task, was) {
  const rows = Array.isArray(task?.workflow) ? task.workflow : [];
  const agents = rows.filter(row => row && typeof row === 'object' && row.type === 'workflow_agent');
  if (!was || task?.id !== was.task || agents.some(row => row.agentId === was.agent)) return null;
  const now = agents.find(row => row.index === was.index);
  if (!now) return null;
  const live = taskRuns(task.status);
  const next = named(now.agentId, AGENT_ID);
  const wait = taskWaits(task);
  const tries = amount(now.attempt);
  const why = AGAIN[now.lastAttemptReason] ?? '';
  const label = oneLine(word(now.label), 120);
  const became = next
    ? `The agent was started again${label && label !== was.label ? ` as "${label}"` : ''}${
        tries > 1 ? `: attempt ${tries}${why ? ` (${why})` : ''}` : ''
      }.`
    : agentState(now, live) !== 'queued'

      ? 'The agent was not started again.'
      : wait
        ? waitTells(wait)
        : 'The agent waits to be started again.';
  return {
    ...was,
    state: was.running ? 'stopped' : was.state,
    running: false,
    status: was.running ? 'stopped' : was.status,
    earlier: { says: `An earlier try of "${was.label}". ${became}`, next },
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
export function workflowGroups(d) {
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
        .map(a => agentLine(a, live, Boolean(d.waits)));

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
export function workflowOutcome(d) {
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
export function workflowResult(report) {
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
