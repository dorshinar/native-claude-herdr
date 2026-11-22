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
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { elements, ids as idsOf, texts, theme } from './stubs/tree.mjs';

// (A moment after the recorded run's 465th line: its clocks count from their own starts.)
const clock = holdClock(1_795_346_560_000);

await import('../mod/main.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState, tasksShown } = await import('../mod/store.js');
const { taskPaused, taskRuns, taskSince, taskTook } = await import('../mod/tasks.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts, ids } = await import('../mod/rowparts.js');
const { flowAgent, taskWaits } = await import('../mod/workflow.js');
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

test('17Q2: "paused" is an end, and the one word that is held: tasks.js', () => {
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
  v.session.close();
});
