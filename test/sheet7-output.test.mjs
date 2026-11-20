// tools/test.sh node test/sheet7-output.test.mjs
// "Background work": Claude Code has output to read for a command it runs and for a
// Monitor's, and refuses the request for any other task. Every entry that was no agent's
// offered "Output": a server's long task opened to the refusal in red, or to "Reading…"
// for good where Claude Code never said that it started.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { REFUSED, farSide } from './stubs/far.mjs';
import { holdClock, looked, realPane } from './stubs/pane.mjs';
import { click, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState } = await import('../mod/store.js');

const said = v => texts(sheetView(v, theme));
const buttons = v =>
  said(v).filter(word =>
    ['Steps', 'Report', 'Output', 'Summary'].includes(word)
  );
const reads = far =>
  far.sent().filter(what => what.startsWith('control get_task_output'));
const tick = async (v, cx) => {
  sheetTick(v, cx);
  await cx.settle();
};
const log = (state, d) =>
  apply(state, { s: state.seq + 1, t: 1_700_000_000_000, k: 'c', d });
const background = (state, tasks) =>
  log(state, { type: 'system', subtype: 'background_tasks_changed', tasks });
const started = (state, id, kind, description) =>
  log(state, {
    type: 'system',
    subtype: 'task_started',
    task_id: id,
    task_type: kind,
    description,
    is_backgrounded: true,
  });

// What Claude Code answers for a task that is neither a command nor a Monitor's.
const REFUSAL = REFUSED(
  'get_task_output: task is not a shell or monitor task',
  'invalid_request'
);
const WIKI = {
  task_id: 'srv1',
  task_type: 'mcp_task',
  description: 'index the wiki',
  off_host: true,
};

// A pane whose conversation has that in the background, the sheet open on its list.
async function pane(tasks, { control = {}, before = () => {} } = {}) {
  const far = farSide({ control });
  const { v, cx } = await realPane();
  const state = createState();
  before(state);
  background(state, tasks);
  v.session.state = state;
  v.openTasks(cx, null);
  await cx.settle();
  return { v, cx, far, state };
}

test("a server's long task offers no Output: it opens to what it says of itself, and Claude Code is asked nothing", async () => {
  const { v, cx, far, state } = await pane([WIKI], {
    control: { get_task_output: REFUSAL },
    before: state => started(state, 'srv1', 'mcp_task', 'index the wiki'),
  });
  log(state, {
    type: 'system',
    subtype: 'task_progress',
    task_id: 'srv1',
    description: 'index the wiki',
    summary: '412 of 900 pages read',
  });
  assert.deepEqual(buttons(v), ['Summary']);
  click(sheetView(v, theme), `${v.key}-task-out-0`, cx);
  await cx.settle();
  // (The sheet's clock starts nothing for it either: a read was begun each second.)
  let begun = 0;
  const spawn = cx.spawn;
  cx.spawn = run => {
    begun += 1;
    return spawn(run);
  };
  for (let n = 0; n < 3; n += 1) await tick(v, cx);
  cx.spawn = spawn;
  assert.equal(begun, 0);
  const words = said(v);
  assert.deepEqual(reads(far), [], 'no request that Claude Code refuses');
  assert.ok(!words.some(word => /not a shell/.test(word)), words.join(' | '));
  assert.ok(!words.includes('Reading…'));
  assert.ok(
    words.some(word => word.includes('412 of 900 pages read')),
    words.join(' | ')
  );
  // (Its description stands in its line, cut to one line: whole where it is open.)
  assert.ok(
    words.filter(word => word.includes('index the wiki')).length >= 2,
    words.join(' | ')
  );
  v.session.close();
});

test('where Claude Code never said that it started, it still opens to its description: not to "Reading…" for good', async () => {
  const { v, cx, far } = await pane([WIKI], {
    control: { get_task_output: REFUSAL },
  });
  click(sheetView(v, theme), `${v.key}-task-out-0`, cx);
  await cx.settle();
  await tick(v, cx);
  const words = said(v);
  assert.ok(!words.includes('Reading…'), words.join(' | '));
  assert.ok(words.some(word => /^index the wiki\n\n/.test(word)));
  assert.ok(words.some(word => word.includes('(no summary yet)')));
  assert.deepEqual(reads(far), []);
  v.session.close();
});

test('a workflow, and a kind this pane has no name for, are not asked for output either', async () => {
  const { v, cx, far } = await pane(
    [
      {
        task_id: 'wf1',
        task_type: 'local_workflow',
        description: 'release checks',
      },
      {
        task_id: 'new1',
        task_type: 'remote_thing',
        description: 'something new',
      },
    ],
    { control: { get_task_output: REFUSAL } }
  );
  assert.deepEqual(buttons(v), ['Summary', 'Summary']);
  for (const index of [0, 1]) {
    click(sheetView(v, theme), `${v.key}-task-out-${index}`, cx);
    await cx.settle();
    await tick(v, cx);
  }
  assert.deepEqual(reads(far), []);
  v.session.close();
});

test("a command and a Monitor's task offer Output and are read, also where the log began after they started", async () => {
  const { v, cx, far } = await pane(
    [
      { task_id: 'sh1', task_type: 'local_bash', description: 'npm test' },
      { task_id: 'mon1', task_type: 'monitor', description: 'watch the log' },
    ],
    {
      control: {
        get_task_output: request => ({
          output: `output of ${request.task_id}\n`,
          total_bytes: 20,
        }),
      },
      // (The command's start is in the log; the Monitor's is not.)
      before: state => started(state, 'sh1', 'local_bash', 'npm test'),
    }
  );
  assert.deepEqual(buttons(v), ['Output', 'Output']);
  click(sheetView(v, theme), `${v.key}-task-out-0`, cx);
  await cx.settle();
  assert.ok(said(v).includes('output of sh1'));
  click(sheetView(v, theme), `${v.key}-task-out-1`, cx);
  await cx.settle();
  assert.ok(said(v).includes('output of mon1'), said(v).join(' | '));
  // Read again a second on, while it runs and somebody looks.
  looked(v);
  const before = reads(far).length;
  globalThis.__held.now += 1000;
  await tick(v, cx);
  assert.equal(reads(far).length, before + 1);
  v.session.close();
});
