// Pass 22, the protocol and rows lenses: a task's runs where the messages are all there
// is of it (22Q1 = 22B5), one end one row whichever of its line and its message comes
// first (22Q2 = 22B4), a word of a task that goes on (22B1), a workflow's counts of an
// earlier run (22B3), a skill's call in an agent and in a conversation read back (22Q3,
// 22B2).
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const line = (s, d, k = 'c') => ({ s, t: 1795000000000 + s * 1000, k, d });
function run(events) {
  const state = createState();
  events.forEach((d, i) => apply(state, line(i + 1, d)));
  return state;
}
const RUN = ['0mwkvya00-11111111', '0mwkvyb00-22222222'];
const begun = (n, extra = {}) => ({
  type: 'system',
  subtype: 'task_started',
  task_id: 't1',
  run_id: RUN[n - 1],
  tool_use_id: 'tu1',
  description: 'look',
  task_type: 'local_agent',
  is_backgrounded: true,
  ...extra,
});
const end = (n, extra = {}) => ({
  type: 'system',
  subtype: 'task_notification',
  task_id: 't1',
  run_id: RUN[n - 1],
  tool_use_id: 'tu1',
  status: n === 2 ? 'failed' : 'completed',
  summary: `Agent "look" end ${n}`,
  output_file: `/tmp/o${n}`,
  ...extra,
});
const told = (body, named) => ({
  type: 'user',
  isMeta: true,
  message: { role: 'user', content: [{ type: 'text', text: `<task-notification>\n${body}\n</task-notification>` }] },
  origin: { kind: 'task-notification', producer: 'session-task', ...(named ? { runId: named } : {}) },
});
const msg = (n, extra = '') =>
  told(
    `<task-id>t1</task-id>\n<status>${n === 2 ? 'failed' : 'completed'}</status>\n<summary>Agent "look" end ${n}</summary>\n<result>result ${n}</result>${extra}`,
    RUN[n - 1]
  );
const notes = state => [...state.byId.values()].filter(row => row.kind === 'notice' && String(row.task).startsWith('t1'));

test('22Q1: read back from its file (the messages alone), two runs: the second run\'s status and its own report', () => {
  const task = run([msg(1), msg(2)]).tasks.get('t1');
  assert.deepEqual([task.status, task.report], ['failed', 'result 2']);
});

test('22Q1 = 22B5: read back, then taken up live: the running task has no report of the run before', () => {
  let task = run([msg(1), begun(2)]).tasks.get('t1');
  assert.deepEqual([task.status, task.report ?? null], ['running', null]);
  // …also where the file names no run.
  task = run([{ ...msg(1), origin: { kind: 'task-notification' } }, begun(2)]).tasks.get('t1');
  assert.deepEqual([task.status, task.report ?? null], ['running', null]);
});

test('22Q1: an end told by a word of its state alone, then a start: nothing of the end stays', () => {
  const updated = { type: 'system', subtype: 'task_updated', task_id: 't1', run_id: RUN[0], patch: { status: 'completed' } };
  const task = run([begun(1), updated, msg(1), begun(2)]).tasks.get('t1');
  assert.deepEqual([task.status, task.report ?? null], ['running', null]);
});

test('22Q2 = 22B4: one end is one row, whichever of its line and its message is read first', () => {
  for (const events of [
    [begun(1), end(1), msg(1)],
    [begun(1), msg(1), end(1)],
    [begun(1), end(1), begun(2), end(2), msg(1), msg(2)],
    [begun(1), msg(1), end(1), begun(2), msg(2), end(2)],
  ]) {
    const ends = events.filter(d => d.subtype === 'task_notification').length;
    assert.equal(notes(run(events)).length, ends, JSON.stringify(notes(run(events)).map(row => row.id)));
  }
});

test('22Q2: a file that names no run, then the task taken up live: the live end has its row', () => {
  const unnamed = { ...msg(1), origin: { kind: 'task-notification' } };
  const state = run([unnamed, begun(2), end(2)]);
  assert.equal(notes(state).length, 2, JSON.stringify(notes(state).map(row => row.id)));
});

test('22B1: a word of a task that goes on (no <status>) is no end', () => {
  const waits = told(
    '<task-id>t1</task-id>\n<tool-use-id>tu1</tool-use-id>\n<output-file>/tmp/o1</output-file>\n<summary>Background command "npm init" appears to be waiting for interactive input</summary>',
    null
  );
  const state = run([begun(1, { task_type: 'local_bash' }), waits, waits]);
  const task = state.tasks.get('t1');
  assert.equal(task.status, 'running');
  assert.equal(task.told ?? 0, 0);
  // Each word has a row; the real end has its own, and its message that row.
  assert.equal(notes(state).length, 2);
  const after = run([begun(1, { task_type: 'local_bash' }), waits, end(1), msg(1)]);
  assert.equal(after.tasks.get('t1').status, 'completed');
  assert.equal(notes(after).length, 2);
  assert.deepEqual(notes(after).map(row => row.text).filter(text => /waiting/.test(text)).length, 1);
});

test('22B3: a workflow that runs again: the second end shows nothing of the first run\'s failures', () => {
  const flow = { task_type: 'local_workflow' };
  const usage = (done, failed) =>
    `<usage><agent_count>3</agent_count><agents_done>${done}</agents_done><agents_error>${failed}</agents_error><subagent_tokens>900</subagent_tokens><tool_uses>7</tool_uses><duration_ms>5000</duration_ms></usage>`;
  const first = msg(1, `\n<failures>agent a of run 1: boom</failures>\n${usage(1, 2)}`);
  let task = run([begun(1, flow), end(1), first, begun(2, flow), end(2)]).tasks.get('t1');
  assert.deepEqual([task.failures ?? null, task.counts ?? null], [null, null]);
  task = run([begun(1, flow), end(1), first, begun(2, flow), end(2), msg(2, `\n${usage(3, 0)}`)]).tasks.get('t1');
  assert.equal(task.failures ?? null, null);
  assert.equal(task.counts?.failed ?? 0, 0);
});

// A Skill call, its answer, and words that begin with Claude Code's mark.
const call = (id, parent = null) => ({
  type: 'assistant',
  parent_tool_use_id: parent,
  message: { id: `m${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Skill', input: { skill: 'simplify' } }] },
});
const answer = (id, parent = null) => ({
  type: 'user',
  parent_tool_use_id: parent,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Launching skill: simplify' }] },
});
const words = text => ({
  type: 'user',
  parent_tool_use_id: null,
  isSynthetic: true,
  message: { role: 'user', content: [{ type: 'text', text }] },
});
const LATER = 'Base directory for this skill: /skills/other\n\nThe other skill';

test('22Q3: an agent\'s Skill call does not take the words of a skill at the top', () => {
  const agent = {
    type: 'assistant',
    parent_tool_use_id: null,
    message: { id: 'mA', role: 'assistant', content: [{ type: 'tool_use', id: 'ag', name: 'Agent', input: { prompt: 'go' } }] },
  };
  const state = run([agent, call('tS', 'ag'), answer('tS', 'ag'), words(LATER)]);
  assert.equal(state.tools.get('tS').loaded ?? null, null);
});

test('22B2: read back from its file, a Skill call without words does not take a later skill\'s', () => {
  const says = { type: 'assistant', parent_tool_use_id: null, message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'done' }] } };
  const state = createState();
  [call('tA'), answer('tA'), says, words(LATER)].forEach((d, i) => apply(state, line(i + 1, d, 'h')));
  if (state.tools.has('tA')) assert.equal(state.tools.get('tA').loaded ?? null, null);
  else assert.fail('the history lines were not read: the test stands on the wrong kind of line');
});

// 23B1: a retry's line. `api_retry` alone is an AGENT's request waiting for a usage
// limit (2.1.330 sends one every 30 s): it is not the main thread's retry. And a retry
// said at rest, or answered whole with no stream, does not stand into what follows.
test('23B1: a bare api_retry is not the turn\'s retry; a retry ends with the answer and with the next turn', () => {
  const retry = { type: 'system', subtype: 'api_retry', attempt: 2, max_retries: 10, retry_delay_ms: 30000, error_status: 429, error: 'rate_limit' };
  const failed = { type: 'system', subtype: 'api_error', error: { message: 'Overloaded' }, retry_in_ms: 1200, retry_attempt: 1, max_retries: 10 };
  const user = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'go' }] } };
  const says = { type: 'assistant', parent_tool_use_id: null, message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'done' }] } };
  // Alone: nothing.
  assert.equal(run([user, retry]).run.retry ?? null, null);
  // After the main thread's own error it names the cause.
  const both = run([user, failed, { ...retry, error: 'overloaded', error_status: 529 }]).run.retry;
  assert.equal(both.attempt, 2);
  // Answered whole, with no stream: over.
  assert.equal(run([user, failed, says]).run.retry ?? null, null);
  // Said at rest, then a turn begins: not that turn's.
  const state = run([failed]);
  assert.ok(state.run.retry);
  apply(state, line(50, { type: 'stream_event', event: { type: 'message_start', message: { id: 'm2', usage: {} } } }));
  assert.equal(state.run.retry ?? null, null);
});

test('23B2: a plain note cut at its cap says how much was cut', async () => {
  const { noticeLines } = await import('../mod/rowparts.js');
  const lines = noticeLines({ text: Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n') });
  assert.equal(lines.at(-1), '… 20 more lines are not shown');
  assert.equal(lines.at(-2), 'line 40');
  assert.deepEqual(noticeLines({ text: 'a\nb' }), ['a', 'b']);
});

// 23Q1: work a Claude Code left behind when it ended (/restart, /exit, a crash): the
// next start tells its end by a line and a message that both name no run. After an
// earlier end that had its line alone (Claude waited for it) the counts of lines and
// messages differ, and the one end drew two rows.
test('23Q1: an end told at the next start, line and message unnamed, is one row', () => {
  const orphanLine = { type: 'system', subtype: 'task_notification', task_id: 't1', tool_use_id: 'tu1', status: 'stopped', summary: 'Agent "look" was stopped' };
  const orphanSaid = told(
    '<task-id>t1</task-id>\n<status>killed</status>\n<summary>Background agent "look" didn\'t finish before the previous session ended</summary>',
    null
  );
  for (const before of [
    [begun(1), end(1), begun(2)],
    [begun(1), end(1), msg(1), begun(2)],
    [begun(1)],
  ]) {
    const state = run([...before, orphanLine, orphanSaid]);
    const rows = notes(state).filter(row => /stopped|didn't finish/.test(row.text));
    assert.equal(rows.length, 1, JSON.stringify(notes(state).map(row => [row.id, row.text])));
    assert.equal(state.tasks.get('t1').status, 'stopped');
  }
});
