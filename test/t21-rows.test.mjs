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

// 21Q1: an end's line and its message are the same end where they name the same run
// (`run_id`, `origin.runId`), not where their counts agree: an end Claude waited for has
// the line alone, an end whose news began a turn has no message.
const RUN = ['0mwkvya00-11111111', '0mwkvyb00-22222222', '0mwkvyc00-33333333'];
const startOf = (n, extra = {}) => ({ ...begun, run_id: RUN[n - 1], tool_use_id: 'tu1', ...extra });
const endOf = (n, extra = {}) => ({ ...end(n), run_id: RUN[n - 1], tool_use_id: 'tu1', ...extra });
const msgOf = n => ({
  ...msg(n),
  origin: { kind: 'task-notification', producer: 'session-task', runId: RUN[n - 1] },
});
const notes = state => [...state.byId.values()].filter(row => row.kind === 'notice' && row.task === 't1');

test('21Q1: an agent Claude waited for, taken up again in the background: its one end is one row', () => {
  // The first run's end has the system's line alone (no message, no row).
  const state = run([
    startOf(1),
    endOf(1, { summary_is_report: true }),
    startOf(2, { is_backgrounded: true }),
    endOf(2, { summary: 'SECOND', summary_is_report: true }),
    msgOf(2),
  ]);
  assert.equal(notes(state).length, 1, JSON.stringify(notes(state).map(row => row.id)));
  assert.equal(state.tasks.get('t1').report, 'SECOND');
});

test('21Q1: two ends that had no message, then a third with its own: its result is kept', () => {
  const state = run([
    startOf(1, { is_backgrounded: true }),
    endOf(1, { summary_is_report: true }),
    startOf(2, { is_backgrounded: true }),
    endOf(2, { summary_is_report: true }),
    startOf(3, { is_backgrounded: true }),
    endOf(3),
    msgOf(3),
  ]);
  const task = state.tasks.get('t1');
  assert.equal(task.report, 'result 3');
  assert.equal(notes(state).length, 3);
});

const NAMED = [
  ['in order', [startOf(1), endOf(1), msgOf(1), startOf(2), endOf(2), msgOf(2)], 'failed', 'result 2'],
  ['the first message after the second start', [startOf(1), endOf(1), startOf(2), msgOf(1), endOf(2), msgOf(2)], 'failed', 'result 2'],
  ['the first message after the second start, alone', [startOf(1), endOf(1), startOf(2), msgOf(1)], 'running', null],
  ['both messages after both ends', [startOf(1), endOf(1), startOf(2), endOf(2), msgOf(1), msgOf(2)], 'failed', 'result 2'],
  ['the first message after both ends, the second not yet', [startOf(1), endOf(1), startOf(2), endOf(2), msgOf(1)], 'failed', null],
  ['the second message alone, the first never', [startOf(1), endOf(1), startOf(2), endOf(2), msgOf(2)], 'failed', 'result 2'],
  ['a message that is all there is of its run', [startOf(1), msgOf(1)], 'completed', 'result 1'],
  ['an older run\'s message that no line told of, the task on its second run', [startOf(2), msgOf(1)], 'running', null],
];
for (const [name, events, status, report] of NAMED)
  test(`21Q1: two runs of one task, each named, ${name}`, () => {
    const state = run(events);
    const task = state.tasks.get('t1');
    assert.equal(task.status, status);
    assert.equal(task.report ?? null, report);
    // One row an end at most.
    const ids = notes(state).map(row => row.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.length <= 2, JSON.stringify(ids));
  });

// 21Q2: a Skill call that had no words (a skill without files says no folder) does not
// take the words of a later skill.
test('21Q2: a Skill call without words does not take the next skill\'s words', () => {
  const call = id => ({
    type: 'assistant',
    parent_tool_use_id: null,
    message: { id: `m${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Skill', input: { skill: 'simplify' } }] },
  });
  const answer = id => ({
    type: 'user',
    parent_tool_use_id: null,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Launching skill: simplify' }] },
  });
  const words = text => ({
    type: 'user',
    parent_tool_use_id: null,
    isSynthetic: true,
    message: { role: 'user', content: [{ type: 'text', text }] },
  });
  const says = { type: 'assistant', parent_tool_use_id: null, message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'done' }] } };
  const later = 'Base directory for this skill: /skills/other\n\nThe other skill';
  // Claude went on after the call: the next skill's words are not that call's.
  let state = run([call('tA'), answer('tA'), says, words(later)]);
  assert.equal(state.tools.get('tA').loaded ?? null, null);
  // The turn ended: the same.
  state = run([call('tA'), answer('tA'), { type: 'result', subtype: 'success', is_error: false }, words(later)]);
  assert.equal(state.tools.get('tA').loaded ?? null, null);
  // Right behind the answer they are the call's, as before.
  state = run([call('tA'), answer('tA'), words(later)]);
  assert.equal(state.tools.get('tA').loaded, later);
});
