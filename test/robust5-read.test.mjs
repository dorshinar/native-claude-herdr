// tools/test.sh node test/robust5-read.test.mjs
// 5R2: a pane starts only when the files of its conversation were read (mod/kept.js
// `opened`), the reads had no deadline, and the app drops a pane's first calls now and
// then (LOG.md, "Lost calls": nothing resolves, nothing rejects): the pane then stayed
// on its spinner until the next reload.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

holdClock();
const { turns, world } = await import('./robust5-world.mjs');
const {
  kept: keeps,
  keepTabRecord,
  opened,
} = await import('../mod/kept.js');

const reads = app =>
  app.disk.calls.filter(([name]) => name === 'readTextFile').length;
// An app with what an earlier run kept for the conversation `s`, and a pane's context.
async function kept() {
  const app = appKeeps();
  keeps.of('s').draft.set('a kept draft');
  keeps.of('s').pastes.set('[[1,"pasted"]]');
  await app.settled();
  app.restart();
  app.disk.calls.length = 0;
  const cx = context();
  cx.started = true;
  return { app, cx };
}
// The app answers a read only when the test lets it: `late()` answers those asked so far.
function holds(app) {
  const held = [];
  const read = app.disk.readText.bind(app.disk);
  app.disk.readText = path =>
    new Promise(resolve => held.push(() => resolve(read(path))));
  return async () => {
    for (const answer of held.splice(0)) answer();
    await turns();
  };
}

test('5R2: the app dropped the first read of a conversation: it is asked again two seconds later, and the pane starts, once, with what is kept', async () => {
  const { app, cx } = await kept();
  try {
    app.disk.lost.add('readTextFile');
    let started = 0;
    opened('s', cx, () => (started += 1));
    await turns();
    app.disk.lost.clear(); // the app answers calls again
    cx.elapse(1900);
    await turns();
    assert.deepEqual(
      [started, reads(app)],
      [0, 3],
      'not asked again before two seconds'
    );
    cx.elapse(100);
    await turns();
    assert.deepEqual([started, reads(app)], [1, 6]);
    assert.equal(keeps.of('s').draft.get(), 'a kept draft');
    // Nothing more is asked, and nothing starts twice.
    cx.elapse(60000);
    await turns();
    assert.deepEqual([started, reads(app), cx.every()], [1, 6, []]);
  } finally {
    app.end();
  }
});

test('5R2: the second read is dropped too: asked once more, two seconds after it', async () => {
  const { app, cx } = await kept();
  try {
    app.disk.lost.add('readTextFile');
    let started = 0;
    opened('s', cx, () => (started += 1));
    cx.elapse(2000);
    await turns();
    app.disk.lost.clear();
    cx.elapse(1900);
    await turns();
    assert.deepEqual([started, reads(app)], [0, 6]);
    cx.elapse(100);
    await turns();
    assert.deepEqual([started, reads(app)], [1, 9]);
    assert.equal(keeps.of('s').pastes.get(), '[[1,"pasted"]]');
    assert.deepEqual(cx.every(), []);
  } finally {
    app.end();
  }
});

test('5R2: no read is answered: two seconds after the last try the pane starts with nothing kept rather than not at all; what the person types then stays, in the box and in its file, when the answers come late', async () => {
  const { app, cx } = await kept();
  try {
    const late = holds(app);
    let started = 0;
    opened('s', cx, () => (started += 1));
    cx.elapse(5900);
    await turns();
    assert.deepEqual(
      [started, reads(app)],
      [0, 0],
      'three tries, none answered'
    );
    cx.elapse(100);
    await turns();
    assert.equal(started, 1, 'started all the same');
    assert.equal(keeps.of('s').draft.get(), null, 'with nothing kept');
    assert.deepEqual(cx.every(), [], 'and nothing is asked any more');
    // The person types; then the app answers every read it was asked for.
    keeps.of('s').draft.set('typed since');
    await late();
    await late(); // (the write's own read of the file)
    await app.settled();
    assert.equal(started, 1, 'a late answer starts nothing again');
    assert.equal(keeps.of('s').draft.get(), 'typed since');
    assert.equal(app.file('draft-s'), 'typed since');
    // What was not touched is as it was kept: there at the next start.
    assert.equal(app.file('pastes-s'), '[[1,"pasted"]]');
  } finally {
    app.end();
  }
});

test('5R2: the first read answers after it was asked again: the pane starts once, whichever answers', async () => {
  const { app, cx } = await kept();
  try {
    const late = holds(app);
    let started = 0;
    opened('s', cx, () => (started += 1));
    cx.elapse(2000); // asked again
    await late(); // both answer
    assert.equal(started, 1);
    assert.equal(keeps.of('s').draft.get(), 'a kept draft');
    cx.elapse(60000);
    await turns();
    assert.deepEqual([started, cx.every()], [1, []]);
  } finally {
    app.end();
  }
});

for (const props of [null, { slot: 'own', cwd: '/w' }])
  test(`5R2: a pane whose first reads the app dropped starts two seconds later, its draft in the box (${props ? 'with props' : 'without props'})`, async () => {
    const app = world();
    try {
      const slot = props?.slot ?? 'p00000000kept';
      keepTabRecord('A', { slot: 'p00000000kept', cwd: '/w', machine: null });
      keeps.of(slot).draft.set('a kept draft');
      await app.settled();
      app.restart();
      app.disk.lost.add('readTextFile');
      const a = await app.pane(app.copy(props), 'A', { settle: false });
      await turns();
      assert.equal(a.v.ready, false, 'its files are not read');
      app.disk.lost.clear(); // the app answers calls again
      await a.frame(1000);
      assert.equal(a.v.ready, false);
      await a.frame(1000);
      await turns();
      assert.equal(a.v.ready, true);
      assert.equal(a.v.slot, slot);
      assert.equal(a.v.composer.text(), 'a kept draft');
    } finally {
      app.over();
    }
  });
