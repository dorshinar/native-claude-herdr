// tools/test.sh node
// What "Background work" costs a frame of the pane. The sheet is the pane's own drawing,
// made again with every frame while it is open (a row of the conversation is drawn when
// it changed): a frame can take about 12,000 calls of the kit, and the sheet on an agent
// of a hundred steps is to stay under half of that, whatever is unfolded in it. Counted as
// test/rows3-budget.test.mjs counts a row: every call of the kit for one drawing.
// And "Show in conversation": the agent's row comes to the top of the view, from
// wherever in the conversation it is.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';

const { CAPS, ids } = await import('../mod/rowparts.js');
const { sheetView } = await import('../mod/sheet.js');

const code = (n, tag = '') =>
  Array.from(
    { length: n },
    (_, i) =>
      `  const value${i} = compute(${i}, "text ${tag}${i}"); // line ${i}`
  );
// An edit of sixty lines: its diff is open by itself, 28 lines of it (CAPS.diff).
const edit = i => ({
  id: `tool:e${i}`,
  kind: 'tool',
  toolId: `e${i}`,
  name: 'Edit',
  rev: 1,
  state: 'done',
  parent: 'ag',
  input: { file_path: `/w/src/file${i}.ts`, old_string: 'a', new_string: 'b' },
  result: {
    content: 'ok',
    structured: {
      filePath: `/w/src/file${i}.ts`,
      structuredPatch: [
        {
          oldStart: 10,
          newStart: 10,
          oldLines: 30,
          newLines: 30,
          lines: code(60, `e${i}-`).map((l, k) =>
            k % 3 === 0 ? `-${l}` : k % 3 === 1 ? `+${l}` : ` ${l}`
          ),
        },
      ],
    },
  },
});
// A command that printed three hundred lines: ten of them show by themselves.
const command = i => ({
  id: `tool:c${i}`,
  kind: 'tool',
  toolId: `c${i}`,
  name: 'Bash',
  rev: 1,
  state: 'done',
  parent: 'ag',
  input: { command: `make step${i}`, description: `Build step ${i}` },
  result: {
    content: Array.from({ length: 300 }, (_, k) => `out c${i} line ${k}`).join(
      '\n'
    ),
  },
});
// A file of four hundred lines that was read: forty show by themselves.
const read = i => ({
  id: `tool:r${i}`,
  kind: 'tool',
  toolId: `r${i}`,
  name: 'Read',
  rev: 1,
  state: 'done',
  parent: 'ag',
  input: { file_path: `/w/src/read${i}.ts` },
  result: {
    content: 'file',
    structured: {
      type: 'text',
      file: {
        filePath: `/w/src/read${i}.ts`,
        content: code(400, `r${i}-`).join('\n'),
        numLines: 400,
        startLine: 1,
        totalLines: 400,
      },
    },
  },
});
const thought = i => ({
  id: `think:${i}`,
  kind: 'thinking',
  rev: 1,
  parent: 'ag',
  ms: 1500,
  text: `Thinking about step ${i}.\n\n${'It could go either way, so I look at both. '.repeat(20)}`,
});
const said = i => ({
  id: `text:${i}`,
  kind: 'text',
  rev: 1,
  parent: 'ag',
  text: `Step ${i} is done.\n\n\`\`\`ts\n${code(30, `t${i}-`).join('\n')}\n\`\`\`\n`,
});
// A hundred steps of every kind; the last fifteen are edits, the costliest to show.
const steps = () => [
  ...Array.from({ length: 85 }, (_, i) =>
    [thought, command, read, said, edit][i % 5](i)
  ),
  ...Array.from({ length: 15 }, (_, i) => edit(85 + i)),
];
const agentOf = (children, more = {}) => ({
  id: 'tool:ag',
  kind: 'tool',
  toolId: 'ag',
  name: 'Agent',
  rev: 1,
  state: 'done',
  at: 1_700_000_000_000,
  input: {
    description: 'Refactor things',
    prompt: 'Do it',
    subagent_type: 'general-purpose',
    run_in_background: true,
  },
  result: {
    content: 'Async agent launched',
    structured: { isAsync: true, status: 'async_launched', agentId: 'agent1' },
  },
  children,
  ...more,
});

// A pane on a conversation with that agent running in the background, the sheet open on it.
function watching(children = steps(), { rows = 12, at = rows } = {}) {
  const agent = agentOf(children);
  const all = conversation(rows);
  all.splice(at, 0, agent);
  const d = drive(all);
  const s = d.state;
  s.tools.set('ag', agent);
  for (const step of children)
    if (step.kind === 'tool') s.tools.set(step.toolId, step);
  const task = {
    id: 'agent1',
    toolId: 'ag',
    kind: 'local_agent',
    description: 'Refactor things',
    background: true,
    status: 'running',
    startedAt: 1_700_000_000_000,
  };
  s.tasks.set('agent1', task);
  agent.task = task;
  s.background = [
    {
      task_id: 'agent1',
      task_type: 'local_agent',
      description: 'Refactor things',
    },
  ];
  d.draw();
  d.v.openTasks(d.cx, 'agent1');
  // (The driver starts no tasks: what the sheet's own start does with `show`.)
  d.v.kept.tasks.open = 'agent1';
  d.draw();
  return { d, agent };
}

// The calls of the kit for one drawing of the sheet, and the words it put there.
function sheetCalls(d) {
  const kit = globalThis.__kit;
  const from = kit.calls.length;
  sheetView(d.v, d.v.t);
  return kit.calls.splice(from);
}
const words = calls =>
  calls
    .filter(([name, args]) => name === 'child' && typeof args[0] === 'string')
    .map(([, args]) => args[0]);
const drawn = (calls, word) => words(calls).some(w => w.includes(word));

test('cost: the sheet on a running agent of a hundred steps takes under half a frame', () => {
  const { d } = watching();
  const calls = sheetCalls(d);
  // (Drawn as its row is, all hundred steps unfolded: some 30,000 calls, every frame.)
  assert.ok(calls.length < 6000, `${calls.length} calls for the sheet`);
  assert.ok(
    calls.length > 1500,
    `${calls.length}: the agent's steps are drawn`
  );
  // The last steps show, the newest whole; the ones before are behind one line.
  assert.ok(drawn(calls, 'text e99-0'), 'the newest edit shows its diff');
  assert.ok(
    !drawn(calls, 'text e84-0'),
    'a step before the last fifteen is not drawn'
  );
  assert.ok(words(calls).includes('Show 15 earlier steps (85 not shown)'));
  // And the pane's whole frame with the sheet open, rows and all, fits a frame.
  d.draw();
  assert.ok(d.seen.own < 12000, `${d.seen.own} calls for the pane's frame`);
});

test('cost: with every thought and call unfolded (Ctrl+O) it still does', () => {
  const { d } = watching();
  d.v.toggleDetails(d.cx);
  d.draw();
  const calls = sheetCalls(d);
  assert.ok(
    calls.length < 6000,
    `${calls.length} calls for the sheet, everything open`
  );
  assert.ok(d.seen.own < 12000, `${d.seen.own} calls for the pane's frame`);
});

test('cost: the earlier steps come a page at a time, never all of them', () => {
  const { d, agent } = watching();
  const back = ids.stepsBack(ids.steps(ids.tool(d.v.key, agent)));
  const shown = calls =>
    agent.children.filter(step =>
      words(calls).some(
        w =>
          w === (step.input?.description ?? `file${step.toolId?.slice(1)}.ts`)
      )
    ).length;
  // Which steps are drawn, by the lines only they have: an edit's file, a command's name.
  const heads = calls => {
    const all = words(calls);
    const has = step =>
      step.name === 'Edit'
        ? all.some(w => w.endsWith(`src/file${step.toolId.slice(1)}.ts`))
        : step.name === 'Bash'
          ? all.includes(`Build step ${step.toolId.slice(1)}`)
          : step.name === 'Read'
            ? all.some(w => w.endsWith(`src/read${step.toolId.slice(1)}.ts`))
            : null;
    return agent.children
      .map((step, i) => (has(step) ? i : -1))
      .filter(i => i >= 0);
  };
  void shown;
  let calls = sheetCalls(d);
  assert.deepEqual(
    [Math.min(...heads(calls)), Math.max(...heads(calls))],
    [85, 99]
  );
  // "Show 15 earlier steps": thirty steps.
  d.clickOn(`${back}:earlier`);
  calls = sheetCalls(d);
  assert.equal(d.v.open.get(back), 1);
  assert.ok(Math.min(...heads(calls)) >= 70 && Math.min(...heads(calls)) <= 72);
  assert.equal(Math.max(...heads(calls)), 99);
  assert.ok(
    calls.length < 7000,
    `${calls.length} calls with a page of earlier steps`
  );
  assert.ok(words(calls).includes('Show 15 earlier steps (70 not shown)'));
  assert.ok(words(calls).includes('Show only the last steps'));
  // Again: the newest fold away, and a line brings them back.
  d.clickOn(`${back}:earlier`);
  calls = sheetCalls(d);
  assert.ok(
    Math.max(...heads(calls)) < 70,
    `the newest are folded away: ${heads(calls)}`
  );
  assert.ok(Math.min(...heads(calls)) >= 55);
  assert.ok(words(calls).includes('Show 30 later steps'));
  assert.ok(calls.length < 7000, `${calls.length} calls two pages back`);
  d.clickOn(`${back}:later`);
  assert.equal(d.v.open.get(back), 1);
  // All the way back, a click at a time: the first steps, and nothing earlier to show.
  for (let n = 0; n < 12; n += 1) {
    calls = sheetCalls(d);
    if (!words(calls).some(w => /^Show \d+ earlier step/.test(w))) break;
    d.clickOn(`${back}:earlier`);
  }
  calls = sheetCalls(d);
  assert.equal(Math.min(...heads(calls)), 1);
  assert.ok(!words(calls).some(w => /^Show \d+ earlier step/.test(w)));
  assert.ok(calls.length < 7000, `${calls.length} calls at the first steps`);
  d.clickOn(`${back}:last`);
  calls = sheetCalls(d);
  assert.deepEqual(
    [Math.min(...heads(calls)), Math.max(...heads(calls))],
    [85, 99]
  );
});

test('cost: a block paged in the sheet shows more of itself, and is held to the frame too', () => {
  // Its last steps: a command that printed 300 lines, and a file of 400 that was read.
  const last = [...steps().slice(0, 98), command(98), read(99)];
  const { d } = watching(last);
  let calls = sheetCalls(d);
  assert.ok(drawn(calls, 'out c98 line 9'));
  assert.ok(!drawn(calls, 'out c98 line 10'));
  // "Show 100 more lines" of the command's output: plain lines are cheap, all show.
  const out = `${d.v.key}-tool-tool:c98-out`;
  d.clickOn(`${out}:all:more`);
  calls = sheetCalls(d);
  assert.ok(drawn(calls, 'out c98 line 109'));
  assert.ok(calls.length < 7000, `${calls.length} calls with a page of output`);
  // The file that was read: its lines are coloured, a dozen calls a word. So many more
  // show as the sheet has calls for, and the line under them says where the rest is.
  const file = `${d.v.key}-tool-tool:r99`;
  d.clickOn(file); // its line: forty lines show
  d.clickOn(`${file}:all:more`);
  calls = sheetCalls(d);
  const lines = words(calls).filter(
    w => /^text r99-\d+$/.test(w) || w.includes('"text r99-')
  ).length;
  assert.ok(lines > 20, `${lines} more lines of the file show`);
  assert.ok(lines < 140, `not the whole page of it: ${lines}`);
  assert.ok(
    words(calls).some(w => / more lines? in the conversation$/.test(w)),
    'the rest is in the conversation'
  );
  assert.ok(calls.length < 8000, `${calls.length} calls with a paged file`);
  assert.ok(calls.length < 12000);
  // Paged in the row of the conversation the same block shows the whole page: no sheet's
  // budget there.
  d.v.sheet = null;
  d.v.open.set(
    ids.tool(
      d.v.key,
      d.state.items.find(row => row.toolId === 'ag')
    ),
    true
  );
  d.v.userScrolled();
  d.draw();
  const row = d.seen.calls;
  assert.ok(
    row.some(
      ([n, a]) =>
        n === 'child' &&
        typeof a[0] === 'string' &&
        a[0].includes('text r99-139')
    )
  );
});

test('cost: an agent that ended, read back with its steps, costs the same', () => {
  const { d, agent } = watching();
  d.state.background = [];
  agent.task.status = 'completed';
  agent.task.endedAt = 1_700_000_100_000;
  agent.task.report = 'All done.';
  agent.rev += 1;
  d.draw();
  const calls = sheetCalls(d);
  assert.ok(calls.length < 6000, `${calls.length} calls`);
  assert.ok(words(calls).includes('finished'));
  assert.ok(
    words(calls).includes('All done.') ||
      calls.some(([, a]) => a?.[1] === 'All done.')
  );
});

// -- "Show in conversation" ------------------------------------------------------------------------

test("show: the agent's row comes to the top of the view from far up the conversation, as it is", () => {
  // A conversation of 160 rows: the agent is row 7, long out of the rows drawn.
  const { d, agent } = watching(steps().slice(0, 6), { rows: 160, at: 7 });
  assert.ok(!d.seen.names.includes('tool:ag'), 'not among the rows drawn');
  d.clickOn(`${d.v.key}-task-show`);
  d.run(2000);
  assert.equal(d.v.sheet, null);
  assert.equal(d.first(), 'tool:ag');
  assert.equal(d.v.open.get(ids.tool(d.v.key, agent)), undefined, 'folded as it was');
  assert.equal(d.v.goal?.want ?? null, null, 'done with it');
  // The view is the person's from there: it does not go back to the end by itself…
  d.run(3000);
  assert.equal(d.first(), 'tool:ag');
  // …and "Latest" brings it there.
  assert.equal(d.seen.latest, true);
  d.click('latest');
  d.run(1500);
  assert.equal(d.atEnd(), true);
});

test('show: a row already among the rows drawn comes to the top where it is', () => {
  const { d, agent } = watching(steps().slice(0, 6), { rows: 30, at: 20 });
  assert.ok(d.seen.names.includes('tool:ag'));
  d.clickOn(`${d.v.key}-task-show`);
  d.run(2000);
  assert.equal(d.first(), 'tool:ag');
  assert.equal(d.v.open.get(ids.tool(d.v.key, agent)), undefined);
});

test('show: a row the person had unfolded stays unfolded', () => {
  const { d, agent } = watching(steps().slice(0, 6), { rows: 30, at: 20 });
  d.v.open.set(ids.tool(d.v.key, agent), true);
  d.clickOn(`${d.v.key}-task-show`);
  d.run(2000);
  assert.equal(d.first(), 'tool:ag');
  assert.equal(d.v.open.get(ids.tool(d.v.key, agent)), true);
});

test('show: an agent started by an agent: the outer row comes into view, unfolded down to it', () => {
  const inner = agentOf([thought(1)], {
    id: 'tool:in',
    toolId: 'in',
    parent: 'ag',
    result: { content: 'done', structured: { agentId: 'agent2' } },
    input: { description: 'Dig deeper', prompt: 'Dig' },
  });
  // The inner agent is the outer one's second step of twenty: among its earlier steps.
  const kids = [
    thought(0),
    inner,
    ...Array.from({ length: 18 }, (_, i) => command(i + 2)),
  ];
  const { d, agent } = watching(kids, { rows: 60, at: 5 });
  d.state.tools.set('in', inner);
  d.v.showRow(d.cx, inner);
  d.run(2000);
  assert.equal(d.first(), 'tool:ag');
  const outer = ids.tool(d.v.key, agent);
  assert.equal(d.v.open.get(outer), true);
  assert.equal(d.v.open.get(ids.steps(outer)), true, 'its earlier steps show');
  assert.equal(d.v.open.get(ids.tool(d.v.key, inner)), undefined, 'the inner one as it is');
  void CAPS;
});
