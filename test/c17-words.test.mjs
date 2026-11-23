// tools/test.sh node test/c17-words.test.mjs
// Words that are said in one place, pass 17.
// 17C4: whether a task has ended is tasks.js `taskRuns`, for every kind of task and every
// word. Two places still asked of "paused" alone, left from when a pause was "held": an
// agent Claude waits for whose task had failed or was stopped, its call not yet answered,
// stood in "Background work" as running, with a counting clock, and its row said nothing.
// 17C5: the usage-limit wait is worded once (workflow.js), for the run's row, its agents'
// lines, the entry of one agent in "Background work" and the line of an earlier try.
import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState, tasksShown } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { taskRuns } = await import('../mod/tasks.js');

const NOW = 1_800_000_000_000;

// A conversation as the store reads it, a line at a time.
function conversation() {
  const state = createState();
  let seq = 0;
  const log = (d, k = 'c', at = NOW + seq) =>
    apply(state, { s: (seq += 1), t: at, k, d });
  return {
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
    updated: (task, patch) =>
      log({ type: 'system', subtype: 'task_updated', task_id: task, patch }),
    said: id => describe(state.tools.get(id), '/w', null),
    entry: task => tasksShown(state).list.find(t => t.id === task) ?? null,
  };
}

// -- 17C4 -----------------------------------------------------------------------------------------

// An agent Claude waits for: its call has no answer yet.
function awaited() {
  const c = conversation();
  c.call('g', 'Agent', { prompt: 'p', description: 'wait' });
  c.started('g', 'th', 'local_agent');
  assert.equal(c.said('g').meta, '');
  assert.deepEqual(
    [c.entry('th').running, c.entry('th').status],
    [true, 'running']
  );
  return c;
}

// [the word Claude Code says, the word of its entry and of its row]
for (const [said, word] of [
  ['failed', 'failed'],
  ['killed', 'stopped'],
  ['paused', 'paused'],
])
  test(`17C4: an agent Claude waits for whose task is "${said}" has ended, by that word, in "Background work" and on its row`, () => {
    const c = awaited();
    c.updated('th', { status: said });
    assert.equal(
      taskRuns(c.state.tasks.get('th').status),
      false,
      'the one rule'
    );
    const entry = c.entry('th');
    assert.deepEqual(
      [Boolean(entry.live), entry.running, entry.status],
      [false, false, word]
    );
    assert.equal(tasksShown(c.state).running.length, 0);
    assert.equal(c.said('g').meta, word);
  });

test("17C4: …one whose task finished is not running either, and its row waits for the call's own mark", () => {
  const c = awaited();
  c.updated('th', { status: 'completed' });
  assert.deepEqual(
    [c.entry('th').running, c.entry('th').status],
    [false, 'completed']
  );
  assert.equal(c.said('g').meta, '');
});

test('17C4: …and while its task runs or waits to begin, or says nothing, it runs', () => {
  for (const status of ['running', 'pending', undefined]) {
    const c = awaited();
    if (status) c.updated('th', { status });
    assert.deepEqual(
      [c.entry('th').running, c.entry('th').status],
      [true, 'running'],
      String(status)
    );
    assert.equal(c.said('g').meta, '');
  }
});

// -- 17C5 -----------------------------------------------------------------------------------------

const { bodyParts } = await import('../mod/rowparts.js');
const { flowAgent, flowEarlier, taskWaits, waitSays, waitStands } = await import('../mod/workflow.js');

const SECONDS = Math.floor(NOW / 1000);
const HOUR = 5400;
const LIMIT = 'Paused · continues after the usage limit resets at 3pm';
const LOGIN = 'Paused · login changed · continue it from the terminal';
const A = (index, more) => ({
  type: 'workflow_agent',
  index,
  phaseIndex: 1,
  phaseTitle: 'Read',
  label: `read-${index}`,
  agentId: `a${index}`,
  ...more,
});
const AGENTS = [
  A(1, { state: 'done', durationMs: 4000 }),
  A(2, { state: 'progress', startedAt: NOW - 5000 }),
  A(3, { state: 'start', queuedAt: NOW - 100 }),
  A(4, { state: 'error', error: 'no such file' }),
];

// One workflow that runs, its four agents done, at work, waiting their turn and failed.
function running() {
  const c = conversation();
  c.call('t1', 'Workflow', { script: 'x()' });
  c.log({
    type: 'user',
    uuid: 'u-t1',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'started' }] },
    tool_use_result: { taskId: 'w1', taskType: 'local_workflow', runId: 'wf_1' },
  });
  c.started('t1', 'w1', 'local_workflow');
  const progress = more =>
    c.log({ type: 'system', subtype: 'task_progress', task_id: 'w1', tool_use_id: 't1', ...more });
  progress({ workflow_progress: [{ type: 'workflow_phase', index: 1, title: 'Read' }, ...AGENTS] });
  return {
    ...c,
    progress,
    task: () => c.state.tasks.get('w1'),
    lines: () =>
      bodyParts(c.state.tools.get('t1'), c.said('t1'), 'x', {})
        .parts.find(p => p.type === 'workflow')
        .groups.flatMap(g => g.agents),
  };
}

test('17C5: the wait in words: one place, the three shapes of it', () => {
  const until = { login: false, until: NOW + HOUR * 1000 };
  const timeless = { login: false, until: null };
  const login = { login: true, until: null };
  assert.deepEqual(
    [until, timeless, login].map(waitSays),
    [
      'waits for the usage limit',
      'waits for the usage limit to reset',
      'the login changed: continue it from the terminal',
    ]
  );
  assert.deepEqual(
    [until, timeless, login, null].map(wait => waitStands(wait, NOW)),
    ['waiting · resets in 1h 30m', 'waiting', 'waiting · login changed', 'waiting']
  );
  // (A time that is past is no time to say.)
  assert.equal(waitStands(until, NOW + 2 * HOUR * 1000), 'waiting');
});

test('17C5, 18Q1: an agent of a run that waits reads "waiting" on the row where it has not begun or joined the wait; one still at work keeps its word and its clock; one that ended keeps its word', () => {
  const run = running();
  assert.deepEqual(
    run.lines().map(a => [a.state, a.right]),
    [
      ['done', '4s'],
      ['running', 'running'],
      ['queued', 'queued'],
      ['failed', 'failed'],
    ]
  );
  run.progress({ usage_limit_wait: { resets_at: SECONDS + HOUR }, summary: LIMIT });
  assert.match(run.said('t1').meta, / · waiting$/);
  // (Its state is as it was: the dot and the counts go by that.) Claude Code's agents
  // join the wait one by one, each as its own request is refused, and the row of one
  // that joined has no start: the one whose row still runs is at work (2.1.328).
  assert.deepEqual(
    run.lines().map(a => [a.state, a.right, a.since]),
    [
      ['done', '4s', null],
      ['running', 'running', NOW - 5000],
      ['queued', 'waiting', null],
      ['failed', 'failed', null],
    ]
  );
  // "Background work" says the same of the one that waits, with the time (it stands
  // alone there).
  const wait = taskWaits(run.task());
  assert.equal(flowAgent(run.task(), 'wf_1', 'a2').running, true);
  assert.equal(waitStands(wait, NOW).split(' · ')[0], run.lines()[2].right);
  // The one at work joins: Claude Code puts a row with no id and no start in its place.
  run.progress({
    workflow_progress: [
      { type: 'workflow_phase', index: 1, title: 'Read' },
      ...AGENTS.map(a => (a.index === 2 ? { type: 'workflow_agent', index: 2, phaseIndex: 1, label: 'read-2', queuedAt: NOW, state: 'start' } : a)),
    ],
    usage_limit_wait: { resets_at: SECONDS + HOUR },
    summary: LIMIT,
  });
  assert.deepEqual(
    run.lines().map(a => [a.state, a.right, a.since]),
    [
      ['done', '4s', null],
      ['queued', 'waiting', null],
      ['queued', 'waiting', null],
      ['failed', 'failed', null],
    ]
  );
  run.progress({
    workflow_progress: [{ type: 'workflow_phase', index: 1, title: 'Read' }, ...AGENTS],
    usage_limit_wait: { resets_at: SECONDS + HOUR },
    summary: LIMIT,
  });
  // It goes on: the words of before.
  run.progress({ summary: 'working' });
  assert.deepEqual(
    run.lines().map(a => a.right),
    ['4s', 'running', 'queued', 'failed']
  );
});

test('17C5: the line of an earlier try says the wait in the same words as the run\'s row', () => {
  const run = running();
  const was = flowAgent(run.task(), 'wf_1', 'a2');
  // (While the run waits, Claude Code puts a row with no id in the agent's place.)
  const waitingRow = { ...AGENTS[1], agentId: undefined, startedAt: undefined, state: 'start', queuedAt: NOW };
  const rows = [{ type: 'workflow_phase', index: 1, title: 'Read' }, AGENTS[0], waitingRow, AGENTS[2], AGENTS[3]];
  const says = () => flowEarlier(run.task(), was).earlier.says;
  run.progress({ usage_limit_wait: { resets_at: SECONDS + HOUR }, summary: LIMIT, workflow_progress: rows });
  assert.equal(
    says(),
    `An earlier try of "read-2". The agent ${waitSays(taskWaits(run.task()))}, and is started again when the limit resets.`
  );
  assert.equal(says(), 'An earlier try of "read-2". The agent waits for the usage limit, and is started again when the limit resets.');
  run.progress({ usage_limit_wait: { resets_at: SECONDS + HOUR }, summary: LOGIN, workflow_progress: rows });
  assert.equal(says(), `An earlier try of "read-2". The run is held because ${waitSays(taskWaits(run.task()))}.`);
  assert.equal(
    says(),
    'An earlier try of "read-2". The run is held because the login changed: continue it from the terminal.'
  );
  run.progress({ summary: 'working', workflow_progress: rows });
  assert.equal(says(), 'An earlier try of "read-2". The agent waits to be started again.');
});

// -- 17C7 -----------------------------------------------------------------------------------------

const { endDid, endWord } = await import('../mod/tasks.js');

test('17C7: how a task ended is said by one table (tasks.js): the word beside it, and the words in a sentence', () => {
  // [status, the word beside it, in a sentence]
  for (const [status, word, did] of [
    ['completed', 'finished', 'finished'],
    ['failed', 'failed', 'failed'],
    ['stopped', 'stopped', 'was stopped'],
    // (No news of an end says these: said as they are; a sentence has "finished".)
    ['paused', 'paused', 'finished'],
    ['killed', 'killed', 'finished'],
    ['archived', 'archived', 'finished'],
    ['', '', 'finished'],
    [undefined, undefined, 'finished'],
    // (A word that is a name of every object is no row of the table.)
    ['constructor', 'constructor', 'finished'],
    ['__proto__', '__proto__', 'finished'],
  ])
    assert.deepEqual([endWord(status), endDid(status)], [word, did], String(status));
});

test('17C7: the row of a task, "Background work" and the line of its end say that table\'s words', () => {
  for (const [status, word, line] of [
    ['completed', 'finished', 'Background command "d" finished'],
    ['failed', 'failed', 'Background command "d" failed'],
    ['stopped', 'stopped', 'Background command "d" was stopped'],
  ]) {
    const c = conversation();
    c.call('b', 'Bash', { command: 'sleep 90', run_in_background: true });
    c.log({
      type: 'user',
      uuid: 'u-b',
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'b', content: 'started' }] },
      tool_use_result: { backgroundTaskId: 'tb' },
    });
    c.started('b', 'tb', 'local_bash', { is_backgrounded: true });
    c.log({
      type: 'system',
      subtype: 'task_notification',
      task_id: 'tb',
      tool_use_id: 'b',
      status,
      output_file: '',
      summary: 'd',
    });
    assert.equal(c.said('b').meta, `background · ${word}`, status);
    assert.equal(c.entry('tb').status, status);
    const notes = c.state.items.filter(row => row.kind === 'notice').map(row => row.text);
    assert.ok(notes.includes(line), JSON.stringify(notes));
  }
});
