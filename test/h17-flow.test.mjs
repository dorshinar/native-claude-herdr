// tools/test.sh node test/h17-flow.test.mjs
// A workflow's words, pass 17.
// 17W1: a run that waits for the usage limit: its row said "waiting" and "waits for the
// usage limit to reset", never until when (the store keeps `resets_at`; its one reader
// took it for a yes); "Background work" listed the same run as "running <clock>"; each
// agent at work kept a counting clock. One answer now (workflow.js `taskWaits`), asked
// by the row, the agents and the sheet: the row says until when ("resets in 1h 30m", as
// every reset of a limit is said), no clock counts for the run or its agents, and the
// sheet says "waiting" where the clock stood.
// `resets_at` is seconds since 1970 (2.1.328 writes `new Date(resetsAt * 1000)`); a hold
// for a changed login keeps the old time and says so only in its summary.
// 17W2: an agent that waits for a place has no start; "Background work" counted it as
// running and read "running 0ms" for ever: its word, "queued", stands there.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { click, elements, texts, theme } from './stubs/tree.mjs';

// (A moment after the recorded run's 465th line: its clocks count from their own starts.)
const clock = holdClock(1_795_346_560_000);

await import('../mod/main.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts, ids } = await import('../mod/rowparts.js');
const { flowAgent, resetsIn, taskWaits, waitSays } = await import('../mod/workflow.js');
const { toolRow } = await import('../mod/transcript.js');

const NOW = clock.now;
const SECONDS = Math.floor(NOW / 1000);
const HOUR = 3600;
const LOGIN = 'Paused · login changed · continue it from the terminal';
const LIMIT = 'Paused · continues after the usage limit resets at 3:30pm';

const A = (index, more) => ({
  type: 'workflow_agent',
  index,
  phaseIndex: 1,
  phaseTitle: 'Read',
  label: `ag${index}`,
  agentId: `a${index}`,
  ...more,
});
const AGENTS = [
  A(1, { state: 'done' }),
  A(2, { state: 'progress', startedAt: NOW - 5000 }),
  A(3, { state: 'start', queuedAt: NOW - 100 }),
];

// A conversation with one workflow that runs (as t16-task has it): its call, the call's
// answer, Claude Code's list of the background, the task and the list of its agents.
function running() {
  const state = createState();
  let seq = 0;
  const log = (d, k = 'c') =>
    apply(state, { s: (seq += 1), t: NOW + seq, k, d });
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
    type: 'user',
    uuid: 'u-1',
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 't1', content: 'started' }],
    },
    tool_use_result: {
      taskId: 'w1',
      taskType: 'local_workflow',
      runId: 'wf_1',
    },
  });
  log({
    type: 'system',
    subtype: 'background_tasks_changed',
    tasks: [{ task_id: 'w1', task_type: 'local_workflow', description: 'd' }],
  });
  log({
    type: 'system',
    subtype: 'task_started',
    task_id: 'w1',
    tool_use_id: 't1',
    task_type: 'local_workflow',
    description: 'd',
  });
  const progress = more =>
    log({
      type: 'system',
      subtype: 'task_progress',
      task_id: 'w1',
      tool_use_id: 't1',
      ...more,
    });
  progress({
    workflow_progress: [
      { type: 'workflow_phase', index: 1, title: 'Read' },
      ...AGENTS,
    ],
  });
  return {
    state,
    log,
    progress,
    // Claude Code's word while the run waits, about one a minute.
    waits: (wait, summary = LIMIT) =>
      progress({ usage_limit_wait: wait, summary }),
    row: () => state.tools.get('t1'),
    task: () => state.tasks.get('w1'),
  };
}
const said = row => describe(row, '/w', null);
const agents = row =>
  bodyParts(row, said(row), 'x', {})
    .parts.find(p => p.type === 'workflow')
    .groups.flatMap(g => g.agents);

// -- 17W1 -----------------------------------------------------------------------------------------

test('17W1: taskWaits: whether a run waits, until when (seconds since 1970), and whether for a login', () => {
  const run = running();
  assert.equal(taskWaits(run.task()), null, 'a run at work waits for nothing');
  run.waits({ resets_at: SECONDS + HOUR });
  assert.deepEqual(taskWaits(run.task()), {
    login: false,
    until: (SECONDS + HOUR) * 1000,
  });
  // No time named.
  run.waits({});
  assert.deepEqual(taskWaits(run.task()), { login: false, until: null });
  // A login: the time it still names is the old one, and no reset brings the run back.
  run.waits({ resets_at: SECONDS - 60 }, LOGIN);
  assert.deepEqual(taskWaits(run.task()), { login: true, until: null });
  // The first word without it: the run goes on.
  run.progress({ summary: 'working' });
  assert.equal(taskWaits(run.task()), null);
  // Over: nothing waits.
  run.waits({ resets_at: SECONDS + HOUR });
  run.log({
    type: 'system',
    subtype: 'task_notification',
    task_id: 'w1',
    tool_use_id: 't1',
    status: 'stopped',
  });
  assert.equal(taskWaits(run.task()), null);
  assert.equal(taskWaits(null), null);
  assert.equal(taskWaits({ status: 'running', limitWait: 0 }), null);
});

test('17W1: resetsIn says a time that is ahead, as the usage sheet says one, and no other', () => {
  assert.equal(resetsIn(NOW + 90 * 60000, NOW), 'resets in 1h 30m');
  assert.equal(resetsIn(NOW + 40000, NOW), 'resets in 40s');
  assert.equal(resetsIn(NOW + 3 * 86400000, NOW), 'resets in 3d');
  assert.equal(resetsIn(NOW, NOW), '');
  assert.equal(resetsIn(NOW - 1000, NOW), '', 'past');
  // (Milliseconds taken for seconds are a time 50,000 years off: no limit's window.)
  assert.equal(resetsIn(NOW * 1000, NOW), '');
  assert.equal(resetsIn(NOW + 9 * 86400000, NOW), '');
});

test('17W1, 18Q1: the row of a run that waits: "waiting", until when, no clock; an agent of it whose row still runs counts on', () => {
  const run = running();
  let d = said(run.row());
  assert.match(d.meta, / · running$/);
  assert.equal(d.since, run.task().startedAt, 'at work it counts');
  assert.equal(d.until, null);
  assert.equal(agents(run.row()).find(a => a.index === 2).since, NOW - 5000);

  run.waits({ resets_at: SECONDS + HOUR });
  d = said(run.row());
  assert.match(d.meta, / · waiting$/);
  assert.match(d.under, /(^| · )waits for the usage limit$/);
  assert.equal(d.until, (SECONDS + HOUR) * 1000);
  assert.deepEqual([d.since, d.waits, d.running], [null, true, true]);
  // Its agents stand as they stood; the one at work is at work (it joins the wait when
  // its own request is refused, and its row has no start then).
  assert.deepEqual(
    agents(run.row()).map(a => [a.state, a.since]),
    [
      ['done', null],
      ['running', NOW - 5000],
      ['queued', null],
    ]
  );

  // No time named: the words as they were.
  run.waits({});
  d = said(run.row());
  assert.match(d.under, /(^| · )waits for the usage limit to reset$/);
  assert.deepEqual([d.until, d.since], [null, null]);

  // A login: said in the pane's words, with no time.
  run.waits({ resets_at: SECONDS + HOUR }, LOGIN);
  d = said(run.row());
  assert.match(d.meta, / · waiting$/);
  assert.match(
    d.under,
    /(^| · )the login changed: continue it from the terminal$/
  );
  assert.deepEqual([d.until, d.since], [null, null]);
  assert.equal(
    waitSays(taskWaits(run.task())),
    'the login changed: continue it from the terminal'
  );

  // It goes on: "running", and the clocks count again.
  run.progress({ summary: 'working' });
  d = said(run.row());
  assert.match(d.meta, / · running$/);
  assert.deepEqual(
    [d.until, d.waits, d.since],
    [null, false, run.task().startedAt]
  );
  assert.equal(agents(run.row()).find(a => a.index === 2).since, NOW - 5000);
});

test('17W1: a paused run says "paused", whatever it waited for before', () => {
  const run = running();
  run.waits({ resets_at: SECONDS + HOUR });
  run.log({
    type: 'system',
    subtype: 'task_updated',
    task_id: 'w1',
    patch: { status: 'paused' },
  });
  const d = said(run.row());
  assert.match(d.meta, / · paused$/);
  assert.deepEqual([d.waits, d.until, d.since], [false, null, null]);
  assert.doesNotMatch(d.under, /usage limit/);
});

// -- drawn: the real run (fixtures/workflow.jsonl), while its two agents work ---------------------

const LINES = fs
  .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const AT_WORK = 465; // both agents of the first phase at work

// A pane on the real run as it stood then, its row open and "Background work" over it.
async function watching() {
  farSide();
  const { v, cx } = await realPane();
  const state = createState();
  for (const line of LINES) if (line.s <= AT_WORK) apply(state, line);
  state.session.id ??= 'a-conversation';
  v.session.state = state;
  const row = () => v.session.state.tools.get(TOOL);
  v.open.set(ids.tool(v.key, row()), true);
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  const w = {
    v,
    cx,
    row,
    sheet: () => texts(sheetView(v, theme)),
    clocks: () => w.sheet().filter(text => /^running \d/.test(text)),
    inRow: () => texts(toolRow(v, row(), 0)),
    glyphs: () =>
      elements(toolRow(v, row(), 0))
        .filter(el => el.kind === 'svg')
        .map(el => String(el.args[0]).split('/').pop())
        .filter(name => name === 'spinner.svg' || name === 'clock.svg'),
    tick: async () => {
      sheetTick(v, cx);
      await cx.settle();
    },
    progress: more =>
      logged(v, cx, 'c', {
        type: 'system',
        subtype: 'task_progress',
        task_id: TASK,
        tool_use_id: TOOL,
        ...more,
      }),
  };
  await w.tick();
  return w;
}

test('17W1 drawn: the row says "resets in 1h 30m" and counts down; "Background work" says "waiting" where its clock stood', async () => {
  const w = await watching();
  const { v, cx } = w;
  // At work: a clock in the sheet, a spinner and clocks on the row.
  assert.equal(w.clocks().length, 1);
  assert.deepEqual(w.glyphs(), ['spinner.svg']);
  assert.ok(w.inRow().filter(text => /\b\d+s$/.test(text)).length >= 3);

  w.progress({
    usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 },
    summary: LIMIT,
  });
  await w.tick();
  const under = () => w.inRow().find(text => text.includes('usage limit'));
  assert.match(under(), /(^| · )waits for the usage limit · resets in 1h 30m$/);
  assert.ok(
    w.inRow().some(text => / · waiting$/.test(text)),
    JSON.stringify(w.inRow())
  );
  assert.equal(
    w.inRow().filter(text => /\b\d+s$/.test(text)).every(text => /^running \d+s$/.test(text)),
    true,
    'no clock on the run\'s own line: only its agents still at work count'
  );
  assert.deepEqual(w.glyphs(), ['clock.svg'], 'and no spinner turns over it');
  // "Background work": no clock, "waiting" in its place, and Stop stays.
  // (With until when, as the row says it: test/q17-flow.test.mjs.)
  assert.deepEqual(w.clocks(), []);
  assert.equal(w.sheet().filter(text => text === 'waiting · resets in 1h 30m').length, 1);
  assert.deepEqual(
    [...v.kept.tasks.clocks.keys()],
    [],
    'no clock is kept for it'
  );

  // (Its own view is told when the words are next others: within half a minute.)
  const notes = [];
  const rows = [v.rows.inView, v.rows.note];
  v.rows.inView = true;
  v.rows.note = (kind, what, value) => notes.push([kind, what, value]);
  w.inRow();
  [v.rows.inView, v.rows.note] = rows;
  assert.ok(
    notes.some(
      ([kind, at, value]) =>
        kind === 'past' && at > Date.now() && at <= Date.now() + 30000 && value === false
    ),
    JSON.stringify(notes)
  );
  // Time passes: the row says how long is left, by itself.
  cx.elapse(30 * 60000);
  assert.match(under(), / · resets in 1h$/);
  cx.elapse(59 * 60000 + 30000);
  assert.match(under(), / · resets in 30s$/);
  // …and nothing once the moment is past (Claude Code's next word says what is so).
  cx.elapse(60000);
  assert.match(under(), /(^| · )waits for the usage limit$/);

  // The run goes on: the clocks are back.
  w.progress({ summary: 'working' });
  await w.tick();
  assert.equal(w.clocks().length, 1);
  assert.deepEqual(w.glyphs(), ['spinner.svg']);
  assert.equal(
    w.sheet().some(text => text.startsWith('waiting')),
    false
  );

  v.session.close();
});

test('17W1 drawn: held for a login: the row says so, with no time; "Background work" says "waiting · login changed"', async () => {
  const w = await watching();
  w.progress({
    usage_limit_wait: { resets_at: Math.floor(Date.now() / 1000) + 5400 },
    summary: LOGIN,
  });
  await w.tick();
  assert.ok(
    w
      .inRow()
      .some(text =>
        /(^| · )the login changed: continue it from the terminal$/.test(text)
      ),
    JSON.stringify(w.inRow())
  );
  assert.equal(
    w.inRow().some(text => /resets in/.test(text)),
    false
  );
  assert.deepEqual(w.clocks(), []);
  assert.equal(w.sheet().filter(text => text === 'waiting · login changed').length, 1);
  w.v.session.close();
});

// -- 17W2 -----------------------------------------------------------------------------------------

// The row Claude Code puts in a waiting agent's place while the run waits for the usage
// limit (2.1.328): whole, with no `agentId`, no `startedAt`, no `attempt`.
const WAITING_ROW = {
  type: 'workflow_agent',
  index: 2,
  label: 'ag2',
  phaseIndex: 1,
  phaseTitle: 'Read',
  model: 'claude-haiku-4-5',
  queuedAt: NOW,
  tokens: 1200,
  toolCalls: 1,
  promptPreview: 'Read the file',
  promptFramed: true,
  lastProgressAt: NOW,
  state: 'start',
};

test('17W2: the row Claude Code writes for an agent while the run waits: queued, "waiting" on the run\'s row (17C5), no clock, nothing to open', () => {
  const run = running();
  run.progress({
    usage_limit_wait: { resets_at: SECONDS + HOUR },
    summary: LIMIT,
    workflow_progress: [{ type: 'workflow_phase', index: 1, title: 'Read' }, AGENTS[0], WAITING_ROW, AGENTS[2]],
  });
  const line = agents(run.row()).find(a => a.index === 2);
  assert.deepEqual([line.state, line.right, line.since, line.agent], ['queued', 'waiting', null, '']);
  // (It has no id: "Background work" has no entry for it by the id it had. 17Q1.)
  assert.equal(flowAgent(run.task(), 'wf_1', 'a2'), null);
  // An agent that waits for a place and has its id (it began once: a retry): it goes
  // on, has no start, and its word is "queued".
  run.progress({
    workflow_progress: [
      { type: 'workflow_phase', index: 1, title: 'Read' },
      AGENTS[0],
      { ...WAITING_ROW, agentId: 'a2', attempt: 2 },
      AGENTS[2],
    ],
  });
  const entry = flowAgent(run.task(), 'wf_1', 'a2');
  assert.deepEqual([entry.state, entry.running, entry.startedAt], ['queued', true, null]);
});

test('17W2 drawn: an opened agent that waits for a place again: "queued" where its clock stood, never "running 0ms"', async () => {
  farSide({ bridge: { steps: () => ({ ok: true, steps: [], said: null, live: true }) } });
  const { v, cx } = await realPane();
  const state = createState();
  for (const line of LINES) if (line.s <= AT_WORK) apply(state, line);
  state.session.id ??= 'a-conversation';
  v.session.state = state;
  const row = () => v.session.state.tools.get(TOOL);
  const name = ids.tool(v.key, row());
  v.open.set(name, true);
  // read-b, at work, opened from the run's row.
  click(toolRow(v, row(), 0), `${name}-wf-2`, cx);
  await cx.settle();
  const sheet = () => texts(sheetView(v, theme));
  const tick = async () => {
    sheetTick(v, cx);
    await cx.settle();
  };
  await tick();
  const task = v.session.state.tasks.get(TASK);
  const b = task.workflow.find(a => a.label === 'read-b');
  assert.ok(b.startedAt && b.agentId, 'it began');
  // Its clock in its line and in the sheet's head, beside the run's.
  assert.equal(sheet().filter(text => /^running \d/.test(text)).length, 3);
  assert.equal(sheet().includes('queued'), false);

  // It is started again and waits for a place: the wire's row has no start.
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'task_progress',
    task_id: TASK,
    tool_use_id: TOOL,
    workflow_progress: task.workflow.map(a =>
      a === b
        ? { ...WAITING_ROW, index: b.index, label: b.label, agentId: b.agentId, attempt: 2, lastAttemptReason: 'throttled' }
        : a
    ),
  });
  await tick();
  assert.equal(sheet().filter(text => text === 'queued').length, 1, JSON.stringify(sheet().slice(0, 16)));
  assert.deepEqual(
    sheet().filter(text => /^running \d/.test(text)).length,
    1,
    'the run counts on; the agent has no clock, in its line or in the head'
  );
  assert.equal(sheet().includes('running 0ms'), false);
  assert.deepEqual([...v.kept.tasks.clocks.keys()], [`list:${TASK}`]);
  for (let i = 0; i < 3; i += 1) {
    cx.elapse(1000);
    await tick();
  }
  assert.equal(sheet().filter(text => text === 'queued').length, 1);
  v.session.close();
});

test('17W2 drawn: a task Claude Code lists before it said when it began: "running", no clock at 0ms', async () => {
  farSide();
  const { v, cx } = await realPane();
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'background_tasks_changed',
    tasks: [{ task_id: 'tb', task_type: 'local_bash', description: 'sleep 90' }],
  });
  assert.equal(v.session.state.tasks.get('tb')?.startedAt ?? null, null);
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  sheetTick(v, cx);
  await cx.settle();
  const sheet = texts(sheetView(v, theme));
  assert.ok(sheet.includes('sleep 90'), JSON.stringify(sheet.slice(0, 12)));
  assert.equal(sheet.filter(text => /^running \d/.test(text)).length, 0);
  assert.equal(sheet.filter(text => text === 'running').length, 1);
  v.session.close();
});
