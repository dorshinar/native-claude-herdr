// tools/test.sh node test/wf15-view.test.mjs
// FB3: a Workflow run on its row. The wire says how an agent stands in four words (start,
// progress, done, error) and the row knew two others ("running", "failed"): an agent at
// work had a dim dot and the word "progress". The row now says the states the terminal
// tells apart, what each agent is and does, the run's totals and its end (what it
// returned, what failed), keeps its script behind a fold, and reads the same after a
// reload (bridge.py `replay_workflows`) as it did live.
// The rows are the shapes Claude Code 2.1.328 sends (its parser of `workflow_progress`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { fakePane, holdClock, logged, realPane } from './stubs/pane.mjs';

holdClock();
const { apply, createState, tasksShown } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts, ids, rowTexts } = await import('../mod/rowparts.js');
const { AGENT_STATES, agentState } = await import('../mod/workflow.js');
const { toolRow } = await import('../mod/transcript.js');
const { elements, entities, texts, theme } = await import('./stubs/tree.mjs');
const { stateOf } = await import('./stubs/views.mjs');

const NOW = Date.now();
const SCRIPT =
  'export const meta = { name: "review", phases: ["Read", "Fix"] };\nexport default async ({ agent }) => {\n  return agent("read");\n};';

// One row of each kind the wire has, with and without what is optional.
const PHASES = [
  { type: 'workflow_phase', index: 1, title: 'Read' },
  { type: 'workflow_phase', index: 2, title: 'Fix', kind: 'child' },
];
const agent = (index, label, more) => ({
  type: 'workflow_agent',
  index,
  phaseIndex: 1,
  phaseTitle: 'Read',
  label,
  ...more,
});
const DONE = agent(1, 'read api', {
  agentId: 'a1',
  agentType: 'Explore',
  model: 'claude-haiku-4-5',
  state: 'done',
  startedAt: NOW - 60000,
  queuedAt: NOW - 61000,
  tokens: 31000,
  toolCalls: 14,
  durationMs: 42000,
  resultPreview: '{"bugs":2}',
  promptPreview: 'Read src/api and list bugs',
  lastProgressAt: NOW - 18000,
});
const AT_WORK = agent(2, 'read ui', {
  agentId: 'a2',
  model: 'claude-opus-4-8',
  fallbackModel: 'claude-sonnet-5',
  state: 'progress',
  startedAt: NOW - 5000,
  queuedAt: NOW - 9000,
  attempt: 2,
  lastAttemptReason: 'stalled',
  tokens: 9000,
  toolCalls: 3,
  lastToolName: 'Grep',
  lastToolSummary: 'useEffect',
  promptPreview: 'Read src/ui',
  lastProgressAt: NOW - 1000,
});
const QUEUED = agent(3, 'read db', {
  state: 'start',
  queuedAt: NOW - 3000,
  promptPreview: 'Read src/db',
});
const FAILED = agent(4, 'read cli', {
  agentId: 'a4',
  state: 'error',
  error: 'stalled — no progress for 600000ms',
  tokens: 100,
  toolCalls: 1,
  durationMs: 600000,
});
const CACHED = agent(5, 'read docs', {
  agentId: 'a5',
  state: 'done',
  cached: true,
  resultPreview: 'ok',
});
const SKIPPED = agent(6, 'read x', {
  agentId: 'a6',
  state: 'error',
  skipped: true,
  error: 'skipped by user',
});
const BLOCKED = agent(7, 'read y', {
  state: 'error',
  blocked: true,
  error: 'needs read cli',
});
const ROWS = [
  ...PHASES,
  DONE,
  AT_WORK,
  QUEUED,
  FAILED,
  CACHED,
  SKIPPED,
  BLOCKED,
];
// As the run ends: the one at work answered, and the one that waited ended with the run.
const AT_END = ROWS.map(row =>
  row === AT_WORK
    ? {
        ...AT_WORK,
        state: 'done',
        durationMs: 30000,
        resultPreview: 'fine',
        lastToolName: undefined,
        lastToolSummary: undefined,
      }
    : row === QUEUED
      ? {
          ...QUEUED,
          state: 'error',
          error: 'Stopped because the workflow finished without waiting for it',
          endedWithRun: 'completed',
        }
      : row
);

const CALL = {
  type: 'assistant',
  uuid: 'a-1',
  message: {
    id: 'm1',
    role: 'assistant',
    content: [
      {
        type: 'tool_use',
        id: 't1',
        name: 'Workflow',
        input: { script: SCRIPT, args: { pr: 12 } },
      },
    ],
  },
};
const ANSWER = {
  status: 'async_launched',
  taskId: 'w1',
  taskType: 'local_workflow',
  workflowName: 'review',
  runId: 'wf_abc123def456',
  summary: 'Review the diff',
  transcriptDir: '/p/s/subagents/workflows/wf_abc123def456',
  scriptPath: '/p/s/wf.js',
};
const answered = key => ({
  type: 'user',
  uuid: 'r-1',
  message: {
    role: 'user',
    content: [
      { type: 'tool_result', tool_use_id: 't1', content: 'Workflow launched' },
    ],
  },
  [key]: ANSWER,
});
const of = (subtype, more) => ({
  type: 'system',
  subtype,
  task_id: 'w1',
  tool_use_id: 't1',
  ...more,
});
const STARTED = of('task_started', {
  task_type: 'local_workflow',
  workflow_name: 'review',
  description: 'Review the diff',
  prompt: SCRIPT,
});
const LISTED = {
  type: 'system',
  subtype: 'background_tasks_changed',
  tasks: [
    {
      task_id: 'w1',
      task_type: 'local_workflow',
      description: 'Review the diff',
    },
  ],
};
const progress = (rows, usage, more = {}) =>
  of('task_progress', {
    description: 'Read: read ui',
    last_tool_name: 'read ui',
    summary: 'Review the diff',
    usage,
    ...(rows ? { workflow_progress: rows } : {}),
    ...more,
  });
const TOTALS = { total_tokens: 52000, tool_uses: 25, duration_ms: 90000 };
// What Claude is told of the end, as 2.1.328 writes it (`tMo`): `&`, `<`, `>` as entities.
const told = ({
  status = 'completed',
  result = '{"bugs":3,"note":"a &lt; b &amp; c"}',
  failures = 'read cli: stalled &gt; 10 min',
  summary = 'Dynamic workflow "Review the diff" completed',
} = {}) => ({
  type: 'user',
  uuid: 'n-1',
  origin: { kind: 'task-notification' },
  message: {
    role: 'user',
    content:
      `<task-notification>\n<task-id>w1</task-id>\n<tool-use-id>t1</tool-use-id>\n<output-file>/tmp/tasks/w1.output</output-file>\n<status>${status}</status>\n<summary>${summary}</summary>` +
      (result === null ? '' : `\n<result>${result}</result>`) +
      '\n<diagnostics>Per-agent results: /p/s/subagents/workflows/wf_abc123def456/journal.jsonl</diagnostics>' +
      (failures ? `\n<failures>${failures}</failures>` : '') +
      '\n<usage><agent_count>7</agent_count><agents_done>3</agents_done><agents_error>3</agents_error><agents_skipped>1</agents_skipped><agents_empty_result>0</agents_empty_result><subagent_tokens>52000</subagent_tokens><tool_uses>25</tool_uses><duration_ms>90000</duration_ms></usage>\n</task-notification>',
  },
});

function fed(lines) {
  const state = createState();
  let seq = 0;
  for (const [k, d, t] of lines)
    apply(state, { s: (seq += 1), t: t ?? NOW, k, d });
  return state;
}
const RUNNING = [
  ['c', CALL],
  ['c', answered('tool_use_result')],
  ['c', STARTED, NOW - 62000],
  ['c', LISTED],
  [
    'c',
    progress(ROWS, { total_tokens: 40100, tool_uses: 18, duration_ms: 50000 }),
  ],
];
const ENDED = [
  ...RUNNING,
  ['c', progress(AT_END, TOTALS)],
  [
    'c',
    of('task_updated', {
      patch: { status: 'completed', end_time: NOW + 28000 },
    }),
    NOW + 28000,
  ],
  [
    'c',
    of('task_notification', {
      status: 'completed',
      output_file: '/tmp/tasks/w1.output',
      summary: 'Dynamic workflow "Review the diff" completed',
      usage: TOTALS,
    }),
    NOW + 28000,
  ],
  ['c', { type: 'system', subtype: 'background_tasks_changed', tasks: [] }],
  ['c', told()],
];
const shown = state => {
  const row = state.tools.get('t1');
  const d = describe(row, '/w', null);
  return { row, d, parts: bodyParts(row, d, 'T').parts };
};
const part = (parts, type, name) =>
  parts.find(p => p.type === type && (!name || p.name === name));
// What a find and Copy read of the row, a line each.
const read = state =>
  rowTexts(state.tools.get('t1'), { key: 'k', cwd: '/w' }).texts.flatMap(t =>
    t.text.split('\n')
  );

// -- how an agent stands ------------------------------------------------------------------------

test('the four words of the wire are the seven states the terminal tells apart', () => {
  const live = [
    [QUEUED, 'queued'],
    [{ ...QUEUED, startedAt: NOW }, 'running'],
    [{ state: 'start' }, 'running'],
    [AT_WORK, 'running'],
    [DONE, 'done'],
    [CACHED, 'done'],
    [FAILED, 'failed'],
    [SKIPPED, 'skipped'],
    [BLOCKED, 'blocked'],
    [{ state: 'error', error: 'x', endedWithRun: 'stopped' }, 'stopped'],
    // (15T10, w11: each of the three sentences Claude Code writes as the error of an
    // agent that ended with its run, with no `endedWithRun` beside it.)
    [
      { state: 'error', error: 'Stopped because the workflow failed' },
      'stopped',
    ],
    [
      { state: 'error', error: 'Stopped because the workflow was stopped' },
      'stopped',
    ],
    [
      {
        state: 'error',
        error: 'Stopped because the workflow finished without waiting for it',
      },
      'stopped',
    ],
    // (Any other sentence is why it failed.)
    [{ state: 'error', error: 'Stopped because of something else' }, 'failed'],
    // (w02: an earlier Claude Code's word for an error, with all that rides on it.)
    [{ state: 'failed', error: 'x' }, 'failed'],
    [{ state: 'failed', skipped: true }, 'skipped'],
    [{ state: 'failed', blocked: true }, 'blocked'],
    [{ state: 'failed', endedWithRun: 'failed' }, 'stopped'],
  ];
  for (const [row, state] of live)
    assert.equal(agentState(row, true), state, JSON.stringify(row));
  // The run is over and never said how these two ended: they ended with it.
  for (const row of [QUEUED, AT_WORK])
    assert.equal(agentState(row, false), 'stopped');
  for (const [row, state] of live.slice(4))
    assert.equal(agentState(row, false), state, JSON.stringify(row));
  // Each has a word a person reads and a tone; none of them is the wire's.
  assert.deepEqual(Object.keys(AGENT_STATES).sort(), [
    'blocked',
    'done',
    'failed',
    'queued',
    'running',
    'skipped',
    'stopped',
  ]);
  for (const { word } of Object.values(AGENT_STATES))
    assert.equal(['start', 'progress', 'error'].includes(word), false);
});

// -- 15T9: an agent's words, the row's, the store's second telling ------------------------------

const callWith = input => ({
  ...CALL,
  message: {
    ...CALL.message,
    content: [{ type: 'tool_use', id: 't1', name: 'Workflow', input }],
  },
});
// A run under way that lists these rows.
const listing = rows =>
  shown(fed([...RUNNING.slice(0, 4), ['c', progress(rows, {})]]));
// The line of an agent that such a run lists alone.
const lineOf = row =>
  part(listing([...PHASES, row]).parts, 'workflow').groups[0].agents[0];

test("15T9: an agent's facts say its model once where it fell back to the same, and its isolation; why it failed is cut at 200", () => {
  // (w17)
  const same = lineOf({ ...AT_WORK, fallbackModel: AT_WORK.model });
  assert.equal(same.facts, lineOf({ ...AT_WORK, fallbackModel: undefined }).facts);
  assert.equal(same.facts.includes('→'), false);
  const both = lineOf(AT_WORK).facts;
  assert.ok(both.includes(' → ') && both.includes(' · attempt 2 (stalled)'), both);
  // (w23: after the model, before the try.)
  assert.equal(
    lineOf({ ...AT_WORK, isolation: 'worktree' }).facts,
    both.replace(' · attempt 2', ' · worktree · attempt 2')
  );
  // (w38)
  const long = lineOf({ ...FAILED, error: `no ${'x'.repeat(400)}` });
  assert.deepEqual(
    [long.bad, long.what.length <= 200, long.what.startsWith('no xxx')],
    [true, true, true]
  );
});

test('15T9: "phase N of M" counts a phase an agent is in though no line of the list said it, and the phases in their order however they were said', () => {
  // (w78)
  assert.equal(
    listing([...PHASES, { ...AT_WORK, phaseIndex: 3 }]).d.under,
    'phase 3 of 3'
  );
  // (w79)
  assert.equal(listing([PHASES[1], PHASES[0], AT_WORK]).d.under, 'phase 1 of 2');
});

test("15T9: a run by a file has its name and what it is for on its row from the task's start, before the call's answer; args of null are none, and args with no script show under the row", () => {
  // (x03, x04: the task's own words. x21: `args: null`.)
  const byFile = shown(
    fed([
      ['c', callWith({ scriptPath: '/w/flows/review.js', args: null })],
      ['c', STARTED, NOW - 62000],
    ])
  );
  assert.equal(byFile.d.detail, 'review · Review the diff');
  assert.deepEqual(
    [part(byFile.parts, 'script').code, part(byFile.parts, 'script').args],
    [SCRIPT, '']
  );
  // (h09: a run by name that was not told its script: what the call handed it.)
  const byName = shown(
    fed([
      ['c', callWith({ name: 'review', args: { pr: 12 } })],
      ['c', answered('tool_use_result')],
      ['c', { ...STARTED, prompt: undefined }, NOW - 62000],
    ])
  );
  assert.deepEqual(
    [
      byName.d.body,
      part(byName.parts, 'script')?.code,
      part(byName.parts, 'script')?.size,
      part(byName.parts, 'script')?.args,
    ],
    ['workflow', '', '', '{\n  "pr": 12\n}']
  );
});

test('15T9: the end told a second time leaves what stands: what the run returned, its totals, the sentence of its end, how it ended', () => {
  const again = (more, with_ = x => x) => ({
    ...told(more),
    uuid: 'n-2',
    message: {
      role: 'user',
      content: with_(told(more).message.content),
    },
  });
  // (z03, z05, z06: after ENDED, where the news of the end and the report were both said.)
  const state = fed([
    ...ENDED,
    [
      'c',
      again(
        {
          result: '{"other":1}',
          summary: 'Dynamic workflow "Review the diff" completed, said anew',
        },
        text => text.replace('<subagent_tokens>52000', '<subagent_tokens>99000')
      ),
    ],
  ]);
  const { d, parts } = shown(state);
  assert.equal(
    part(parts, 'pre', 'result').text,
    '{\n  "bugs": 3,\n  "note": "a < b & c"\n}'
  );
  assert.equal(d.under, '52k tokens · 25 tool uses · 1m 30s');
  assert.equal(
    tasksShown(state).list[0].summary,
    'Dynamic workflow "Review the diff" completed'
  );
  // (z08: a run that was stopped, of which the session's file says "completed" later.)
  const stopped = fed([
    ...RUNNING,
    [
      'c',
      of('task_updated', { patch: { status: 'killed', end_time: NOW + 5000 } }),
      NOW + 5000,
    ],
    [
      'c',
      of('task_notification', {
        status: 'stopped',
        summary: 'Dynamic workflow "Review the diff" was stopped',
        usage: TOTALS,
      }),
      NOW + 5000,
    ],
    ['c', told({ status: 'completed' })],
  ]);
  assert.equal(shown(stopped).d.meta.split(' · ').pop(), 'stopped');
  assert.equal(tasksShown(stopped).list[0].status, 'stopped');
  // (z09: read back, the report is all there is of the end: its sentence without entities.)
  const back = fed([
    ['c', CALL],
    ['c', answered('toolUseResult')],
    ['c', told({ summary: 'Dynamic workflow "a &amp; b &lt; c" completed' })],
  ]);
  assert.equal(
    back.tasks.get('w1').summary,
    'Dynamic workflow "a & b < c" completed'
  );
});

// (w29, w63, w71: held by the older rowparts tests alone until now.)
test('15T: an agent with no label goes by what it was told, else by its number; the phases stand in their order however the list says them, one with no line of its own under its agents\' title', () => {
  const bare = more => ({ ...AT_WORK, label: undefined, ...more });
  assert.equal(lineOf(bare()).label, 'Read src/ui');
  assert.equal(lineOf(bare({ promptPreview: undefined })).label, 'agent 2');
  // A label of blanks alone is no label.
  assert.equal(lineOf(bare({ label: '  ' })).label, 'Read src/ui');
  assert.equal(lineOf(bare({ label: ' ', promptPreview: '\n' })).label, 'agent 2');
  // Said out of order, and a third phase that only an agent names.
  const groups = part(
    listing([
      PHASES[1],
      { ...AT_WORK, index: 9, phaseIndex: 3, phaseTitle: 'Check' },
      PHASES[0],
      { ...QUEUED, phaseIndex: 2 },
      DONE,
    ]).parts,
    'workflow'
  ).groups;
  assert.deepEqual(
    groups.map(g => [g.title, g.agents.map(a => a.label)]),
    [
      ['Read', ['read api']],
      ['Fix', ['read db']],
      ['Check', ['read ui']],
    ]
  );
  // (No title anywhere: "Agents".)
  assert.deepEqual(
    part(
      listing([{ ...AT_WORK, phaseIndex: 5, phaseTitle: undefined }]).parts,
      'workflow'
    ).groups.map(g => g.title),
    ['Agents']
  );
});

// -- a run under way ----------------------------------------------------------------------------

test('a run under way: its line, the line under it, each phase and each agent', () => {
  const { d, parts } = shown(fed(RUNNING));
  assert.equal(d.meta, '2/7 agents done · 1 failed · 1 blocked · running');
  assert.equal(d.under, 'phase 1 of 2 · 40k tokens · 18 tool uses');
  assert.equal(d.since, NOW - 62000);
  assert.deepEqual([d.body, d.open, d.running], ['workflow', true, true]);
  const { groups } = part(parts, 'workflow');
  assert.deepEqual(
    groups.map(g => [g.title, g.says]),
    [
      ['Read', '2/7 done · 1 failed · 1 blocked'],
      ['Fix', 'not started yet'],
    ]
  );
  const line = label => groups[0].agents.find(a => a.label === label);
  assert.deepEqual(line('read api'), {
    index: 1,
    state: 'done',
    tone: 'ok',
    label: 'read api',
    right: '42s',
    since: null,
    facts: 'Explore · haiku-4-5 · 31k tokens · 14 tool uses',
    what: '',
    bad: false,
    result: '{"bugs":2}',
    agent: 'a1',
  });
  assert.deepEqual(line('read ui'), {
    index: 2,
    state: 'running',
    tone: 'accent',
    label: 'read ui',
    right: 'running',
    since: NOW - 5000,
    facts:
      'opus-4-8 → sonnet-5 · attempt 2 (stalled) · 9.0k tokens · 3 tool uses',
    what: 'now: Grep(useEffect)',
    bad: false,
    result: '',
    agent: 'a2',
  });
  assert.deepEqual(
    [line('read db').right, line('read db').tone, line('read db').facts],
    ['queued', 'dim', '']
  );
  assert.deepEqual(
    [
      line('read cli').right,
      line('read cli').what,
      line('read cli').bad,
      line('read cli').facts,
    ],
    [
      'failed · 10m 0s',
      'stalled — no progress for 600000ms',
      true,
      '100 tokens · 1 tool use',
    ]
  );
  assert.deepEqual(
    [
      line('read docs').right,
      line('read docs').facts,
      line('read docs').result,
    ],
    ['', 'from an earlier run', 'ok']
  );
  assert.deepEqual(
    [line('read x').right, line('read x').what],
    ['skipped', '']
  );
  assert.deepEqual(
    [line('read y').right, line('read y').tone, line('read y').what],
    ['blocked', 'warn', 'needs read cli']
  );
});

test('a find and Copy read what the row draws, and no word of the wire', () => {
  const state = fed(RUNNING);
  const lines = read(state);
  for (const said of [
    'phase 1 of 2 · 40k tokens · 18 tool uses',
    '2/7 done · 1 failed · 1 blocked',
    'not started yet',
    'running',
    'queued',
    'failed · 10m 0s',
    'stalled — no progress for 600000ms',
    'now: Grep(useEffect)',
    'opus-4-8 → sonnet-5 · attempt 2 (stalled) · 9.0k tokens · 3 tool uses',
    'from an earlier run',
  ])
    assert.ok(lines.includes(said), `${said}\n--\n${lines.join('\n')}`);
  for (const wire of ['progress', 'start', 'error'])
    assert.equal(lines.includes(wire), false, wire);
  // The drawing says the same lines (and a clock where one runs).
  const { row } = shown(state);
  const drawn = texts(toolRow(fakePane({ t: theme }), row, 0));
  const body = rowTexts(row, { key: 'k', cwd: '/w' })
    .texts.find(t => t.name === 'workflow')
    .text.split('\n');
  for (const said of body)
    assert.ok(
      drawn.some(
        text =>
          text === said || text === `→ ${said}` || text.startsWith(`${said} `)
      ),
      `not drawn: ${said}`
    );
  for (const wire of ['progress', 'start', 'error'])
    assert.equal(drawn.includes(wire), false, wire);
});

test("the dots have each state's tone, and every line of an agent is cut at the pane's edge", () => {
  const { row } = shown(fed(RUNNING));
  const all = elements(toolRow(fakePane({ t: theme }), row, 0));
  const called = (el, name) =>
    el.calls.filter(([n]) => n === name).map(([, args]) => args[0]);
  const dots = all
    .filter(
      el => called(el, 'rounded').includes(3) && called(el, 'w').includes(6)
    )
    .map(el => called(el, 'bg')[0]);
  assert.deepEqual(dots, ['ok', 'accent', 'dim', 'bad', 'ok', 'dim', 'warn']);
  const cut = said => {
    // (The line under the row's own ends with the run's clock.)
    const el = all.find(el =>
      called(el, 'child').some(
        text =>
          text === said ||
          (typeof text === 'string' && text.startsWith(`${said} · `))
      )
    );
    assert.ok(el, `not drawn: ${said}`);
    return el.calls.some(([n]) => n === 'truncate');
  };
  // 15T9 (v12, v13): why an agent failed and the word of its state are red; no other
  // line or word is. (16C3: one that is blocked has both in its dot's amber.)
  const colour = begins => {
    const el = all.find(el =>
      called(el, 'child').some(
        text => typeof text === 'string' && text.startsWith(begins)
      )
    );
    assert.ok(el, `not drawn: ${begins}`);
    return called(el, 'text_color').pop();
  };
  assert.deepEqual(
    [
      'stalled — no progress for 600000ms',
      'needs read cli',
      'now: Grep(useEffect)',
      'failed · ',
      'blocked',
      'skipped',
      'queued',
    ].map(colour),
    [theme.bad, theme.warn, theme.muted, theme.bad, theme.warn, theme.dim, theme.dim]
  );
  for (const said of [
    'read ui',
    'opus-4-8 → sonnet-5 · attempt 2 (stalled) · 9.0k tokens · 3 tool uses',
    'now: Grep(useEffect)',
    'stalled — no progress for 600000ms',
    '→ {"bugs":2}',
    'Read',
    'phase 1 of 2 · 40k tokens · 18 tool uses',
  ])
    assert.ok(cut(said), `it would run over a narrow pane: ${said}`);
  // A label and a summary of any length are one line each.
  const long = fed([
    ...RUNNING,
    [
      'c',
      progress(
        [
          agent(1, `a\n${'label '.repeat(80)}`, {
            state: 'progress',
            startedAt: NOW,
            lastToolName: 'Bash',
            lastToolSummary: `x\n${'y'.repeat(400)}`,
          }),
        ],
        TOTALS
      ),
    ],
  ]);
  const [one] = part(shown(long).parts, 'workflow').groups[0].agents;
  assert.equal(one.label.includes('\n') || one.what.includes('\n'), false);
  assert.equal(one.label.length <= 120 && one.what.length <= 120, true);
});

test('the list comes every ten seconds while agents only work on: the last one stands, the totals move, a wait for the usage limit is said', () => {
  const tick = progress(null, {
    total_tokens: 41000,
    tool_uses: 19,
    duration_ms: 52000,
  });
  const state = fed([...RUNNING, ['c', tick]]);
  assert.equal(state.tasks.get('w1').workflow.length, ROWS.length);
  assert.equal(
    shown(state).d.under,
    'phase 1 of 2 · 41k tokens · 19 tool uses'
  );
  const waits = fed([
    ...RUNNING,
    [
      'c',
      {
        ...tick,
        summary: 'Waiting for the usage limit to reset',
        usage_limit_wait: { resets_at: 1790000000 },
      },
    ],
  ]);
  assert.equal(shown(waits).d.meta, '2/7 agents done · 1 failed · 1 blocked · waiting');
  // (17W1: with a time, "resets in …" stands beside these words: `until`, in ms.)
  assert.match(shown(waits).d.under, / · waits for the usage limit$/);
  assert.equal(shown(waits).d.until, 1790000000 * 1000);
  // The first word without it: the run goes on.
  const on = fed([
    ...RUNNING,
    ['c', { ...tick, usage_limit_wait: { resets_at: 1790000000 } }],
    ['c', tick],
  ]);
  assert.equal(shown(on).d.meta, '2/7 agents done · 1 failed · 1 blocked · running');
  // 16Q2: a wait with no time to say (Claude Code's own words allow it: "resets", and the
  // hold for a login) is a wait as well.
  const timeless = fed([...RUNNING, ['c', { ...tick, usage_limit_wait: {} }]]);
  assert.equal(shown(timeless).d.meta, '2/7 agents done · 1 failed · 1 blocked · waiting');
  assert.match(shown(timeless).d.under, / · waits for the usage limit to reset$/);
  const after = fed([...RUNNING, ['c', { ...tick, usage_limit_wait: {} }], ['c', tick]]);
  assert.equal(shown(after).d.meta, '2/7 agents done · 1 failed · 1 blocked · running');
});

test('a run of very many agents lists the ones that are not done first, and says how many it leaves out', () => {
  const many = Array.from({ length: 100 }, (_, i) =>
    agent(i + 1, `agent ${i + 1}`, {
      state: i % 10 === 9 ? 'progress' : 'done',
      startedAt: NOW,
    })
  );
  const { parts } = shown(
    fed([...RUNNING, ['c', progress([...PHASES, ...many], TOTALS)]])
  );
  const [group] = part(parts, 'workflow').groups;
  assert.equal(group.agents.length, 60);
  assert.equal(group.agents.filter(a => a.state === 'running').length, 10);
  assert.deepEqual(
    [group.says, group.more],
    ['90/100 done', '40 more agents not listed']
  );
  // (15T10, v09: the part has the line; this is the row as it is drawn, sixty agents
  // and then that line, once.)
  const { row } = shown(
    fed([...RUNNING, ['c', progress([...PHASES, ...many], TOTALS)]])
  );
  const drawn = texts(toolRow(fakePane({ t: theme }), row, 0));
  assert.deepEqual(
    [
      drawn.filter(text => text === '40 more agents not listed').length,
      drawn.filter(text => /^agent \d+$/.test(text)).length,
    ],
    [1, 60]
  );
  assert.ok(
    drawn.indexOf('40 more agents not listed') > drawn.indexOf('agent 100'),
    'under the agents'
  );
});

// -- the pane's clock ---------------------------------------------------------------------------

// The app's part for a while: a frame of the pane whenever the pane asked for one, and a
// row's view that was told to draw with no such frame draws alone. How many of each, and
// the words the rows' views show at the end.
function framesIn(v, cx, ms) {
  let frames = 0;
  let alone = 0;
  let seen = cx.notified;
  for (let t = 0; t < ms; t += 50) {
    cx.elapse(50);
    for (let n = 0; cx.notified !== seen && n < 20; n += 1) {
      seen = cx.notified;
      cx.frame(v);
      frames += 1;
    }
    for (const entity of cx.kit.mounted) {
      const state = stateOf(entity);
      if (!state.dirty || state.released) continue;
      cx.kit.describe(entity, entities);
      alone += 1;
    }
  }
  const words = cx.kit.mounted.flatMap(entity => texts(stateOf(entity).root));
  return { frames, alone, words };
}

test('a run counts its seconds on its row while Claude rests: the row draws alone each second with no frame of the pane, and nothing once it ended', async () => {
  farSide();
  const { v, cx } = await realPane();
  const began = Date.now();
  // (Not on the clock's own second: the pane looks once a second, a little after.)
  const since = began - 5400;
  const rows = [...PHASES, { ...AT_WORK, startedAt: since }, QUEUED];
  for (const d of [
    CALL,
    answered('tool_use_result'),
    STARTED,
    LISTED,
    progress(rows, TOTALS),
  ])
    logged(v, cx, 'c', d);
  cx.frame(v);
  framesIn(v, cx, 3000); // (the first frames settle the view and make the row's own)
  const { frames, alone, words } = framesIn(v, cx, 10000);
  assert.equal(frames, 0, `${frames} frames of the pane in ten seconds`);
  assert.equal(alone >= 9 && alone <= 12, true, `${alone} drawings of the row's view`);
  const agents = Math.floor((Date.now() - since) / 1000);
  assert.ok(
    words.includes(`running ${agents}s`),
    `the agent's clock: ${words.filter(w => /running/.test(w)).join(' | ')}`
  );
  assert.ok(
    words.some(w =>
      w.endsWith(` · ${Math.floor((Date.now() - began) / 1000)}s`)
    ),
    "the run's own"
  );
  // It ends: the clocks stand, and the pane draws nothing by itself.
  logged(
    v,
    cx,
    'c',
    progress(
      [...PHASES, { ...AT_WORK, state: 'done', durationMs: 18000 }],
      TOTALS
    )
  );
  logged(v, cx, 'c', of('task_updated', { patch: { status: 'completed' } }));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'background_tasks_changed',
    tasks: [],
  });
  framesIn(v, cx, 3000);
  const rest = framesIn(v, cx, 60000);
  assert.deepEqual([rest.frames, rest.alone], [0, 0]);
});

test('a clock notes the moment its words change: the next second, the next minute once it counts hours', () => {
  const notes = [];
  // A row's own view is drawing: what it reads is noted (ui.js `noted`).
  const pane = () =>
    fakePane({
      t: theme,
      rows: {
        inView: true,
        note: (kind, what, value) => notes.push([kind, what, value]),
      },
    });
  // (The tests before this one moved the clock.)
  const now = Date.now();
  const begun = [
    ['c', CALL],
    ['c', answered('tool_use_result')],
    ['c', STARTED, now - 62000],
    ['c', LISTED],
  ];
  const { row } = shown(
    fed([
      ...begun,
      ['c', progress([{ ...AT_WORK, startedAt: now - 5400 }], TOTALS)],
    ])
  );
  const drawn = texts(toolRow(pane(), row, 0));
  assert.ok(drawn.includes('running 5s'), drawn.join(' | '));
  assert.ok(drawn.some(text => text.endsWith(' · 1m 2s')), drawn.join(' | '));
  // The run began 62 s ago, the agent 5.4 s ago.
  assert.deepEqual(
    notes.filter(([kind]) => kind === 'past'),
    [
      ['past', now + 1000, false],
      ['past', now + 600, false],
    ]
  );
  notes.length = 0;
  const hours = shown(
    fed([
      ...begun,
      ['c', progress([{ ...AT_WORK, startedAt: now - 3_725_000 }], TOTALS)],
    ])
  );
  assert.ok(texts(toolRow(pane(), hours.row, 0)).includes('running 1h 2m'));
  assert.deepEqual(notes.filter(([kind]) => kind === 'past').pop(), [
    'past',
    now + 55_000,
    false,
  ]);
});

// -- the end of a run ---------------------------------------------------------------------------

test('a run that ended: how it ended, what failed, what it returned, read from the report Claude was given', () => {
  const { d, parts } = shown(fed(ENDED));
  assert.equal(d.meta, '3/7 agents done · 1 failed · 1 blocked · finished');
  assert.equal(d.under, '52k tokens · 25 tool uses · 1m 30s');
  assert.deepEqual([d.since, d.open, d.running], [null, false, false]);
  assert.deepEqual(
    parts.map(p => p.type),
    ['workflow', 'outcome', 'pre', 'pre', 'script']
  );
  // The one that waited ended with the run: stopped, and not one of the failed.
  const [group] = part(parts, 'workflow').groups;
  assert.deepEqual(
    [group.says, group.agents.find(a => a.label === 'read db').right],
    ['3/7 done · 1 failed · 1 blocked', 'stopped']
  );
  assert.equal(part(parts, 'workflow').groups[1].says, 'no agents');
  const outcome = part(parts, 'outcome');
  assert.equal(
    outcome.counts,
    '7 agents: 3 done · 3 with an error · 1 skipped'
  );
  assert.equal(
    outcome.texts()[0].text,
    'Result\n7 agents: 3 done · 3 with an error · 1 skipped'
  );
  assert.deepEqual(
    [part(parts, 'pre', 'failures').text, part(parts, 'pre', 'failures').tone],
    ['read cli: stalled > 10 min', 'bad']
  );
  assert.equal(
    part(parts, 'pre', 'result').text,
    '{\n  "bugs": 3,\n  "note": "a < b & c"\n}'
  );
  // While it runs there is no result to show, whatever the task holds.
  assert.deepEqual(
    shown(fed(RUNNING)).parts.map(p => p.type),
    ['workflow', 'script']
  );
});

test('a text a run returned shows as the text it is; a run that failed says why', () => {
  const words = fed([
    ...ENDED.slice(0, -1),
    ['c', told({ result: '"## Found\\n\\nTwo bugs."', failures: '' })],
  ]);
  const box = part(shown(words).parts, 'box');
  assert.deepEqual(
    [box.text, box.texts()[0].md],
    ['## Found\n\nTwo bugs.', true]
  );
  const failed = fed([
    ...RUNNING,
    [
      'c',
      of('task_updated', {
        patch: {
          status: 'failed',
          error: 'TypeError: agent is not a function',
          end_time: NOW,
        },
      }),
    ],
    [
      'c',
      of('task_notification', {
        status: 'failed',
        summary:
          'Dynamic workflow "Review the diff" failed: TypeError: agent is not a function',
        usage: TOTALS,
      }),
    ],
    [
      'c',
      told({
        status: 'failed',
        result: null,
        failures: '',
        summary:
          'Dynamic workflow "Review the diff" failed: TypeError: agent is not a function',
      }),
    ],
  ]);
  const { d, parts } = shown(failed);
  assert.match(d.meta, / · run failed$/);
  assert.equal(
    part(parts, 'outcome').error,
    'TypeError: agent is not a function'
  );
  // The agents the run never spoke of again ended with it.
  assert.equal(
    part(parts, 'workflow').groups[0].agents.find(a => a.label === 'read ui')
      .right,
    'stopped'
  );
  // A run that was stopped is "killed" in what Claude is told, "stopped" on its row.
  const killed = fed([
    ['h', CALL],
    ['h', answered('toolUseResult')],
    ['h', told({ status: 'killed', result: null, failures: '' })],
  ]);
  assert.equal(killed.tasks.get('w1').status, 'stopped');
});

test('the rows that ride on the news of the end are laid over the last list: a row cut short there keeps what was known of it', () => {
  // (2.1.328 `poa`: past 40 KB an agent keeps its state, counts and error.)
  const cut = AT_END.filter(row => row.type === 'workflow_agent').map(
    ({
      type,
      index,
      label,
      state,
      phaseIndex,
      error,
      tokens,
      toolCalls,
      durationMs,
    }) => ({
      type,
      index,
      label,
      state,
      phaseIndex,
      error,
      tokens,
      toolCalls,
      durationMs,
    })
  );
  const state = fed([
    ...RUNNING,
    ['c', of('task_updated', { patch: { status: 'completed' } })],
    [
      'c',
      of('task_notification', {
        status: 'completed',
        usage: TOTALS,
        workflow_progress: cut.slice(0, 6),
        workflow_progress_omitted: 1,
      }),
    ],
  ]);
  const { groups } = part(shown(state).parts, 'workflow');
  const line = label => groups[0].agents.find(a => a.label === label);
  assert.deepEqual(
    [line('read ui').state, line('read ui').right, line('read ui').facts],
    [
      'done',
      '30s',
      'opus-4-8 → sonnet-5 · attempt 2 (stalled) · 9.0k tokens · 3 tool uses',
    ]
  );
  assert.equal(line('read api').result, '{"bugs":2}');
  assert.deepEqual(
    groups.map(g => g.title),
    ['Read', 'Fix']
  );
  assert.equal(line('read y').right, 'blocked'); // (left out of the last list: as it stood)
});

test('an ended run stays listed in Background work, among what ended', () => {
  const live = tasksShown(fed(RUNNING));
  assert.deepEqual(
    live.running.map(x => [x.id, x.kind, x.live]),
    [['w1', 'local_workflow', true]]
  );
  const { list, running } = tasksShown(fed(ENDED));
  assert.deepEqual(running, []);
  assert.deepEqual(
    list.map(x => [
      x.id,
      x.kind,
      x.live,
      x.status,
      x.usage.total_tokens,
      x.summary,
    ]),
    [
      [
        'w1',
        'local_workflow',
        false,
        'completed',
        52000,
        'Dynamic workflow "Review the diff" completed',
      ],
    ]
  );
});

// -- the script ---------------------------------------------------------------------------------

test('the script is behind a fold of its own, drawn as a file that was read; what the call handed it under it', () => {
  const state = fed(ENDED);
  const { row, parts } = shown(state);
  const script = part(parts, 'script');
  assert.deepEqual(
    [script.code, script.size, script.args],
    [SCRIPT, '4 lines', '{\n  "pr": 12\n}']
  );
  const id = ids.tool('k', row);
  const [code, args] = rowTexts(row, { key: 'k', cwd: '/w' }).texts.filter(
    t => t.name === 'script' || t.name === 'args'
  );
  assert.deepEqual(
    [code.text, code.open, code.more.id],
    [SCRIPT, [id, ids.script(id)], `${id}-script:all`]
  );
  assert.deepEqual(
    [args.text, args.open],
    ['{\n  "pr": 12\n}', [id, ids.script(id)]]
  );
  // Folded: its line, not its code. Open: the code, and the arguments.
  const v = fakePane({ t: theme, open: new Map([[id, true]]) });
  const folded = texts(toolRow(v, row, 0));
  assert.deepEqual(
    [
      folded.includes('Script'),
      folded.includes('4 lines'),
      folded.join('').includes('agent("read")'),
    ],
    [true, true, false]
  );
  v.open.set(ids.script(id), true);
  const open = texts(toolRow(v, row, 0)).join('');
  assert.ok(open.includes('agent') && open.includes('"read"'), open);
  assert.ok(open.includes('"pr": 12'));
  // A call still being written, and one whose run was not told its script: the call's own.
  const typed = fed([['c', CALL]]);
  assert.deepEqual(
    [shown(typed).d.body, shown(typed).parts.map(p => p.type)],
    ['workflow', ['script']]
  );
  const named = fed([
    [
      'c',
      {
        ...CALL,
        message: {
          ...CALL.message,
          content: [
            {
              type: 'tool_use',
              id: 't1',
              name: 'Workflow',
              input: { name: 'review' },
            },
          ],
        },
      },
    ],
  ]);
  assert.equal(shown(named).d.body, 'json');
});

// -- read back as it was told -------------------------------------------------------------------

const DRIVER = [
  'import importlib.util, json, sys',
  'spec = importlib.util.spec_from_file_location("bridge", sys.argv[1])',
  'bridge = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(bridge)',
  'out = []',
  'entries = json.load(open(sys.argv[3]))',
  'bridge.Daemon.replay_workflows(None, sys.argv[2], entries, lambda kind, data, limit=None, t=None: out.append({"k": kind, "d": data, "t": t}))',
  'json.dump(out, sys.stdout)',
].join('\n');

// What the daemon tells of a run from its file (bridge.py `replay_workflows`), for the
// entries of a session's file that stands beside it.
function readBack(run, entries) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-wf15-'));
  try {
    fs.mkdirSync(path.join(folder, 'sess', 'workflows'), { recursive: true });
    fs.writeFileSync(
      path.join(folder, 'sess', 'workflows', `${ANSWER.runId}.json`),
      JSON.stringify(run)
    );
    fs.writeFileSync(
      path.join(folder, 'entries.json'),
      JSON.stringify(entries)
    );
    const out = execFileSync(
      'python3',
      [
        '-I',
        '-S',
        '-c',
        DRIVER,
        new URL('../mod/bridge.py', import.meta.url).pathname,
        path.join(folder, 'sess.jsonl'),
        path.join(folder, 'entries.json'),
      ],
      { env: { ...process.env, XDG_STATE_HOME: folder }, timeout: 20000 }
    );
    return JSON.parse(out.toString());
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

// What a row shows, part by part, with nothing of how it came to be.
const rowParts = state => {
  const { d, parts } = shown(state);
  const { title, detail, meta, under, since, body, open, running } = d;
  return {
    line: { title, detail, meta, under, since, body, open, running },
    parts: parts.map(p => ({
      type: p.type,
      name: p.name ?? null,
      texts: p.texts().map(t => [t.name, t.text, t.md]),
    })),
    groups: part(parts, 'workflow')?.groups ?? null,
  };
};

for (const [name, how] of [
  [
    'a run that finished',
    { status: 'completed', result: { bugs: 3, note: 'a < b & c' } },
  ],
  [
    'a run that failed',
    { status: 'failed', error: 'TypeError: agent is not a function' },
  ],
]) {
  test(`${name}, read back from its file after a reload, shows what it showed live`, () => {
    const failed = how.status === 'failed';
    const summary = failed
      ? `Dynamic workflow "Review the diff" failed: ${how.error}`
      : 'Dynamic workflow "Review the diff" completed';
    const news = told(
      failed
        ? { status: 'failed', result: null, failures: '', summary }
        : { summary }
    );
    // The run that failed was started from a file: its script is not in the call, and
    // is known from what the run was told (live) and from the run's file (read back).
    const call = failed
      ? {
          ...CALL,
          message: {
            ...CALL.message,
            content: [
              {
                type: 'tool_use',
                id: 't1',
                name: 'Workflow',
                input: { scriptPath: '/p/s/wf.js', args: { pr: 12 } },
              },
            ],
          },
        }
      : CALL;
    const live = fed([
      ['c', call],
      ...RUNNING.slice(1),
      ['c', progress(AT_END, TOTALS)],
      [
        'c',
        of('task_updated', {
          patch: {
            status: how.status,
            end_time: NOW + 28000,
            ...(failed ? { error: how.error } : {}),
          },
        }),
        NOW + 28000,
      ],
      [
        'c',
        of('task_notification', {
          status: how.status,
          output_file: '/tmp/tasks/w1.output',
          summary,
          usage: TOTALS,
        }),
        NOW + 28000,
      ],
      ['c', { type: 'system', subtype: 'background_tasks_changed', tasks: [] }],
      ['c', news],
    ]);
    // The session's file has the call, its answer and what Claude was told; the run's
    // file, what Claude Code writes when a run ends (2.1.328 `doa`).
    const entries = [call, answered('toolUseResult'), news];
    const run = {
      runId: ANSWER.runId,
      timestamp: new Date(NOW + 28000).toISOString(),
      taskId: 'w1',
      script: SCRIPT,
      scriptPath: '/p/s/wf.js',
      args: { pr: 12 },
      result: how.result,
      agentCount: 7,
      logs: ['started'],
      durationMs: 90000,
      error: how.error,
      summary: 'Review the diff',
      workflowName: 'review',
      status: how.status,
      startTime: NOW - 62000,
      phases: ['Read', 'Fix'],
      workflowProgress: AT_END,
      totalTokens: 52000,
      totalToolCalls: 25,
    };
    const lines = readBack(run, entries);
    assert.deepEqual(
      lines.map(line => line.d.subtype),
      ['task_started', 'task_progress', 'task_updated', 'task_notification']
    );
    const back = fed([
      ['b', { type: 'history_begin', session_id: 's', count: entries.length }],
      ...entries.map(e => ['h', e]),
      ...lines.map(line => [line.k, line.d, line.t]),
      ['b', { type: 'history_end', session_id: 's' }],
    ]);
    assert.deepEqual(rowParts(back), rowParts(live));
    // (And it says something: the comparison is not of two empty rows.)
    assert.equal(
      rowParts(back).line.under,
      '52k tokens · 25 tool uses · 1m 30s'
    );
    assert.equal(part(shown(back).parts, 'script').code, SCRIPT);
    // Background work lists it the same: how it ended, what it used, its last summary.
    const listed = state =>
      tasksShown(state).list.map(x => [x.id, x.kind, x.live, x.status, x.usage, x.summary, x.description]);
    assert.deepEqual(listed(back), listed(live));
    assert.equal(listed(back)[0][5], summary);
  });
}

test('a run whose report the conversation does not have shows what its file says it returned', () => {
  const entries = [CALL, answered('toolUseResult')];
  const run = {
    taskId: 'w1',
    script: SCRIPT,
    result: { bugs: 3 },
    durationMs: 90000,
    status: 'completed',
    startTime: NOW - 62000,
    workflowProgress: AT_END,
    totalTokens: 52000,
    totalToolCalls: 25,
  };
  const lines = readBack(run, entries);
  const back = fed([
    ...entries.map(e => ['h', e]),
    ...lines.map(line => [line.k, line.d, line.t]),
    ['b', { type: 'history_end', session_id: 's' }],
  ]);
  const { d, parts } = shown(back);
  assert.equal(part(parts, 'pre', 'result').text, '{\n  "bugs": 3\n}');
  assert.equal(d.script, SCRIPT);
  // What the run used, and when it began and ended, are the file's word alone here.
  assert.equal(d.under, '52k tokens · 25 tool uses · 1m 30s');
  const task = back.tasks.get('w1');
  assert.deepEqual([task.startedAt, task.endedAt], [NOW - 62000, NOW + 28000]);
});
