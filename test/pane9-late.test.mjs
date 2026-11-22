// tools/test.sh node test/pane9-late.test.mjs
// A draft that is read too late. A pane that got no answer for its kept files in 6 s
// starts with an empty box; when the answer comes after all and the person has typed
// meanwhile, the box is theirs. The draft that was kept gave way to it, and a second
// later the pane's clock wrote the new words over it: gone. It waits aside now, as a
// message that was on its way does (kept8's 5X2): in the conversation's file, with a
// line that says so, and back in the box when the box is empty.
// And a tab's record says when a pane last began by it: the pane says so itself as it
// begins, not only its Agent once it has started.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock, unsent } from './stubs/pane.mjs';

const clock = holdClock();
const { turns, world } = await import('./robust5-world.mjs');
const { kept, keepTabRecord, tabRecord } = await import('../mod/kept.js');

const DAY = 24 * 3600 * 1000;
const SLOT = 'p00000000kept';
const SENT = JSON.stringify([{ text: 'deploy it', uuid: 'u1', files: [] }]);
const BACK = /^Back in the box: the pane closed while this was being sent/;
const WAITS =
  'The draft that was kept for this conversation comes back when the box is empty.';

// The app answers a read only when the test lets it: `late()` answers those asked so far.
function holds(app) {
  const held = [];
  const read = app.disk.readText.bind(app.disk);
  app.disk.readText = path =>
    new Promise(resolve => held.push(() => resolve(read(path))));
  const late = async () => {
    for (const answer of held.splice(0)) answer();
    await turns();
  };
  late.over = () => {
    app.disk.readText = read;
  };
  return late;
}
const asideIn = app =>
  JSON.parse(app.file(`sending-${SLOT}`) || '[]').map(m => m.text);

// An app where the conversation of tab A has this kept, and a pane for it that started
// with nothing: no read was answered in 6 s. Then the person typed "typed since", and
// the files answered.
async function typedBeforeTheAnswer({
  draft = null,
  pastes = null,
  sending = null,
} = {}) {
  const app = world();
  keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
  if (draft) kept.of(SLOT).draft.set(draft);
  if (pastes) kept.of(SLOT).pastes.set(pastes);
  if (sending) kept.of(SLOT).sending.set(sending);
  await app.settled();
  app.restart();
  const late = holds(app);
  const a = await app.pane(app.copy(), 'A', { settle: false });
  for (let frame = 0; frame < 50; frame += 1) await a.frame();
  assert.equal(a.v.ready, true, 'started all the same');
  assert.equal(a.v.composer.text(), '', 'with nothing kept');
  a.typed = text => {
    a.v.composer.input.text = text;
    a.copy.run(() => {
      a.v.composer.changed(a.cx);
      a.cx.elapse(1000);
    });
  };
  a.typed('typed since');
  await late();
  await late(); // (the writes' own reads)
  await app.settled();
  return { app, a, late };
}

test('the person has typed before the kept draft was read: the box is left as it is, a line says the draft waits, and it is still in a file', async () => {
  const { app, a } = await typedBeforeTheAnswer({ draft: 'the plan so far' });
  try {
    assert.equal(a.v.composer.text(), 'typed since');
    assert.equal(a.v.failed?.text, WAITS);
    assert.equal(a.v.failed?.stays?.(), true, 'the line stays while it waits');
    assert.deepEqual(asideIn(app), ['the plan so far'], 'not lost');
    // (The clock has written what was typed as the draft: the old one is in no other place.)
    assert.equal(app.file(`draft-${SLOT}`), 'typed since');
  } finally {
    app.over();
  }
});

test('…and comes back when the box is empty, with no word of a message that was being sent', async () => {
  const { app, a } = await typedBeforeTheAnswer({ draft: 'the plan so far' });
  try {
    a.typed('');
    await turns();
    await app.settled();
    assert.equal(a.v.composer.text(), 'the plan so far');
    assert.equal(a.v.failed?.text ?? null, null, 'the line went with the wait');
    assert.equal(unsent(a.v.session) ?? null, null, 'nothing was on its way');
    assert.equal(app.file(`draft-${SLOT}`), 'the plan so far');
    assert.deepEqual(asideIn(app), []);
  } finally {
    app.over();
  }
});

test('with a message that was on its way too, the line speaks of the message, and both come back: the message above the draft', async () => {
  const { app, a } = await typedBeforeTheAnswer({
    draft: 'the plan so far',
    sending: SENT,
  });
  try {
    assert.equal(a.v.composer.text(), 'typed since');
    assert.match(a.v.failed?.text ?? '', /on its way when the pane closed/);
    assert.deepEqual(asideIn(app), ['deploy it', 'the plan so far']);
    a.typed('');
    await turns();
    await app.settled();
    assert.equal(a.v.composer.text(), 'deploy it\nthe plan so far');
    assert.match(a.v.failed?.text ?? '', BACK);
    assert.equal(unsent(a.v.session)?.uuid, 'u1');
    // (Nothing waits aside; the message is kept on for its name: 10H1, `drafted`.)
    assert.deepEqual(asideIn(app), ['deploy it']);
    assert.equal(JSON.parse(app.file(`sending-${SLOT}`))[0].drafted, true);
  } finally {
    app.over();
  }
});

// (It waited written out, until pass 12: a draft whose first line was the token of a
// paste that begins with "!" began as a shell line so, and came back as one token of
// all of it. It waits as it was kept, and its pastes are the box's when it comes.)
test('what was pasted into the kept draft waits with it, and is a paste of the box again when the draft comes back', async () => {
  const { app, a } = await typedBeforeTheAnswer({
    draft: 'see [Pasted text #1 +1 lines] above',
    pastes: JSON.stringify([[1, 'the pasted lines']]),
  });
  try {
    assert.deepEqual(asideIn(app), ['see [Pasted text #1 +1 lines] above']);
    a.typed('');
    await turns();
    await app.settled();
    assert.equal(a.v.composer.text(), 'see [Pasted text #1 +1 lines] above');
    assert.equal(a.v.composer.said(), 'see the pasted lines above');
  } finally {
    app.over();
  }
});

test('a pane that closes while the draft waits leaves it in the file: the next pane has it in the box above what was typed, as a draft', async () => {
  const { app, late } = await typedBeforeTheAnswer({
    draft: 'the plan so far',
  });
  try {
    app.again();
    late.over();
    const back = await app.pane(app.copy(), 'A');
    assert.equal(back.v.composer.text(), 'the plan so far\ntyped since');
    assert.equal(back.v.failed?.text ?? null, null, 'it was never being sent');
    assert.equal(unsent(back.v.session) ?? null, null);
  } finally {
    app.over();
  }
});

// (12T7's sibling: words shown as they were typed that begin as a shell line are that
// at the box's top, with whatever stands under them for the rest of it.)
test('…and a kept draft that was a "!" line makes no shell line of what was typed since: above it, it is a token', async () => {
  const { app, late } = await typedBeforeTheAnswer({
    draft: '!make test',
  });
  try {
    app.again();
    late.over();
    const back = await app.pane(app.copy(), 'A');
    assert.equal(back.v.composer.said(), '!make test\ntyped since');
    assert.equal(back.v.composer.text().startsWith('!'), false);
    assert.notEqual(back.v.composer.mode, 'bash');
  } finally {
    app.over();
  }
});

// -- a tab's record ------------------------------------------------------------------------------------

test("a pane that begins by its tab's record says so as it begins: the record's time is now before the pane has started", async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
    const record = tabRecord('A');
    clock.now += 2 * DAY;
    // (No read of its kept files is answered: the pane has begun, and does not start.)
    app.disk.lost.add('readTextFile');
    const a = await app.pane(app.copy(), 'A', { settle: false });
    assert.equal(a.v.began, true);
    assert.equal(a.v.ready, false, 'its Agent is not made yet');
    assert.equal(tabRecord('A').at, record.at + 2 * DAY + 120);
    assert.deepEqual(
      { ...tabRecord('A'), at: 0 },
      { ...record, at: 0 },
      'the record itself is as it was told'
    );
    // Begun again within the day: nothing is told (telling draws every mod again).
    const told = globalThis.__shared['my-claude.tabs'];
    clock.now += DAY / 2;
    await app.pane(app.copy(), 'A', { settle: false });
    assert.equal(globalThis.__shared['my-claude.tabs'], told);
    // A record that names no folder gets the one the pane starts in for want of one: as
    // the pane begins, where only its Agent wrote it once the pane had started (the one
    // writer of a tab's record is the pane's `identity`). The next start is in the
    // same folder, wherever the person is then.
    keepTabRecord('B', { slot: 'p11111111kept', cwd: null, machine: null });
    clock.now += 2 * DAY;
    const b = await app.pane(app.copy(), 'B', { settle: false });
    assert.equal(b.v.began, true);
    assert.equal(tabRecord('B').cwd, '/w');
    assert.equal(tabRecord('B').slot, 'p11111111kept');
    assert.equal(tabRecord('B').at, clock.now);
  } finally {
    app.disk.lost.clear();
    app.over();
  }
});
