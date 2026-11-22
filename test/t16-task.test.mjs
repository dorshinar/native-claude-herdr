// tools/test.sh node test/t16-task.test.mjs
// 16C1: "a task still runs" was written four times (tools.js `taskEnded`, workflow.js
// `flowAgent`, store.js `stopTasks` and `runs`), and all four took "paused" for an end:
// a paused run's row read "… · paused" with every agent at work "stopped", while
// "Background work" listed the run as running, with a clock. One rule now (tasks.js
// `taskRuns`), asked by the four: a paused task has not ended. It is held and may go on.
//   - the four agree on every word `task_updated` has, on the store's own, on none and on
//     one nobody knows;
//   - a paused workflow: its row says "paused" and counts no time, its agents stand as
//     they stood (not "stopped"), "Background work" lists it with what runs and its Stop,
//     and says "paused" where the clock was; it goes on as it was when it is resumed.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { elements, ids as idsOf, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState, tasksShown } = await import('../mod/store.js');
const { taskPaused, taskRuns } = await import('../mod/tasks.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts, ids } = await import('../mod/rowparts.js');
const { flowAgent } = await import('../mod/workflow.js');
const { toolRow } = await import('../mod/transcript.js');

const NOW = 1_800_000_000_000;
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
const STOOD = ['done', 'running', 'queued', 'failed', 'skipped', 'blocked'];

// A conversation with one workflow that runs: its call, the call's answer (the run's own
// id), Claude Code's list of the background, the task and the list of its agents.
function running() {
  const state = createState();
  let seq = 0;
  const log = (d, k = 'c') =>
    apply(state, { s: (seq += 1), t: NOW + seq, k, d });
  log({
    type: 'assistant',
    uuid: 'a-1',
    message: {
      id: 'm1',
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 't1',
          name: 'Workflow',
          input: { script: 'x()' },
        },
      ],
    },
  });
  log({
    type: 'user',
    uuid: 'u-1',
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 't1', content: 'started' }],
    },
    tool_use_result: {
      taskId: 'w1',
      taskType: 'local_workflow',
      runId: 'wf_1',
    },
  });
  log({
    type: 'system',
    subtype: 'background_tasks_changed',
    tasks: [{ task_id: 'w1', task_type: 'local_workflow', description: 'd' }],
  });
  log({
    type: 'system',
    subtype: 'task_started',
    task_id: 'w1',
    tool_use_id: 't1',
    task_type: 'local_workflow',
    description: 'd',
  });
  log({
    type: 'system',
    subtype: 'task_progress',
    task_id: 'w1',
    tool_use_id: 't1',
    workflow_progress: [
      { type: 'workflow_phase', index: 1, title: 'Read' },
      ...AGENTS,
    ],
  });
  return {
    state,
    log,
    row: () => state.tools.get('t1'),
    task: () => state.tasks.get('w1'),
  };
}
const updated = status => ({
  type: 'system',
  subtype: 'task_updated',
  task_id: 'w1',
  patch: { status },
});
const said = row => describe(row, '/w', null);
const lines = row =>
  bodyParts(row, said(row), 'x', {})
    .parts.find(p => p.type === 'workflow')
    .groups.flatMap(g => g.agents);

// Every word a task's status is said in: `task_updated`'s six
// (ref/protocol/system.task_updated.txt), "stopped" (the store's word for "killed", and a
// `task_notification`'s own), none at all, and one no Claude Code has yet.
const WORDS = {
  none: [undefined, true],
  empty: ['', true],
  pending: ['pending', true],
  running: ['running', true],
  paused: ['paused', true],
  completed: ['completed', false],
  failed: ['failed', false],
  killed: ['killed', false],
  stopped: ['stopped', false],
  unknown: ['archived', false],
};

test("the words of ref/protocol's task_updated are the ones held here", () => {
  const schema = fs.readFileSync(
    new URL('../ref/protocol/system.task_updated.txt', import.meta.url),
    'utf8'
  );
  const words = JSON.parse(/status:B\((\[[^\]]*\])\)/.exec(schema)[1]);
  assert.deepEqual(words.sort(), [
    'completed',
    'failed',
    'killed',
    'paused',
    'pending',
    'running',
  ]);
  for (const word of words)
    assert.ok(
      Object.values(WORDS).some(([w]) => w === word),
      word
    );
});

for (const [name, [word, runs]] of Object.entries(WORDS))
  test(`a task whose status is ${name}: ${runs ? 'it runs' : 'it ended'}, for the row, its agents, "Background work" and the end of the process alike`, () => {
    // (The word as it stands on the task, put there by hand: the store writes "stopped"
    // for a "killed" that comes by the wire.)
    const made = () => {
      const w = running();
      if (word === undefined) delete w.task().status;
      else w.task().status = word;
      return w;
    };
    assert.equal(taskRuns(word), runs, 'tasks.js');
    {
      // tools.js `taskEnded`: the row.
      const w = made();
      assert.equal(said(w.row()).running, runs, "the run's row");
    }
    {
      // workflow.js `flowAgent`: an agent at work is "running" while the run goes on.
      const w = made();
      const agent = flowAgent(w.task(), 'wf_1', 'a2');
      assert.equal(
        agent.state,
        runs ? 'running' : 'stopped',
        'an agent at work'
      );
      assert.equal(agent.running, runs);
    }
    {
      // store.js `tasksShown`, once Claude Code lists it no more: among what ended, or not.
      const w = made();
      w.state.background = [];
      const entry = tasksShown(w.state).list.find(t => t.id === 'w1');
      assert.equal(Boolean(entry), !runs, 'listed as ended');
    }
    {
      // store.js `stopTasks`: what had not ended when the process went, ended with it.
      const w = made();
      w.log({ type: 'exit', code: 0 }, 'b');
      assert.equal(w.task().status, runs ? 'stopped' : word);
      assert.equal(Boolean(w.task().endedAt), runs);
    }
  });

test('only "paused" is held', () => {
  for (const [word] of Object.values(WORDS))
    assert.equal(taskPaused(word), word === 'paused');
});

test('a paused workflow: its row says so, counts no time, and its agents stand as they stood', () => {
  const w = running();
  const before = said(w.row());
  assert.match(before.meta, / · running$/);
  assert.equal(before.since, w.task().startedAt);
  assert.deepEqual(
    lines(w.row()).map(a => a.state),
    STOOD
  );
  assert.equal(lines(w.row())[1].since, NOW - 5000);
  const words = lines(w.row()).map(a => a.right);

  w.log(updated('paused'));
  const d = said(w.row());
  assert.equal(d.meta, '1/6 agents done · 1 failed · 1 blocked · paused');
  assert.equal(d.running, true, 'not ended');
  assert.equal(d.paused, true);
  assert.equal(d.error, '');
  // No clock, on the row or beside an agent: nothing of the run works.
  assert.equal(d.since, null);
  assert.deepEqual(
    lines(w.row()).map(a => a.since),
    [null, null, null, null, null, null]
  );
  // Its agents as they stood: none "stopped".
  assert.deepEqual(
    lines(w.row()).map(a => a.state),
    STOOD
  );
  assert.deepEqual(
    lines(w.row()).map(a => a.right),
    words
  );
  // … and the same in what "Background work" opens of each.
  assert.deepEqual(
    AGENTS.map(a => flowAgent(w.task(), d.runId, a.agentId).state),
    STOOD
  );
  assert.equal(flowAgent(w.task(), d.runId, 'a2').running, true);

  // It goes on: as before.
  w.log(updated('running'));
  const after = said(w.row());
  assert.match(after.meta, / · running$/);
  assert.equal(after.paused, false);
  assert.equal(after.since, w.task().startedAt);
  assert.equal(lines(w.row())[1].since, NOW - 5000);
});

test('a paused workflow in "Background work": with what runs, as "paused"', () => {
  const w = running();
  w.log(updated('paused'));
  const shown = tasksShown(w.state);
  const entry = shown.list.find(t => t.id === 'w1');
  assert.equal(entry.live, true);
  assert.equal(entry.status, 'paused');
  assert.deepEqual(
    shown.running.map(t => t.id),
    ['w1']
  );
  // Ended while it was held (the person's Stop): it ends as any other.
  w.log(updated('killed'));
  w.log({ type: 'system', subtype: 'background_tasks_changed', tasks: [] });
  const ended = tasksShown(w.state).list.find(t => t.id === 'w1');
  assert.equal(ended.live, false);
  assert.equal(ended.status, 'stopped');
  assert.match(said(w.row()).meta, / · stopped$/);
  assert.deepEqual(
    lines(w.row()).map(a => a.state),
    ['done', 'stopped', 'stopped', 'failed', 'skipped', 'blocked']
  );
});

// (No Claude Code is known to pause any of these: the word is the schema's, for any task.)
test('a command, an agent and a watch that are paused say so, and have not ended', () => {
  const state = createState();
  let seq = 0;
  const log = d => apply(state, { s: (seq += 1), t: NOW + seq, k: 'c', d });
  const call = (id, name, input) =>
    log({
      type: 'assistant',
      uuid: `a-${id}`,
      message: {
        id: `m-${id}`,
        role: 'assistant',
        content: [{ type: 'tool_use', id, name, input }],
      },
    });
  const started = (id, task, kind) =>
    log({
      type: 'system',
      subtype: 'task_started',
      task_id: task,
      tool_use_id: id,
      task_type: kind,
      description: 'd',
      is_backgrounded: true,
    });
  const paused = task =>
    log({
      type: 'system',
      subtype: 'task_updated',
      task_id: task,
      patch: { status: 'paused' },
    });
  call('b1', 'Bash', { command: 'sleep 90', run_in_background: true });
  started('b1', 'tb', 'local_bash');
  call('m1', 'Monitor', { command: 'tail -f x' });
  started('m1', 'tm', 'monitor');
  call('g1', 'Agent', {
    prompt: 'p',
    description: 'look',
    run_in_background: true,
  });
  started('g1', 'tg', 'local_agent');
  const meta = id => describe(state.tools.get(id), '/w', null).meta;
  assert.deepEqual([meta('b1'), meta('m1')], ['background', 'watching']);
  for (const task of ['tb', 'tm', 'tg']) paused(task);
  assert.equal(meta('b1'), 'background · paused');
  assert.equal(describe(state.tools.get('b1'), '/w', null).running, true);
  assert.equal(meta('m1'), 'paused');
  assert.match(meta('g1'), /(^| · )paused$/);
  // The agent's entry in "Background work": it runs, and its word is "paused" (no clock).
  const entry = tasksShown(state).list.find(t => t.id === 'tg');
  assert.deepEqual([entry.running, entry.status], [true, 'paused']);
});

// -- drawn: the real run (fixtures/workflow.jsonl), paused while its two agents work -------------

const LINES = fs
  .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const AT_WORK = 465; // both agents of the first phase at work

test('drawn: "Background work" says "paused" where the clock counted, and keeps Stop; the row counts no time', async () => {
  farSide();
  const { v, cx } = await realPane();
  const state = createState();
  for (const line of LINES) if (line.s <= AT_WORK) apply(state, line);
  state.session.id ??= 'a-conversation';
  v.session.state = state;
  const row = () => v.session.state.tools.get(TOOL);
  const name = ids.tool(v.key, row());
  v.open.set(name, true);
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  const sheet = () => texts(sheetView(v, theme));
  const clocks = () => sheet().filter(text => /^running \d/.test(text));
  const inRow = () => texts(toolRow(v, row(), 0));
  const tick = async () => {
    sheetTick(v, cx);
    await cx.settle();
  };
  await tick();

  // While it runs: a clock in its line, Stop, and a clock on the row and beside each agent.
  assert.equal(clocks().length, 1);
  assert.equal(sheet().includes('paused'), false);
  assert.ok(idsOf(sheetView(v, theme)).includes(`${v.key}-task-stop-0`));
  assert.deepEqual([...v.kept.tasks.clocks.keys()], [`list:${TASK}`]);
  const glyphs = () =>
    elements(toolRow(v, row(), 0))
      .filter(el => el.kind === 'svg')
      .map(el => String(el.args[0]).split('/').pop());
  assert.equal(glyphs().includes('spinner.svg'), true, glyphs().join(' '));
  const counted = inRow().filter(text => /\b\d+s$/.test(text));
  assert.ok(
    counted.length >= 3,
    `the row and its two agents count: ${JSON.stringify(counted)}`
  );

  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'task_updated',
    task_id: TASK,
    patch: { status: 'paused' },
  });
  await tick();
  assert.deepEqual(clocks(), []);
  assert.equal(sheet().filter(text => text === 'paused').length, 1);
  // The row's mark: held, not at work (a spinner would turn over a run that stands).
  assert.deepEqual(glyphs().filter(name => name === 'spinner.svg' || name === 'clock.svg'), ['clock.svg']);
  assert.ok(
    idsOf(sheetView(v, theme)).includes(`${v.key}-task-stop-0`),
    'Stop stays'
  );
  assert.deepEqual(
    [...v.kept.tasks.clocks.keys()],
    [],
    'no clock is kept for it'
  );
  assert.ok(
    inRow().some(text => / · paused$/.test(text)),
    JSON.stringify(inRow())
  );
  assert.deepEqual(
    inRow().filter(text => /\b\d+s$/.test(text)),
    []
  );
  // Its agents as they stood: at work, not "stopped".
  assert.equal(inRow().filter(text => text === 'running').length, 2);
  assert.equal(inRow().includes('stopped'), false);

  // It goes on: the clocks again.
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'task_updated',
    task_id: TASK,
    patch: { status: 'running' },
  });
  await tick();
  assert.equal(clocks().length, 1);
  assert.equal(sheet().includes('paused'), false);
  assert.equal(
    inRow().filter(text => /\b\d+s$/.test(text)).length,
    counted.length
  );
});
