// tools/test.sh node test/agents8-file.test.mjs
// 6C6: a file opened from the conversation is read on Claude's machine by one call of the
// app's (`readTextFile`), which was waited for with no deadline. A call the app dropped
// never answers (it cancels a mod's calls when one of its panes closes; a link that
// hangs): the sheet said "Reading the file…" for good. The read has the session's
// deadline now, as the composer's waits have, and the sheet says that no answer came.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, settled, until } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

// A pane, and what the app answers when a file is read: `read(path, options)`.
async function pane(t, read) {
  farSide();
  const asked = [];
  globalThis.__readTextFile = (path, options) => {
    asked.push([path, options?.on ?? null]);
    return read(path, options);
  };
  t.after(() => {
    globalThis.__readTextFile = undefined;
  });
  const { v, cx } = await realPane();
  return {
    v,
    cx,
    asked,
    // The pane's clock, a second at a time: it is what ends a call that has no answer.
    async seconds(n) {
      for (let i = 0; i < n; i += 1) {
        cx.elapse(1000);
        await settled();
      }
    },
    says: () => texts(v.render(cx)).join('\n'),
  };
}

test('6C6: a file whose read the app dropped: the sheet stops waiting and says that no answer came', async t => {
  const p = await pane(t, () => new Promise(() => {}));
  const { v, cx } = p;
  v.openFile(cx, 'src/a.js', 12);
  await until('the read', () => p.asked.length === 1);
  assert.deepEqual(p.asked, [['/w/src/a.js', null]]);
  assert.equal(v.sheet.loading, true);
  assert.match(p.says(), /Reading the file…/);
  await p.seconds(10);
  assert.equal(v.sheet.loading, true, 'a slow link is given its time');
  await p.seconds(15);
  assert.equal(v.sheet.loading, false, 'the sheet waits no longer');
  assert.match(v.sheet.error, /^Cannot show this file: no answer/);
  assert.doesNotMatch(p.says(), /Reading the file…/);
  assert.match(p.says(), /Cannot show this file: no answer/);
  // And the same file opens when it is asked for again and the read answers.
  globalThis.__readTextFile = async () => 'const a = 1;\n';
  v.sheet = null;
  v.openFile(cx, 'src/a.js', null);
  await until('the file', () => Boolean(v.sheet?.state));
  assert.equal(v.sheet.loading, false);
  assert.equal(v.sheet.error ?? null, null);
});

test('6C6: a read that answers in time is shown as before, and one that fails says why', async t => {
  const p = await pane(t, async path => {
    if (path.endsWith('gone.js')) return null;
    if (path.endsWith('locked.js')) throw new Error('Permission denied');
    return 'const a = 1;\n';
  });
  const { v, cx } = p;
  v.openFile(cx, 'src/a.js', null);
  await until('the file', () => Boolean(v.sheet?.state));
  assert.equal(v.sheet.loading, false);
  // Nothing is left for the deadline to end, a minute on.
  await p.seconds(60);
  assert.equal(v.sheet.error ?? null, null);
  v.sheet = null;
  v.openFile(cx, 'src/gone.js', null);
  await until('the answer', () => v.sheet.loading === false);
  assert.equal(v.sheet.error, 'This file is not there.');
  v.sheet = null;
  v.openFile(cx, 'src/locked.js', null);
  await until('the answer', () => v.sheet.loading === false);
  assert.equal(v.sheet.error, 'Cannot show this file: Permission denied');
});
