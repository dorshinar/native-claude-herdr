// tools/test.sh node test/tests3-sheets.test.mjs
// "Background work" and /context, the parts no test asked about: what an open entry asks
// of Claude Code and for how long, where an entry opened by its own button takes the
// view, which button an agent without a call gets, and when a window "compacts by itself".
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, looked, realPane } from './stubs/pane.mjs';
import { ANSWERS, BRIDGE, OPS } from './stubs/sheet-data.mjs';
import { click, elements, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetKey, sheetTick, sheetView } = await import('../mod/sheet.js');
const { createState } = await import('../mod/store.js');

// The recorded background agent (background.jsonl): running at line 1139.
const AGENT = 'ab724c41ed5f5ebbb';
const OUTPUT = { get_task_output: { output: 'one\ntwo\n', total_bytes: 8 } };
const asked = far =>
  far.sent().filter(what => what.startsWith('control get_task_output'));
const said = v => texts(sheetView(v, theme));
// A second of the sheet's clock.
const tick = async (v, cx) => {
  sheetTick(v, cx);
  await cx.settle();
};
// Where the list was sent to (the kit's `scroll_to_item`): all of it so far, after one
// more frame.
const sentTo = v =>
  elements(sheetView(v, theme))
    .find(el => el.kind === 'ScrollHandle.new')
    .calls.filter(([name]) => name === 'scroll_to_item')
    .map(([, args]) => args[0]);

// A made-up conversation: a command in the background, and (`agent`) an agent in the
// background that Claude Code lists without the call that started it.
function work({ agent = false } = {}) {
  const state = createState();
  state.tasks.set('sh1', {
    id: 'sh1',
    kind: 'local_bash',
    description: 'npm test',
    background: true,
    status: 'running',
    startedAt: 4000,
  });
  state.background = [
    { task_id: 'sh1', task_type: 'local_bash', description: 'npm test' },
  ];
  if (agent) {
    state.tasks.set('ag1', {
      id: 'ag1',
      kind: 'local_agent',
      description: 'Look around',
      background: true,
      status: 'running',
      startedAt: 4500,
    });
    state.background.push({
      task_id: 'ag1',
      task_type: 'local_agent',
      description: 'Look around',
    });
  }
  return state;
}

test("tasks: an agent's open entry asks Claude Code for nothing, however long it is open", async () => {
  const far = farSide({ control: OUTPUT });
  const { v, cx } = await realPane({
    fixture: 'background.jsonl',
    until: 1139,
  });
  // (Claude Code names it as a task: an agent, which has no output to read.)
  assert.equal(v.session.state.tasks.get(AGENT)?.kind, 'local_agent');
  v.openTasks(cx, AGENT);
  await cx.settle();
  for (let n = 0; n < 3; n += 1) await tick(v, cx);
  assert.deepEqual(asked(far), []);
  assert.ok(said(v).includes('Steps'));
  // A command's entry is read: the same sheet, the other kind.
  sheetKey(v, { key: 'escape' }, cx);
  v.session.state.tasks.set('sh1', {
    id: 'sh1',
    kind: 'local_bash',
    status: 'running',
  });
  v.openTasks(cx, 'sh1');
  await cx.settle();
  assert.equal(asked(far).length, 1);
});

test("tasks: a command's output is read while it runs (a second on, then less often while it stands), once more after it ended, and then no more", async () => {
  const far = farSide({ control: OUTPUT });
  const { v, cx } = await realPane();
  looked(v);
  v.session.state = work();
  v.openTasks(cx, 'sh1');
  await cx.settle();
  assert.equal(asked(far).length, 1, 'read when it opens');
  // (The sheet's clock ticks once a second.)
  const second = async () => {
    globalThis.__held.now += 1000;
    await tick(v, cx);
  };
  await second();
  assert.equal(asked(far).length, 2, 'and a second on, while it runs');
  // It brought what the read before it had: the next is two seconds on.
  await second();
  assert.equal(asked(far).length, 2);
  await second();
  assert.equal(asked(far).length, 3);
  // It ends: nothing lists it as running any more.
  v.session.state.background = [];
  v.session.state.tasks.get('sh1').status = 'completed';
  await tick(v, cx);
  assert.equal(
    asked(far).length,
    4,
    'one read after the end brings its last lines'
  );
  for (let n = 0; n < 3; n += 1) await tick(v, cx);
  assert.equal(
    asked(far).length,
    4,
    'nothing is asked of Claude Code after that'
  );
  assert.ok(said(v).includes('one\ntwo'));
});

test('tasks: an entry opened by its Steps button goes after the newest step, also after the wheel had been turned up', async () => {
  farSide();
  const { v, cx } = await realPane({
    fixture: 'background.jsonl',
    until: 1139,
  });
  // The sheet opened by itself (the header's count): the list at its top, nothing unfolded.
  v.openTasks(cx, null);
  await cx.settle();
  assert.deepEqual(sentTo(v), [0]);
  assert.equal(sentTo(v).length, 1);
  const steps = () => click(sheetView(v, theme), `${v.key}-task-out-0`, cx);
  steps();
  // Its line, its steps, the mark after them: each frame sends the list to the mark.
  assert.deepEqual(sentTo(v).slice(-1), [2]);
  const frames = sentTo(v).length;
  assert.equal(sentTo(v).length, frames + 1);
  // The wheel turned up: the view is the person's.
  elements(sheetView(v, theme))
    .find(el =>
      el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-tasks`)
    )
    .calls.filter(([n]) => n === 'on_scroll_wheel')
    .pop()[1][0]({ delta: { y: 30 } });
  const left = sentTo(v).length;
  assert.equal(sentTo(v).length, left, 'nothing asked after the wheel went up');
  // Folded and unfolded again with its button: it follows again.
  steps();
  assert.equal(v.kept.tasks.open, null);
  steps();
  assert.equal(v.kept.tasks.open, AGENT);
  assert.deepEqual(sentTo(v).slice(-1), [2]);
  assert.ok(sentTo(v).length > left + 1);
});

test('tasks: an agent whose call is not among the rows has a Report to open, not Steps', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.session.state = work({ agent: true });
  v.openTasks(cx, null);
  await cx.settle();
  const buttons = () =>
    said(v).filter(word => ['Steps', 'Report', 'Output'].includes(word));
  assert.deepEqual(buttons(), ['Output', 'Report']);
  // Opened, it shows a report's place and offers no way to a row that is not there.
  click(sheetView(v, theme), `${v.key}-task-out-1`, cx);
  await cx.settle();
  const words = said(v);
  assert.ok(words.includes('(no report yet)'), words.join(' | '));
  assert.ok(!words.includes('Show in conversation'));
});

test('tasks: "Show in conversation" is not offered over a sheet that could not be read, for the agent shown before', async () => {
  farSide({ control: OUTPUT });
  const { v, cx } = await realPane({
    fixture: 'background.jsonl',
    until: 1139,
  });
  v.openTasks(cx, AGENT);
  await cx.settle();
  assert.ok(said(v).includes('Show in conversation'));
  sheetKey(v, { key: 'escape' }, cx);
  // Opened again on a command whose reading fails outright.
  v.session.state.tasks.set('sh1', {
    id: 'sh1',
    kind: 'local_bash',
    status: 'running',
  });
  v.session.ask = () => {
    throw new Error('the link broke');
  };
  v.openTasks(cx, 'sh1');
  await cx.settle();
  const words = said(v);
  assert.ok(
    words.some(word => word.includes('the link broke')),
    words.join(' | ')
  );
  assert.ok(!words.includes('Show in conversation'));
});

// -- /context ------------------------------------------------------------------------------------

async function context(more) {
  farSide({
    control: {
      ...ANSWERS,
      get_context_usage: { ...ANSWERS.get_context_usage, ...more },
    },
    bridge: BRIDGE,
    ops: OPS,
  });
  const { v, cx } = await realPane();
  await v.runLocal('context', '', cx);
  await cx.settle();
  return said(v);
}

test('/context says "compacts by itself" only of a conversation that does', async () => {
  const says = words =>
    words.some(word => word.includes('compacts by itself at'));
  assert.equal(
    says(
      await context({
        isAutoCompactEnabled: true,
        autoCompactThreshold: 180000,
      })
    ),
    true
  );
  // Switched off: the threshold Claude Code still names is nothing that will happen.
  const off = await context({
    isAutoCompactEnabled: false,
    autoCompactThreshold: 180000,
  });
  assert.equal(says(off), false, off.join(' | '));
  assert.ok(
    off.some(word => word.includes('claude-test')),
    'the line with the model is there'
  );
  assert.equal(
    says(
      await context({ isAutoCompactEnabled: true, autoCompactThreshold: 0 })
    ),
    false
  );
});
