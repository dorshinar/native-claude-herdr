// tools/test.sh node test/card23-todos.test.mjs
// 23R3: a TodoWrite whose list holds what is no todo (the one throw of the store that a
// model's malformed call reaches) lost the whole message to "could not read an event".
// The checklist takes the list's records; and so does a TaskList's answer.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply, createState } = await import('../mod/store.js');

const recorded = name =>
  fs
    .readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
const notes = state =>
  state.items.filter(row => row.kind === 'notice' && row.subtype === 'store');

test('23R3: a TodoWrite whose list holds what is no todo: the checklist shows the rest, and the message is read', async t => {
  const lines = recorded('todos.jsonl');
  const at = lines.findIndex(line => line.s === 188);
  const call = lines[at].d.message.content.find(
    block => block.name === 'TodoWrite'
  );
  const [milk, dog, sleep] = call.input.todos;
  call.input.todos = [null, milk, 5, 'x', dog, [], sleep];
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  // (Through the call's answer: the checklist is taken there since 24B2.)
  assert.equal(lines[at + 1].s, 196);
  for (const line of lines.slice(0, at + 2)) apply(v.session.state, line);
  const s = v.session.state;
  assert.deepEqual(notes(s), []);
  // (A list is no todo either, but it is a record of nothing: a line with no words.)
  assert.deepEqual(
    s.todos.map(todo => todo.content),
    ['Buy milk', 'Walk the dog', undefined, 'Sleep']
  );
  assert.ok(s.tools.get(call.id), 'the call has its row');
  v.changed(cx);
  const said = texts(cx.frame(v));
  assert.ok(said.includes('Walking the dog'), JSON.stringify(said.slice(-10)));
});

test('23R3: the same of a TaskList whose answer holds what is no task', () => {
  const lines = recorded('rows.jsonl');
  const at = lines.findIndex(line => line.s === 972);
  const [milk, cat] = lines[at].d.tool_use_result.tasks;
  lines[at].d.tool_use_result.tasks = [null, milk, 'x', cat];
  const state = createState();
  for (const line of lines.slice(0, at + 1)) apply(state, line);
  assert.deepEqual(notes(state), []);
  assert.deepEqual(
    state.todos.map(todo => [todo.id, todo.content]),
    [
      ['1', 'Buy milk'],
      ['2', 'Walk the cat'],
    ]
  );
});
