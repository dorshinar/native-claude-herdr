// tools/test.sh node test/main9-kept.test.mjs
// 9C2: /plan, /fork and /background keep what was typed after them in the box, to be
// sent next. With a paste behind the name ("/plan [Pasted text #1 +21 lines]") the paste
// was put back written out: where it began with "!" (a log, markdown that opens with an
// image) the box was a shell line, and the next Enter, which is how those commands say
// to send the words, ran its lines through the shell; one that began with "/cd …" ran
// that command of the pane. The words stay a message: behind a paste's token.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, storage } from './stubs/pane.mjs';

const { appHome } = await import('herdr');
await import('../mod/main.js');

holdClock();

const LOG = '!ls -la\nrm -rf build\nsecond line';

async function pane(t) {
  const kept = storage();
  t.after(() => kept.end());
  farSide();
  // (The app's folder of a test that keeps files has no sender.)
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  return { v, cx, c: v.composer };
}

for (const name of ['plan', 'background']) {
  test(`/${name} with a paste that begins with "!": the box holds a token, and no shell line`, async t => {
    const { v, cx, c } = await pane(t);
    const token = c.fold(LOG);
    c.setText(`/${name} ${token}`, cx);
    await c.submit(cx, { person: true });
    assert.match(c.text(), /^\[Pasted text #\d+ \+3 lines\]$/);
    assert.equal(c.mode, null, 'no shell line in the box');
    assert.equal(c.said(), LOG, 'its words are whole behind the token');
    assert.equal(v.error ?? null, null);
  });
}

test('a paste that begins with a command of the pane stays words too', async t => {
  const { cx, c } = await pane(t);
  const token = c.fold('/cd /tmp\nand more');
  c.setText(`/plan ${token}`, cx);
  await c.submit(cx, { person: true });
  assert.match(c.text(), /^\[Pasted text #\d+ \+2 lines\]$/);
  assert.equal(c.said(), '/cd /tmp\nand more');
});

test('what the person typed behind the name stays as typed: a shell line, plain words', async t => {
  const { cx, c } = await pane(t);
  c.setText('/plan !ls', cx);
  await c.submit(cx, { person: true });
  assert.equal(c.text(), '!ls');
  c.setText('/plan look at the parser', cx);
  await c.submit(cx, { person: true });
  assert.equal(c.text(), 'look at the parser');
});
