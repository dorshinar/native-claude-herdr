// tools/test.sh node test/fold24-rows.test.mjs
// Tool calls are folded by default (Dor, 2026-11-24: "it's just taking a lot of vertical
// space and mostly not very interesting"). Here, the call's own row:
// - every plain call is ONE line, its head, with nothing under it: no output, no diff,
//   no file, no list. (A command with output, a Write, an Edit, a review's findings each
//   opened by itself.) What failed keeps its one line of why;
// - a click on the head and Ctrl+O unfold it, as they did;
// - what is no plain call shows as it did: a plan, a question, an agent with its steps
//   (the steps as they showed: an agent's row is opened for what the agent does).
// The runs of calls: test/fold24-runs.test.mjs. Find, the scroll: test/fold24-find.test.mjs.
// The look before, "/tools open": test/fold24-look.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  counted,
  failed,
  linesOf,
  person,
  recordings,
  said,
  words,
} from './stubs/fold24.mjs';
import { callsOf, edit, read } from './stubs/heavy.mjs';

const { apply, createState } = await import('../mod/store.js');
const { rowOrError } = await import('../mod/transcript.js');
const { plainCall } = await import('../mod/tools.js');

const kit = globalThis.__kit;

// The calls of the kit one row's drawing makes, drawn alone as the pane draws a row.
function drawn(v, row) {
  kit.calls.length = 0;
  rowOrError(v, row);
  return kit.calls.splice(0);
}

const write = (name, text) => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'Write',
  rev: 1,
  state: 'done',
  input: { file_path: `/w/${name}.md`, content: text },
  result: {
    content: 'ok',
    structured: {
      type: 'create',
      filePath: `/w/${name}.md`,
      content: text,
      structuredPatch: [],
    },
  },
});
const findings = name => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'ReportFindings',
  rev: 1,
  state: 'done',
  input: {
    findings: [
      {
        file: 'a.ts',
        line: 3,
        summary: 'A thing is wrong here',
        category: 'bug',
      },
      {
        file: 'b.ts',
        line: 9,
        summary: 'Another thing is wrong',
        category: 'bug',
      },
    ],
  },
  result: { content: 'ok' },
});
const todos = name => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'TodoWrite',
  rev: 1,
  state: 'done',
  input: {
    todos: [
      { content: 'First thing', status: 'completed', activeForm: 'Doing 1' },
      { content: 'Second thing', status: 'in_progress', activeForm: 'Doing 2' },
    ],
  },
  result: { content: 'ok' },
});

test('every plain call of every recording is one line: its head, and nothing under it', () => {
  const d = drive([person(0)]);
  let seen = 0;
  const kinds = new Set();
  for (const name of recordings()) {
    const state = createState();
    for (const env of linesOf(name)) apply(state, env);
    d.v.session.state = state;
    for (const row of state.items) {
      if (!plainCall(row) || row.state !== 'done') continue;
      const n = counted(drawn(d.v, row));
      assert.deepEqual(
        [n.heads, n.lines, n.bodies],
        [1, 0, 0],
        `${name}: ${row.name} ${row.id}`
      );
      seen += 1;
      kinds.add(row.name);
    }
  }
  assert.ok(
    seen >= 60 && kinds.size >= 8,
    `${seen} calls of ${kinds.size} kinds`
  );
});

test('a command with output, a Write, an Edit, a file read, findings, to-dos: one line each', () => {
  const rows = [
    call(1),
    write('w1', 'line one\nline two\nline three'),
    edit('e1'),
    read('r1'),
    findings('f1'),
    todos('t1'),
    call(2, 'Grep'),
    call(3, 'mcp__notion__notion-search'),
  ];
  const d = drive([person(0), ...rows, words(9)]);
  for (const row of rows) {
    const n = counted(drawn(d.v, row));
    assert.deepEqual([n.heads, n.lines, n.bodies], [1, 0, 0], row.name);
  }
  const all = said(d);
  for (const hidden of [
    'printed 1',
    'line two',
    'a.ts:3',
    'First thing',
  ])
    assert.equal(
      all.some(text => text.includes(hidden)),
      false,
      `"${hidden}" shows without a click`
    );
});

test('a call that failed keeps its line of why; one that was refused says so: neither shows more', () => {
  const broke = failed(7);
  const refused = {
    ...edit('e2'),
    state: 'denied',
    deniedBy: 'user_reject',
    result: { content: 'no', isError: true },
  };
  const d = drive([person(0), broke, refused, words(9)]);
  const first = drawn(d.v, broke);
  assert.deepEqual(
    [counted(first).heads, counted(first).bodies],
    [1, 0],
    'the failed call'
  );
  assert.ok(
    first.some(([n, a]) => n === 'child' && a[0] === 'it broke at 7'),
    'why it failed, on one line'
  );
  const second = drawn(d.v, refused);
  assert.deepEqual(
    [counted(second).heads, counted(second).lines, counted(second).bodies],
    [1, 0, 0],
    'the refused edit'
  );
  assert.ok(
    second.some(([n, a]) => n === 'child' && a[0] === 'denied'),
    'and it says it was refused'
  );
});

test('a click on the head unfolds the call, a second folds it; Ctrl+O unfolds them all, and back', () => {
  const one = call(1);
  const two = call(2);
  const d = drive([person(0), one, words(5), two, words(9)]);
  const shows = text => said(d).some(line => line.includes(text));
  assert.equal(shows('printed 1'), false);
  d.clickOn(`${d.v.key}-tool-tool:c1`);
  assert.equal(shows('printed 1'), true, 'unfolded by its head');
  assert.equal(shows('printed 2'), false, 'and no other with it');
  assert.equal(counted(callsOf(d, one)).bodies, 1);
  d.clickOn(`${d.v.key}-tool-tool:c1`);
  assert.equal(shows('printed 1'), false, 'folded again');
  // Ctrl+O.
  d.v.toggleDetails(d.cx);
  d.run(300);
  assert.equal(shows('printed 2'), true, 'everything open');
  assert.equal(shows('printed 1'), false, 'but what he folded himself');
  d.v.toggleDetails(d.cx);
  d.run(300);
  assert.equal(
    shows('printed 1') || shows('printed 2'),
    false,
    'and as it was'
  );
});

test('what is no plain call shows as it did: a plan to approve, an agent at work with its steps', () => {
  const plan = {
    id: 'tool:plan',
    kind: 'tool',
    toolId: 'plan',
    name: 'ExitPlanMode',
    rev: 1,
    state: 'denied',
    input: { plan: '# The plan\n\nDo the thing.' },
    result: { content: 'no', isError: true },
  };
  const steps = [1, 2, 3, 4].map(n => ({ ...call(n), parent: 'ag' }));
  const agent = {
    id: 'tool:ag',
    kind: 'tool',
    toolId: 'ag',
    name: 'Agent',
    rev: 1,
    state: 'running',
    at: 1_700_000_000_000,
    input: { description: 'Look around', prompt: 'Look', subagent_type: 'x' },
    children: steps,
  };
  const d = drive([person(0), plan, agent]);
  assert.equal(plainCall(plan), false);
  assert.equal(plainCall(agent), false);
  assert.equal(counted(drawn(d.v, plan)).bodies, 1, 'the plan shows');
  const n = counted(drawn(d.v, agent));
  assert.equal(n.heads, 5, "the agent's line and its four steps'");
  assert.equal(n.bodies, 5, 'and what each step printed, as an agent showed it');
});

