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
