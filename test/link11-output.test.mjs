// tools/test.sh node test/link11-output.test.mjs
// "Background work" with a running command's output open: the sheet asked Claude Code for
// the output every second (a process on Claude's machine and a request each time) and
// asked for a frame after every answer, whether or not the output had grown: sixty reads
// and sixty whole frames a minute for a command that waits. Now a frame is asked for
// when an answer brought something else than the one before, and while the output
// stands the reads come two seconds apart, then four, and on to thirty (7P5); a second
// apart again once it moves. (With somebody looking at the pane all along: who looks is
// test/link12-output.test.mjs.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, looked, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

// The recorded conversation with its command running again in the background, the sheet
// open on that command's output. `output()`: what Claude Code has of it at the moment.
async function watching(output) {
  const far = farSide({
    control: {
      get_task_output: () => ({
        output: output(),
        total_bytes: output().length,
      }),
    },
  });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  looked(v);
  const s = v.session.state;
  const shell = [...s.tasks.values()].find(task => task.kind === 'local_bash');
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
  v.openTasks(cx, shell.id);
  await cx.settle();
  v.render(cx);
  const reads = () =>
    far.asked.filter(a => a.request?.subtype === 'get_task_output').length;
  return { v, cx, s, shell, reads };
}

// The seconds of the next `seconds` in which the sheet read the output, and the frames the
// pane asked for meanwhile (each drawn, as the app would).
async function watched(v, cx, reads, seconds) {
  const at = [];
  let frames = 0;
  for (let second = 1; second <= seconds; second += 1) {
    const [asked, read] = [cx.notified, reads()];
    cx.elapse(1000);
    await cx.settle();
    if (reads() !== read) at.push(second);
    if (cx.notified !== asked) {
      frames += 1;
      v.render(cx);
    }
  }
  return { at, frames };
}

test('output that stands still is read less and less often, and draws nothing', async () => {
  const { v, cx, reads } = await watching(() => 'waiting for the server\n');
  assert.equal(reads(), 1); // (as the sheet opened)
  assert.ok(
    texts(v.render(cx)).some(text => text.includes('waiting for the server'))
  );
  // (The first two seconds take the entry's clock in, a view of its own: a frame each.)
  const first = await watched(v, cx, reads, 12);
  // A second on (it may have moved), then two, then four, then eight.
  assert.deepEqual(first.at, [1, 3, 7]);
  assert.ok(first.frames <= 2, `${first.frames} frames`);
  const minute = await watched(v, cx, reads, 60);
  assert.equal(minute.at.length, 3); // (it was 60, then 15: after 8 s, 16, 30)
  assert.equal(minute.frames, 0); // (it was 60)
  v.session.close();
});

test('output that moves is read every second again, and each new piece is one frame', async () => {
  let output = 'one\n';
  const { v, cx, reads } = await watching(() => output);
  await watched(v, cx, reads, 12);
  // It stands, read ever more seldom: the next read is three seconds on. Then it grows.
  output = 'one\ntwo\n';
  const grew = await watched(v, cx, reads, 4);
  assert.equal(grew.at.length, 2); // the read that found it, and one a second later
  assert.equal(grew.frames, 1);
  assert.ok(texts(v.render(cx)).some(text => text.includes('two')));
  // While it goes on growing: every second, a frame each. (The read a second after it
  // was found grown brought nothing new, so the next came two seconds on: the first
  // second of this is not read.)
  const at = [];
  let frames = 0;
  for (let n = 3; n <= 8; n += 1) {
    output += `line ${n}\n`;
    const got = await watched(v, cx, reads, 1);
    at.push(got.at.length);
    frames += got.frames;
  }
  assert.deepEqual([at, frames], [[0, 1, 1, 1, 1, 1], 5]);
  // It stands again: slower again, and no frame.
  const stood = await watched(v, cx, reads, 12);
  assert.deepEqual([stood.at, stood.frames], [[1, 3, 7], 0]);
  v.session.close();
});

test("the command's end is not waited for: its last lines are read at once, once", async () => {
  let output = 'working\n';
  const { v, cx, s, shell, reads } = await watching(() => output);
  await watched(v, cx, reads, 13); // (read ever more seldom by now: the last at 7, the next at 15)
  output = 'working\ndone\n';
  s.background = [];
  shell.status = 'completed';
  shell.endedAt = Date.now();
  const ended = await watched(v, cx, reads, 1);
  assert.deepEqual(ended.at, [1]);
  assert.ok(texts(v.render(cx)).some(text => text.includes('done')));
  const after = await watched(v, cx, reads, 30);
  assert.deepEqual([after.at, after.frames], [[], 0]);
  v.session.close();
});

test('an answer that says why there is no output is drawn once, and asked for again as seldom', async () => {
  const far = farSide({
    control: {
      get_task_output: () => ({
        refused: 'the task has no output yet',
        code: null,
      }),
    },
  });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  looked(v);
  const s = v.session.state;
  const shell = [...s.tasks.values()].find(task => task.kind === 'local_bash');
  shell.status = 'running';
  shell.endedAt = null;
  s.background = [
    {
      task_id: shell.id,
      task_type: 'local_bash',
      description: shell.description,
    },
  ];
  v.render(cx);
  v.openTasks(cx, shell.id);
  await cx.settle();
  v.render(cx);
  const reads = () =>
    far.asked.filter(a => a.request?.subtype === 'get_task_output').length;
  const got = await watched(v, cx, reads, 12);
  assert.deepEqual(got.at, [1, 3, 7]);
  assert.ok(got.frames <= 2, `${got.frames} frames`);
  assert.ok(
    texts(v.render(cx)).some(text =>
      text.includes('the task has no output yet')
    )
  );
  const minute = await watched(v, cx, reads, 60);
  assert.deepEqual([minute.at.length, minute.frames], [3, 0]);
  v.session.close();
});
