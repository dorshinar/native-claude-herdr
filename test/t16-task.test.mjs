// tools/test.sh node test/t16-task.test.mjs
// 16C1: "a task still runs" was written four times (tools.js `taskEnded`, workflow.js
// `flowAgent`, store.js `stopTasks` and `runs`), and all four took "paused" for an end:
// a paused run's row read "… · paused" with every agent at work "stopped", while
// "Background work" listed the run as running, with a clock. One rule now (tasks.js
// `taskRuns`), asked by the four.
//   - the four agree on every word `task_updated` has, on the store's own, on none and on
//     one nobody knows;
//   - a paused task: pass 16 took it for held ("not ended, may go on"); by what Claude
//     Code 2.1.328 does it is an end (17Q2: tasks.js says why). What a paused run, a
//     paused command, agent and watch say and show is pinned once, where that rule's
//     tests are: test/q17-flow.test.mjs (the four tests that stood here too went, 17C6).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const { apply, createState, tasksShown } = await import('../mod/store.js');
const { taskPaused, taskRuns } = await import('../mod/tasks.js');
const { describe } = await import('../mod/tools.js');
const { flowAgent } = await import('../mod/workflow.js');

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
const said = row => describe(row, '/w', null);

// Every word a task's status is said in: `task_updated`'s six
// (ref/protocol/system.task_updated.txt), "stopped" (the store's word for "killed", and a
// `task_notification`'s own), none at all, and one no Claude Code has yet.
const WORDS = {
  none: [undefined, true],
  empty: ['', true],
  pending: ['pending', true],
  running: ['running', true],
  paused: ['paused', false],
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

test('taskPaused answers to one word, "paused"', () => {
  for (const [word] of Object.values(WORDS))
    assert.equal(taskPaused(word), word === 'paused');
});
