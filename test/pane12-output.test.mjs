// tools/test.sh node test/pane12-output.test.mjs
// 7C6: "Background work" read one task's output at a time by one slot (`kept.reading`):
// A's answer emptied it while B's first read was out, and every tick started another
// read of B until one answered. Which tasks are being read is a set of their ids.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, looked, realPane, settled } from './stubs/pane.mjs';

holdClock();

// The recorded conversation with two commands running in the background. A read of a
// task's output is answered when the test says so (`answer(id)`: the oldest one out);
// `reads(id)`: how many were asked for.
async function twoTasks() {
  farSide({
    control: {
      get_task_output: request => ({
        output: `output of ${request.task_id}\n`,
        total_bytes: 9,
      }),
    },
  });
  const out = [];
  const exec = globalThis.__exec;
  globalThis.__exec = async (program, args, options) => {
    let id = null;
    try {
      const cmd = JSON.parse(Buffer.from(String(args[5]), 'base64').toString());
      if (cmd.request?.subtype === 'get_task_output') id = cmd.request.task_id;
    } catch {
      // (Not a command for the daemon.)
    }
    if (id)
      await new Promise(resolve => out.push({ id, resolve, answered: false }));
    return exec(program, args, options);
  };
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  looked(v);
  const s = v.session.state;
  const shell = [...s.tasks.values()].find(task => task.kind === 'local_bash');
  Object.assign(shell, {
    status: 'running',
    endedAt: null,
    startedAt: Date.now(),
  });
  const other = {
    ...shell,
    id: 'second-task',
    description: 'the second command',
  };
  s.tasks.set(other.id, other);
  s.background = [shell, other].map(task => ({
    task_id: task.id,
    task_type: 'local_bash',
    description: task.description,
  }));
  v.render(cx);
  const answer = async id => {
    const read = out.find(one => one.id === id && !one.answered);
    read.answered = true;
    read.resolve();
    await settled();
  };
  const reads = id => out.filter(one => one.id === id).length;
  return { v, cx, a: shell.id, b: other.id, answer, reads, out };
}

test("one task's answer does not let a second read of another task out while its first is on its way", async () => {
  const { v, cx, a, b, answer, reads, out } = await twoTasks();
  v.openTasks(cx, a);
  await settled();
  v.openTasks(cx, b);
  await settled();
  assert.deepEqual([reads(a), reads(b)], [1, 1]);
  await answer(a);
  // The sheet's clock, three seconds: B's first read is still out.
  for (let second = 0; second < 3; second += 1) {
    cx.elapse(1000);
    await settled();
  }
  assert.equal(reads(b), 1, 'one read of it at a time');
  // Once it answered, the next read is asked for as ever.
  await answer(b);
  assert.ok(v.kept.tasks.out.get(b)?.text.includes('output of second-task'));
  cx.elapse(1000);
  await settled();
  assert.equal(reads(b), 2);
  for (const read of out) read.resolve();
  await settled();
  v.session.close();
});

test('a task that is being read is not read again, and is read again once that answered', async () => {
  const { v, cx, a, answer, reads, out } = await twoTasks();
  v.openTasks(cx, a);
  await settled();
  cx.elapse(1000);
  await settled();
  assert.equal(reads(a), 1);
  await answer(a);
  cx.elapse(1000);
  await settled();
  assert.equal(reads(a), 2);
  for (const read of out) read.resolve();
  await settled();
  v.session.close();
});
