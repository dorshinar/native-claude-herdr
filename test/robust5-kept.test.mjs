// 5R3: what the old storage's file holds for a conversation is another copy's whole view,
// as old as that copy. A pane whose own view has nothing for a key had no file for it
// either, and at the app's next start read that stale text as its own: a draft sent long
// ago back in the box, a message that was sent offered again as "Back in the box".
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock, unsent } from './stubs/pane.mjs';

holdClock();
const { world } = await import('./robust5-world.mjs');

const A = JSON.stringify({ slot: 'slot-of-a', cwd: '/a', machine: null });
const B = JSON.stringify({ slot: 'slot-of-b', cwd: '/b', machine: null });
const SENT = JSON.stringify([{ text: 'deploy it', uuid: 'u1', files: [] }]);

// As the build before kept.js left the file: tab A's pane had a draft and a message on
// its way when a newer copy was made; A's message arrived and its draft was sent (gone
// from A's own view), and then the newer copy wrote the whole file from its view.
function stale(app) {
  const older = app.copy();
  older.storage.setItem('tab:A', A);
  older.storage.setItem('draft:slot-of-a', 'sent long ago');
  older.storage.setItem('sending:slot-of-a', SENT);
  const newer = app.copy();
  older.storage.removeItem('draft:slot-of-a');
  older.storage.removeItem('sending:slot-of-a');
  newer.storage.setItem('tab:B', B);
  assert.equal(app.store()['draft:slot-of-a'], 'sent long ago');
  assert.equal(app.store()['sending:slot-of-a'], SENT);
  app.storeWrites = 0;
  return older;
}

test('5R3: a pane whose box was empty when the build was loaded over it and when the app ended has an empty box after the restart, and nothing is "Back in the box", whatever the old storage still holds for it', async () => {
  const app = world();
  try {
    const older = stale(app);
    // The build is loaded over the running panes: each copy keeps the view it had.
    const a = await app.pane(older, 'A');
    assert.equal(a.v.slot, 'slot-of-a');
    assert.equal(a.v.composer.text(), '', 'its own view: nothing typed');
    assert.equal(
      app.file('draft-slot-of-a'),
      '',
      'a file says the key was taken over'
    );
    assert.equal(app.file('sending-slot-of-a'), '');

    app.again();
    const back = await app.pane(app.copy(), 'A');
    assert.equal(back.v.slot, 'slot-of-a');
    assert.equal(back.v.composer.text(), '');
    assert.equal(
      back.v.failed?.text ?? null,
      null,
      'no line about a message that was sent'
    );
    assert.equal(unsent(back.v.session) ?? null, null);
    assert.equal(app.storeWrites, 0, "nothing wrote the app's own storage");
  } finally {
    app.over();
  }
});

test('5R3: a draft typed and sent after the build was loaded leaves an empty file, not none: the text of before is not back at the restart', async () => {
  const app = world();
  try {
    const a = await app.pane(stale(app), 'A');
    await a.types('typed and');
    assert.equal(app.file('draft-slot-of-a'), 'typed and');
    await a.types(''); // …sent
    assert.equal(app.file('draft-slot-of-a'), '');

    app.again();
    const back = await app.pane(app.copy(), 'A');
    assert.equal(back.v.composer.text(), '');
    assert.equal(back.v.failed?.text ?? null, null);
  } finally {
    app.over();
  }
});

test("5R3: what the pane's own view holds when the build is loaded is still its own: the draft is in the box then and after the restart, a message on its way comes back once", async () => {
  const app = world();
  try {
    const older = stale(app);
    // Typed, and a message sent, in tab A's pane on the build before: its own writes.
    older.storage.setItem('draft:slot-of-a', 'a real draft');
    older.storage.setItem('sending:slot-of-a', SENT);
    const newer = app.copy();
    newer.storage.setItem('tab:B', B); // …and the file is another copy's view again

    const a = await app.pane(older, 'A');
    assert.equal(a.v.composer.text(), 'deploy it\na real draft');
    assert.match(a.v.failed?.text ?? '', /^Back in the box/);
    assert.equal(app.file('draft-slot-of-a'), 'deploy it\na real draft');
    // (Kept on for its name alone: its words are the draft's. 10H1.)
    assert.deepEqual(
      JSON.parse(app.file('sending-slot-of-a')).map(m => [m.uuid, m.drafted]),
      [['u1', true]]
    );

    app.again();
    const back = await app.pane(app.copy(), 'A');
    assert.equal(back.v.composer.text(), 'deploy it\na real draft');
    assert.match(
      back.v.failed?.text ?? '',
      /^Still in the box: this was sent/,
      'said by the pane after too: nobody knows yet whether it arrived (10H1)'
    );
    assert.equal(unsent(back.v.session)?.uuid, 'u1');
    // A tab that was never shown on the new build still reads the old storage: all there is.
    const b = await app.pane(app.copy(), 'B');
    assert.equal(b.v.slot, 'slot-of-b');
  } finally {
    app.over();
  }
});
