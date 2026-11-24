// tools/test.sh node test/rows24-fields.test.mjs
// 24B1: a call's input or structured result that holds a RECORD where a word stands (a
// model's malformed call: Claude Code answers with an error, but the row is drawn from
// the call) said "[object Object]" in the row, and with a `toString` key of its own
// `describe` threw (the row's boundary caught it, and a find read nothing in that row);
// the checklist over the box was handed the record. Every such field goes through
// tools.js `asText` now, and the store keeps a to-do's words only as text.
// The check is the lens' exhaustive one (stubs/rows24-walk.mjs `fields`): EVERY field of
// every real call of the recordings x eleven hostile values, through the store.
// 24B2: the checklist was taken at a TodoWrite's CALL: a list Claude Code refused stood
// over the box until the next one. It is taken at an answer that is no error.
//
// Red before (at e98d8ca): 7 of 7. The first test 494 of its 16,632 runs (72 fields: 48
// that said "[object Object]" in a row or handed a record to the checklist, the rest
// threw); the second 36 of 1,507.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { BAD, HOW, pathsOf, spoil, walker } from './stubs/rows24-walk.mjs';

const { apply, createState } = await import('../mod/store.js');
const { rowTexts } = await import('../mod/rowparts.js');
const { asText, currentTodo, describe, todoText } =
  await import('../mod/tools.js');

test(
  '24B1: every field of every real call x every hostile value: no row says "[object Object]", "undefined" or "NaN", nothing throws',
  { timeout: 120000 },
  () => {
    const w = walker();
    const all = w.fields();
    const red = [];
    let runs = 0;
    for (const field of all)
      for (const how of HOW) {
        runs += 1;
        const flags = w.fieldRun(field, how);
        if (flags.length)
          red.push(
            `${field[0]} line ${field[1]} .${field[2].join('.')} ${how}: [${flags[0].flag}] ${flags[0].what.slice(0, 160)}`
          );
      }
    // (The recordings hold some 1,500 such fields: a walk of fewer walked something else.)
    assert.ok(
      all.length > 1400 && runs > 15000,
      `${all.length} fields, ${runs} runs`
    );
    assert.equal(
      red.length,
      0,
      `${red.length} of ${runs} runs:\n${red.slice(0, 12).join('\n')}`
    );
  }
);

// The tools no recording holds, each as a row with every field it reads: [name, input,
// structured, content].
const ROWS = [
  [
    'CronCreate',
    { cron: '*/5 * * * *', prompt: 'look', recurring: true },
    { humanSchedule: 'every 5 minutes', recurring: true },
  ],
  [
    'CronList',
    {},
    { jobs: [{ humanSchedule: 'daily', cron: '0 9 * * *', prompt: 'look' }] },
  ],
  ['CronDelete', { id: 'job-1' }, null],
  [
    'Glob',
    { pattern: '**/*.js', path: '/w/src' },
    {
      filenames: ['/w/a.js', '/w/b.js'],
      numFiles: 2,
      truncated: true,
      totalMatches: 9,
    },
  ],
  [
    'Grep',
    {
      pattern: 'x',
      path: '/w',
      glob: '*.js',
      type: 'js',
      output_mode: 'content',
    },
    {
      mode: 'content',
      content: 'a.js:1:x',
      numLines: 1,
      filenames: [],
      appliedLimit: 5,
      totalLines: 9,
    },
  ],
  [
    'Grep',
    { pattern: 'x' },
    { mode: 'files_with_matches', filenames: ['/w/a.js'], numFiles: 1 },
  ],
  [
    'Grep',
    { pattern: 'x', output_mode: 'count' },
    { mode: 'count', numMatches: 3, content: 'a.js:3' },
  ],
  ['LS', { path: '/w' }, null, '- a.js'],
  [
    'NotebookEdit',
    {
      notebook_path: '/w/n.ipynb',
      cell_id: 'c1',
      new_source: 'x = 1',
      cell_type: 'code',
      edit_mode: 'replace',
    },
    { old_source: 'x = 0', language: 'python', cell_id: 'c1' },
  ],
  [
    'MultiEdit',
    {
      file_path: '/w/a.js',
      edits: [
        { old_string: 'a\nb', new_string: 'a\nc' },
        { old_string: 'd', new_string: 'e' },
      ],
    },
    null,
  ],
  [
    'TaskGet',
    { taskId: '2' },
    {
      task: {
        id: '2',
        subject: 'Walk the cat',
        status: 'in_progress',
        description: 'Around the block',
        blockedBy: ['1'],
        blocks: ['3'],
      },
    },
  ],
  [
    'Monitor',
    { description: 'watch the log', command: 'tail -f log' },
    { taskId: 't1' },
  ],
  [
    'ReadMcpResourceTool',
    { uri: 'file://x', server: 'files' },
    null,
    JSON.stringify({
      contents: [{ text: 'words' }, { mimeType: 'image/png' }],
    }),
  ],
  [
    'ListMcpResourcesTool',
    { server: 'files' },
    null,
    JSON.stringify([{ server: 'files', uri: 'file://x', name: 'x' }]),
  ],
  [
    'ExitWorktree',
    { action: 'remove' },
    {
      action: 'remove',
      worktreePath: '/w/wt',
      discardedFiles: 2,
      discardedCommits: 1,
      message: 'Removed',
    },
  ],
  ['ScheduleWakeup', { stop: true }, { stopped: true, cancelledWakeups: 2 }],
  [
    'BashOutput',
    { bash_id: 'b1' },
    {
      task: { output: 'done', status: 'completed', description: 'make' },
      stdout: 'a',
      stderr: 'b',
      status: 'completed',
      command: 'make',
    },
  ],
  [
    'KillShell',
    { shell_id: 'b1' },
    {
      command: 'make',
      description: 'build',
      task_type: 'local_bash',
      message: 'Stopped',
    },
  ],
  [
    'WebFetch',
    { url: 'https://example.com', prompt: 'title?' },
    { code: 200, result: 'Example' },
  ],
  [
    'ReportFindings',
    {
      findings: [
        {
          file: 'a.js',
          line: 3,
          short_summary: 'Off by one',
          summary: 'The loop ends early.',
          failure_scenario: 'an empty list',
          category: 'bug',
          outcome: 'fixed',
        },
      ],
    },
    null,
  ],
  [
    'mcp__files__read_file',
    { path: '/w/a.js', deep: { more: 1 } },
    null,
    'words',
  ],
  ['SomethingNew', { what: 'this', n: 3 }, { said: 'that' }, 'words'],
];
const rowOf = ([name, input, structured, content = 'ok']) => ({
  id: 'tool:x',
  kind: 'tool',
  toolId: 'x',
  name,
  rev: 1,
  state: 'done',
  input,
  result: { content, isError: false, structured },
});
// What a row says, or the flag of what went wrong.
function says(row) {
  let texts;
  try {
    describe(row, '/w', '/home/u');
    texts = rowTexts(row, { key: 'k', cwd: '/w', home: '/home/u' }).texts;
  } catch (e) {
    return { threw: String(e?.message) };
  }
  return { text: texts.map(t => `${t.name}:${t.text}`).join(' ¦ ') };
}

test('24B1: the tools no recording holds: every field of each as a row x every hostile value', () => {
  const red = [];
  let runs = 0;
  for (const made of ROWS) {
    const plain = says(rowOf(made));
    assert.equal(plain.threw, undefined, `${made[0]} as it is`);
    assert.ok(!BAD.test(plain.text), `${made[0]} as it is: ${plain.text}`);
    const fields = pathsOf(
      { input: made[1], result: { structured: made[2] } },
      3,
      6
    ).filter(p => p.length > 1);
    for (const p of fields)
      for (const how of HOW) {
        runs += 1;
        const row = structuredClone(rowOf(made));
        let holder = row;
        for (const key of p.slice(0, -1)) holder = holder[key];
        if (!holder || typeof holder !== 'object') continue;
        spoil(holder, p[p.length - 1], how);
        const got = says(row);
        if (got.threw || BAD.test(got.text))
          red.push(
            `${made[0]} .${p.join('.')} ${how}: ${got.threw ?? got.text.slice(0, 160)}`
          );
      }
  }
  assert.ok(runs > 1500, `${runs} runs`);
  assert.equal(
    red.length,
    0,
    `${red.length} of ${runs}:\n${red.slice(0, 12).join('\n')}`
  );
  assert.equal({}.polluted, undefined);
});

// -- the store ---------------------------------------------------------------------------------

const INIT = {
  type: 'system',
  subtype: 'init',
  session_id: 'x',
  tools: [],
  model: 'm',
};
let seq = 0;
const line = (d, k = 'c') => ({
  s: (seq += 1),
  t: 1795000000000 + seq * 1000,
  k,
  d,
});
const call = (id, name, input, parent = null) => ({
  type: 'assistant',
  parent_tool_use_id: parent,
  message: {
    id: `m-${id}`,
    role: 'assistant',
    content: [{ type: 'tool_use', id, name, input }],
  },
});
const result = (
  id,
  content,
  { error = false, structured = undefined, parent = null } = {}
) => ({
  type: 'user',
  parent_tool_use_id: parent,
  message: {
    role: 'user',
    content: [
      { type: 'tool_result', tool_use_id: id, is_error: error, content },
    ],
  },
  ...(structured === undefined ? {} : { tool_use_result: structured }),
});
function told(events, k = 'c') {
  const state = createState();
  for (const d of [INIT, ...events]) apply(state, line(d, k));
  return state;
}
const TWO = [
  {
    content: 'Write the tests',
    status: 'in_progress',
    activeForm: 'Writing the tests',
  },
  { content: 'Ship', status: 'pending', activeForm: 'Shipping' },
];
const OK = 'Todos have been modified successfully';
const list = state => (state.todos ?? []).map(t => [t.content, t.status]);
const errors = state =>
  state.items.filter(row => row.kind === 'notice' && row.subtype === 'store');

test("24B1: the checklist keeps a to-do's words only as text: a record, a number, a list where a word stands", () => {
  const record = JSON.parse('{"toString":"x","__proto__":{"polluted":1}}');
  const state = told([
    call('t1', 'TodoWrite', {
      todos: [
        { content: record, status: 'in_progress', activeForm: { doing: 1 } },
        { content: 7, status: 'pending', activeForm: null },
        { content: ['a', 'b'], status: 'pending' },
        { status: 'pending', activeForm: 'Sleeping' },
      ],
    }),
    result('t1', OK),
  ]);
  assert.deepEqual(errors(state), []);
  for (const todo of state.todos)
    for (const key of ['content', 'activeForm'])
      assert.ok(
        todo[key] === undefined || typeof todo[key] === 'string',
        `${key}: ${typeof todo[key]}`
      );
  assert.deepEqual(
    state.todos.map(t => [t.content, t.activeForm]),
    [
      ['{"toString":"x","__proto__":{"polluted":1}}', '{"doing":1}'],
      ['7', undefined],
      ['["a","b"]', undefined],
      [undefined, 'Sleeping'],
    ]
  );
  // The heading over the box: the one to-do the list is at, as text.
  assert.equal(todoText(currentTodo(state.todos)), '{"doing":1}');
  // And what the call's row says: the same words, and no throw.
  const row = state.tools.get('t1');
  assert.equal(describe(row, '/w', null).detail, '{"doing":1}');
  assert.equal({}.polluted, undefined);
});

test("24B1: a task's subject and a TaskList's subjects are kept as text too, and so is what the call names its agent", () => {
  const state = told([
    call('c1', 'TaskCreate', {
      subject: { was: 'Buy milk' },
      description: 'x',
      activeForm: ['Buying'],
    }),
    result('c1', 'Task #1 created', {
      structured: { task: { id: '1', subject: { was: 'Buy milk' } } },
    }),
    call('c2', 'TaskUpdate', {
      taskId: '1',
      status: 'in_progress',
      subject: 5,
    }),
    result('c2', 'Updated', {
      structured: { success: true, taskId: '1', updatedFields: ['status'] },
    }),
  ]);
  assert.deepEqual(errors(state), []);
  assert.deepEqual(state.todos, [
    { id: '1', content: '5', status: 'in_progress', activeForm: '["Buying"]' },
  ]);
  const listed = told([
    call('c3', 'TaskList', {}),
    result('c3', '#1 x', {
      structured: {
        tasks: [
          { id: '1', subject: { toString: 1 }, status: 'pending' },
          { id: '2', subject: null, status: 'pending' },
        ],
      },
    }),
  ]);
  assert.deepEqual(
    listed.todos.map(t => t.content),
    ['{"toString":1}', undefined]
  );
  assert.equal(asText({ toString: 1 }), '{"toString":1}');
});

test('24B2: a TodoWrite that Claude Code refused does not replace the checklist; one still being checked shows the list before it', () => {
  const state = told([
    call('t1', 'TodoWrite', { todos: TWO }),
    result('t1', OK),
  ]);
  assert.deepEqual(list(state), [
    ['Write the tests', 'in_progress'],
    ['Ship', 'pending'],
  ]);
  // The next call, not answered yet: the list before it shows meanwhile.
  apply(
    state,
    line(
      call('t2', 'TodoWrite', {
        todos: [
          { content: { toString: 1 }, status: 'in_progress' },
          { content: 'Ship', status: 'completed' },
        ],
      })
    )
  );
  assert.equal(state.tools.get('t2').state, 'pending');
  assert.deepEqual(list(state), [
    ['Write the tests', 'in_progress'],
    ['Ship', 'pending'],
  ]);
  // Refused: the list stays the one Claude Code has.
  apply(
    state,
    line(
      result(
        't2',
        'InputValidationError: TodoWrite failed: todos[0].content expected string',
        { error: true }
      )
    )
  );
  assert.equal(state.tools.get('t2').state, 'error');
  assert.deepEqual(list(state), [
    ['Write the tests', 'in_progress'],
    ['Ship', 'pending'],
  ]);
  // A good one after it is taken at its answer.
  apply(
    state,
    line(
      call('t3', 'TodoWrite', {
        todos: [{ ...TWO[0], status: 'completed' }, TWO[1]],
      })
    )
  );
  assert.deepEqual(list(state)[0], ['Write the tests', 'in_progress']);
  apply(
    state,
    line(result('t3', OK, { structured: { oldTodos: TWO, newTodos: [] } }))
  );
  assert.deepEqual(list(state), [
    ['Write the tests', 'completed'],
    ['Ship', 'pending'],
  ]);
});

test('24B2: a list the person refused, and one whose call was cut short, are not taken either', () => {
  const state = told([
    call('t1', 'TodoWrite', { todos: TWO }),
    result('t1', OK),
  ]);
  apply(state, line(call('t2', 'TodoWrite', { todos: [] })));
  apply(
    state,
    line(
      result('t2', "The user doesn't want to proceed with this tool use.", {
        error: true,
      })
    )
  );
  assert.equal(state.tools.get('t2').state, 'denied');
  assert.equal(list(state).length, 2);
  apply(state, line(call('t3', 'TodoWrite', { todos: [] })));
  apply(
    state,
    line(
      result('t3', '[Request interrupted by user for tool use]', {
        error: true,
      })
    )
  );
  assert.equal(state.tools.get('t3').state, 'interrupted');
  assert.equal(list(state).length, 2);
});

test("24B2: a conversation read back takes the list at the answer too; an agent's call, answered in words alone, as well", () => {
  const back = told(
    [
      call('t1', 'TodoWrite', { todos: TWO }),
      result('t1', OK, { structured: { oldTodos: [], newTodos: TWO } }),
    ],
    'h'
  );
  assert.deepEqual(list(back), [
    ['Write the tests', 'in_progress'],
    ['Ship', 'pending'],
  ]);
  // Read back with its refusal: nothing.
  const refused = told(
    [
      call('t1', 'TodoWrite', { todos: TWO }),
      result('t1', 'InputValidationError', { error: true }),
    ],
    'h'
  );
  assert.equal(refused.todos, null);
  // Read back with no answer at all (the conversation ended there): nothing.
  assert.equal(
    told([call('t1', 'TodoWrite', { todos: TWO })], 'h').todos,
    null
  );
  // Inside an agent the answer has no structured form.
  const inside = told([
    call('a1', 'Agent', { description: 'look', prompt: 'do' }),
    call('t1', 'TodoWrite', { todos: TWO }, 'a1'),
    result('t1', OK, { parent: 'a1' }),
  ]);
  assert.equal(list(inside).length, 2);
});
