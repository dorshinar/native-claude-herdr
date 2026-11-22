// tools/test.sh node
// "Background work": a task whose work goes on outside Claude Code (`off_host`) is shown
// as running, as Claude Code asks, though nothing waits for it; and an agent's call that
// was cut short says "stopped" only where something shows that it ran.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { ANSWERS, BRIDGE, OPS } from './stubs/sheet-data.mjs';
import { texts, theme } from './stubs/tree.mjs';

await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');
const { apply, createState, ownBackground, tasksShown } =
  await import('../mod/store.js');

holdClock();

const background = (state, tasks) =>
  apply(state, {
    s: state.seq + 1,
    t: 1000,
    k: 'c',
    d: { type: 'system', subtype: 'background_tasks_changed', tasks },
  });
const TASKS = [
  { task_id: 'a', task_type: 'local_bash', description: 'npm test' },
  {
    task_id: 'b',
    task_type: 'local_agent',
    description: 'furniture',
    ambient: true,
  },
  {
    task_id: 'c',
    task_type: 'mcp_task',
    description: 'index the wiki',
    off_host: true,
  },
];

// -- work that goes on elsewhere ----------------------------------------------------------------------

test("a task that works outside Claude Code is listed as running, after the conversation's own; the session's furniture is not", () => {
  const state = createState();
  background(state, TASKS);
  const { list, running } = tasksShown(state);
  assert.deepEqual(
    running.map(x => [x.id, x.description, x.live, Boolean(x.elsewhere)]),
    [
      ['a', 'npm test', true, false],
      ['c', 'index the wiki', true, true],
    ]
  );
  assert.deepEqual(list, running);
  // Nothing waits for it: what ends with the process is as it was (the daemon counts
  // the same way).
  assert.deepEqual(
    ownBackground(state).map(x => x.task_id),
    ['a']
  );
  // It ends: gone from the list like any other.
  background(state, TASKS.slice(0, 2));
  assert.deepEqual(
    tasksShown(state).running.map(x => x.id),
    ['a']
  );
});

test('the header counts it, and the sheet says of its entry that it works outside Claude Code', async () => {
  farSide({ control: ANSWERS, bridge: BRIDGE, ops: OPS });
  const { v, cx } = await realPane();
  background(v.session.state, TASKS);
  const header = () =>
    texts(v.header(theme)).filter(text => /running/.test(text));
  assert.deepEqual(header(), ['2 running']);
  v.openTasks(cx, null);
  await cx.settle();
  const sheet = texts(sheetView(v, theme));
  assert.equal(
    // (17W2: one that never said when it began reads "running", with no clock at 0ms.)
    sheet.filter(text => /^running\b/.test(text)).length,
    2,
    sheet.join(' | ')
  );
  assert.ok(sheet.includes('index the wiki'));
  assert.ok(
    sheet.includes('MCP · works outside Claude Code'),
    sheet.join(' | ')
  );
  assert.ok(
    sheet.includes('shell'),
    'the command beside it says no such thing'
  );
  // Alone, it is still one running.
  background(v.session.state, TASKS.slice(1));
  assert.deepEqual(header(), ['1 running']);
});

// -- an agent's call that was cut short ---------------------------------------------------------------

const call = (id, more = {}) => ({
  id: `tool:${id}`,
  kind: 'tool',
  toolId: id,
  name: 'Agent',
  rev: 1,
  state: 'interrupted',
  at: 1000,
  input: {
    description: 'Look around',
    prompt: 'Look',
    subagent_type: 'Explore',
  },
  children: [],
  ...more,
});
const shown = row => {
  const state = createState();
  state.tools.set(row.toolId, row);
  return tasksShown(state).list;
};
const step = {
  id: 'tool:s1',
  kind: 'tool',
  toolId: 's1',
  name: 'Read',
  state: 'done',
  input: {},
};

test('an agent call cut short with nothing that shows it ran is "interrupted", as its row says: not "stopped"', () => {
  // (Its turn was stopped: while the call was written, while it waited, or while it ran.
  // Read back from the file there is no telling, without an answer.)
  const bare = shown(call('t1'));
  assert.deepEqual(
    bare.map(x => [x.status, x.running]),
    [['interrupted', false]]
  );
  // The same with the answer Claude Code writes for a turn that was interrupted.
  const told = shown(
    call('t2', {
      result: {
        content: '[Request interrupted by user for tool use]',
        isError: true,
        structured: null,
      },
    })
  );
  assert.deepEqual(
    told.map(x => x.status),
    ['interrupted']
  );
});

test('…with a step of its own, or a task Claude Code named, it ran: "stopped", or what the task says', () => {
  assert.deepEqual(
    shown(call('t3', { children: [step] })).map(x => x.status),
    ['stopped']
  );
  assert.deepEqual(
    shown(
      call('t4', { task: { id: 'task4', status: 'running', startedAt: 2000 } })
    ).map(x => [x.status, x.running]),
    [['stopped', false]],
    'its task never said how it ended: the call was cut'
  );
  assert.deepEqual(
    shown(
      call('t5', {
        task: { id: 'task5', status: 'killed', startedAt: 2000, endedAt: 3000 },
      })
    ).map(x => x.status),
    ['killed']
  );
});

test('…and one that Claude Code says was not run at all is no work to list', () => {
  assert.deepEqual(
    shown(
      call('t6', {
        denied: 'cancelled',
        result: { content: 'Cancelled', isError: true, structured: null },
      })
    ),
    []
  );
});
