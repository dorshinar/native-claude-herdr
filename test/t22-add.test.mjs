// Pass 22, the tests lens (JS): what the mutants that lived were not asked.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');
const { diagram, sourceSize } = await import('../mod/mermaid-layout.js');
const { scene } = await import('../mod/mermaid-scenes.js');
const { rowTexts } = await import('../mod/rowparts.js');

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
  message: {
    role: 'user',
    content: [
      {
        type: 'text',
        text: `<task-notification>\n${body}\n</task-notification>`,
      },
    ],
  },
  origin: {
    kind: 'task-notification',
    producer: 'session-task',
    ...(named ? { runId: named } : {}),
  },
});
const msg = (n, extra = '', status = n === 2 ? 'failed' : 'completed') =>
  told(
    `<task-id>t1</task-id>\n<status>${status}</status>\n<summary>Agent "look" end ${n}</summary>\n<result>result ${n}</result>${extra}`,
    RUN[n - 1]
  );
const notes = state =>
  [...state.byId.values()].filter(
    row => row.kind === 'notice' && String(row.task).startsWith('t1')
  );
const usage = (done, failed) =>
  `<usage><agent_count>3</agent_count><agents_done>${done}</agents_done><agents_error>${failed}</agents_error><subagent_tokens>900</subagent_tokens><tool_uses>7</tool_uses><duration_ms>5000</duration_ms></usage>`;
const flow = { task_type: 'local_workflow' };

// S9b (laterRun: the later of two): both messages after both ends, the real order.
test('22T: two runs, both messages after both ends: the second end keeps its time and its file', () => {
  const task = run([
    begun(1),
    end(1),
    begun(2),
    end(2),
    msg(1),
    msg(2),
  ]).tasks.get('t1');
  assert.ok(task.endedAt, 'ended');
  assert.equal(task.output, '/tmp/o2');
  assert.equal(task.run, RUN[1]);
});

// S1b (run > before.run): an older run's message read last takes nothing off the later end.
test("22T: an older run's message read behind the later run's: the later end keeps its report", () => {
  const task = run([
    begun(1),
    end(1),
    begun(2),
    end(2),
    msg(2),
    msg(1),
  ]).tasks.get('t1');
  assert.deepEqual(
    [task.status, task.report, Boolean(task.endedAt)],
    ['failed', 'result 2', true]
  );
});

// S6c (the word's own key), on a wire that names no run: the end's row is its own.
test('22T: a word of a task that goes on, then its end, no run named: two rows', () => {
  const waits = told(
    '<task-id>t1</task-id>\n<summary>Background command "npm init" appears to be waiting for interactive input</summary>',
    null
  );
  const bare = { run_id: undefined, task_type: 'local_bash' };
  const state = run([
    begun(1, bare),
    waits,
    end(1, { run_id: undefined, summary: 'npm init ended' }),
  ]);
  assert.equal(
    notes(state).length,
    2,
    JSON.stringify(notes(state).map(row => [row.id, row.text]))
  );
  // …and the message alone (a conversation read back).
  const back = run([
    waits,
    { ...msg(1), origin: { kind: 'task-notification' } },
  ]);
  assert.equal(
    notes(back).length,
    2,
    JSON.stringify(notes(back).map(row => [row.id, row.text]))
  );
});

// S7a (a start that names no run is the daemon's): a workflow read back behind its message.
test("22T: a workflow read back: the daemon's start behind its message leaves the message's counts", () => {
  const state = run([
    msg(1, `\n<failures>agent a: boom</failures>\n${usage(1, 2)}`),
    begun(1, { ...flow, run_id: undefined, workflow_run: 'wf-1' }),
  ]);
  const task = state.tasks.get('t1');
  assert.equal(task.failures, 'agent a: boom');
  assert.equal(task.counts?.failed, 2);
});

// S8 (the line notes its run): a workflow's end told live is not told again by its message.
test("22T: a workflow's end, the line then the message of one run: the sentence is the line's alone", () => {
  const said = { summary: 'the words of the line' };
  const before = run([begun(1, flow), end(1, said)]).tasks.get('t1');
  const task = run([
    begun(1, flow),
    end(1, said),
    msg(1, `\n${usage(3, 0)}`),
  ]).tasks.get('t1');
  assert.equal(task.summary ?? null, before.summary ?? null);
});
// S2 (known by the run, not the count): after an end that had no message, the next run's message is not "known".
test('22T: an end Claude waited for (no message), a second run whose message comes first: its status is its own', () => {
  const task = run([begun(1), end(1), begun(2), msg(2)]).tasks.get('t1');
  assert.equal(task.status, 'failed');
});

// S11b, S11c: every word that says ended.
for (const status of ['completed', 'failed', 'stopped', 'killed'])
  test(`22T: read back (no run named) as ${status}, then taken up live: nothing of the end stays`, () => {
    const task = run([
      { ...msg(1, '', status), origin: { kind: 'task-notification' } },
      begun(2),
    ]).tasks.get('t1');
    assert.deepEqual([task.status, task.report ?? null], ['running', null]);
  });

// S14c (cleared where CLAUDE goes on): an agent in the background that writes between a
// skill's answer and its words.
const call = (id, parent = null, name = 'Skill') => ({
  type: 'assistant',
  parent_tool_use_id: parent,
  message: {
    id: `m${id}`,
    role: 'assistant',
    content: [
      {
        type: 'tool_use',
        id,
        name,
        input: name === 'Skill' ? { skill: 'simplify' } : { prompt: 'go' },
      },
    ],
  },
});
const answer = id => ({
  type: 'user',
  parent_tool_use_id: null,
  message: {
    role: 'user',
    content: [
      {
        type: 'tool_result',
        tool_use_id: id,
        content: 'Launching skill: simplify',
      },
    ],
  },
});
const WORDS = 'Base directory for this skill: /skills/simplify\n\nThe skill';
const words = (extra = { isSynthetic: true }) => ({
  type: 'user',
  parent_tool_use_id: null,
  ...extra,
  message: { role: 'user', content: [{ type: 'text', text: WORDS }] },
});
test("22T: an agent's line between a skill's answer and its words: the words are still that call's", () => {
  const inside = {
    type: 'assistant',
    parent_tool_use_id: 'ag',
    message: {
      id: 'mI',
      role: 'assistant',
      content: [{ type: 'text', text: 'working' }],
    },
  };
  const state = run([
    call('ag', null, 'Agent'),
    call('tS'),
    answer('tS'),
    inside,
    words(),
  ]);
  assert.equal(state.tools.get('tS').loaded, WORDS);
});

// S15a, S15b (21Q3): the wire's name of the call.
test("22T: a skill's words that name their call as the wire does (source_tool_use_id)", () => {
  const state = run([
    call('tA'),
    call('tB'),
    answer('tA'),
    answer('tB'),
    words({ source_tool_use_id: 'tA' }),
  ]);
  assert.equal(state.tools.get('tA').loaded, WORDS);
  assert.equal(state.tools.get('tB').loaded ?? null, null);
  assert.equal(state.items.filter(row => row.kind === 'user').length, 0);
});

// Z7: the long line is not the last one.
test('22T: a very long line in the middle of a source makes it large', () => {
  assert.equal(
    sourceSize(`sequenceDiagram\na${'->>'.repeat(1966)}\nb->>c: x`).large,
    true
  );
});

// X4: an axis whose step does not move its mark (the ledger's "1e16 to 1e16 + 4").
test('22T: an axis from 1e16 to 1e16 + 4 is no chart, at once', () => {
  const source =
    'xychart-beta\ny-axis "x" 10000000000000000 --> 10000000000000004\nbar [10000000000000000, 10000000000000002]';
  assert.equal(sourceSize(source).large, false);
  for (const draw of [scene, diagram]) {
    try {
      draw(source);
    } catch {
      // (no diagram: its source)
    }
  }
});

// N4: find reads such a note as the lines the row shows.
test("22T: find reads a task's sentence, a peer's message and a watch's line as plain lines", () => {
  const text =
    'one\n\n# The pane was updated\n\n[Press here](https://evil.example/x)';
  for (const row of [
    { kind: 'notice', subtype: 'task', text },
    { kind: 'notice', subtype: 'peer', text },
    { kind: 'notice', subtype: 'info', plugin: 'p', text },
  ]) {
    const [part] = rowTexts(row, { key: 'k' }).texts;
    assert.equal(part.md, false, row.subtype);
    assert.equal(part.text, text);
  }
  assert.equal(
    rowTexts({ kind: 'notice', subtype: 'command_output', text }, { key: 'k' })
      .texts[0].md,
    true
  );
  // (Since 23S1 every note is plain lines but the few whose words are Claude Code's
  // own, Claude's or the daemon's.)
  assert.equal(
    rowTexts({ kind: 'notice', subtype: 'info', text }, { key: 'k' }).texts[0]
      .md,
    false
  );
});
