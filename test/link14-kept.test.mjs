// tools/test.sh node test/link14-kept.test.mjs
// 8R4: a write of a kept text (the draft, the pastes, a message on its way) that the app
// dropped never answers. It held its key for fifteen seconds, in which every `save` of
// the key returned at once; and after them nothing saved the key until its text next
// changed. A draft typed on after a dropped write and then left alone: the file kept the
// text of before. A dropped write of a message on its way: never written. The app drops
// the calls of every copy of the mod when one of them closes, and the pane's clock sees
// that (main.js `watchLoop`): it now says so here (`kept.again(cx)`), and a second later
// every write that was on its way then and still is, is given up, and each key whose
// text is not the file's is saved.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { kept, leaving, opened } = await import('../mod/kept.js');
const { forgetAll } = await import('../mod/agent.js');

const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
// An app that keeps things, and a conversation whose files were read: `pane()` is a
// pane of it that started (as `opened` counts them).
async function conversation(slot = 's') {
  const app = appKeeps();
  const cx = context();
  cx.started = true;
  app.pane = async () => {
    opened(slot, cx, () => {});
    await turns();
  };
  await app.pane();
  // A text is set while the app drops what the mod asks of it: its write never answers.
  app.dropped = async (kind, text) => {
    app.disk.lost.add('writeTextFile');
    kept.of(slot)[kind].set(text);
    await turns();
    app.disk.lost.clear();
  };
  app.writes = () =>
    app.disk.calls.filter(([name]) => /^write|^unlink/.test(name)).length;
  // A pane's clock learns that a copy of the mod closed; `after`: and that long passes.
  app.again = async (after = 1000) => {
    kept.again(cx);
    if (after) cx.elapse(after);
    await turns();
  };
  app.cx = cx;
  return app;
}

test('a draft typed on after a write the app dropped is saved when the pane learns that a copy closed', async () => {
  const app = await conversation();
  try {
    await app.dropped('draft', 'typed');
    kept.of('s').draft.set('typed on');
    await turns();
    assert.equal(app.file('draft-s'), '', 'the dropped write holds the key');
    await app.again(0);
    assert.equal(app.file('draft-s'), '', 'not at once: a write asked a moment ago may still answer');
    app.cx.elapse(1000);
    await turns();
    assert.equal(app.file('draft-s'), 'typed on');
    // From here on as ever: the next change is written.
    kept.of('s').draft.set('typed on and on');
    await turns();
    assert.equal(app.file('draft-s'), 'typed on and on');
  } finally {
    app.end();
  }
});

test('…and with nothing typed since: the text the dropped write carried is written', async () => {
  const app = await conversation();
  try {
    await app.dropped('draft', 'typed');
    // (A minute's rest saved nothing: nobody asked for the key again.)
    clock.now += 60000;
    await turns();
    assert.equal(app.file('draft-s'), '');
    await app.again();
    assert.equal(app.file('draft-s'), 'typed');
  } finally {
    app.end();
  }
});

test('a message on its way whose write the app dropped is written: it is in no other place', async () => {
  const app = await conversation();
  try {
    const sending = JSON.stringify({ uuid: 'u1', text: 'the message' });
    await app.dropped('sending', sending);
    assert.equal(app.file('sending-s'), '');
    await app.again();
    assert.equal(app.file('sending-s'), sending);
    // …and taken out again once it arrived, as ever.
    kept.of('s').sending.remove();
    await turns();
    assert.equal(app.file('sending-s'), '');
  } finally {
    app.end();
  }
});

test('a removal the app dropped is done again too', async () => {
  const app = await conversation();
  try {
    kept.of('s').pastes.set('[1]');
    await turns();
    assert.equal(app.file('pastes-s'), '[1]');
    await app.dropped('pastes', '');
    assert.equal(app.file('pastes-s'), '[1]');
    await app.again();
    assert.equal(app.file('pastes-s'), '');
  } finally {
    app.end();
  }
});

test('what is on disk as it should be is not written again', async () => {
  const app = await conversation();
  try {
    kept.of('s').draft.set('as it is');
    await turns();
    const before = app.writes();
    await app.again();
    await app.again();
    assert.deepEqual([app.writes(), app.file('draft-s')], [before, 'as it is']);
  } finally {
    app.end();
  }
});

test('a write asked after the calls were dropped answers, and is left alone: no second write beside it', async () => {
  const app = await conversation();
  try {
    // (Also a text too long for `writeTextFile`, written in place: two at once mix.)
    for (const text of ['small', 'x'.repeat(1200000)]) {
      const before = app.writes();
      // The clock learns of the drop; the write was asked a moment before that, after
      // the drop, and one more is asked in the second that follows.
      kept.of('s').pastes.set(text);
      await app.again(0);
      const once = app.writes() - before;
      app.cx.elapse(500);
      kept.of('s').pastes.set(`${text}!`);
      app.cx.elapse(500);
      await turns();
      assert.deepEqual(
        [app.file('pastes-s') === `${text}!`, app.disk.mixed, app.writes() - before],
        [true, 0, once * 2],
        `${text.length} characters`
      );
    }
  } finally {
    app.end();
  }
});

test('a write that is only slow, given up for lost: when it answers after all the newest text is written over it', async () => {
  const app = await conversation();
  try {
    // The first write of the draft waits at the disk until the test lets it go.
    const write = app.disk.writeText.bind(app.disk);
    let go = null;
    app.disk.writeText = async (...call) => {
      if (!go) await new Promise(resolve => (go = resolve));
      return write(...call);
    };
    kept.of('s').draft.set('older');
    await turns();
    kept.of('s').draft.set('newer');
    await app.again();
    assert.equal(app.file('draft-s'), 'newer');
    // The slow one lands now, over it.
    go();
    await turns();
    assert.equal(app.file('draft-s'), 'newer');
  } finally {
    app.end();
  }
});

test("a closing pane's own last write, dropped, does not keep its files from going", async () => {
  // (`leaving`'s removal met the write that held the key and returned at once: nothing
  // removed the file, ever, and the draft was back when the conversation was opened
  // again.) Whether or not another pane's clock saw first that a copy closed: the last
  // pane of the mod has none.
  for (const clock of [false, true]) {
    const app = await conversation();
    try {
      kept.of('s').draft.set('a draft');
      await turns();
      // The pane closes: its draft as it stands is saved (main.js `close`), and the app
      // drops that call with the pane.
      const forget = leaving('s');
      await app.dropped('draft', 'a draft, a word more');
      if (clock) await app.again(0);
      forget();
      await turns();
      assert.deepEqual(app.names(), [], `the clock saw it first: ${clock}`);
      app.cx.elapse(1000);
      await turns();
      assert.deepEqual(app.names(), []);
      // The conversation opened again finds nothing kept.
      let found = 'unasked';
      opened('s', app.cx, () => (found = kept.of('s').draft.get()));
      await turns();
      assert.equal(found, null);
    } finally {
      app.end();
    }
  }
});

test("…nor where that write was only slow and lands after the removal: the file it wrote goes too", async () => {
  const app = await conversation();
  try {
    kept.of('s').draft.set('a draft');
    await turns();
    const write = app.disk.writeText.bind(app.disk);
    let go = null;
    app.disk.writeText = async (...call) => {
      if (!go) await new Promise(resolve => (go = resolve));
      return write(...call);
    };
    const forget = leaving('s');
    kept.of('s').draft.set('a draft, a word more');
    await turns();
    forget();
    await turns();
    assert.deepEqual(app.names(), []);
    go();
    await turns();
    assert.deepEqual(app.names(), []);
  } finally {
    app.end();
  }
});

test("the pane's clock says it: a copy of the mod closed, and what a dropped write left unsaved is saved", async () => {
  farSide();
  const app = appKeeps();
  globalThis.__spaces = [{ id: 'sp', active: true, folder: '/w', tabs: [{ id: 'A', active: true }] }];
  const two = [
    { pane: 'pA', mod: 'my-claude', tab: 'A' },
    { pane: 'pB', mod: 'my-claude', tab: 'B' },
  ];
  globalThis.__panes = two;
  globalThis.__shared = {};
  let v = null;
  try {
    const cx = context();
    cx.started = true;
    v = new MyClaude();
    const copy = app.copy();
    copy.run(() => {
      v.init({}, cx);
      v.render(cx);
      cx.elapse(120);
    });
    await app.settled();
    await turns();
    const slot = v.slot;
    // The person types; the write of the draft is on its way when another pane closes.
    v.composer.input.text = 'typed as the other pane closed';
    app.disk.lost.add('writeTextFile');
    copy.run(() => {
      v.composer.changed(cx);
      cx.elapse(1000);
    });
    await turns();
    app.disk.lost.clear();
    assert.equal(app.file(`draft-${slot}`), '');
    // (Ten seconds of nothing: it stays so. After fifteen the clock gives the write up
    // by itself: test/rows15-kept.test.mjs.)
    copy.run(() => cx.elapse(10000));
    await turns();
    assert.equal(app.file(`draft-${slot}`), '');
    globalThis.__panes = two.slice(0, 1);
    copy.run(() => cx.elapse(2000));
    await turns();
    assert.equal(app.file(`draft-${slot}`), 'typed as the other pane closed');
  } finally {
    v?.session?.close();
    forgetAll();
    app.end();
    for (const name of ['__panes', '__spaces', '__shared', '__props']) globalThis[name] = undefined;
  }
});
