// 21T3: 21B2 for a workflow's end message: the first end's message, read after the task
// started again, leaves the running task without the first run's counts, failures, usage.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const line = (s, d) => ({ s, t: 1795000000000 + s * 1000, k: 'c', d });
function run(events) {
  const state = createState();
  events.forEach((d, i) => apply(state, line(i + 1, d)));
  return state;
}
const said = (text, extra = {}) => ({
  type: 'user',
  isMeta: true,
  message: { role: 'user', content: [{ type: 'text', text }] },
  ...extra,
});

test("21T3: a workflow's first end, its message read after the second start", () => {
  const started = {
    type: 'system',
    subtype: 'task_started',
    task_id: 'w1',
    description: 'flow',
    task_type: 'local_workflow',
  };
  const ended = {
    type: 'system',
    subtype: 'task_notification',
    task_id: 'w1',
    status: 'failed',
    summary: 'the first run failed',
    output_file: '/tmp/o1',
  };
  const message = said(
    '<task-notification>\n<task-id>w1</task-id>\n<status>failed</status>\n<summary>Workflow "flow" failed</summary>\n<result>first result</result>\n<failures>agent a: boom</failures>\n<usage><agent_count>3</agent_count><agents_done>1</agents_done><agents_error>2</agents_error><subagent_tokens>900</subagent_tokens><tool_uses>7</tool_uses><duration_ms>5000</duration_ms></usage>\n</task-notification>',
    { origin: { kind: 'task-notification' } }
  );
  const state = run([started, ended, started, message]);
  const task = state.tasks.get('w1');
  assert.equal(task.status, 'running');
  assert.equal(task.summary ?? null, null, 'summary');
  assert.equal(task.report ?? null, null, 'report');
  assert.equal(task.failures ?? null, null, 'failures');
  assert.equal(task.usage ?? null, null, 'usage');
  assert.equal(task.counts ?? null, null, 'counts');
});

// 21C1: two runs of one task id, the ends and their messages in every order seen or
// possible: each end's message tells its own run.
const begun = {
  type: 'system',
  subtype: 'task_started',
  task_id: 't1',
  description: 'look',
  task_type: 'local_agent',
};
const end = (n, extra = {}) => ({
  type: 'system',
  subtype: 'task_notification',
  task_id: 't1',
  status: n === 2 ? 'failed' : 'completed',
  summary: `Agent "look" end ${n}`,
  output_file: `/tmp/o${n}`,
  ...extra,
});
const msg = n =>
  said(
    `<task-notification>\n<task-id>t1</task-id>\n<status>${n === 2 ? 'failed' : 'completed'}</status>\n<summary>Agent "look" end ${n}</summary>\n<result>result ${n}</result>\n</task-notification>`,
    { origin: { kind: 'task-notification' } }
  );
const ORDERS = [
  ['in order', [begun, end(1), msg(1), begun, end(2), msg(2)], 'failed', 'result 2'],
  ['the first message after the second start', [begun, end(1), begun, msg(1), end(2), msg(2)], 'failed', 'result 2'],
  ['both messages after both ends', [begun, end(1), begun, end(2), msg(1), msg(2)], 'failed', 'result 2'],
  ['the first message after both ends, the second not yet', [begun, end(1), begun, end(2), msg(1)], 'failed', null],
  ['one run, its message late', [begun, end(1), msg(1)], 'completed', 'result 1'],
];
for (const [name, events, status, report] of ORDERS)
  test(`21C1: two runs of one task, ${name}`, () => {
    const task = run(events).tasks.get('t1');
    assert.equal(task.status, status);
    assert.equal(task.report ?? null, report);
  });

// 21P2: a turn's end looks at the calls that had no answer, not at every call of the
// conversation: the same rows as a walk of them all gives.
test('21P2: a turn\'s end cuts the calls left without an answer, whatever came before', () => {
  const events = [];
  const use = (id, parent = null) => ({
    type: 'assistant',
    parent_tool_use_id: parent,
    message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Read', input: {} }] },
  });
  const answer = id => ({
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] },
  });
  const result = { type: 'result', subtype: 'success', is_error: false };
  // Turn 1: answered. Turn 2: one answered, one not. Turn 3: a call of Claude's cut at
  // the turn's end with the call inside it, and answered a turn late.
  events.push(use('a1'), answer('a1'), result);
  events.push(use('b1'), use('b2'), answer('b1'), result);
  events.push(use('c1'), use('c2', 'c1'), result, answer('c1'), result);
  const state = run(events);
  const how = id => state.tools.get(id).state;
  assert.equal(how('b2'), 'interrupted');
  assert.notEqual(how('a1'), 'interrupted');
  assert.notEqual(how('b1'), 'interrupted');
  assert.equal(how('c2'), 'interrupted');
  assert.ok(state.tools.get('c1').result);
  // Every open call of Claude's own without an answer is still known; the answered are not.
  assert.deepEqual([...state.open].map(call => call.toolId), ['b2']);
  // As a walk of every call gives.
  for (const call of state.tools.values())
    if (!call.parent && !call.result) assert.ok(state.open.has(call), call.toolId);
});
