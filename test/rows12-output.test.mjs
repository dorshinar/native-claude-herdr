// tools/test.sh node test/rows12-output.test.mjs
// 6T5: "Background work" reads a running command's output again and again, and each
// answer takes the place of the one before. An answer that failed (Claude Code busy, the
// link slow for a moment) is no output: what was read before stays on screen, and no
// error takes its place. For a command that ended it would have stayed for good: an
// ended task is not read again. Only where nothing was read yet is the reason shown.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { REFUSED, farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

const WHY = 'the task could not be read just now';

// The recorded conversation with its command running again in the background, the sheet
// open on that command's output. `answer()`: what Claude Code says when asked for it.
async function watching(answer) {
  const far = farSide({ control: { get_task_output: () => answer() } });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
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

// `seconds` pass, the pane drawn whenever it asks to be.
async function pass(v, cx, seconds) {
  for (let second = 0; second < seconds; second += 1) {
    const asked = cx.notified;
    cx.elapse(1000);
    await cx.settle();
    if (cx.notified !== asked) v.render(cx);
  }
}
const shows = (v, cx, words) =>
  texts(v.render(cx)).some(text => text.includes(words));

test('6T5 a read that failed takes nothing away: the output read before stays, and no error over it', async () => {
  let fails = false;
  const { v, cx, s, shell, reads } = await watching(() =>
    fails
      ? REFUSED(WHY, null)
      : { output: 'waiting for the server\n', total_bytes: 23 }
  );
  assert.equal(reads(), 1);
  assert.ok(shows(v, cx, 'waiting for the server'));
  // The next answers fail.
  fails = true;
  await pass(v, cx, 4);
  assert.ok(reads() >= 3, `${reads()} reads`);
  assert.ok(shows(v, cx, 'waiting for the server'), 'what was read stays');
  assert.equal(shows(v, cx, WHY), false, 'and no error takes its place');
  // The command ends while the answers fail: its last read brings nothing, and nothing
  // is read after it. What was read stays for as long as the sheet is open.
  s.background = [];
  shell.status = 'completed';
  shell.endedAt = Date.now();
  await pass(v, cx, 3);
  const after = reads();
  await pass(v, cx, 30);
  assert.equal(reads(), after, 'an ended task is not read again');
  assert.ok(shows(v, cx, 'waiting for the server'));
  assert.equal(shows(v, cx, WHY), false);
  v.session.close();
});

test('6T5 where nothing was read yet, the failed read says why, and the output takes its place once it comes', async () => {
  let fails = true;
  const { v, cx, reads } = await watching(() =>
    fails
      ? REFUSED(WHY, null)
      : { output: 'listening on 8080\n', total_bytes: 18 }
  );
  assert.equal(reads(), 1);
  assert.ok(shows(v, cx, WHY));
  fails = false;
  await pass(v, cx, 12);
  assert.ok(shows(v, cx, 'listening on 8080'));
  assert.equal(shows(v, cx, WHY), false);
  v.session.close();
});
