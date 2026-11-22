// tools/test.sh node test/wf16-agent.test.mjs
// FB3: one agent of a workflow, opened from the run's row (what the terminal's /workflows
// shows of one agent: what it was told, what it did step by step, how it ended). A click
// on the agent's line opens "Background work" on it, and its steps are read from its own
// file as the earlier steps of an agent of the conversation are (steps.js, bridge.py
// `steps`): here from the files of the real run (fixtures/workflow-run/), by the daemon's
// own reader, run in python.
// The log has nothing of such an agent: no call started it, no step of it is forwarded.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, ids as idsOf, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState, tasksShown } = await import('../mod/store.js');
const { flowCall, stepRows } = await import('../mod/steps.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts, ids } = await import('../mod/rowparts.js');
const { flowAgent, flowPrompt, runNamed } = await import('../mod/workflow.js');
const { toolRow } = await import('../mod/transcript.js');

const FIXTURES = new URL('../fixtures/', import.meta.url);
const LINES = fs
  .readFileSync(new URL('workflow.jsonl', FIXTURES), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const RUN = 'wf_e2b287e4-384';
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const SID = 'f1c7f1c7-f1c7-4f1c-8f1c-f1c7f1c7f1c7';
// The agents of the real run: the one that used a tool, the one that only answered, the
// one of the second phase.
const READ_B = 'abaf7ee5755396bdc';
const READ_A = 'a5a2deab9480befda';
const SUM = 'a81994d96e831f2dd';
const AT = { first: 451, second: 472, over: 476 };

// A page of an agent's file as the pane's helper answers it: bridge.py `steps_page` on the
// real run's folder, for what `steps …` was asked with.
const DRIVER = [
  'import importlib.util, json, sys',
  'spec = importlib.util.spec_from_file_location("bridge", sys.argv[1])',
  'bridge = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(bridge)',
  'folder, agent, before, limit, tool, run = sys.argv[2:8]',
  'json.dump(bridge.steps_page(folder, agent, before or None, limit or None, tool or None, run=run or None), sys.stdout)',
].join('\n');
const pages = new Map();
// (The helper's state folder for those runs: one for this file, gone when it is done.)
const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-wf16-'));
process.on('exit', () => fs.rmSync(STATE, { recursive: true, force: true }));
function page(args, folder = new URL('workflow-run', FIXTURES).pathname) {
  const option = name =>
    args.includes(name) ? args[args.indexOf(name) + 1] : '';
  const asked = ['--agent', '--before', '--limit', '--tool', '--run'].map(
    option
  );
  const key = JSON.stringify([folder, asked]);
  if (!pages.has(key))
    pages.set(
      key,
      JSON.parse(
        execFileSync(
          'python3',
          [
            '-I',
            '-S',
            '-c',
            DRIVER,
            new URL('../mod/bridge.py', import.meta.url).pathname,
            folder,
            ...asked,
          ],
          {
            env: {
              ...process.env,
              XDG_STATE_HOME: STATE,
            },
            timeout: 20000,
          }
        ).toString()
      )
    );
  return pages.get(key);
}

function fed(until) {
  const state = createState();
  for (const line of LINES) if (line.s <= until) apply(state, line);
  // (The conversation's id: the real log said it long before the lines of the fixture.)
  state.session.id ??= SID;
  return state;
}

// A pane on the real run as it stood at the log's line `until`, the run's row drawn open.
async function watching(until = AT.over, { steps = null } = {}) {
  const far = farSide({ bridge: { steps: steps ?? (args => page(args)) } });
  const { v, cx } = await realPane();
  v.session.state = fed(until);
  const row = () => v.session.state.tools.get(TOOL);
  const name = ids.tool(v.key, row());
  v.open.set(name, true);
  const w = {
    v,
    cx,
    far,
    row,
    // The run's row in the conversation, and a click on the line of its agent `index`.
    drawn: () => toolRow(v, row(), 0),
    line: index => `${name}-wf-${index}`,
    open: async index => {
      click(w.drawn(), w.line(index), cx);
      await cx.settle();
    },
    said: () => texts(sheetView(v, theme)),
    has: text => w.said().some(word => word.includes(text)),
    asked: () => far.ran().filter(what => what.startsWith('steps ')),
    press: async id => {
      click(sheetView(v, theme), id, cx);
      await cx.settle();
    },
    can: id => idsOf(sheetView(v, theme)).includes(id),
    // Later lines of the real log arrive.
    goesOn: to => {
      for (const line of LINES)
        if (line.s > until && line.s <= to) apply(v.session.state, line);
      until = to;
    },
  };
  return w;
}

// -- the pure parts -----------------------------------------------------------------------------

test("the row keeps the run's own id, and each agent that began its own", () => {
  const state = fed(AT.second);
  const row = state.tools.get(TOOL);
  const d = describe(row, '/w', null);
  // The answer's `runId`, not the `run_id` of the task's events.
  assert.equal(d.runId, RUN);
  assert.notEqual(
    d.runId,
    LINES.find(l => l.d.subtype === 'task_started').d.run_id
  );
  const flow = bodyParts(row, d, 'T').parts.find(p => p.type === 'workflow');
  assert.equal(flow.task, TASK);
  assert.deepEqual(
    flow.groups.flatMap(g => g.agents.map(a => [a.label, a.agent])),
    [
      ['read-a', READ_A],
      ['read-b', READ_B],
      ['sum', SUM],
    ]
  );
  // At the first list the second agent waits for a place: it has no id, and no file.
  const first = fed(AT.first);
  const early = bodyParts(
    first.tools.get(TOOL),
    describe(first.tools.get(TOOL), '/w', null),
    'T'
  );
  assert.deepEqual(
    early.parts[0].groups[0].agents.map(a => [a.label, a.state, a.agent]),
    [
      ['read-a', 'running', READ_A],
      ['read-b', 'queued', ''],
    ]
  );
  // A run whose own id nothing said (the call's answer was lost): its agents' files
  // cannot be found, and the part names no task to open them by.
  const unnamed = createState();
  for (const line of LINES) if (line.s <= AT.second && !line.d.tool_use_result) apply(unnamed, line);
  const lost = unnamed.tools.get(TOOL);
  assert.equal(describe(lost, '/w', null).taskId, TASK);
  assert.deepEqual(
    [describe(lost, '/w', null).runId, bodyParts(lost, describe(lost, '/w', null), 'T').parts[0].task],
    ['', '']
  );
  // Ids that are no plain names name no file: not the run's, not an agent's.
  for (const id of ['../x', 'a/b', '..', '', 'x y', 5, null, 'x'.repeat(200)])
    assert.equal(runNamed(id), '', String(id));
  const task = state.tasks.get(TASK);
  const hostile = {
    ...task,
    workflow: task.workflow.map(r =>
      r.agentId === SUM ? { ...r, agentId: '../../etc' } : r
    ),
  };
  assert.equal(flowAgent(hostile, RUN, '../../etc'), null);
  // (Nor does its line open anything: the row says no id of it.)
  const lines = bodyParts(row, { ...d, agents: hostile.workflow.filter(r => r.type === 'workflow_agent') }, 'T')
    .parts[0].groups.flatMap(g => g.agents.map(a => a.agent));
  assert.deepEqual(lines, [READ_A, READ_B, '']);
  assert.equal(flowAgent(task, '../x', SUM), null);
  assert.equal(flowAgent(task, RUN, 'nobody'), null);
  assert.equal(flowAgent({ ...task, workflow: 'no list' }, RUN, SUM), null);
  // A run read back says its own id itself (bridge.py `replay_workflows`): the row has
  // it also where the call's answer was not kept.
  const back = createState();
  for (const [k, d] of [
    ['b', { type: 'history_begin' }],
    ['h', LINES[0].d],
    [
      'c',
      {
        type: 'system',
        subtype: 'task_started',
        task_id: TASK,
        tool_use_id: TOOL,
        task_type: 'local_workflow',
        workflow_run: RUN,
      },
    ],
  ])
    apply(back, { k, d });
  assert.equal(describe(back.tools.get(TOOL), '/w', null).runId, RUN);
});

test('flowAgent: one agent of the real run as an entry says it', () => {
  const task = fed(AT.second).tasks.get(TASK);
  assert.deepEqual(flowAgent(task, RUN, READ_B), {
    id: `${TASK}:agent:${READ_B}`,
    task: TASK,
    run: RUN,
    agent: READ_B,
    // (Its place in the run, the same for every try of it: 17Q1, `flowEarlier`.)
    index: 2,
    label: 'read-b',
    state: 'done',

    running: false,
    status: 'completed',
    kind: 'Read · workflow agent',
    usage: { tool_uses: 1, total_tokens: 13617 },
    startedAt: 1795346550960,
    preview: 'Reply with the single word ok and use no tools.',
    error: '',
  });
  const sum = flowAgent(task, RUN, SUM);
  assert.deepEqual(
    [sum.state, sum.running, sum.status, sum.kind],
    ['running', true, 'running', 'Sum · workflow agent']
  );
  // One that failed says why; one cut short with its run is stopped.
  const failed = {
    ...task,
    workflow: task.workflow.map(r =>
      r.agentId === SUM ? { ...r, state: 'error', error: 'boom' } : r
    ),
  };
  assert.deepEqual(
    [flowAgent(failed, RUN, SUM).status, flowAgent(failed, RUN, SUM).error],
    ['failed', 'boom']
  );
  assert.equal(
    flowAgent({ ...task, status: 'stopped' }, RUN, SUM).status,
    'stopped'
  );
});

test('flowPrompt: the task the script worked out, out of the frame Claude Code puts it in', () => {
  const { told } = page(['--agent', READ_B, '--run', RUN, '--tool', 't']);
  // The real file begins with two messages: the person's request relayed, then the task.
  assert.equal(told.length, 2);
  assert.equal(told[0].startsWith('[Workflow harness — user request]'), true);
  assert.equal(told[1].startsWith('[Workflow harness — computed task]'), true);
  assert.equal(
    flowPrompt(told, 'cut…'),
    'Reply with the single word ok and use no tools.'
  );
  // A task of several lines keeps its own indents and its empty lines.
  const framed = body =>
    `[Workflow harness — computed task] … The computed task text follows:\n${body}`;
  assert.equal(
    flowPrompt([told[0], framed('  Read:\n    a.js\n\n  Then say ok.')]),
    'Read:\n  a.js\n\nThen say ok.'
  );
  // 16Q3: a run a schedule started has no request of a person to relay: one message, the
  // harness's line about the trigger and then the task's frame.
  assert.equal(
    flowPrompt([
      `[Workflow harness — automated trigger] This workflow run was started by an automated trigger.\n${framed('  Reply ok.\n  Use no tools.')}`,
    ]),
    'Reply ok.\nUse no tools.'
  );
  // No such frame (another wording, a line at the edge): all it was told, as it stands.
  assert.equal(flowPrompt(['Do this.', 'And that.']), 'Do this.\n\nAnd that.');
  assert.equal(
    flowPrompt([framed('  one\nforged at column zero')]),
    framed('  one\nforged at column zero')
  );
  // Nothing read (yet): what the wire said of it. Words of the wrong kind are none.
  assert.equal(flowPrompt(null, 'Reply with…'), 'Reply with…');
  assert.equal(flowPrompt([5, null, '  '], 'p'), 'p');
  assert.equal(flowPrompt('a text', 7), '');
});

test('flowCall: the call an agent is shown under is a row as the store makes one, the same while nothing changed', () => {
  const task = fed(AT.over).tasks.get(TASK);
  const agent = flowAgent(task, RUN, READ_B);
  const kept = {};
  const row = flowCall(kept, agent, null);
  assert.deepEqual(
    [
      row.kind,
      row.name,
      row.state,
      row.input.description,
      row.input.prompt,
      row.toolId,
    ],
    ['tool', 'Agent', 'done', 'read-b', agent.preview, `flow:${agent.id}`]
  );
  assert.equal(flowCall(kept, agent, null), row);
  // What it was told arrives: another row, counted on (a drawing keeps by id and `rev`).
  const told = flowCall(kept, agent, ['The whole prompt.']);
  assert.notEqual(told, row);
  assert.deepEqual(
    [told.id, told.input.prompt, told.rev === row.rev],
    [row.id, 'The whole prompt.', false]
  );
  // How it stands: at work it waits for its answer; failed, it says why; cut short with
  // its run, it is that.
  const states = more => flowCall({}, { ...agent, ...more }, null);
  assert.equal(states({ state: 'running', running: true }).state, 'pending');
  const failed = states({ state: 'failed', error: 'stalled' });
  assert.deepEqual([failed.state, failed.result.content], ['error', 'stalled']);
  assert.equal(states({ state: 'stopped' }).state, 'interrupted');
});

test('a step read while the agent works waits as it does in the conversation', () => {
  const call = {
    type: 'assistant',
    uuid: 'c1',
    message: {
      id: 'm1',
      content: [{ type: 'tool_use', id: 'toolu_x', name: 'Bash', input: {} }],
    },
  };
  // (From the file's end, nothing after it: cut short, for an agent that ended.)
  assert.equal(stepRows('t', [call], true)[0].state, 'interrupted');
  assert.equal(stepRows('t', [call], true, true)[0].state, 'pending');
  assert.equal(stepRows('t', [call], false, true)[0].state, 'done');
});

// -- the click, and the sheet -------------------------------------------------------------------

test("a click on an agent's line opens Background work on that agent: its prompt, its steps, what it said last", async () => {
  const w = await watching(AT.over);
  await w.open(2);
  assert.equal(w.v.sheet?.what, 'tasks');
  // Read from the run's own folder, from the file's end: by the run's id and the agent's.
  assert.deepEqual(w.asked(), [
    `steps --session ${SID} --agent ${READ_B} --run ${RUN} --limit 60 --tool flow:${TASK}:agent:${READ_B}`,
  ]);
  // Listed under its run, open, as an agent's entry is.
  const said = w.said();
  assert.equal(said.includes('read-b'), true, said.slice(0, 12).join(' | '));
  assert.equal(
    said.includes('Read · workflow agent · 1 tool use · 14k tokens'),
    true
  );
  assert.equal(said.includes('Steps'), true);
  // What it did, step by step: its thought, its words, its call with what came back,
  // and what it said last, whole (the row has 80 letters of it, the wire 400).
  assert.equal(w.has('I need to fetch the Workflow tool schema'), true);
  assert.equal(w.has('select:Workflow'), true);
  assert.equal(
    w.has('because the Workflow tool is not accessible in this session.'),
    true
  );
  // Its prompt is the first thing of it, behind its fold as an agent's is.
  const row = w.v.kept.tasks.flowHeld.call.row;
  assert.equal(
    row.input.prompt,
    'Reply with the single word ok and use no tools.'
  );
  const prompt = ids.prompt(ids.tool(w.v.key, row));
  assert.equal(w.can(prompt), true);
  await w.press(prompt);
  assert.equal(w.has('Reply with the single word ok and use no tools.'), true);
  // Nothing is before its first step, and nothing more is asked.
  assert.equal(w.asked().length, 1);
  // The way back is the run's row.
  let shown = null;
  w.v.showRow = (_cx, to) => (shown = to);
  await w.press(`${w.v.key}-task-show`);
  assert.equal(shown, w.row());
  assert.equal(w.v.sheet, null);
  w.v.session.close();
});

test("the entry stands under its run, once, and the list of the run's own tasks is not changed by it", async () => {
  const w = await watching(AT.over);
  const before = tasksShown(w.v.session.state);
  await w.open(1);
  const heads = idsOf(sheetView(w.v, theme)).filter(id =>
    /-task-\d+$/.test(id)
  );
  assert.equal(heads.length, before.list.length + 1);
  // (15T10: under its run, by its place: the run's head is the first, the agent's the
  // second, the one with "Steps". Among other work: the 15T8 test below.)
  assert.deepEqual(
    [w.can(`${w.v.key}-task-steps-0`), w.can(`${w.v.key}-task-steps-1`)],
    [false, true]
  );
  assert.ok(
    w.said().indexOf('read-a') >
      w.said().indexOf('Tiny test workflow with read and sum phases'),
    'the run first'
  );
  assert.equal(tasksShown(w.v.session.state), before);
  assert.deepEqual(
    before.list.map(x => x.id),
    [TASK]
  );
  // read-a answered with a word and used no tool: its steps are its thought and "ok".
  assert.equal(w.has('ok'), true);
  assert.equal(w.said().includes('Read · workflow agent · 13k tokens'), true);
  // Another agent opened: that one is listed, in the place of the first.
  w.v.sheet = null;
  await w.open(3);
  assert.equal(w.said().includes('sum'), true);
  assert.equal(w.said().includes('Sum · workflow agent · 13k tokens'), true);
  assert.equal(
    idsOf(sheetView(w.v, theme)).filter(id => /-task-\d+$/.test(id)).length,
    before.list.length + 1
  );
  const all = idsOf(sheetView(w.v, theme));
  assert.deepEqual(
    all.filter((id, i) => all.indexOf(id) !== i),
    []
  );
  w.v.session.close();
});

test('a prompt longer than the wire says of it is whole in the sheet, from the agent\'s file', async () => {
  const whole = page(['--agent', READ_B, '--run', RUN, '--tool', `flow:${TASK}:agent:${READ_B}`, '--limit', '60']);
  const long = Array.from({ length: 60 }, (_, n) => `Read file ${n} and say what it does.`).join('\n');
  const framed = `[Workflow harness — computed task] … The computed task text follows:\n${long.replace(/^/gm, '  ')}`;
  const w = await watching(AT.over, { steps: () => ({ ...whole, told: [whole.told[0], framed] }) });
  await w.open(2);
  // (The frame after the page came: the call is made anew with what the file said.)
  w.said();
  const row = w.v.kept.tasks.flowHeld.call.row;
  assert.equal(row.input.prompt, long);
  assert.ok(long.length > 400, 'longer than the 400 the wire keeps');
  // Told of another kind than a list of words: the wire's word for it stays.
  const odd = await watching(AT.over, { steps: () => ({ ...whole, told: { a: 1 } }) });
  await odd.open(2);
  odd.said();
  assert.equal(odd.v.kept.tasks.flowHeld.call.row.input.prompt, 'Reply with the single word ok and use no tools.');
  w.v.session.close();
  odd.v.session.close();
});

test('an agent that waits for a place has no file yet: its line opens nothing', async () => {
  const w = await watching(AT.first);
  assert.throws(() => click(w.drawn(), w.line(2), w.cx), /nothing to click/);
  // The one beside it began: it opens.
  await w.open(1);
  assert.equal(w.v.sheet?.what, 'tasks');
  w.v.session.close();
});

test('an agent at work shows what its file has so far, is read again when asked, and once more when it ended', async () => {
  // The file as it stood while the agent worked: its thought, its words, its call.
  const whole = page([
    '--agent',
    READ_B,
    '--run',
    RUN,
    '--tool',
    `flow:${TASK}:agent:${READ_B}`,
    '--limit',
    '60',
  ]);
  let upTo = 3;
  const w = await watching(AT.first, {
    steps: () => ({ ...whole, steps: whole.steps.slice(0, upTo) }),
  });
  // (As the real log has it a second later: read-b began. The list at 465.)
  w.goesOn(465);
  await w.open(2);
  assert.equal(w.asked().length, 1, 'read without being asked, though it runs');
  assert.equal(w.has('select:Workflow'), true);
  // Its call is under way, not cut short.
  const calls = () =>
    w.v.kept.tasks.earlier.of
      .values()
      .next()
      .value.rows.filter(r => r.kind === 'tool');
  assert.deepEqual([calls()[0].state, calls()[0].result], ['pending', null]);
  // It says nothing by itself while it works: the head offers the reading.
  assert.equal(w.can(`${w.v.key}-task-again`), true);
  sheetTick(w.v, w.cx);
  await w.cx.settle();
  assert.equal(w.asked().length, 1, 'no reading by the clock while it runs');
  upTo = 4;
  await w.press(`${w.v.key}-task-again`);
  assert.equal(w.asked().length, 2);
  assert.equal(w.asked()[1], w.asked()[0], "from the file's end, anew");
  assert.deepEqual(
    [calls()[0].state, calls()[0].result.content],
    ['done', 'No matching deferred tools found']
  );
  // It ends (the real list at 471 says so): the sheet reads its last steps, once.
  upTo = 5;
  w.goesOn(471);
  sheetTick(w.v, w.cx);
  await w.cx.settle();
  assert.equal(w.asked().length, 3);
  assert.equal(
    w.has('because the Workflow tool is not accessible in this session.'),
    true
  );
  assert.equal(w.can(`${w.v.key}-task-again`), false);
  sheetTick(w.v, w.cx);
  await w.cx.settle();
  assert.equal(w.asked().length, 3, 'and no more');
  w.v.session.close();
});

test('a reading that fails leaves what was read, and the last one is tried three times and no more', async () => {
  const whole = page([
    '--agent',
    READ_B,
    '--run',
    RUN,
    '--tool',
    `flow:${TASK}:agent:${READ_B}`,
    '--limit',
    '60',
  ]);
  let fails = false;
  const w = await watching(AT.first, {
    steps: () =>
      fails
        ? new Error('ssh: no route')
        : { ...whole, steps: whole.steps.slice(0, 3) },
  });
  w.goesOn(465);
  await w.open(2);
  fails = true;
  await w.press(`${w.v.key}-task-again`);
  assert.equal(w.has('select:Workflow'), true, 'what was read stays');
  w.goesOn(471);
  for (let n = 0; n < 6; n += 1) {
    sheetTick(w.v, w.cx);
    await w.cx.settle();
  }
  assert.equal(w.asked().length, 2 + 3);
  assert.equal(w.has('select:Workflow'), true);
  w.v.session.close();
});

test('an agent whose file is gone says so, and a recorded conversation asks nothing', async () => {
  const gone = await watching(AT.over, {
    steps: () => ({ steps: [], before: null, missing: true }),
  });
  await gone.open(2);
  assert.equal(
    gone.has(
      "The agent's own file is gone from Claude's machine: its steps cannot be shown."
    ),
    true
  );
  // (What the wire said it was told is its prompt then.)
  assert.equal(
    gone.v.kept.tasks.flowHeld.call.row.input.prompt,
    'Reply with the single word ok and use no tools.'
  );
  gone.v.session.close();
  const fixture = await watching(AT.over);
  fixture.v.session.recorded = true;
  await fixture.open(2);
  assert.deepEqual(fixture.asked(), []);
  assert.equal(fixture.said().includes('read-b'), true);
  fixture.v.session.close();
});

// -- 15T8, 15T10 --------------------------------------------------------------------------------

// (15T10: the test above is named "the entry stands under its run" and counts the
// entries. This one asks where it stands, among other work before and after the run.)
test('15T8: the entry of an agent stands right under its run, between the run and what the list has after it, and says how it ended', async () => {
  const w = await watching(AT.over);
  const s = w.v.session.state;
  const say = (d, t) =>
    apply(s, { s: s.seq + 1, t, k: 'c', d: { type: 'system', ...d } });
  // A command that still runs (listed first) and another run, which ended after this one.
  const bash = { task_id: 'bg1', task_type: 'local_bash', description: 'sleep 100' };
  const other = { task_id: 'w2', task_type: 'local_workflow', description: 'Another run' };
  say({ subtype: 'task_started', ...bash }, Date.now());
  say({ subtype: 'task_started', ...other, workflow_name: 'other' }, Date.now());
  say({ subtype: 'background_tasks_changed', tasks: [bash, other] }, Date.now());
  say(
    { subtype: 'task_notification', task_id: 'w2', status: 'completed', summary: 'Another run ended' },
    Date.now() + 1000
  );
  say({ subtype: 'background_tasks_changed', tasks: [bash] }, Date.now() + 1000);
  assert.deepEqual(
    tasksShown(s).list.map(x => x.id),
    ['bg1', TASK, 'w2']
  );
  await w.open(1);
  const said = w.said();
  const at = text => said.indexOf(text);
  const run = at('Tiny test workflow with read and sum phases');
  assert.ok(run > at('sleep 100') && at('sleep 100') >= 0, said.join(' | '));
  // The run's own lines, then the agent's: its name, what it is, how it ended (v16).
  assert.deepEqual(said.slice(run, run + 4), [
    'Tiny test workflow with read and sum phases',
    'workflow · 1 tool use · 39k tokens',
    'finished',
    'Summary',
  ]);
  assert.deepEqual(said.slice(run + 4, run + 7), [
    'read-a',
    'Read · workflow agent · 13k tokens',
    'finished',
  ]);
  assert.ok(at('Another run') > at('read-a'), said.join(' | '));
  // By the heads' own order too: the second of four.
  const heads = idsOf(sheetView(w.v, theme)).filter(id => /-task-\d+$/.test(id));
  assert.equal(heads.length, 4);
  assert.equal(w.can(`${w.v.key}-task-steps-2`), true);
  w.v.session.close();
});

test("15T8: a second agent opened has its own prompt at once, not the first one's, and keeps it where its file cannot be read", async () => {
  const whole = page([
    '--agent',
    READ_B,
    '--run',
    RUN,
    '--tool',
    `flow:${TASK}:agent:${READ_B}`,
    '--limit',
    '60',
  ]);
  const framed =
    "[Workflow harness — computed task] … The computed task text follows:\n  The first agent's own task.";
  let reads = true;
  const w = await watching(AT.over, {
    steps: args =>
      args.includes(READ_B)
        ? { ...whole, told: [whole.told[0], framed] }
        : reads
          ? new Promise(() => {})
          : new Error('ssh: no route'),
  });
  const prompt = () => w.v.kept.tasks.flowHeld.call.row.input.prompt;
  await w.open(2);
  w.said();
  assert.equal(prompt(), "The first agent's own task.");
  // The second one, its file still being read: what the wire said it was told.
  w.v.sheet = null;
  click(w.drawn(), w.line(3), w.cx);
  w.said();
  assert.equal(prompt(), 'Reply with the single word done and use no tools.');
  w.v.session.close();
  // …and one whose reading fails.
  reads = false;
  const f = await watching(AT.over, {
    steps: args =>
      args.includes(READ_B)
        ? { ...whole, told: [whole.told[0], framed] }
        : new Error('ssh: no route'),
  });
  await f.open(2);
  f.said();
  assert.equal(f.v.kept.tasks.flowHeld.call.row.input.prompt, "The first agent's own task.");
  f.v.sheet = null;
  await f.open(3);
  f.said();
  assert.equal(
    f.v.kept.tasks.flowHeld.call.row.input.prompt,
    'Reply with the single word done and use no tools.'
  );
  f.v.session.close();
});

test('15T8: the call an agent is shown under is made anew when the agent ends: no longer one that waits for its answer', async () => {
  // (flowCall alone: the same agent, first at work, then done, with nothing else changed.)
  const task = fed(AT.over).tasks.get(TASK);
  const done = flowAgent(task, RUN, READ_B);
  const kept = {};
  const atWork = flowCall(kept, { ...done, state: 'running', running: true }, null);
  assert.equal(atWork.state, 'pending');
  const ended = flowCall(kept, done, null);
  assert.notEqual(ended, atWork);
  assert.deepEqual([ended.state, ended.id, ended.rev === atWork.rev], ['done', atWork.id, false]);
  // In the sheet: the real agent, opened while it worked, as the list says its end.
  const whole = page([
    '--agent',
    READ_B,
    '--run',
    RUN,
    '--tool',
    `flow:${TASK}:agent:${READ_B}`,
    '--limit',
    '60',
  ]);
  const w = await watching(AT.first, { steps: () => whole });
  w.goesOn(465);
  await w.open(2);
  w.said();
  assert.equal(w.v.kept.tasks.flowHeld.call.row.state, 'pending');
  w.goesOn(471);
  sheetTick(w.v, w.cx);
  await w.cx.settle();
  w.said();
  assert.equal(w.v.kept.tasks.flowHeld.call.row.state, 'done');
  w.v.session.close();
});

// 15T9 (w42, w43, w50): how an agent's entry stands by the word of its run's task.
test("15T9: flowAgent: an agent of a run that is pending or has no status yet still runs; a stopped agent's sentence is no error of its entry", () => {
  const task = fed(AT.second).tasks.get(TASK);
  for (const status of ['pending', undefined, null, 'running']) {
    const sum = flowAgent({ ...task, status }, RUN, SUM);
    assert.deepEqual([sum.state, sum.running, sum.status], ['running', true, 'running'], String(status));
  }
  for (const status of ['completed', 'failed', 'stopped']) {
    const sum = flowAgent({ ...task, status }, RUN, SUM);
    assert.deepEqual([sum.state, sum.running, sum.status], ['stopped', false, 'stopped'], status);
  }
  const cut = {
    ...task,
    workflow: task.workflow.map(r =>
      r.agentId === SUM
        ? { ...r, state: 'error', error: 'Stopped because the workflow was stopped' }
        : r
    ),
  };
  assert.deepEqual(
    [flowAgent(cut, RUN, SUM).state, flowAgent(cut, RUN, SUM).status, flowAgent(cut, RUN, SUM).error],
    ['stopped', 'stopped', '']
  );
});
