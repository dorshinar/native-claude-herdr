// tools/test.sh node test/rows15-kept.test.mjs
// 8R6: a write of a kept text that the app dropped never answers. Where the pane learns
// that a copy of the mod closed it says so (`kept.again`, 8R4); but the app also drops a
// pane's first calls, with no copy closing, and then the write held its key for fifteen
// seconds and nothing saved the key until its text next changed: a message on its way
// was never written, a draft left alone stayed on disk as it was before. The pane's
// clock now looks (`kept.look`): a write that has been out that long is given up, and
// its key is written again, with no key pressed.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { appKeeps } from './stubs/keeps.mjs';
import { farSide } from './stubs/far.mjs';
import { context, holdClock, realPane, storage } from './stubs/pane.mjs';

const clock = holdClock();
await import('../mod/main.js');
const { kept, opened } = await import('../mod/kept.js');

const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
// An app that keeps things, and a conversation whose files were read.
async function conversation(slot = 's') {
  const app = appKeeps();
  const cx = context();
  cx.started = true;
  opened(slot, cx, () => {});
  await turns();
  // A text is set while the app drops what the mod asks of it: its write never answers.
  app.dropped = async (kind, text) => {
    app.disk.lost.add('writeTextFile');
    kept.of(slot)[kind].set(text);
    await turns();
    app.disk.lost.clear();
  };
  app.writes = () =>
    app.disk.calls.filter(([name]) => /^write|^unlink/.test(name)).length;
  // The pane's clock comes by, `after` ms later.
  app.tick = async (after = 1000) => {
    clock.now += after;
    kept.look();
    await turns();
  };
  return app;
}

test('a write the app dropped, with no copy of the mod closing: written again by the clock once it has been out fifteen seconds', async () => {
  const app = await conversation();
  try {
    const sending = JSON.stringify({ uuid: 'u1', text: 'the message' });
    await app.dropped('sending', sending);
    assert.equal(app.file('sending-s'), '');
    // While it may still answer nothing is written beside it.
    const before = app.writes();
    for (let second = 0; second < 14; second += 1) await app.tick();
    assert.deepEqual([app.writes(), app.file('sending-s')], [before, '']);
    await app.tick();
    assert.equal(app.file('sending-s'), sending, 'no key was pressed');
    // …and nothing more is written from here on.
    const then = app.writes();
    for (let second = 0; second < 40; second += 1) await app.tick();
    assert.equal(app.writes(), then);
  } finally {
    app.end();
  }
});

test('a draft typed on after the dropped write: the text as it stands then is what is written', async () => {
  const app = await conversation();
  try {
    await app.dropped('draft', 'typed');
    kept.of('s').draft.set('typed on');
    await turns();
    assert.equal(app.file('draft-s'), '', 'the dropped write holds the key');
    await app.tick(15000);
    assert.equal(app.file('draft-s'), 'typed on');
  } finally {
    app.end();
  }
});

test('a write that was forgotten for its age before the clock looked (another conversation was opened) is written all the same', async () => {
  const app = await conversation();
  try {
    await app.dropped('draft', 'typed');
    clock.now += 20000;
    // (Opening a conversation lets go of every call that has been out that long.)
    const cx = context();
    cx.started = true;
    opened('other', cx, () => {});
    await turns();
    assert.equal(app.file('draft-s'), '');
    await app.tick(0);
    assert.equal(app.file('draft-s'), 'typed');
  } finally {
    app.end();
  }
});

test('a removal the app dropped is done again too; a write the app goes on dropping is asked once every fifteen seconds', async () => {
  const app = await conversation();
  try {
    kept.of('s').pastes.set('[1]');
    await turns();
    assert.equal(app.file('pastes-s'), '[1]');
    await app.dropped('pastes', '');
    assert.equal(app.file('pastes-s'), '[1]');
    // The app drops the next one as well.
    app.disk.lost.add('writeTextFile');
    const before = app.disk.calls.length;
    for (let second = 0; second < 29; second += 1) await app.tick();
    assert.equal(
      app.disk.calls.length - before,
      1,
      'one more asking in twenty-nine seconds'
    );
    app.disk.lost.clear();
    await app.tick();
    assert.equal(app.file('pastes-s'), '');
  } finally {
    app.end();
  }
});

test('what is on disk as it should be is not written again, and a write that answers in time is left alone', async () => {
  const app = await conversation();
  try {
    kept.of('s').draft.set('as it is');
    await turns();
    const before = app.writes();
    for (let second = 0; second < 40; second += 1) await app.tick();
    assert.deepEqual([app.writes(), app.file('draft-s')], [before, 'as it is']);
  } finally {
    app.end();
  }
});

test("in a pane: its clock is what looks, and a draft whose write was dropped is on disk a quarter of a minute later", async t => {
  const keeps = storage();
  t.after(() => keeps.end());
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  keeps.app.disk.lost.add('writeTextFile');
  v.composer.setText('a draft', cx);
  cx.elapse(1000); // (the clock keeps the draft: that write is dropped)
  await turns();
  keeps.app.disk.lost.clear();
  assert.equal(keeps.app.file(`draft-${v.slot}`) ?? '', '');
  for (let second = 0; second < 16; second += 1) {
    cx.elapse(1000);
    await turns();
  }
  assert.equal(keeps.app.file(`draft-${v.slot}`), 'a draft');
});
