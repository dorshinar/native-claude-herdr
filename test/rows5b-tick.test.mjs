// tools/test.sh node
// "Background work" has a clock of its own: once a second, for the clocks of what runs
// and for the output of the task that is open. It asked for a frame at every tick,
// whatever the list held: sixty frames in an idle minute with nothing running, each of
// them the pane's and the sheet's whole drawing.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

// The frames the pane asks for in `ms`, a second at a time.
async function framesIn(v, cx, ms) {
  let frames = 0;
  for (let t = 0; t < ms; t += 1000) {
    const asked = cx.notified;
    cx.elapse(1000);
    await cx.settle();
    if (cx.notified !== asked) {
      frames += 1;
      v.render(cx);
    }
  }
  return frames;
}

// A pane on the recorded conversation whose background work has all ended, the sheet open.
async function resting() {
  const far = farSide({
    control: { get_task_output: { output: 'the output', total_bytes: 10 } },
  });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  v.render(cx);
  v.openTasks(cx, null);
  await cx.settle();
  v.render(cx);
  // (What opening it started is over: the view has settled.)
  await framesIn(v, cx, 5000);
  return { v, cx, far };
}

test('"Background work" open on work that has all ended asks for no frame: an idle minute draws nothing', async () => {
  const { v, cx } = await resting();
  assert.equal(v.sheet?.what, 'tasks');
  assert.ok(
    texts(v.render(cx)).includes('finished'),
    'the list is drawn, its entries ended'
  );
  // (It asked for one at every tick: 60.)
  assert.equal(await framesIn(v, cx, 60_000), 0);
  v.session.close();
});

test('with an ended entry open it reads its output once, and then draws nothing more', async () => {
  const { v, cx, far } = await resting();
  const shell = [...v.session.state.tasks.values()].find(
    task => task.kind === 'local_bash'
  );
  v.kept.tasks.open = shell.id;
  const reads = () =>
    far.asked.filter(a => a.request?.subtype === 'get_task_output').length;
  const before = reads();
  const first = await framesIn(v, cx, 5000);
  assert.equal(reads(), before + 1, 'one read brings its last lines');
  assert.ok(first <= 1, `${first} frames for that`);
  assert.ok(texts(v.render(cx)).includes('the output'));
  assert.equal(await framesIn(v, cx, 60_000), 0);
  assert.equal(reads(), before + 1);
  v.session.close();
});

test('while a listed entry runs, its clock moves on every second', async () => {
  const { v, cx } = await resting();
  const s = v.session.state;
  const shell = [...s.tasks.values()].find(task => task.kind === 'local_bash');
  // The command runs again, in the background: nothing else in the pane counts seconds.
  shell.status = 'running';
  shell.endedAt = null;
  shell.startedAt = Date.now();
  s.background = [
    {
      task_id: shell.id,
      task_type: 'local_bash',
      description: shell.description,
    },
  ];
  v.render(cx);
  // (Each second was a frame of the pane. The clock is a view of its own now, told by
  // the sheet's tick: one frame takes the new view in. sheets.js `tendClocks`,
  // test/sheet7-clock.test.mjs.)
  const frames = await framesIn(v, cx, 10_000);
  assert.ok(frames <= 1, `${frames} frames in ten seconds`);
  assert.ok(
    texts(v.render(cx)).some(word => /^running 1\ds$/.test(word)),
    'its clock moved on'
  );
  // It ends: one more frame at most, and then rest.
  s.background = [];
  shell.status = 'completed';
  shell.endedAt = Date.now();
  await framesIn(v, cx, 2000);
  assert.equal(await framesIn(v, cx, 30_000), 0);
  v.session.close();
});

test('an agent Claude waits for runs without being background work: its clock is drawn too', async () => {
  const { v, cx } = await resting();
  const s = v.session.state;
  // A call of an agent that has no answer yet (the turn itself is at rest here: nothing
  // else in the pane counts seconds).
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
  s.tools.set('waited', call);
  s.items.push(call);
  v.render(cx);
  assert.ok(texts(v.render(cx)).includes('Look around'), 'it is listed');
  // (As above: the clock's own view, and a frame or two for it and the new row's.)
  const frames = await framesIn(v, cx, 10_000);
  assert.ok(frames <= 3, `${frames} frames in ten seconds`);
  assert.ok(
    texts(v.render(cx)).some(word => /^running 1\ds$/.test(word)),
    'its clock moved on'
  );
  v.session.close();
});
