// tools/test.sh node test/t16-listed.test.mjs
// 16P2: a run's row made the lines of every agent of the run and listed 60 of them, once a
// second while the run goes: 18 ms a drawing at 2,000 agents. The counts and the choice go
// by each agent's state alone, and the lines are made for the ones listed.
//   - what the row says is what it said: made-up runs of 0 to 400 agents in every state,
//     each phase's title, counts, listed agents (every part of each line) and "… not
//     listed" against values worked out here, from how each agent was made (no word of
//     the code under test is asked for what it should answer);
//   - a run of 2,000 agents reads what only a line needs (its label, its model, what it
//     used) of the listed agents alone: counted by the reads, never by the time taken.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { duration, plural, tokens } = await import('../mod/format.js');
const { apply, createState } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts, rowTexts } = await import('../mod/rowparts.js');

const LISTED = 60;
const NOW = 1_800_000_000_000;

// A generator of the same numbers each run (mulberry32).
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The ways the wire says each state (the comment over `agentState`), as { row, state }:
// the fields that say it, and the state a person reads. `live`: the run still runs (one
// that is over has nothing queued or running: what did not end reads "stopped").
const SAID = [
  () => ({ row: { state: 'done' }, state: 'done' }),
  () => ({ row: { state: 'done', cached: true }, state: 'done' }),
  live => ({
    row: { state: 'progress', startedAt: NOW - 5000 },
    state: live ? 'running' : 'stopped',
  }),
  live => ({
    row: { state: 'start', queuedAt: NOW - 9000 },
    state: live ? 'queued' : 'stopped',
  }),
  live => ({
    row: { state: 'start', queuedAt: NOW - 9000, startedAt: NOW - 100 },
    state: live ? 'running' : 'stopped',
  }),
  () => ({ row: { state: 'error', error: 'boom' }, state: 'failed' }),
  () => ({ row: { state: 'failed', error: 'boom of old' }, state: 'failed' }),
  () => ({
    row: { state: 'error', skipped: true, error: 'skipped by user' },
    state: 'skipped',
  }),
  () => ({
    row: { state: 'error', blocked: true, error: 'needs another' },
    state: 'blocked',
  }),
  () => ({
    row: {
      state: 'error',
      endedWithRun: 'failed',
      error: 'Stopped because the workflow failed',
    },
    state: 'stopped',
  }),
  () => ({
    row: { state: 'error', error: 'Stopped because the workflow was stopped' },
    state: 'stopped',
  }),
];

// One agent as the wire says it, and the line the row draws of it, worked out here.
function agent(index, phase, live, rand) {
  const { row, state } = SAID[Math.floor(rand() * SAID.length)](live);
  const used = rand() < 0.5 ? 1000 + Math.floor(rand() * 90000) : 0;
  const calls = rand() < 0.5 ? 1 + Math.floor(rand() * 9) : 0;
  const took =
    state === 'done' || rand() < 0.2
      ? 1000 * (1 + Math.floor(rand() * 500))
      : 0;
  const tool = rand() < 0.6;
  const wire = {
    type: 'workflow_agent',
    index,
    phaseIndex: phase,
    phaseTitle: `Phase ${phase}`,
    label: `agent-${index}`,
    agentId: `a${index}`,
    agentType: 'reviewer',
    ...row,
    ...(used ? { tokens: used } : {}),
    ...(calls ? { toolCalls: calls } : {}),
    ...(took ? { durationMs: took } : {}),
    ...(tool ? { lastToolName: 'Bash', lastToolSummary: `ls ${index}` } : {}),
    ...(state === 'done' ? { resultPreview: `answer ${index}` } : {}),
  };
  const bad = state === 'failed' || state === 'blocked';
  const line = {
    index,
    state,
    label: `agent-${index}`,
    right: [state === 'done' ? '' : state, took ? duration(took) : '']
      .filter(Boolean)
      .join(' · '),
    since: state === 'running' ? wire.startedAt : null,
    facts: [
      'reviewer',
      row.cached ? 'from an earlier run' : '',
      used ? `${tokens(used)} tokens` : '',
      calls ? plural(calls, 'tool use') : '',
    ]
      .filter(Boolean)
      .join(' · '),
    what: bad
      ? row.error
      : state === 'running' && tool
        ? `now: Bash(ls ${index})`
        : '',
    bad,
    result: state === 'done' ? `answer ${index}` : '',
    agent: `a${index}`,
  };
  return { wire, line };
}

// A run of `n` agents over `phases` phases (some of them with no agent), in the order the
// wire lists them (not by phase), and what each phase of its row says, worked out here:
// past 60 agents the ones not done are listed first, in the row's order (phase by phase,
// each phase's as the wire has them), then done ones while there is room.
function run(n, phases, live, rand) {
  const made = [];
  for (let i = 1; i <= n; i += 1)
    made.push(agent(i, 1 + Math.floor(rand() * phases), live, rand));
  const inOrder = [];
  for (let p = 1; p <= phases; p += 1)
    inOrder.push(...made.filter(a => a.wire.phaseIndex === p));
  const notDone = inOrder.filter(a => a.line.state !== 'done');
  const shown = new Set([
    ...notDone.slice(0, LISTED),
    ...inOrder
      .filter(a => a.line.state === 'done')
      .slice(0, Math.max(0, LISTED - notDone.length)),
  ]);
  const groups = [];
  for (let p = 1; p <= phases; p += 1) {
    const all = inOrder.filter(a => a.wire.phaseIndex === p);
    const count = state => all.filter(a => a.line.state === state).length;
    const listed = all.filter(a => shown.has(a));
    const left = all.length - listed.length;
    groups.push({
      title: `Phase ${p}`,
      says: all.length
        ? [
            `${count('done')}/${all.length} done`,
            count('failed') ? `${count('failed')} failed` : '',
            count('blocked') ? `${count('blocked')} blocked` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : live
          ? 'not started yet'
          : 'no agents',
      agents: listed.map(a => a.line),
      more: left ? `${left} more agent${left === 1 ? '' : 's'} not listed` : '',
    });
  }
  const wire = [];
  for (let p = 1; p <= phases; p += 1)
    wire.push({ type: 'workflow_phase', index: p, title: `Phase ${p}` });
  wire.push(...made.map(a => a.wire));
  return { wire, groups };
}

// The run's row in a store of its own: the call, its task, the list of its agents; an
// ended one, the task's end.
function rowOf(wire, live) {
  const state = createState();
  let seq = 0;
  const log = d => apply(state, { s: (seq += 1), t: NOW, k: 'c', d });
  log({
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
          input: { script: 'x()' },
        },
      ],
    },
  });
  log({
    type: 'system',
    subtype: 'task_started',
    task_id: 'w1',
    tool_use_id: 't1',
    task_type: 'local_workflow',
    description: 'd',
  });
  log({
    type: 'system',
    subtype: 'task_progress',
    task_id: 'w1',
    tool_use_id: 't1',
    workflow_progress: wire,
  });
  if (!live)
    log({
      type: 'system',
      subtype: 'task_updated',
      task_id: 'w1',
      patch: { status: 'completed' },
    });
  return state.tools.get('t1');
}

const groupsOf = row =>
  bodyParts(row, describe(row, '/w', null), 'x', {}).parts.find(
    p => p.type === 'workflow'
  )?.groups ?? [];

// (Without the tone: a colour, the table's own; t16-tone.test.mjs holds it.)
const plain = groups =>
  groups.map(g => ({
    ...g,
    agents: g.agents.map(({ tone: _tone, ...line }) => line),
  }));

test('a run of 0 to 400 agents in every state: each phase says and lists what was worked out by hand', () => {
  const rand = seeded(16);
  const sizes = [0, 1, 2, 59, 60, 61, 62, 119, 120, 121, 200, 399, 400];
  for (let i = 0; i < 150; i += 1) sizes.push(Math.floor(rand() * 401));
  const states = new Set();
  let cut = 0;
  for (const n of sizes) {
    for (const live of [true, false]) {
      const phases = 1 + Math.floor(rand() * 5);
      const made = run(n, phases, live, rand);
      const row = rowOf(made.wire, live);
      const got = groupsOf(row);
      assert.deepEqual(
        plain(got),
        made.groups,
        `${n} agents, ${phases} phases, live ${live}`
      );
      for (const g of got) for (const a of g.agents) states.add(a.state);
      if (got.some(g => g.more)) cut += 1;
      // What find reads of the row: the same lines, top to bottom.
      const said = made.groups
        .flatMap(g => [
          g.title,
          g.says,
          ...g.agents.flatMap(a => [
            a.label,
            a.right,
            a.facts,
            a.what,
            a.result,
          ]),
          g.more,
        ])
        .filter(Boolean)
        .join('\n');
      const found = rowTexts(row, { key: 'k', cwd: '/w' }).texts.find(
        t => t.name === 'workflow'
      );
      assert.equal(found?.text ?? '', said, `find, ${n} agents, live ${live}`);
    }
  }
  // (The runs made here do reach every state and the cut: else this compared little.)
  assert.deepEqual([...states].sort(), [
    'blocked',
    'done',
    'failed',
    'queued',
    'running',
    'skipped',
    'stopped',
  ]);
  assert.ok(cut > 100, `${cut} runs listed fewer agents than they have`);
});

// An agent of the wire that counts when a field only its line needs is read (its state
// is said by other fields: `state`, `skipped`, `blocked`, `endedWithRun`, `error`,
// `queuedAt`, `startedAt`).
const LINE_ONLY = [
  'label',
  'model',
  'tokens',
  'toolCalls',
  'resultPreview',
  'lastToolName',
];
function counted(wire, read) {
  return wire.map(entry =>
    entry.type === 'workflow_agent'
      ? new Proxy(entry, {
          get(target, name) {
            if (LINE_ONLY.includes(name)) read.add(target.index);
            return target[name];
          },
        })
      : entry
  );
}

test('a run of 2,000 agents: a line is made of the 60 listed, not of every agent', () => {
  const rand = seeded(2000);
  for (const live of [true, false]) {
    const made = run(2000, 8, live, rand);
    const listed = made.groups.flatMap(g => g.agents.map(a => a.index));
    assert.equal(listed.length, LISTED);

    const drawn = new Set();
    const row = rowOf(counted(made.wire, drawn), live);
    drawn.clear();
    const got = groupsOf(row);
    assert.deepEqual(plain(got), made.groups);
    assert.deepEqual(
      [...drawn].sort((a, b) => a - b),
      [...listed].sort((a, b) => a - b),
      'the row'
    );

    const found = new Set();
    const again = rowOf(counted(made.wire, found), live);
    found.clear();
    rowTexts(again, { key: 'k', cwd: '/w' });
    assert.deepEqual(
      [...found].sort((a, b) => a - b),
      [...listed].sort((a, b) => a - b),
      'find'
    );
  }
});
