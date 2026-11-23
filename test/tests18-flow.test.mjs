// tools/test.sh node test/tests18-flow.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), the rows of a
// workflow and of the background's tasks that no test held:
// 18T1 (h06, h07): sheets.js `flowEntry` shows the answer it kept for an agent as that
//   agent's earlier try only where it is the answer of the agent that is open, in the
//   run the call names now: either half could go and nothing was red.
// 18T8 (s09): a second "paused" word for one task moved the moment it ended: the first
//   pause's moment stands (store.js).
// 18T12 (w11, w16, t07): the words of an earlier try ("started again" names the new try
//   only where its label is another; a wait with no time says "then", not "when the limit
//   resets"), and a task that took no time at all has none to say (tasks.js `taskTook`).
// The pane on the real run and `opened` are test/q17-flow.test.mjs's own (it exports
// nothing: a test file), copied small.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { click, texts, theme } from './stubs/tree.mjs';

// (A moment after the recorded run's 465th line: its clocks count from their own starts.)
const clock = holdClock(1_795_346_560_000);

await import('../mod/main.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { taskTook } = await import('../mod/tasks.js');
const { ids } = await import('../mod/rowparts.js');
const { flowAgent, flowAgentId, flowEarlier } = await import('../mod/workflow.js');
const { toolRow } = await import('../mod/transcript.js');

const NOW = clock.now;

// -- the real run (fixtures/workflow.jsonl), while its two agents work ----------------------------

const LINES = fs
  .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const AT_WORK = 465; // both agents of the first phase at work

// The real run's files (fixtures/workflow-run/), read by the daemon's own reader.
const FIXTURES = new URL('../fixtures/', import.meta.url);
const DRIVER = [
  'import importlib.util, json, sys',
  'spec = importlib.util.spec_from_file_location("bridge", sys.argv[1])',
  'bridge = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(bridge)',
  'folder, agent, before, limit, tool, run = sys.argv[2:8]',
  'json.dump(bridge.steps_page(folder, agent, before or None, limit or None, tool or None, run=run or None), sys.stdout)',
].join('\n');
const pages = new Map();
const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-tests18-'));
process.on('exit', () => fs.rmSync(STATE, { recursive: true, force: true }));
function page(args) {
  const option = name =>
    args.includes(name) ? args[args.indexOf(name) + 1] : '';
  const asked = ['--agent', '--before', '--limit', '--tool', '--run'].map(
    option
  );
  const key = JSON.stringify(asked);
  if (!pages.has(key))
    pages.set(
      key,
      JSON.parse(
        execFileSync(
          'python3',
          [
            '-I',
            '-S',
            '-c',
            DRIVER,
            new URL('../mod/bridge.py', import.meta.url).pathname,
            new URL('workflow-run', FIXTURES).pathname,
            ...asked,
          ],
          { env: { ...process.env, XDG_STATE_HOME: STATE }, timeout: 20000 }
        ).toString()
      )
    );
  return pages.get(key);
}

// A pane on the real run as it stood then, its row open, and the agent of `index` opened
// from the run's row.
async function opened(index) {
  const side = farSide({ bridge: { steps: args => page(args) } });
  const { v, cx } = await realPane();
  const state = createState();
  for (const line of LINES) if (line.s <= AT_WORK) apply(state, line);
  state.session.id ??= 'a-conversation';
  v.session.state = state;
  const row = () => v.session.state.tools.get(TOOL);
  const name = ids.tool(v.key, row());
  v.open.set(name, true);
  const task = () => v.session.state.tasks.get(TASK);
  const agents = () =>
    task().workflow.filter(line => line.type === 'workflow_agent');
  const w = {
    v,
    cx,
    side,
    row,
    name,
    task,
    agents,
    agent: at => agents().find(line => line.index === at),
    sheet: () => texts(sheetView(v, theme)),
    drawn: () => toolRow(v, row(), 0),
    tick: async () => {
      sheetTick(v, cx);
      await cx.settle();
    },
    log: d => logged(v, cx, 'c', d),
    // The run's list with other rows for its agents: `rows(old)` answers the row that
    // stands in an agent's place.
    says: (rows, more = {}) =>
      w.log({
        type: 'system',
        subtype: 'task_progress',
        task_id: TASK,
        tool_use_id: TOOL,
        workflow_progress: task().workflow.map(old =>
          old.type === 'workflow_agent' ? rows(old) : old
        ),
        ...more,
      }),
    has: text => w.sheet().some(said => said.includes(text)),
    asked: () => side.ran().filter(what => what.startsWith('steps ')),
    kept: () => v.kept.tasks,
  };
  click(w.drawn(), `${name}-wf-${index}`, cx);
  await cx.settle();
  await w.tick();
  return w;
}

// The row Claude Code 2.1.328 puts in an agent's place while the run waits for the usage
// limit (@45708186): whole, with no `agentId`, no `startedAt`, no `attempt`.
const waitRow = was => ({
  type: 'workflow_agent',
  index: was.index,
  label: was.label,
  phaseIndex: was.phaseIndex,
  phaseTitle: was.phaseTitle,
  model: was.model,
  queuedAt: Date.now(),
  tokens: 13617,
  toolCalls: 1,
  promptPreview: was.promptPreview,
  promptFramed: true,
  lastProgressAt: Date.now(),
  state: 'start',
});
const LIMIT = 'Paused · continues after the usage limit resets at 3:30pm';
const waiting = () => ({
  summary: LIMIT,
  usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 },
});


const EARLIER = 'An earlier try of "read-b".';
const earlierTries = w => w.sheet().filter(text => text === 'earlier try').length;

// -- 18T1 -----------------------------------------------------------------------------------------

test('18T1 (h07): one agent was open, another is opened by a click of a frame drawn before the run began to wait: nothing is known of that one, and the first agent\'s kept answer is not shown as its earlier try', async () => {
  const w = await opened(2);
  const { v, cx } = w;
  const [a, b] = [w.agent(1).agentId, w.agent(2).agentId];
  assert.equal(w.kept().open, flowAgentId(TASK, b));
  assert.equal(w.has('select:Workflow'), true, 'read-b is open, its steps read');
  // The row as it was drawn while both agents had their ids: read-a's line opens read-a.
  const before = w.drawn();
  // The run waits for the usage limit: neither row has an id now.
  w.says(waitRow, waiting());
  await w.tick();
  assert.deepEqual(w.agents().map(row => row.agentId), [undefined, undefined]);
  // (The open one stays, as what it is: the answer kept for it is its own.)
  assert.equal(earlierTries(w), 1, JSON.stringify(w.sheet().slice(0, 14)));
  assert.equal(w.has(EARLIER), true);
  const read = w.asked().length;

  // His click lands on read-a's line of that earlier frame.
  click(before, `${w.name}-wf-1`, cx);
  await cx.settle();
  await w.tick();
  assert.deepEqual(w.kept().flow, { task: TASK, agent: a });
  assert.equal(w.kept().open, flowAgentId(TASK, a));
  // No answer was ever kept for read-a: no entry, and read-b's is not put in its place.
  assert.equal(earlierTries(w), 0, JSON.stringify(w.sheet().slice(0, 14)));
  assert.equal(w.has(EARLIER), false);
  assert.equal(w.has('read-b'.concat(' (')), false);
  assert.equal(w.sheet().includes('Read · workflow agent'), false, 'no agent is listed under the run');
  assert.equal(w.has('select:Workflow'), false, 'read-b\'s steps are not shown under read-a');
  assert.deepEqual(
    w.asked().slice(read).filter(what => what.includes(` --agent ${b} `)),
    [],
    'and read-b\'s file is not read for it'
  );
  v.session.close();
});

test('18T1 (h06): the call comes to name another run while the open agent\'s id is gone from the list: the answer kept under the first run is no earlier try of this one', async () => {
  const w = await opened(2);
  const { v } = w;
  const b = w.agent(2).agentId;
  const RUN = 'wf_e2b287e4-384';
  assert.equal(describe(w.row(), v.cwd, v.home).runId, RUN);
  w.says(old => (old.index === 2 ? waitRow(old) : old), waiting());
  await w.tick();
  // (While the call names the run the answer was kept under: the earlier try, by that run.)
  assert.equal(earlierTries(w), 1, JSON.stringify(w.sheet().slice(0, 14)));
  const read = w.asked().length;

  // The call's answer, as the log has it at its 449th line, with another run's id.
  const answer = LINES.find(line => line.s === 449).d;
  w.log(JSON.parse(JSON.stringify(answer).replaceAll(RUN, 'wf_0000aaaa-111')));
  await w.tick();
  assert.equal(describe(w.row(), v.cwd, v.home).runId, 'wf_0000aaaa-111');
  assert.equal(w.kept().open, flowAgentId(TASK, b), 'what he opened stays his choice');
  assert.equal(earlierTries(w), 0, JSON.stringify(w.sheet().slice(0, 14)));
  assert.equal(w.has(EARLIER), false);
  assert.deepEqual(w.asked().slice(read), [], 'nothing is read by the first run\'s name');
  v.session.close();
});

// -- the store alone ------------------------------------------------------------------------------

const A = (index, more) => ({
  type: 'workflow_agent',
  index,
  phaseIndex: 1,
  phaseTitle: 'Read',
  label: `ag${index}`,
  agentId: `a${index}`,
  ...more,
});
const AGENTS = [A(1, { state: 'done' }), A(2, { state: 'progress', startedAt: NOW - 5000 })];
// One workflow that runs, line by line (`at`: the moment of a line, else one ms after the
// last): its call, the call's answer, Claude Code's list, the task and its agents.
function running() {
  const state = createState();
  let seq = 0;
  const log = (d, at = NOW + seq + 1) => apply(state, { s: (seq += 1), t: at, k: 'c', d });
  log({
    type: 'assistant',
    uuid: 'a-t1',
    message: { id: 'm-t1', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Workflow', input: { script: 'x()' } }] },
  });
  log({
    type: 'user',
    uuid: 'u-t1',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'started' }] },
    tool_use_result: { taskId: 'w1', taskType: 'local_workflow', runId: 'wf_1' },
  });
  log({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'w1', task_type: 'local_workflow', description: 'd' }] });
  log({ type: 'system', subtype: 'task_started', task_id: 'w1', tool_use_id: 't1', task_type: 'local_workflow', description: 'd' });
  const progress = (rows, more = {}) =>
    log({
      type: 'system',
      subtype: 'task_progress',
      task_id: 'w1',
      tool_use_id: 't1',
      workflow_progress: [{ type: 'workflow_phase', index: 1, title: 'Read' }, ...rows],
      ...more,
    });
  progress(AGENTS);
  return {
    state,
    progress,
    task: () => state.tasks.get('w1'),
    updated: (patch, at) => log({ type: 'system', subtype: 'task_updated', task_id: 'w1', patch }, at),
    said: () => describe(state.tools.get('t1'), '/w', null),
  };
}

// -- 18T8 -----------------------------------------------------------------------------------------

test('18T8 (s09): a pause said twice: the moment of the first stands, and the time the paused run took does not grow', () => {
  const w = running();
  const began = w.task().startedAt;
  w.updated({ status: 'paused' }, began + 61_000);
  assert.equal(w.task().endedAt, began + 61_000);
  assert.equal(taskTook(w.task()), 61_000);
  assert.equal(w.said().under, '1m 1s');
  // The same word again, an hour later (a list read back, a second writer).
  w.updated({ status: 'paused' }, began + 3_661_000);
  assert.equal(w.task().endedAt, began + 61_000, 'the first pause\'s moment');
  assert.equal(taskTook(w.task()), 61_000);
  assert.equal(w.said().under, '1m 1s');
  // … and a third, with other fields beside the word.
  w.updated({ status: 'paused', description: 'd2' }, began + 7_261_000);
  assert.equal(w.task().endedAt, began + 61_000);
  assert.equal(w.said().under, '1m 1s');
});

test('18T8: an end Claude Code names itself (`end_time`) is the one read, and a second pause moves neither', () => {
  const w = running();
  const began = w.task().startedAt;
  w.updated({ status: 'paused', end_time: began + 30_000 }, began + 31_000);
  w.updated({ status: 'paused' }, began + 900_000);
  assert.equal(w.task().endedAt, began + 31_000);
  assert.equal(w.task().end_time, began + 30_000);
  assert.equal(taskTook(w.task()), 30_000);
});

// -- 18T12: tasks.js `taskTook` ------------------------------------------------------------------

test('18T12 (t07): a paused task that took no time, or whose time is not known, has none to say: null, and nothing under its row', () => {
  // Not known: no start, no end, neither a number. (With `>= 0` each of these read "0s".)
  assert.equal(taskTook(null), null);
  assert.equal(taskTook({}), null);
  assert.equal(taskTook({ endedAt: 5000 }), null, 'no start');
  assert.equal(taskTook({ startedAt: 5000 }), null, 'no end');
  assert.equal(taskTook({ startedAt: 5000, endedAt: 'soon' }), null);
  assert.equal(taskTook({ startedAt: 0, endedAt: 5000 }), null, 'a start of 0 is none');
  // Ended in the very millisecond it began: no time to say.
  assert.equal(taskTook({ startedAt: 5000, endedAt: 5000 }), null);
  assert.equal(taskTook({ startedAt: 5000, end_time: 5000, endedAt: 9000 }), null, '`end_time` is read first');
  // Held for as long as it ran, or longer (a clock that went back): none either.
  assert.equal(taskTook({ startedAt: 5000, endedAt: 8000, total_paused_ms: 3000 }), null);
  assert.equal(taskTook({ startedAt: 5000, endedAt: 4000 }), null);
  // (One millisecond is a time.)
  assert.equal(taskTook({ startedAt: 5000, endedAt: 5001 }), 1);

  // On the row: "paused", and no time under it.
  const w = running();
  w.updated({ status: 'paused' }, w.task().startedAt);
  assert.equal(taskTook(w.task()), null);
  assert.match(w.said().meta, / · paused$/);
  assert.equal(w.said().under, '');
  assert.equal(w.said().since, null);
});

// -- 18T12: workflow.js `flowEarlier`, `waitTells` ------------------------------------------------

test('18T12 (w11): an agent started again under the label it had is not said to be started "as" that label; under another label it is', () => {
  const w = running();
  const was = flowAgent(w.task(), 'wf_1', 'a2');
  assert.equal(was.label, 'ag2');
  const now = row => w.progress(AGENTS.map(a => (a.index === 2 ? row : a)));
  const again = more => ({ ...AGENTS[1], agentId: 'a2b', state: 'start', startedAt: NOW, ...more });
  // The same label, a new id: which try it is and why, and no name twice.
  now(again({ attempt: 2, lastAttemptReason: 'stalled' }));
  assert.deepEqual(flowEarlier(w.task(), was).earlier, {
    says: 'An earlier try of "ag2". The agent was started again: attempt 2 (stalled).',
    next: 'a2b',
  });
  // … with nothing said of the try: the plain sentence.
  now(again({}));
  assert.equal(flowEarlier(w.task(), was).earlier.says, 'An earlier try of "ag2". The agent was started again.');
  // … with no label at all.
  now(again({ label: '' }));
  assert.doesNotMatch(flowEarlier(w.task(), was).earlier.says, / as "/);
  // Another label: the new try is named.
  now(again({ label: 'ag2 (retry 1)', attempt: 2, lastAttemptReason: 'stalled' }));
  assert.equal(
    flowEarlier(w.task(), was).earlier.says,
    'An earlier try of "ag2". The agent was started again as "ag2 (retry 1)": attempt 2 (stalled).'
  );
});

test('18T12 (w16): what an earlier try says of a wait: "when the limit resets" only where the wait names a time, "then" where it names none', () => {
  const w = running();
  const was = flowAgent(w.task(), 'wf_1', 'a2');
  const waits = wait =>
    w.progress(
      AGENTS.map(a => (a.index === 2 ? waitRow(a) : a)),
      { summary: LIMIT, usage_limit_wait: wait }
    );
  // A wait as 2.1.328 writes it: until when.
  waits({ resets_at: Math.floor(NOW / 1000) + 5400 });
  assert.equal(w.task().limitWait, Math.floor(NOW / 1000) + 5400);
  assert.equal(
    flowEarlier(w.task(), was).earlier.says,
    'An earlier try of "ag2". The agent waits for the usage limit, and is started again when the limit resets.'
  );
  // A wait that names no time: the reset is said once, in what it waits for.
  const bare = running();
  const had = flowAgent(bare.task(), 'wf_1', 'a2');
  bare.progress(
    AGENTS.map(a => (a.index === 2 ? waitRow(a) : a)),
    { summary: LIMIT, usage_limit_wait: {} }
  );
  assert.equal(bare.task().limitWait, true);
  assert.equal(
    flowEarlier(bare.task(), had).earlier.says,
    'An earlier try of "ag2". The agent waits for the usage limit to reset, and is started again then.'
  );
  // (Held for a login: neither; no reset brings it back.)
  bare.progress(
    AGENTS.map(a => (a.index === 2 ? waitRow(a) : a)),
    { summary: 'Paused · login changed · continue it from the terminal', usage_limit_wait: {} }
  );
  assert.equal(
    flowEarlier(bare.task(), had).earlier.says,
    'An earlier try of "ag2". The run is held because the login changed: continue it from the terminal.'
  );
});
