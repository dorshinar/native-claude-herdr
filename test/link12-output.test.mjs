// tools/test.sh node test/link12-output.test.mjs
// 7P5: "Background work" left open on a running command's output asked for it every four
// seconds for as long as the sheet stayed open, in a tab that was shown or not: fifteen
// processes on Claude's machine a minute. Now the reads of output that stands come twice
// as far apart each time, up to half a minute, and none goes out while nobody looks at
// the pane; looked at again, the one that was due goes out at once.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

holdClock();

// The recorded conversation with its command running again in the background, the sheet
// open on that command's output (as test/link11-output.test.mjs has it).
async function watching(output) {
  const far = farSide({
    control: { get_task_output: () => ({ output: output(), total_bytes: output().length }) },
  });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  const s = v.session.state;
  const shell = [...s.tasks.values()].find(task => task.kind === 'local_bash');
  shell.status = 'running';
  shell.endedAt = null;
  shell.startedAt = Date.now();
  s.background = [{ task_id: shell.id, task_type: 'local_bash', description: shell.description }];
  v.render(cx);
  v.openTasks(cx, shell.id);
  await cx.settle();
  v.render(cx);
  const reads = () => far.asked.filter(a => a.request?.subtype === 'get_task_output').length;
  return { v, cx, s, shell, reads };
}

// The seconds of the next `seconds` in which the sheet read the output, and the frames
// the pane asked for meanwhile. `shown`: the app draws the pane when it asks (its tab is
// the one shown); a pane out of view asks and is not drawn.
async function watched(v, cx, reads, seconds, shown = true) {
  const at = [];
  let frames = 0;
  for (let second = 1; second <= seconds; second += 1) {
    const [asked, read] = [cx.notified, reads()];
    cx.elapse(1000);
    await cx.settle();
    if (reads() !== read) at.push(second);
    if (cx.notified !== asked) {
      frames += 1;
      if (shown) v.render(cx);
    }
  }
  return { at, frames };
}

test('output that stands is asked for twice as seldom each time, down to twice a minute', async () => {
  const { v, cx, reads } = await watching(() => 'waiting for the server\n');
  assert.equal(reads(), 1); // (as the sheet opened)
  const got = await watched(v, cx, reads, 200);
  // After 1 s, 2, 4, 8, 16, and then every 30: each a second later than that where the
  // pane rested and had to be drawn first to know that somebody looks.
  assert.deepEqual(got.at, [1, 3, 8, 17, 34, 65, 96, 127, 158, 189]); // (it was every four seconds: 50 reads)
  // A frame for each of those, and the two that take the entry's clock in.
  assert.ok(got.frames <= 10, `${got.frames} frames`);
  v.session.close();
});

test('nothing is asked while the pane is not looked at; looked at again, the read that was due goes out at once', async () => {
  let output = 'one\n';
  const { v, cx, reads } = await watching(() => output);
  await watched(v, cx, reads, 4);
  const before = reads();
  // The tab is not shown for five minutes: the pane asks to be drawn, and is not.
  const away = await watched(v, cx, reads, 300, false);
  assert.deepEqual([away.at, reads() - before], [[], 0]); // (it was 75 reads)
  assert.ok(away.frames >= 1 && away.frames <= 61, `asked to be drawn ${away.frames} times`);
  // Shown again: drawn by the app, and the read goes out with the next tick.
  output = 'one\ntwo\n';
  v.render(cx);
  const back = await watched(v, cx, reads, 2);
  assert.equal(back.at[0], 1);
  v.session.close();
});

test('a window that is not in front is not looked at either', async () => {
  const { v, cx, reads } = await watching(() => 'one\n');
  await watched(v, cx, reads, 4);
  globalThis.__window = { active: false };
  try {
    const behind = await watched(v, cx, reads, 60);
    assert.deepEqual(behind.at, []);
    globalThis.__window = { active: true };
    const front = await watched(v, cx, reads, 7);
    assert.ok(front.at.length >= 1 && front.at[0] <= 6, `read after ${front.at[0]} s`);
  } finally {
    delete globalThis.__window;
  }
  v.session.close();
});
