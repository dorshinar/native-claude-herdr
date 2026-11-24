// tools/test.sh node test/w23-lows-kept.test.mjs
// 23T6 M081 (kept.js `open`: `text ?? (was.get(key) || null)` with `||` for `??` lived):
// a conversation that was opened keeps a file for its draft, an empty one where the box
// is empty: the file is what says the app's old storage is asked no more. What a read
// answers (`found`) goes to a pane that started without it (`opened`'s `late`: the app
// dropped its first reads, composer.js `late`): with `||` an empty file read as "no
// file" there, and a draft the old storage still held came back.
// (The pane that starts WITH its read takes the file's text as it is: pinned too.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

holdClock();
const { turns, world } = await import('./robust5-world.mjs');
const { opened } = await import('../mod/kept.js');

const OLD = 'words from the old storage';

// The app answers a read only when the test lets it (test/kept8-late.test.mjs).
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

// A conversation whose draft's file holds `file` (null: there is none) while the app's
// old storage holds a draft under its name; the pane's reads are answered only after it
// started with nothing kept. What the late read says was kept.
async function lateRead(slot, file) {
  const app = appKeeps();
  try {
    const cx = context();
    cx.started = true;
    const folder = `${app.root}/data/my-claude/kept`;
    app.disk.makeFolders(folder);
    if (file !== null) app.disk.files.set(`${folder}/draft-${slot}`, file);
    const copy = app.copy();
    copy.storage.setItem(`draft:${slot}`, OLD);
    const answer = holds(app);
    let started = 0;
    let found = null;
    copy.run(() =>
      opened(
        slot,
        cx,
        () => (started += 1),
        (_cx, late) => (found = late)
      )
    );
    await turns();
    copy.run(() => cx.elapse(6000));
    await turns();
    assert.equal(started, 1, 'the pane started with nothing kept');
    assert.equal(found, null);
    await answer();
    assert.ok(found, 'the read answered after all');
    return found.draft;
  } finally {
    app.end();
  }
}

test('23T6 M081: a read that answers late: an empty file of a draft is the draft, not what the old storage holds', async () => {
  assert.equal(await lateRead('p00000000w23a', ''), '');
});

test('23T6 M081: …a file with words is the draft; with no file the old storage is asked', async () => {
  assert.equal(
    await lateRead('p00000000w23b', 'words of the file'),
    'words of the file'
  );
  assert.equal(await lateRead('p00000000w23c', null), OLD);
});

test('23T6 M081: a pane that starts with its read: an empty file leaves the box empty over an old draft', async t => {
  const app = world();
  t.after(() => app.over());
  const first = await app.pane(app.copy(), 'A');
  const slot = first.v.slot;
  const name = app.names().find(n => n.startsWith('draft') && n.includes(slot));
  assert.equal(app.file(name), '', 'an empty file: nothing was typed');
  app.again();
  const copy = app.copy();
  copy.storage.setItem(`draft:${slot}`, OLD);
  const second = await app.pane(copy, 'A');
  await turns();
  assert.equal(second.v.slot, slot, 'the same conversation');
  assert.equal(second.v.composer.text(), '');
});
