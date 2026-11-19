// tools/test.sh node test/kept8-shape.test.mjs
// 5H6: the shape of mod/kept.js. What is kept for a conversation is asked by the
// conversation's name (`kept.of(slot)`: its draft, what was pasted, a message on its
// way), not by a key the caller spells and the module takes apart again; and what the
// old storage held of the tabs is handed on through one place, which keeps the list at
// 300 (the hand-over of a copy that was just made did not).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const { world } = await import('./robust5-world.mjs');
const { keep, keepTabRecord, kept, opened, takeOver } =
  await import('../mod/kept.js');

test("5H6: what is kept for a conversation is read and written by its name: a draft, what was pasted, a message on its way, each in its file; another conversation's are its own", async () => {
  const app = appKeeps();
  try {
    const mine = kept.of('s');
    assert.deepEqual(Object.keys(mine), ['draft', 'pastes', 'sending']);
    assert.equal(mine.draft.get(), null);
    mine.draft.set('a draft');
    mine.pastes.set('[[1,"pasted"]]');
    mine.sending.set('[{"text":"on its way"}]');
    assert.equal(mine.draft.get(), 'a draft', 'read at once');
    assert.equal(
      kept.of('s').pastes.get(),
      '[[1,"pasted"]]',
      'by whoever asks'
    );
    assert.equal(kept.of('other').draft.get(), null);
    await app.settled();
    assert.deepEqual(['draft-s', 'pastes-s', 'sending-s'].map(app.file), [
      'a draft',
      '[[1,"pasted"]]',
      '[{"text":"on its way"}]',
    ]);
    mine.sending.remove();
    mine.draft.set('');
    assert.equal(mine.sending.get(), null);
    assert.equal(mine.draft.get(), '');
    await app.settled();
    assert.deepEqual(app.names(), ['pastes-s'], 'nothing kept leaves no file');

    // Read back at the app's next start, once its files were opened.
    app.restart();
    assert.equal(kept.of('s').pastes.get(), null, 'not before');
    const cx = context();
    cx.started = true;
    opened('s', cx, () => {});
    await app.settled();
    assert.equal(kept.of('s').pastes.get(), '[[1,"pasted"]]');
    // A choice is none of a conversation's, and is kept elsewhere.
    keep.setItem('quote:auto', 'off');
    assert.equal(keep.getItem('quote:auto'), 'off');
    assert.deepEqual(globalThis.__shared['my-claude.kept'], {
      'quote:auto': 'off',
    });
  } finally {
    app.end();
    delete globalThis.__shared?.['my-claude.kept'];
  }
});

test('5H6: a copy that was just made hands on what its old storage has of the tabs that exist through the same place as every telling: the list stays at 300', () => {
  const app = world();
  try {
    for (let n = 0; n < 299; n += 1)
      keepTabRecord(`other-${n}`, { slot: `p${n}`, cwd: '/w', machine: null });
    const copy = app.copy();
    for (const tab of ['A', 'B', 'C'])
      copy.storage.setItem(
        `tab:${tab}`,
        JSON.stringify({ slot: `slot-of-${tab}`, cwd: '/w' })
      );
    app.storeWrites = 0;
    clock.now += 1000;
    copy.run(() => takeOver());
    const tabs = globalThis.__shared['my-claude.tabs'];
    assert.equal(Object.keys(tabs).length, 300);
    // The three it handed on are the newest: all there, as every telling writes them.
    for (const tab of ['A', 'B', 'C'])
      assert.deepEqual(
        { ...tabs[tab], at: 0 },
        { slot: `slot-of-${tab}`, cwd: '/w', machine: null, at: 0 }
      );
    assert.equal(app.storeWrites, 0);
  } finally {
    app.over();
  }
});
