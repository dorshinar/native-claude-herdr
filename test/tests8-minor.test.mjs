// tools/test.sh node test/tests8-minor.test.mjs
// Small rules of the pure parts that no test held: each could be broken with every test
// still passing (the rows marked "minor" in tools/reviews/mutations-pass5.tsv: T10, T13,
// S04, S15).
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState, tasksShown } from '../mod/store.js';
import { deniedReason, describe } from '../mod/tools.js';

const call = (name, text, more = {}) => ({
  id: 'tool:t',
  kind: 'tool',
  toolId: 't',
  name,
  input: {},
  state: 'done',
  result: { content: text, isError: false, structured: null },
  children: null,
  ...more,
});

// T10
test("what a skill told Claude is cut at its last line's ARGUMENTS, not at the word in the middle of a line of its own", () => {
  const loaded = [
    'Base directory for this skill: /s',
    '',
    '# Deploy',
    '',
    'Pass what follows ARGUMENTS: as the target, when there is one.',
    'Then run it.',
    '',
    'ARGUMENTS: staging',
  ].join('\n');
  const d = describe(
    call('Skill', '', { input: { skill: 'deploy', args: 'staging' }, loaded })
  );
  assert.equal(
    d.text,
    '# Deploy\n\nPass what follows ARGUMENTS: as the target, when there is one.\nThen run it.'
  );
  assert.equal(d.meta, '4 lines');
});

// T13
test('a refusal is cut at the advice that follows it ("IMPORTANT:" after a blank), not at those letters inside a word of the reason', () => {
  const row = call('Bash', '', {
    state: 'denied',
    deniedBy: 'rule',
    deniedWhy:
      'Permission to use Bash has been denied because the rule marks it UNIMPORTANT: skipped. IMPORTANT: You *may* attempt another way.',
  });
  assert.equal(
    deniedReason(row),
    // (rows26, 26S2: the pane's words for who refused, then what was said, quoted.)
    'Refused by a permission rule: "the rule marks it UNIMPORTANT: skipped"'
  );
});

const background = (state, tasks) =>
  apply(state, {
    s: state.seq + 1,
    t: 1000,
    k: 'c',
    d: { type: 'system', subtype: 'background_tasks_changed', tasks },
  });

// S04
test("the session's furniture is not listed as running, though it works outside Claude Code", () => {
  const state = createState();
  background(state, [
    { task_id: 'a', task_type: 'local_bash', description: 'npm test' },
    {
      task_id: 'c',
      task_type: 'mcp_task',
      description: 'index the wiki',
      off_host: true,
    },
    {
      task_id: 'd',
      task_type: 'mcp_task',
      description: 'a watcher of the session',
      off_host: true,
      ambient: true,
    },
  ]);
  assert.deepEqual(
    tasksShown(state).list.map(x => x.id),
    ['a', 'c']
  );
});

// S15
test("what is in the background and not the conversation's own is not listed a second time as an agent's call, nor as ended", () => {
  const state = createState();
  // An agent's call whose task works outside Claude Code, and one that is the
  // session's furniture: each has a row of its call in the conversation.
  const agent = (toolId, task) => ({
    id: `tool:${toolId}`,
    kind: 'tool',
    toolId,
    name: 'Agent',
    rev: 1,
    state: 'running',
    at: 1000,
    input: {
      description: 'Look around',
      prompt: 'Look',
      subagent_type: 'Explore',
    },
    children: [],
    task: { id: task, status: 'running', startedAt: 2000 },
  });
  state.tools.set('t1', agent('t1', 'far'));
  state.tools.set('t2', agent('t2', 'furniture'));
  // …and a task of before that ended, which the furniture's name is on too.
  state.tasks.set('furniture', {
    id: 'furniture',
    background: true,
    status: 'completed',
    startedAt: 1000,
    endedAt: 1500,
  });
  background(state, [
    {
      task_id: 'far',
      task_type: 'remote_agent',
      description: 'elsewhere',
      off_host: true,
    },
    {
      task_id: 'furniture',
      task_type: 'local_agent',
      description: 'furniture',
      ambient: true,
    },
  ]);
  const { list } = tasksShown(state);
  assert.deepEqual(
    list.map(x => [x.id, Boolean(x.live), Boolean(x.elsewhere)]),
    [['far', true, true]],
    'once, as what works elsewhere; the furniture not at all'
  );
});
