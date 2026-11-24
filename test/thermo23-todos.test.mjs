// tools/test.sh node test/thermo23-todos.test.mjs
// 23C6: "which to-do is the list at" was written three times: the checklist over the box
// (main.js `todos`), the row of the call that wrote the list (tools.js `describe`) and
// the words of one line (`todoText`). A pending to-do before one in progress that has
// no `activeForm`: the row named the pending one, the checklist the one in progress (as
// Claude Code's own list does). One in progress with an empty `activeForm`: the row and
// the checklist said nothing. One `currentTodo` and one `todoText` now, for all of them.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply } = await import('../mod/store.js');
const { currentTodo, describe, todoText } = await import('../mod/tools.js');
const { foldRuns } = await import('../mod/transcript.js');

const RECORDED = fs
  .readFileSync(new URL('../fixtures/todos.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const AT = RECORDED.findIndex(line => line.s === 188);
// (The call's answer, the line after it: the checklist is taken there since 24B2.)
const DONE = RECORDED.findIndex(line => line.s === 196);

// What a frame of a real pane says after the recorded call wrote `todos`: the words of
// the call's row and of the checklist over the box, each after its "done/all".
async function said(t, todos) {
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  for (const line of RECORDED.slice(0, DONE + 1)) {
    const env = structuredClone(line);
    if (line === RECORDED[AT])
      env.d.message.content.find(
        block => block.name === 'TodoWrite'
      ).input.todos = todos;
    apply(v.session.state, env);
  }
  v.changed(cx);
  // (fold24: the call that wrote the list is of a run of calls, behind the run's line:
  // the run is unfolded here, as a click on its line does, and the call has its row.)
  for (const run of foldRuns(v.session.state.items, v.session.state)) v.open.set(run.id, true);
  const all = texts(cx.frame(v));
  const count = `${todos.filter(x => x.status === 'completed').length}/${todos.length}`;
  const row = all.indexOf(count);
  const list = all.lastIndexOf(count);
  assert.ok(row > 0 && list > row, JSON.stringify(all.slice(-14)));
  return { row: all[row - 1], list: all[list + 1] };
}

const CASES = [
  [
    'a pending to-do before one in progress with no activeForm',
    [
      { content: 'Buy milk', status: 'pending', activeForm: 'Buying milk' },
      { content: 'Walk the dog', status: 'in_progress' },
    ],
    'Walk the dog',
  ],
  [
    'one in progress with an empty activeForm',
    [{ content: 'Walk the dog', status: 'in_progress', activeForm: '' }],
    'Walk the dog',
  ],
  [
    'one in progress that says what is being done, after a pending one',
    [
      { content: 'Buy milk', status: 'pending', activeForm: 'Buying milk' },
      {
        content: 'Walk the dog',
        status: 'in_progress',
        activeForm: 'Walking the dog',
      },
    ],
    'Walking the dog',
  ],
  [
    'none in progress: the first that is not done',
    [
      { content: 'Buy milk', status: 'completed', activeForm: 'Buying milk' },
      { content: 'Walk the dog', status: 'pending', activeForm: 'Walking' },
      { content: 'Sleep', status: 'pending' },
    ],
    'Walk the dog',
  ],
];

for (const [name, todos, current] of CASES)
  test(`23C6: ${name}: the row and the checklist over the box name the same to-do`, async t => {
    assert.deepEqual(await said(t, todos), { row: current, list: current });
    // …and both say what the one rule says.
    assert.equal(todoText(currentTodo(todos)), current);
    assert.equal(
      describe({ kind: 'tool', name: 'TodoWrite', input: { todos } }).detail,
      current
    );
  });

test('23C6: a list that is all done is at no to-do: the row says nothing', () => {
  const todos = [{ content: 'Buy milk', status: 'completed' }];
  assert.equal(currentTodo(todos), undefined);
  assert.equal(currentTodo([]), undefined);
  assert.equal(
    describe({ kind: 'tool', name: 'TodoWrite', input: { todos } }).detail,
    ''
  );
});
