// tools/test.sh node test/q17-flow.test.mjs
// A workflow's words, pass 17, by what Claude Code 2.1.328 itself does (the offsets are
// bytes in its text: tools/reviews/findings.md, 17Q).
// 17Q2 with 17B2: "paused". Pass 16 took it for work that is held and may go on: it kept
// the run with what runs, with its Stop, its agents as they stood. In 2.1.328 a pause is
// an end: only a workflow gets it, by the terminal; it comes as `task_updated {status:
// "paused", end_time}` with nothing after it; it never goes on (a resume is a new call, a
// new task); Claude Code's own list has it settled (@28090839), its Stop refused, and
// leaves it out of `background_tasks_changed` (@25202559). So here: it has ended
// (tasks.js `taskRuns`), by its own word.
// 17B3: `total_paused_ms`. Claude Code writes it for one kind of task only, an in-process
// teammate (an agent in the background whose permission asks waited, its status staying
// "running"), and takes it off that agent's time. The store kept it and nothing read it:
// the clocks counted the waits. A task's clocks count from its start plus that time
// (tasks.js `taskSince`), and the time an ended one took is less by it (`taskTook`).
// 17Q1: an agent of a workflow that is open in "Background work" was found by its id in
// the run's list, and Claude Code changes that id under the reader: every try of an
// agent gets a new one (@45697182; the same `index`, the label "… (retry 1)", "…
// (throttle-retry)" or "… (after usage limit)"), and while the run waits for the usage
// limit the agent's row is one with no id at all (@45708186), for up to a day. The open
// entry vanished with its steps and "Read again", and the earlier try's file, still on
// Claude's machine, could not be opened. The entry stays now, as what it is: an earlier
// try (workflow.js `flowEarlier`, sheets.js `flowEntry`), not running, its steps read by
// its own id, with a line for what became of the agent and a way to the new try.
// Left by h17: "Background work" said "waiting" of a run that waits for the usage limit,
// and not until when, which the run's row says ("resets in 1h 30m"). The entry says the
// same, by the row's own helper (workflow.js `resetsIn`), and counts down by itself.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { click, elements, ids as idsOf, texts, theme } from './stubs/tree.mjs';

// (A moment after the recorded run's 465th line: its clocks count from their own starts.)
const clock = holdClock(1_795_346_560_000);

await import('../mod/main.js');
const { closeSheet, sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState, tasksShown } = await import('../mod/store.js');
const { taskPaused, taskRuns, taskSince, taskTook } = await import('../mod/tasks.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts, ids } = await import('../mod/rowparts.js');
const { flowAgent, flowAgentId, flowEarlier, taskWaits } = await import('../mod/workflow.js');
const { toolRow } = await import('../mod/transcript.js');

const NOW = clock.now;
const SECONDS = Math.floor(NOW / 1000);

const A = (index, more) => ({
  type: 'workflow_agent',
  index,
  phaseIndex: 1,
  phaseTitle: 'Read',
  label: `ag${index}`,
  agentId: `a${index}`,
  ...more,
});
// One agent in each state a run that goes on can have.
const AGENTS = [
  A(1, { state: 'done' }),
  A(2, { state: 'progress', startedAt: NOW - 5000 }),
  A(3, { state: 'start', queuedAt: NOW - 100 }),
  A(4, { state: 'error', error: 'boom' }),
  A(5, { state: 'error', skipped: true, error: 'skipped by user' }),
  A(6, { state: 'error', blocked: true, error: 'needs ag4' }),
];

// A conversation, line by line; `at`: the moment of a line (else one ms after the last).
function conversation() {
  const state = createState();
  let seq = 0;
  const log = (d, k = 'c', at = NOW + seq + 1) =>
    apply(state, { s: (seq += 1), t: at, k, d });
  const c = {
    state,
    log,
    call: (id, name, input) =>
      log({
        type: 'assistant',
        uuid: `a-${id}`,
        message: {
          id: `m-${id}`,
          role: 'assistant',
          content: [{ type: 'tool_use', id, name, input }],
        },
      }),
    answer: (id, result) =>
      log({
        type: 'user',
        uuid: `u-${id}`,
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: id, content: 'started' },
          ],
        },
        tool_use_result: result,
      }),
    started: (id, task, kind, more = {}) =>
      log({
        type: 'system',
        subtype: 'task_started',
        task_id: task,
        tool_use_id: id,
        task_type: kind,
        description: 'd',
        ...more,
      }),
    listed: (...tasks) =>
      log({
        type: 'system',
        subtype: 'background_tasks_changed',
        tasks: tasks.map(([task_id, task_type]) => ({
          task_id,
          task_type,
          description: 'd',
        })),
      }),
    updated: (task, patch, at) =>
      log(
        { type: 'system', subtype: 'task_updated', task_id: task, patch },
        'c',
        at
      ),
    said: id => describe(state.tools.get(id), '/w', null),
    entry: task => tasksShown(state).list.find(t => t.id === task) ?? null,
  };
  return c;
}

// One workflow that runs: its call, the call's answer (the run's own id), Claude Code's
// list of the background, the task and the list of its agents.
function running() {
  const c = conversation();
  c.call('t1', 'Workflow', { script: 'x()' });
  c.answer('t1', { taskId: 'w1', taskType: 'local_workflow', runId: 'wf_1' });
  c.listed(['w1', 'local_workflow']);
  c.started('t1', 'w1', 'local_workflow');
  const progress = more =>
    c.log({
      type: 'system',
      subtype: 'task_progress',
      task_id: 'w1',
      tool_use_id: 't1',
      ...more,
    });
  progress({
    workflow_progress: [
      { type: 'workflow_phase', index: 1, title: 'Read' },
      ...AGENTS,
    ],
  });
  return {
    ...c,
    progress,
    row: () => c.state.tools.get('t1'),
    task: () => c.state.tasks.get('w1'),
    lines: () =>
      bodyParts(c.state.tools.get('t1'), c.said('t1'), 'x', {})
        .parts.find(p => p.type === 'workflow')
        .groups.flatMap(g => g.agents),
  };
}

// -- 17Q2, 17B2 -----------------------------------------------------------------------------------

test('17Q2: "paused" is an end, by a word of its own: tasks.js', () => {
  assert.equal(taskRuns('paused'), false);
  assert.equal(taskPaused('paused'), true);
  for (const word of [undefined, '', 'pending', 'running'])
    assert.equal(taskRuns(word), true, String(word));
  for (const word of ['completed', 'failed', 'killed', 'stopped', 'archived']) {
    assert.equal(taskRuns(word), false, word);
    assert.equal(taskPaused(word), false, word);
  }
});

test('17Q2: a pause as 2.1.328 writes it ends the run: "paused" on its row, no clock, the time up to end_time, its unfinished agents "stopped"', () => {
  const w = running();
  assert.match(w.said('t1').meta, / · running$/);
  assert.equal(w.said('t1').since, w.task().startedAt);
  // (`task_updated {status: "paused", end_time}` and nothing else: no news, no last list.)
  w.updated(
    'w1',
    { status: 'paused', end_time: w.task().startedAt + 754_000 },
    NOW + 755_000
  );
  const d = w.said('t1');
  assert.equal(d.meta, '1/6 agents done · 1 failed · 1 blocked · paused');
  assert.equal(d.running, false, 'ended');
  assert.equal(d.error, '', 'and no failure');
  assert.equal(d.since, null);
  assert.equal(d.paused, undefined, 'no state of its own: an end, by its word');
  assert.equal(
    d.under,
    '12m 34s',
    'how long it took, up to the end Claude Code named'
  );
  assert.equal(d.open, false, 'folded, as a run that ended');
  // Its agents as those of any run that ended: what had not ended, ended with it.
  assert.deepEqual(
    w.lines().map(a => [a.state, a.since]),
    ['done', 'stopped', 'stopped', 'failed', 'skipped', 'blocked'].map(
      state => [state, null]
    )
  );
  assert.deepEqual(
    AGENTS.map(a => flowAgent(w.task(), 'wf_1', a.agentId)).map(a => [
      a.state,
      a.running,
    ]),
    ['done', 'stopped', 'stopped', 'failed', 'skipped', 'blocked'].map(
      state => [state, false]
    )
  );
  // (It waits for nothing, whatever it waited for before.)
  w.task().limitWait = SECONDS + 3600;
  assert.equal(taskWaits(w.task()), null);
});

test('17Q2: a pause that names no end: the time from its start to the word of the pause', () => {
  const w = running();
  w.updated('w1', { status: 'paused' }, w.task().startedAt + 61_000);
  assert.equal(w.said('t1').under, '1m 1s');
});

test('17Q2: "Background work" lists a paused run with what ended, as "paused": no Stop, not counted, whether Claude Code\'s list still names it or not', () => {
  for (const named of [true, false]) {
    const w = running();
    assert.deepEqual(
      tasksShown(w.state).running.map(t => t.id),
      ['w1']
    );
    w.updated('w1', { status: 'paused', end_time: NOW + 60_000 });
    // (Claude Code lists what runs or waits to begin: a paused run is in no later list.)
    if (!named) w.listed();
    const shown = tasksShown(w.state);
    const entry = shown.list.find(t => t.id === 'w1');
    assert.deepEqual(
      [entry.live, entry.status],
      [false, 'paused'],
      `named: ${named}`
    );
    assert.deepEqual(shown.running, [], 'the header counts what runs');
    assert.ok(
      entry.endedAt,
      'it ended then: listed by that moment, newest first'
    );
    // The process ends: its word stays (it had ended; nothing of it was cut then).
    w.log({ type: 'exit', code: 0 }, 'b');
    assert.equal(w.task().status, 'paused');
    assert.equal(w.entry('w1').status, 'paused');
    assert.match(w.said('t1').meta, / · paused$/);
  }
});

// (2.1.328 pauses none of these: the word is the schema's, for any task.)
test('17B2: a command, a watch and an agent that are paused have ended, by that word', () => {
  const c = conversation();
  c.call('b1', 'Bash', { command: 'sleep 90', run_in_background: true });
  c.answer('b1', { backgroundTaskId: 'tb' });
  c.started('b1', 'tb', 'local_bash', { is_backgrounded: true });
  c.call('m1', 'Monitor', { command: 'tail -f x' });
  c.started('m1', 'tm', 'monitor', { is_backgrounded: true });
  c.call('g1', 'Agent', {
    prompt: 'p',
    description: 'look',
    run_in_background: true,
  });
  c.answer('g1', { isAsync: true, agentId: 'tg', status: 'async_launched' });
  c.started('g1', 'tg', 'local_agent', { is_backgrounded: true });
  // (One that Claude waits for: its call has no answer.)
  c.call('g2', 'Agent', { prompt: 'p', description: 'wait' });
  c.started('g2', 'th', 'local_agent');
  c.listed(['tb', 'local_bash'], ['tm', 'monitor'], ['tg', 'local_agent']);
  assert.deepEqual(
    ['b1', 'm1', 'g1', 'g2'].map(id => c.said(id).meta),
    ['background', 'watching', 'background', '']
  );
  assert.equal(tasksShown(c.state).running.length, 4);
  for (const task of ['tb', 'tm', 'tg', 'th'])
    c.updated(task, { status: 'paused' });
  assert.deepEqual(
    ['b1', 'm1', 'g1', 'g2'].map(id => c.said(id).meta),
    ['background · paused', 'paused', 'paused', 'paused']
  );
  assert.deepEqual(
    [c.said('b1').running, c.said('g1').running],
    [false, false]
  );
  assert.deepEqual(tasksShown(c.state).running, []);
  for (const task of ['tb', 'tm', 'tg', 'th']) {
    const entry = c.entry(task);
    assert.deepEqual(
      [Boolean(entry.live), Boolean(entry.running), entry.status],
      [false, false, 'paused'],
      task
    );
  }
});

// -- drawn: the real run (fixtures/workflow.jsonl), while its two agents work ---------------------

const LINES = fs
  .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const AT_WORK = 465; // both agents of the first phase at work

// A pane on the real run as it stood then, its row open; `far`: what the far side answers.
async function pane(far = {}) {
  const side = farSide(far);
  const { v, cx } = await realPane();
  const state = createState();
  for (const line of LINES) if (line.s <= AT_WORK) apply(state, line);
  state.session.id ??= 'a-conversation';
  v.session.state = state;
  const row = () => v.session.state.tools.get(TOOL);
  const name = ids.tool(v.key, row());
  v.open.set(name, true);
  const w = {
    v,
    cx,
    side,
    row,
    name,
    task: () => v.session.state.tasks.get(TASK),
    sheet: () => texts(sheetView(v, theme)),
    can: id => idsOf(sheetView(v, theme)).includes(id),
    clocks: () => w.sheet().filter(text => /^running \d/.test(text)),
    inRow: () => texts(toolRow(v, row(), 0)),
    counting: () => w.inRow().filter(text => /\b\d+s$/.test(text)),
    glyphs: (id = TOOL) =>
      elements(toolRow(v, v.session.state.tools.get(id), 0))
        .filter(el => el.kind === 'svg')
        .map(el => String(el.args[0]).split('/').pop())
        .filter(file => file === 'spinner.svg' || file === 'clock.svg'),
    tick: async () => {
      sheetTick(v, cx);
      await cx.settle();
    },
    log: d => logged(v, cx, 'c', d),
    progress: more =>
      w.log({
        type: 'system',
        subtype: 'task_progress',
        task_id: TASK,
        tool_use_id: TOOL,
        ...more,
      }),
  };
  return w;
}
// The same with "Background work" open over it.
async function watching(far) {
  const w = await pane(far);
  await w.v.runLocal('tasks', '', w.cx);
  await w.cx.settle();
  await w.tick();
  return w;
}

test('17Q2 drawn: a paused run in "Background work": "paused", no clock, no Stop, not in the header\'s count; its row an ended row', async () => {
  const w = await watching();
  const { v } = w;
  const header = () =>
    texts(v.header(theme)).filter(text => / running$/.test(text));
  // While it runs: a clock in its line, Stop, the header's count, a spinner on the row.
  assert.equal(w.clocks().length, 1);
  assert.equal(w.sheet().includes('paused'), false);
  assert.deepEqual([...v.kept.tasks.clocks.keys()], [`list:${TASK}`]);
  assert.ok(w.can(`${v.key}-task-stop-0`));
  assert.deepEqual(header(), ['1 running']);
  assert.deepEqual(w.glyphs(), ['spinner.svg']);
  assert.ok(w.counting().length >= 3, JSON.stringify(w.counting()));

  w.log({
    type: 'system',
    subtype: 'task_updated',
    task_id: TASK,
    patch: { status: 'paused', end_time: Date.now() },
  });
  await w.tick();
  assert.deepEqual(w.clocks(), []);
  assert.equal(
    w.sheet().filter(text => text === 'paused').length,
    1,
    JSON.stringify(w.sheet().slice(0, 12))
  );
  // (Its word is no alarm: the person paused it. Dim, where "stopped" and "failed" are red.)
  const word = elements(sheetView(v, theme)).find(el =>
    el.calls.some(([name, args]) => name === 'child' && args[0] === 'paused')
  );
  assert.equal(word.calls.find(([name]) => name === 'text_color')[1][0], 'dim');
  assert.equal(
    w.can(`${v.key}-task-stop-0`),
    false,
    'Claude Code refuses to stop it: no Stop'
  );
  assert.deepEqual(header(), []);
  assert.deepEqual([...v.kept.tasks.clocks.keys()], []);
  // The row: an ended row's mark (no spinner, no clock), its word, nothing counting,
  // its two agents at work "stopped".
  assert.deepEqual(w.glyphs(), []);
  assert.ok(
    w.inRow().some(text => / · paused$/.test(text)),
    JSON.stringify(w.inRow())
  );
  v.open.set(w.name, true);
  // (What stands there is the time it took, up to its end: nine seconds.)
  assert.deepEqual(w.counting(), ['9s']);
  assert.equal(
    w.inRow().filter(text => text === 'stopped').length,
    2,
    JSON.stringify(w.inRow())
  );
  assert.equal(w.inRow().includes('running'), false);
  // Time passes and nothing counts.
  for (let i = 0; i < 3; i += 1) {
    w.cx.elapse(1000);
    await w.tick();
  }
  assert.deepEqual(w.clocks(), []);
  assert.deepEqual(w.counting(), ['9s']);
  assert.equal(w.sheet().filter(text => text === 'paused').length, 1);
  v.session.close();
});

test('17B2 drawn: a paused command, a paused agent and a paused run: no spinner turns on any of the three rows', async () => {
  const w = await pane();
  const { v } = w;
  const call = (id, name, input) =>
    w.log({
      type: 'assistant',
      uuid: `a-${id}`,
      message: {
        id: `m-${id}`,
        role: 'assistant',
        content: [{ type: 'tool_use', id, name, input }],
      },
    });
  const answer = (id, result) =>
    w.log({
      type: 'user',
      uuid: `u-${id}`,
      message: {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: id, content: 'started' }],
      },
      tool_use_result: result,
    });
  const started = (id, task, kind) =>
    w.log({
      type: 'system',
      subtype: 'task_started',
      task_id: task,
      tool_use_id: id,
      task_type: kind,
      description: 'd',
      is_backgrounded: true,
    });
  call('b1', 'Bash', { command: 'sleep 900', run_in_background: true });
  answer('b1', { backgroundTaskId: 'tb' });
  started('b1', 'tb', 'local_bash');
  call('g1', 'Agent', {
    prompt: 'p',
    description: 'look',
    run_in_background: true,
  });
  answer('g1', { isAsync: true, agentId: 'tg', status: 'async_launched' });
  started('g1', 'tg', 'local_agent');
  const ROWS = ['b1', 'g1', TOOL];
  assert.deepEqual(
    ROWS.map(id => w.glyphs(id)),
    [['spinner.svg'], ['spinner.svg'], ['spinner.svg']]
  );
  for (const task of ['tb', 'tg', TASK])
    w.log({
      type: 'system',
      subtype: 'task_updated',
      task_id: task,
      patch: { status: 'paused' },
    });
  assert.deepEqual(
    ROWS.map(id => w.glyphs(id)),
    [[], [], []]
  );
  for (const id of ROWS)
    assert.ok(
      texts(toolRow(v, v.session.state.tools.get(id), 0)).some(text =>
        /(^| · )paused$/.test(text)
      ),
      id
    );
  v.session.close();
});

// -- 17B3 -----------------------------------------------------------------------------------------

test('17B3: a task\'s clock counts from its start plus the time it was held; without the field, from its start', () => {
  assert.equal(taskSince({ startedAt: NOW }), NOW);
  assert.equal(taskSince({ startedAt: NOW, total_paused_ms: 600_000 }), NOW + 600_000);
  for (const odd of [0, -5, null, undefined, 'x', NaN])
    assert.equal(taskSince({ startedAt: NOW, total_paused_ms: odd }), NOW, String(odd));
  assert.equal(taskSince({}), null);
  assert.equal(taskSince(null), null);
  // An ended one: the time it took is less by it.
  assert.equal(taskTook({ startedAt: NOW, end_time: NOW + 660_000 }), 660_000);
  assert.equal(taskTook({ startedAt: NOW, end_time: NOW + 660_000, total_paused_ms: 600_000 }), 60_000);
  assert.equal(taskTook({ startedAt: NOW, end_time: NOW + 1000, total_paused_ms: 600_000 }), null);
});

test('17B3: the store\'s task: the row\'s clock starts later by `total_paused_ms`, and a paused run took less by it', () => {
  const w = running();
  const began = w.task().startedAt;
  assert.equal(w.said('t1').since, began);
  w.updated('w1', { total_paused_ms: 600_000 });
  assert.equal(w.task().total_paused_ms, 600_000, 'the store keeps it');
  assert.equal(w.said('t1').since, began + 600_000);
  w.updated('w1', { status: 'paused', end_time: began + 660_000 });
  assert.equal(w.said('t1').under, '1m 0s');
});

test('17B3 drawn: "Background work" counts a teammate\'s time without the time its asks waited', async () => {
  farSide();
  const { v, cx } = await realPane();
  const log = d => logged(v, cx, 'c', d);
  for (const id of ['tt', 'tu']) {
    log({
      type: 'system',
      subtype: 'task_started',
      task_id: id,
      task_type: 'in_process_teammate',
      description: `teammate ${id}`,
      is_backgrounded: true,
    });
  }
  log({
    type: 'system',
    subtype: 'background_tasks_changed',
    tasks: ['tt', 'tu'].map(task_id => ({ task_id, task_type: 'in_process_teammate', description: `teammate ${task_id}` })),
  });
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  const tick = async () => {
    sheetTick(v, cx);
    await cx.settle();
  };
  const clocks = () => texts(sheetView(v, theme)).filter(text => /^running \d/.test(text));
  // Eleven minutes on, ten of which the first one's permission asks waited.
  cx.elapse(660_000);
  log({ type: 'system', subtype: 'task_updated', task_id: 'tt', patch: { total_paused_ms: 600_000 } });
  await tick();
  assert.deepEqual(clocks(), ['running 1m 0s', 'running 11m 0s']);
  cx.elapse(5000);
  await tick();
  assert.deepEqual(clocks(), ['running 1m 5s', 'running 11m 5s']);
  // Where the kit takes no view for a clock the pane draws the words itself: the same.
  v.kept.tasks.plain = true;
  v.kept.tasks.clocks.clear();
  await tick();
  assert.deepEqual([...v.kept.tasks.clocks.keys()], []);
  assert.deepEqual(clocks(), ['running 1m 5s', 'running 11m 5s']);
  v.session.close();
});

// -- 17Q1 -----------------------------------------------------------------------------------------

// The rows Claude Code 2.1.328 puts in an agent's place (`was`: the row it replaces).
// While the run waits for the usage limit (@45708186): whole, with no `agentId`, no
// `startedAt`, no `attempt`.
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
// A try after that one (@45697182): a new id, the same index, the label with what the
// try is, which try it is and why.
const retryRow = (was, agentId, suffix, attempt, reason, more = {}) => ({
  ...was,
  label: `${was.label} (${suffix})`,
  agentId,
  attempt,
  lastAttemptReason: reason,
  startedAt: Date.now(),
  state: 'start',
  ...more,
});
const LIMIT = 'Paused · continues after the usage limit resets at 3:30pm';

test('17Q1: flowEarlier: what became of an agent whose id the list names no more, by its index', () => {
  const w = running();
  const was = flowAgent(w.task(), 'wf_1', 'a2');
  assert.deepEqual([was.index, was.state, was.running], [2, 'running', true]);
  const now = row =>
    w.progress({
      workflow_progress: [{ type: 'workflow_phase', index: 1, title: 'Read' }, ...AGENTS.map(a => (a.index === 2 ? row : a))],
    });
  // While the list names it: nothing to say (`flowAgent` answers).
  assert.equal(flowEarlier(w.task(), was), null);

  // The run waits for the usage limit: the row has no id.
  now(waitRow(AGENTS[1]));
  assert.equal(flowAgent(w.task(), 'wf_1', 'a2'), null);
  w.task().limitWait = SECONDS + 3600;
  let e = flowEarlier(w.task(), was);
  assert.deepEqual(
    [e.id, e.agent, e.run, e.label, e.state, e.running, e.status],
    [was.id, 'a2', 'wf_1', 'ag2', 'stopped', false, 'stopped']
  );
  assert.deepEqual(e.earlier, {
    says: 'An earlier try of "ag2". The agent waits for the usage limit, and is started again when the limit resets.',
    next: '',
  });
  // … held for a login: no reset brings it back.
  w.task().summary = 'Paused · login changed · continue it from the terminal';
  assert.equal(
    flowEarlier(w.task(), was).earlier.says,
    'An earlier try of "ag2". The run is held because the login changed: continue it from the terminal.'
  );
  // … it waits for a place only.
  w.task().summary = 'working';
  w.task().limitWait = 0;
  assert.equal(flowEarlier(w.task(), was).earlier.says, 'An earlier try of "ag2". The agent waits to be started again.');

  // Started again: a new id at the same index.
  now(retryRow(AGENTS[1], 'a2b', 'after usage limit', 2, 'throttled'));
  e = flowEarlier(w.task(), was);
  assert.deepEqual(e.earlier, {
    says: 'An earlier try of "ag2". The agent was started again as "ag2 (after usage limit)": attempt 2 (throttled).',
    next: 'a2b',
  });
  assert.deepEqual([e.state, e.running], ['stopped', false]);
  now(retryRow(AGENTS[1], 'a2c', 'retry 2', 3, 'user-retry'));
  assert.equal(
    flowEarlier(w.task(), was).earlier.says,
    'An earlier try of "ag2". The agent was started again as "ag2 (retry 2)": attempt 3 (you retried).'
  );
  // (An id that names no file is none.)
  now(retryRow(AGENTS[1], '../x', 'retry 3', 4, 'stalled'));
  assert.equal(flowEarlier(w.task(), was).earlier.next, '');

  // The run is over and the agent never began again.
  now(waitRow(AGENTS[1]));
  w.updated('w1', { status: 'killed' });
  assert.deepEqual(flowEarlier(w.task(), was).earlier, {
    says: 'An earlier try of "ag2". The agent was not started again.',
    next: '',
  });
  // One that had ended keeps how it ended.
  const done = { ...was, state: 'done', running: false, status: 'completed' };
  assert.deepEqual(
    [flowEarlier(w.task(), done).state, flowEarlier(w.task(), done).status],
    ['done', 'completed']
  );
  // No row of its index at all (a list that was cut): nothing is known of it.
  w.task().workflow = w.task().workflow.filter(row => row.index !== 2 || row.type !== 'workflow_agent');
  assert.equal(flowEarlier(w.task(), was), null);
});

// The real run's files (fixtures/workflow-run/), read by the daemon's own reader, as
// test/wf17-agent.test.mjs does.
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
const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-q17-'));
process.on('exit', () => fs.rmSync(STATE, { recursive: true, force: true }));
// A page of an agent's file as the helper answers it, for what `steps …` was asked with.
function page(args) {
  const option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : '');
  const asked = ['--agent', '--before', '--limit', '--tool', '--run'].map(option);
  const key = JSON.stringify(asked);
  if (!pages.has(key))
    pages.set(
      key,
      JSON.parse(
        execFileSync(
          'python3',
          ['-I', '-S', '-c', DRIVER, new URL('../mod/bridge.py', import.meta.url).pathname, new URL('workflow-run', FIXTURES).pathname, ...asked],
          { env: { ...process.env, XDG_STATE_HOME: STATE }, timeout: 20000 }
        ).toString()
      )
    );
  return pages.get(key);
}

// read-b of the real run at work, opened from the run's row: the first `upTo()` steps
// of its file are there to read (an agent the fixture does not have: no file).
async function opened(upTo, fails = () => false) {
  const w = await pane({
    bridge: {
      steps: args => {
        if (fails()) return new Error('ssh: no route');
        const whole = page(args);
        return { ...whole, steps: (whole.steps ?? []).slice(0, upTo()) };
      },
    },
  });
  click(toolRow(w.v, w.row(), 0), `${w.name}-wf-2`, w.cx);
  await w.cx.settle();
  await w.tick();
  const b = () => w.task().workflow.find(row => row.type === 'workflow_agent' && row.index === 2);
  return {
    ...w,
    b,
    was: b().agentId,
    // The run's list as it stands, with another row for read-b; `more`: what the word
    // says beside it.
    says: (row, more = {}) =>
      w.progress({
        workflow_progress: w.task().workflow.map(old => (old === b() ? row : old)),
        ...more,
      }),
    has: text => w.sheet().some(said => said.includes(text)),
    asked: () => w.side.ran().filter(what => what.startsWith('steps ')),
    ticks: async n => {
      for (let i = 0; i < n; i += 1) {
        w.cx.elapse(1000);
        await w.tick();
      }
    },
    kept: () => w.v.kept.tasks,
  };
}
const TRY = 'An earlier try of "read-b".';
const STEP = 'select:Workflow'; // its third step's call
const LATER = 'because the Workflow tool is not accessible in this session.'; // its last words

test('17Q1 drawn: the run waits for the usage limit while an agent is open: its entry stays, an earlier try, its steps read by the id it had', async () => {
  let upTo = 3;
  const w = await opened(() => upTo);
  const { v } = w;
  const mine = flowAgentId(TASK, w.was);
  assert.equal(w.kept().open, mine);
  assert.equal(w.has(STEP), true);
  // At work: the run's clock, the agent's in its line and in the sheet's head.
  assert.equal(w.clocks().length, 3);
  assert.equal(w.has('earlier try'), false);
  const first = w.asked().length;

  // The row as 2.1.328 writes it at a usage-limit wait, with the word of the wait.
  upTo = 5;
  w.says(waitRow(w.b()), {
    summary: LIMIT,
    usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 },
  });
  assert.equal(w.b().agentId, undefined, 'the list names the id no more');
  await w.tick();
  // The entry is there, open, under its run, and says what it is.
  assert.equal(w.kept().open, mine);
  assert.equal(w.sheet().filter(text => text === 'earlier try').length, 1, JSON.stringify(w.sheet().slice(0, 14)));
  assert.equal(
    w.has(`${TRY} The agent waits for the usage limit, and is started again when the limit resets.`),
    true,
    JSON.stringify(w.sheet().slice(0, 14))
  );
  // Its steps are in sight, and were read once more by the id it had: its last ones.
  const again = w.asked().slice(first);
  assert.equal(again.length, 1, JSON.stringify(again));
  assert.match(again[0], new RegExp(` --agent ${w.was} `));
  assert.match(again[0], / --run \S+/);
  assert.equal(w.has(STEP), true);
  assert.equal(w.has(LATER), true);
  // Nothing counts: the run waits, the try does not run. Nor later.
  assert.deepEqual(w.clocks(), []);
  assert.deepEqual([...w.kept().clocks.keys()], []);
  assert.equal(w.can(`${v.key}-task-stop-open`), false);
  await w.ticks(3);
  assert.deepEqual(w.clocks(), []);
  assert.equal(w.asked().length, first + 1, 'read once at its end, as any agent that ended');
  // No new try yet: nothing to open.
  assert.equal(
    idsOf(sheetView(v, theme)).some(id => id.includes('-task-try-open-')),
    false
  );
  // The run's row: the agent waits, and its line opens nothing (it has no id).
  // (17C5: by the word the run's line and "Background work" have for the wait.)
  assert.ok(w.inRow().includes('waiting'), JSON.stringify(w.inRow()));
  assert.equal(w.inRow().includes('queued'), false);

  // The limit reset: the agent is started again, a new id at the same index.
  w.says(retryRow({ ...w.b(), model: 'claude-haiku-4-5@20251001' }, 'a0000000000000002', 'after usage limit', 2, 'throttled'), {
    summary: 'working',
  });
  await w.tick();
  assert.equal(w.kept().open, mine);
  assert.equal(w.sheet().filter(text => text === 'earlier try').length, 1);
  assert.equal(
    w.has(`${TRY} The agent was started again as "read-b (after usage limit)": attempt 2 (throttled).`),
    true,
    JSON.stringify(w.sheet().slice(0, 14))
  );
  assert.equal(w.has(LATER), true, 'the earlier try is still to read');
  // (The run counts again; the earlier try does not.)
  assert.equal(w.clocks().length, 1);
  assert.deepEqual([...w.kept().clocks.keys()], [`list:${TASK}`]);
  // The row's line says which try runs now, and why.
  assert.ok(
    w.inRow().some(text => / · attempt 2 \(throttled\)/.test(text) || /^attempt 2 \(throttled\)/.test(text)),
    JSON.stringify(w.inRow())
  );

  // The run ends: the entry is what it was.
  w.log({
    type: 'system',
    subtype: 'task_notification',
    task_id: TASK,
    tool_use_id: TOOL,
    status: 'completed',
    summary: 'done',
    workflow_progress: w.task().workflow.map(row => (row === w.b() ? { ...row, state: 'done', durationMs: 900 } : row)),
  });
  w.log({ type: 'system', subtype: 'background_tasks_changed', tasks: [] });
  await w.ticks(2);
  assert.equal(w.kept().open, mine);
  assert.equal(w.sheet().filter(text => text === 'earlier try').length, 1);
  assert.equal(w.has(`${TRY} The agent was started again as "read-b (after usage limit)": attempt 2 (throttled).`), true);
  assert.equal(w.has(LATER), true);
  assert.deepEqual(w.clocks(), []);
  v.session.close();
});

test('17Q1 drawn: an agent that stalled is tried again under a new id: the open entry is the earlier try, and a click opens the new one', async () => {
  const w = await opened(() => 3);
  const { v, cx } = w;
  const mine = flowAgentId(TASK, w.was);
  const next = 'a0000000000000002';
  w.says(retryRow(w.b(), next, 'retry 1', 2, 'stalled'));
  await w.tick();
  assert.equal(w.kept().open, mine);
  assert.equal(w.sheet().filter(text => text === 'earlier try').length, 1, JSON.stringify(w.sheet().slice(0, 14)));
  assert.equal(w.has(`${TRY} The agent was started again as "read-b (retry 1)": attempt 2 (stalled).`), true);
  assert.equal(w.has(STEP), true);
  // The run counts; the earlier try does not, in its line or in the head.
  assert.deepEqual([...w.kept().clocks.keys()], [`list:${TASK}`]);
  // The way to the new try: the same entry a click on the row's line opens.
  const button = idsOf(sheetView(v, theme)).find(id => id.includes('-task-try-open-'));
  assert.ok(button, 'a way to the new try');
  assert.ok(texts(sheetView(v, theme)).includes('Open the new try'));
  const before = w.asked().length;
  click(sheetView(v, theme), button, cx);
  await cx.settle();
  await w.tick();
  assert.equal(w.kept().open, flowAgentId(TASK, next));
  assert.deepEqual(w.kept().flow, { task: TASK, agent: next });
  assert.equal(w.has('earlier try'), false);
  assert.ok(w.sheet().includes('read-b (retry 1)'));
  // The new try runs: its clock in its line and in the head, and its own file is asked for.
  assert.deepEqual(
    [...w.kept().clocks.keys()].sort(),
    [`head:${flowAgentId(TASK, next)}`, `list:${TASK}`, `list:${flowAgentId(TASK, next)}`]
  );
  assert.match(w.asked().slice(before).join('\n'), new RegExp(` --agent ${next} `));
  // … and the row's line for the agent opens that same try.
  v.kept.tasks.open = null;
  click(toolRow(v, w.row(), 0), `${w.name}-wf-2`, cx);
  await cx.settle();
  assert.equal(w.kept().open, flowAgentId(TASK, next));
  v.session.close();
});

test('17Q1 drawn: "Read again" of an earlier try reads its own file; a run that ends while the agent waits leaves the entry an earlier try', async () => {
  let fails = false;
  let upTo = 3;
  const w = await opened(
    () => upTo,
    () => fails
  );
  const { v, cx } = w;
  const mine = flowAgentId(TASK, w.was);
  // The far side does not answer while the run begins to wait: the tries at the try's
  // end fail, and the button stays for its last steps.
  fails = true;
  w.says(waitRow(w.b()), { summary: LIMIT, usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 } });
  await w.ticks(5);
  assert.equal(w.sheet().filter(text => text === 'earlier try').length, 1);
  assert.equal(w.has(STEP), true, 'what was read stays');
  assert.equal(w.can(`${v.key}-task-again`), true);
  fails = false;
  upTo = 5;
  const before = w.asked().length;
  click(sheetView(v, theme), `${v.key}-task-again`, cx);
  await cx.settle();
  assert.match(w.asked().slice(before).join('\n'), new RegExp(` --agent ${w.was} `));
  assert.equal(w.has(LATER), true);

  // The person stops the run while it waits: the agent never began again.
  w.log({ type: 'system', subtype: 'task_updated', task_id: TASK, patch: { status: 'killed' } });
  w.log({ type: 'system', subtype: 'background_tasks_changed', tasks: [] });
  await w.ticks(2);
  assert.equal(w.kept().open, mine);
  assert.equal(w.sheet().filter(text => text === 'earlier try').length, 1);
  assert.equal(w.has(`${TRY} The agent was not started again.`), true, JSON.stringify(w.sheet().slice(0, 14)));
  assert.equal(w.has(LATER), true);
  assert.deepEqual(w.clocks(), []);
  // The sheet closed and opened again from the menu: the earlier try is still listed.
  closeSheet(v, cx);
  await cx.settle();
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  assert.equal(w.sheet().filter(text => text === 'earlier try').length, 1);
  assert.equal(w.has(LATER), true);
  v.session.close();
});

// -- left by h17 ----------------------------------------------------------------------------------

test('h17 drawn: "Background work" says until when a run waits, as its row does, and counts down by itself', async () => {
  const w = await watching();
  const { v } = w;
  const waiting = () => w.sheet().filter(text => /^waiting/.test(text));
  assert.deepEqual(waiting(), []);
  w.progress({ summary: LIMIT, usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 } });
  await w.tick();
  assert.deepEqual(waiting(), ['waiting · resets in 1h 30m']);
  assert.ok(
    w.inRow().some(text => /(^| · )waits for the usage limit · resets in 1h 30m$/.test(text)),
    'the same words as the row has'
  );
  // Time passes with no word of Claude Code's: the sheet's own tick says the rest.
  w.cx.elapse(30 * 60000);
  await w.tick();
  assert.deepEqual(waiting(), ['waiting · resets in 1h']);
  w.cx.elapse(59 * 60000 + 30000);
  await w.tick();
  assert.deepEqual(waiting(), ['waiting · resets in 30s']);
  // Past the moment: just that it waits (Claude Code's next word says what is so).
  w.cx.elapse(60000);
  await w.tick();
  assert.deepEqual(waiting(), ['waiting']);
  // Held for a login: no time is said, in the row or here; here it stands alone, so it
  // says why (no reset brings it back).
  w.progress({
    summary: 'Paused · login changed · continue it from the terminal',
    usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 },
  });
  await w.tick();
  assert.deepEqual(waiting(), ['waiting · login changed']);
  // It goes on: its clock again.
  w.progress({ summary: 'working' });
  await w.tick();
  assert.deepEqual(waiting(), []);
  assert.equal(w.clocks().length, 1);
  v.session.close();
});

test('h17 drawn: the sheet asks for a frame when the words of a wait are others, and for none while they stand', async () => {
  const w = await watching();
  const { v, cx } = w;
  w.progress({ summary: LIMIT, usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 } });
  await w.tick();
  // (The clock moved by hand, with none of the pane's own timers: the sheet's tick alone.)
  const ticked = async ms => {
    clock.now += ms;
    const before = cx.notified;
    await w.tick();
    return cx.notified - before;
  };
  // Within the same minute the words stand: no frame.
  assert.equal(await ticked(5000), 0);
  assert.equal(await ticked(1000), 0);
  // A minute on they are others ("1h 29m"): one frame, and none after it.
  assert.equal(await ticked(60000), 1);
  assert.deepEqual(
    w.sheet().filter(text => /^waiting/.test(text)),
    ['waiting · resets in 1h 29m']
  );
  assert.equal(await ticked(1000), 0);
  v.session.close();
});

test('h17 drawn, 18Q1: an opened agent of a run that waits, whose row still runs, is at work: the run\'s entry waits, the agent\'s counts', async () => {
  const w = await opened(() => 3);
  w.progress({ summary: LIMIT, usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 } });
  await w.tick();
  // (The agent kept its row: it is in a long call, or works for another model's limit.
  // Claude Code's agents join the wait one by one, and the row of one that joined has
  // no id: an entry found by its id never waits for the limit.)
  assert.deepEqual(
    w.sheet().filter(text => /^waiting/.test(text)),
    ['waiting · resets in 1h 30m']
  );
  // (Its entry and the head of its steps; the run's own is the one that went.)
  assert.equal(w.clocks().length, 2);
  w.v.session.close();
});
