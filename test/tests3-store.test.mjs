// tools/test.sh node test/tests3-store.test.mjs
// What "Background work" says of an agent, from its call alone (store.js `tasksShown`):
// made-up calls, one for each way an agent's call can stand. The pane's header, the sheet
// and /status all count from this list: an agent listed as running that is not has a clock
// that grows for ever, at every reopening of the pane.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createState, tasksShown } from '../mod/store.js';

// An agent's call as the store keeps it; `more` says how it stands.
const call = (toolId, more = {}) => ({
  kind: 'tool',
  toolId,
  name: 'Agent',
  input: { description: `agent ${toolId}`, subagent_type: 'Explore' },
  state: 'running',
  result: null,
  at: 1000,
  ...more,
});
const answer = (content, structured = null, isError = false) => ({
  content,
  isError,
  structured,
});
// The note Claude gets at once for an agent started in the background.
const launched = agentId =>
  answer('Async agent launched', { isAsync: true, agentId });
const stateOf = (...rows) => {
  const state = createState();
  for (const row of rows) state.tools.set(row.toolId, row);
  return state;
};
const entry = row => {
  const { list } = tasksShown(stateOf(row));
  assert.equal(list.length, 1, `${row.toolId}: listed once`);
  return list[0];
};

// [what, the call, running, status]
const TABLE = [
  ['it runs, Claude waits for it', call('t1'), true, 'running'],
  [
    'it waits for nothing and has not answered',
    call('t2', { state: 'pending' }),
    true,
    'running',
  ],
  [
    'it failed',
    call('t3', { state: 'error', result: answer('boom', null, true) }),
    false,
    'failed',
  ],
  [
    'it finished',
    call('t4', { state: 'done', result: answer('Two files.') }),
    false,
    'completed',
  ],
  // (The turn was stopped before it answered: store.js marks the call, nothing answers.
  // With no task and no step of its own nothing shows that it ran: "interrupted", the
  // word its row has, not "stopped" (4G5: pane6-tasks.test.mjs has the ones that ran).)
  [
    'its turn was stopped, no answer',
    call('t5', { state: 'interrupted' }),
    false,
    'interrupted',
  ],
  [
    'its turn was stopped, and the answer says so',
    call('t6', {
      state: 'interrupted',
      result: answer('[Request interrupted by user for tool use]', null, true),
    }),
    false,
    'interrupted',
  ],
  // Read back from the file: started in the background, and nothing says how it ended.
  [
    'in the background, read back without its task',
    call('t7', { state: 'done', result: launched('bg7') }),
    false,
    null,
  ],
  [
    'in the background, its task runs',
    call('t8', {
      state: 'done',
      result: launched('bg8'),
      task: { id: 'bg8', status: 'running', startedAt: 2000 },
    }),
    true,
    'running',
  ],
  [
    'in the background, its task has no status yet',
    call('t9', { state: 'done', result: launched('bg9'), task: { id: 'bg9' } }),
    true,
    'running',
  ],
  [
    'in the background, its task was stopped',
    call('t10', {
      state: 'done',
      result: launched('bg10'),
      task: { id: 'bg10', status: 'killed', startedAt: 2000, endedAt: 3000 },
    }),
    false,
    'killed',
  ],
  [
    'in the background, its task failed',
    call('t11', {
      state: 'done',
      result: launched('bg11'),
      task: { id: 'bg11', status: 'failed', startedAt: 2000, endedAt: 3000 },
    }),
    false,
    'failed',
  ],
  // Claude waited for it, and Claude Code named its task all the same.
  [
    'waited for, its task ended',
    call('t12', {
      state: 'done',
      result: answer('Done.'),
      task: {
        id: 'task12',
        status: 'completed',
        startedAt: 2000,
        endedAt: 3000,
      },
    }),
    false,
    'completed',
  ],
];

for (const [what, row, running, status] of TABLE)
  test(`Background work, an agent's call: ${what} → ${running ? 'running' : `not running, ${status ?? 'no word on its end'}`}`, () => {
    const got = entry(row);
    assert.deepEqual(
      {
        running: got.running,
        status: got.status,
        live: got.live,
        kind: got.kind,
      },
      { running, status, live: false, kind: 'local_agent' }
    );
    // What the header counts is the same list.
    assert.equal(tasksShown(stateOf(row)).running.length, running ? 1 : 0);
    assert.equal(
      got.row,
      row,
      'the entry has its call: the sheet shows the steps from it'
    );
  });

test("Background work: an agent's entry is named by its task, else by the agent, else by its call", () => {
  const id = row => entry(row).id;
  assert.equal(id(call('t1')), 't1');
  assert.equal(
    id(call('t2', { state: 'done', result: launched('bg2') })),
    'bg2'
  );
  assert.equal(
    id(
      call('t3', {
        state: 'done',
        result: launched('bg3'),
        task: { id: 'task3' },
      })
    ),
    'task3'
  );
});

test("Background work: what an agent used is its task's word, else its answer's, else its calls counted", () => {
  const steps = [
    { kind: 'thinking' },
    { kind: 'tool' },
    { kind: 'text' },
    { kind: 'tool' },
  ];
  // Its task says it.
  assert.deepEqual(
    entry(
      call('t1', {
        state: 'done',
        result: answer('Done.', { totalToolUseCount: 9, totalTokens: 900 }),
        task: {
          id: 'k1',
          status: 'completed',
          usage: { tool_uses: 5, total_tokens: 70 },
        },
        children: steps,
      })
    ).usage,
    { tool_uses: 5, total_tokens: 70 }
  );
  // Read back, one Claude waited for: its answer says it.
  assert.deepEqual(
    entry(
      call('t2', {
        state: 'done',
        result: answer('Done.', { totalToolUseCount: 3, totalTokens: 1200 }),
        children: steps,
      })
    ).usage,
    { tool_uses: 3, total_tokens: 1200 }
  );
  // Read back, one started in the background says nothing: its calls are counted, and
  // its thoughts and words are no calls.
  assert.deepEqual(
    entry(
      call('t3', { state: 'done', result: launched('bg3'), children: steps })
    ).usage,
    { tool_uses: 2, total_tokens: 0 }
  );
  assert.deepEqual(entry(call('t4')).usage, { tool_uses: 0, total_tokens: 0 });
});

test('Background work: a call that did nothing yet is no work to list', () => {
  const none = row =>
    assert.deepEqual(tasksShown(stateOf(row)).list, [], row.toolId);
  none(call('t1', { state: 'streaming' }));
  none(call('t2', { state: 'asking' }));
  none(call('t3', { state: 'pending', waits: true }));
  none(
    call('t4', {
      state: 'denied',
      result: answer('Permission to use Agent was denied', null, true),
    })
  );
  // And another tool's call is no agent, however it stands.
  none(call('t5', { name: 'Bash' }));
  // The older name of the tool is one.
  assert.equal(entry(call('t6', { name: 'Task' })).id, 't6');
});

test('Background work: of the tasks that ended, only background ones are listed; running first, then the newest end', () => {
  const state = stateOf(
    call('late', { at: 5000 }),
    call('early', { at: 4000 }),
    call('old', {
      state: 'done',
      result: answer('Done.'),
      at: 100,
      endedAt: 200,
    }),
    call('new', {
      state: 'error',
      result: answer('boom', null, true),
      at: 300,
      endedAt: 900,
    })
  );
  // A command Claude waited for that ended (not background work), one in the background
  // that ended, and one in the background that still runs but is not the conversation's
  // to list any more (nothing names it under `background`).
  state.tasks.set('fg', {
    id: 'fg',
    kind: 'local_bash',
    status: 'completed',
    endedAt: 950,
  });
  state.tasks.set('bg', {
    id: 'bg',
    kind: 'local_bash',
    background: true,
    status: 'completed',
    endedAt: 600,
  });
  state.tasks.set('going', {
    id: 'going',
    kind: 'local_bash',
    background: true,
    status: 'running',
  });
  const { list, running, unlisted } = tasksShown(state);
  assert.deepEqual(
    list.map(x => [x.id, x.running ?? false, x.status]),
    [
      ['early', true, 'running'],
      ['late', true, 'running'],
      ['new', false, 'failed'],
      ['bg', false, 'completed'],
      ['old', false, 'completed'],
    ]
  );
  assert.deepEqual(
    running.map(x => x.id),
    ['early', 'late']
  );
  assert.equal(unlisted, 0);
});
