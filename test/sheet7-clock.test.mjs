// tools/test.sh node test/sheet7-clock.test.mjs
// "Background work": how long an entry has run is the one thing in the sheet that changes
// by itself, each second. The sheet is the pane's own drawing, so each second cost the
// pane's whole frame while anything listed ran (6,346 calls of the kit with the sheet's
// costliest drawing open). Each clock is a view of its own now: the sheet's tick tells
// the clocks, and the pane is not drawn.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { entities, texts } from './stubs/tree.mjs';
import { stateOf } from './stubs/views.mjs';

holdClock();

// The frames the pane asks for in `ms`, a second at a time; each is drawn.
async function framesIn(v, cx, ms) {
  let frames = 0;
  for (let t = 0; t < ms; t += 1000) {
    const asked = cx.notified;
    cx.elapse(1000);
    await cx.settle();
    if (cx.notified !== asked) {
      frames += 1;
      cx.frame(v);
    }
  }
  return frames;
}
const clocks = (v, cx) =>
  texts(cx.frame(v)).filter(word => /^running /.test(word));
// The clocks' own views (the rows of the conversation have views too): the ones that
// were made and not released, and the ones a frame holds.
const isClock = entity => stateOf(entity).view.constructor.name === 'Clock';
const made = cx => [...cx.kit.made].filter(isClock);

// A pane on the recorded conversation whose background work has all ended, the sheet
// open; then its command runs again, in the background (nothing else in the pane counts
// seconds: the turn is at rest).
async function running({ agent = false } = {}) {
  // (`entry`: the recorded agent's task, `shell`: the command's.)
  farSide({
    control: { get_task_output: { output: 'the output', total_bytes: 10 } },
  });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  cx.frame(v);
  v.openTasks(cx, null);
  await cx.settle();
  cx.frame(v);
  // (What opening it started is over: the rows have their views, the pane has settled.)
  await framesIn(v, cx, 5000);
  const s = v.session.state;
  const shell = [...s.tasks.values()].find(task => task.kind === 'local_bash');
  const start = task => {
    task.status = 'running';
    task.endedAt = null;
    task.startedAt = Date.now();
    return {
      task_id: task.id,
      task_type: task.kind,
      description: task.description,
    };
  };
  const entry = [...s.tasks.values()].find(task => task.kind === 'local_agent');
  s.background = [start(shell), ...(agent ? [start(entry)] : [])];
  if (agent) v.kept.tasks.open = entry.id;
  cx.frame(v);
  return { v, cx, s, shell, entry };
}

test('while a listed entry runs its clock moves on each second, and the pane is not drawn for it', async () => {
  const { v, cx, shell } = await running();
  // The first second makes the clock, and one frame of the pane takes it in.
  assert.equal(await framesIn(v, cx, 2000), 1, 'one frame, for the new clock');
  // From then on: ten seconds, no frame of the pane. (Each second was one.)
  assert.equal(await framesIn(v, cx, 10_000), 0);
  assert.deepEqual(clocks(v, cx), ['running 12s']);
  assert.equal(await framesIn(v, cx, 49_000), 0);
  assert.deepEqual(clocks(v, cx), ['running 1m 1s']);
  // Claude Code says later when it began (a task listed before its start was told): the
  // clock counts from there at its next second.
  shell.startedAt -= 60_000;
  v.session.state.rev += 1; // (a state changed by hand says so: store.js `tasksShown`)
  assert.equal(await framesIn(v, cx, 1000), 0);
  assert.deepEqual(clocks(v, cx), ['running 2m 2s']);
  v.session.close();
});

test('each clock is a small view of its own: one for each entry that runs, and one in the head for the open agent', async () => {
  const { v, cx } = await running({ agent: true });
  await framesIn(v, cx, 2000);
  // The command's, the agent's in the list, the agent's in the sheet's head.
  assert.equal(made(cx).length, 3);
  const held = entities(cx.frame(v)).filter(isClock);
  assert.equal(held.length, 3, 'the frame holds them');
  const before = held.map(entity => stateOf(entity).draws);
  assert.equal(await framesIn(v, cx, 5000), 0);
  assert.deepEqual(
    held.map(entity => stateOf(entity).draws),
    before,
    'told, and drawn when the app next paints them'
  );
  assert.deepEqual(clocks(v, cx), ['running 7s', 'running 7s', 'running 7s']);
  assert.deepEqual(
    held.map(entity => stateOf(entity).draws),
    before.map(n => n + 1)
  );
  v.session.close();
});

test('a clock goes with its entry: when that ends its view is released, and no frame holds a released one', async () => {
  const { v, cx, s, shell, entry } = await running({ agent: true });
  await framesIn(v, cx, 3000);
  assert.equal(made(cx).length, 3);
  // The command ends (the log says so, and the pane is drawn).
  s.background = s.background.slice(1);
  shell.status = 'completed';
  shell.endedAt = Date.now();
  // (A frame with a released view in it throws, in the app and here.)
  assert.deepEqual(clocks(v, cx), ['running 3s', 'running 3s']);
  await framesIn(v, cx, 1000);
  assert.equal(made(cx).length, 2, "the command's clock is gone");
  assert.deepEqual(clocks(v, cx), ['running 4s', 'running 4s']);
  // The agent's entry is folded: no clock in the head any more.
  v.kept.tasks.open = null;
  assert.deepEqual(clocks(v, cx), ['running 4s']);
  await framesIn(v, cx, 1000);
  assert.equal(made(cx).length, 1);
  // Unfolded again: the head's clock is another view (the one before was released, and
  // a frame with that one in it would fail).
  v.kept.tasks.open = entry.id;
  assert.deepEqual(clocks(v, cx), ['running 5s', 'running 5s']);
  await framesIn(v, cx, 1000);
  assert.equal(made(cx).length, 2);
  assert.deepEqual(clocks(v, cx), ['running 6s', 'running 6s']);
  // Everything ends: no view is left, and the sheet rests.
  s.background = [];
  entry.status = 'completed';
  entry.endedAt = Date.now();
  cx.frame(v);
  await framesIn(v, cx, 2000);
  assert.equal(made(cx).length, 0);
  assert.equal(await framesIn(v, cx, 30_000), 0);
  v.session.close();
});

test('where the kit does not take a view being told, the pane draws the clocks itself each second, as it did', async () => {
  const { v, cx } = await running();
  // ("expects a live Entity from the current application": seen in a pane opened fresh.)
  cx.kit.fromNobody = true;
  // (How many views are made from here on.)
  let views = 0;
  const make = cx.new;
  cx.new = (...args) => {
    views += 1;
    return make(...args);
  };
  // (A frame for the new view, a frame at the second it could not be told, and one each
  // second from there.)
  assert.equal(await framesIn(v, cx, 10_000), 10);
  assert.deepEqual(clocks(v, cx), ['running 10s']);
  assert.equal(made(cx).length, 0, 'no view is kept that cannot be told');
  assert.equal(views, 1, 'and none is made again, second after second');
  v.session.close();
});

test('an agent Claude waits for has its clock too, though nothing of it is in the background', async () => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  cx.frame(v);
  v.openTasks(cx, null);
  await cx.settle();
  cx.frame(v);
  await framesIn(v, cx, 5000);
  // A call of an agent that has no answer yet (the turn itself is at rest here).
  const call = {
    id: 'tool:waited',
    kind: 'tool',
    toolId: 'waited',
    name: 'Agent',
    rev: 1,
    state: 'running',
    at: Date.now(),
    input: { description: 'Look around', prompt: 'Look', subagent_type: 'Explore' },
    children: [],
  };
  v.session.state.tools.set('waited', call);
  cx.frame(v);
  await framesIn(v, cx, 2000);
  assert.equal(made(cx).length, 1);
  assert.equal(await framesIn(v, cx, 10_000), 0);
  assert.deepEqual(clocks(v, cx), ['running 12s']);
  v.session.close();
});
