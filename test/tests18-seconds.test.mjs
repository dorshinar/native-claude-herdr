// tools/test.sh node test/tests18-seconds.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), 18T11 (m03,
// m04): main.js `countSeconds`, the pane's part of each second. Both halves are cost,
// and no count held either:
// m03: while a card waits the working line is not drawn: no frame of the pane by the
//   clock (without `!asks.length` a card left overnight drew the pane 3,600 times an
//   hour again);
// m04: the rows' views are told of the second only for a workflow that runs (its row
//   counts for itself and its agents): a shell or an agent in the background has no
//   clock on a row, and tells none.
// Counted as test/wf15-view.test.mjs counts (`framesIn`, copied: not exported there).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';

holdClock();
const { isBusy, tasksShown } = await import('../mod/store.js');
const { entities } = await import('./stubs/tree.mjs');
const { stateOf } = await import('./stubs/views.mjs');

// The app's part for a while: a frame of the pane whenever the pane asked for one, and a
// row's view that was told to draw with no such frame draws alone. How many of each.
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
  return { frames, alone };
}

// A pane, and how often its rows' views were told of a second (rowviews.js `tick`).
async function pane() {
  farSide();
  const { v, cx } = await realPane();
  const told = { n: 0 };
  const tick = v.rows.tick.bind(v.rows);
  v.rows.tick = (...args) => {
    told.n += 1;
    return tick(...args);
  };
  const log = d => logged(v, cx, 'c', d);
  const listed = []; // Claude Code's own list of the background
  return {
    v,
    cx,
    log,
    told,
    says: state => log({ type: 'system', subtype: 'session_state_changed', state }),
    // A permission card.
    asks: id => {
      log({ type: 'system', subtype: 'session_state_changed', state: 'requires_action' });
      log({
        type: 'control_request',
        request_id: id,
        request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'echo hi' }, tool_use_id: `toolu_${id}` },
      });
    },
    // A call that goes on in the background as a task of `kind`.
    background: (id, name, kind, input = {}) => {
      log({
        type: 'assistant',
        uuid: `a-${id}`,
        message: { id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
      });
      log({
        type: 'user',
        uuid: `u-${id}`,
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'started' }] },
      });
      log({ type: 'system', subtype: 'task_started', task_id: `task-${id}`, tool_use_id: id, task_type: kind, description: 'd' });
      listed.push([`task-${id}`, kind]);
      log({
        type: 'system',
        subtype: 'background_tasks_changed',
        tasks: listed.map(([task_id, task_type]) => ({ task_id, task_type, description: 'd' })),
      });
    },
    running: () => tasksShown(v.session.state).running.map(task => task.kind),
    // Three seconds, once the first frames have settled the view: [frames of the pane,
    // times the rows' views were told].
    three: () => {
      framesIn(v, cx, 3000);
      const before = told.n;
      const { frames } = framesIn(v, cx, 3000);
      return [frames, told.n - before];
    },
  };
}
const AGENT = { type: 'workflow_agent', index: 1, phaseIndex: 1, phaseTitle: 'Read', label: 'read', agentId: 'a1', state: 'progress' };

test('18T11 (m03): a turn under way draws the pane each second; with a card standing, no frame of the pane in three ticks', async () => {
  const p = await pane();
  p.says('running');
  p.cx.frame(p.v);
  assert.equal(isBusy(p.v.session.state), true);
  assert.deepEqual(p.three(), [3, 0], 'the working line counts: a frame a second');
  // A card stands: the line is not drawn, and nothing counts.
  p.asks('r1');
  assert.equal(isBusy(p.v.session.state), true, 'the test: still busy');
  assert.equal(p.v.session.state.asks.length, 1);
  assert.deepEqual(p.three(), [0, 0]);
  // … for as long as it stands.
  assert.equal(framesIn(p.v, p.cx, 60000).frames, 0);
  // Taken back: the turn goes on, and so does its clock.
  p.log({ type: 'control_cancel_request', request_id: 'r1' });
  p.says('running');
  assert.deepEqual(p.three(), [3, 0]);
  p.v.session.close();
});

test('18T11 (m04): Claude rests with a shell in the background alone, or an agent: no view of a row is told of the second, and no frame', async () => {
  const p = await pane();
  p.background('b1', 'Bash', 'local_bash', { command: 'sleep 600', run_in_background: true });
  p.cx.frame(p.v);
  assert.deepEqual(p.running(), ['local_bash'], 'the test: it runs');
  assert.equal(isBusy(p.v.session.state), false);
  assert.deepEqual(p.three(), [0, 0]);
  p.background('g1', 'Agent', 'local_agent', { description: 'look', prompt: 'look', run_in_background: true });
  assert.deepEqual(p.running().sort(), ['local_agent', 'local_bash']);
  assert.deepEqual(p.three(), [0, 0]);
  p.v.session.close();
});

test('18T11: a workflow that runs tells the rows each second, at rest and under a card that waits, with no frame of the pane; ended, it tells none', async () => {
  const p = await pane();
  p.background('w1', 'Workflow', 'local_workflow', { script: 'x()' });
  p.log({
    type: 'system',
    subtype: 'task_progress',
    task_id: 'task-w1',
    tool_use_id: 'w1',
    workflow_progress: [{ type: 'workflow_phase', index: 1, title: 'Read' }, { ...AGENT, startedAt: Date.now() - 5400 }],
  });
  p.cx.frame(p.v);
  assert.deepEqual(p.running(), ['local_workflow']);
  assert.deepEqual(p.three(), [0, 3]);
  // Under a card that waits (of the run's agent: no turn under way), and in a turn's card.
  p.asks('r1');
  assert.deepEqual(p.three(), [0, 3]);
  p.log({ type: 'control_cancel_request', request_id: 'r1' });
  p.says('idle');
  // With a shell beside it: still once a second, not once for each task.
  p.background('b1', 'Bash', 'local_bash', { command: 'sleep 600', run_in_background: true });
  assert.deepEqual(p.running().sort(), ['local_bash', 'local_workflow']);
  assert.deepEqual(p.three(), [0, 3]);
  // The run ends; the shell goes on.
  p.log({ type: 'system', subtype: 'task_updated', task_id: 'task-w1', patch: { status: 'completed' } });
  p.log({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'task-b1', task_type: 'local_bash', description: 'd' }] });
  assert.deepEqual(p.running(), ['local_bash']);
  assert.deepEqual(p.three(), [0, 0]);
  p.v.session.close();
});
