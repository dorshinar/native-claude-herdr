// tools/test.sh node test/kept8-late.test.mjs
// What a pane's kept files answer after the pane stopped waiting for them (mod/kept.js
// `opened`: asked three times, started with nothing kept at 6 s).
// 5X3: a read the app dropped stayed among the reads on their way for ever: `settled()`
// never came back, and the list grew by one with every lost read.
// 5X2: a message that was on its way when the pane before closed (`sending-<slot>`) was
// read too late to be offered, and the pane's next send wrote its own in the file's place.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock, unsent } from './stubs/pane.mjs';

const clock = holdClock();
const { turns, world } = await import('./robust5-world.mjs');
const { kept, keepTabRecord, opened } = await import('../mod/kept.js');

const SLOT = 'p00000000kept';
const SENT = JSON.stringify([{ text: 'deploy it', uuid: 'u1', files: [] }]);
const BACK = /^Back in the box: the pane closed while this was being sent/;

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
  // The app answers at once again.
  late.over = () => {
    app.disk.readText = read;
  };
  return late;
}
// Whether `settled()` comes back within a few turns of the loop (a hang ends no test).
const settles = app =>
  Promise.race([app.settled().then(() => true), turns(60).then(() => false)]);
const unsentIn = app =>
  JSON.parse(app.file(`sending-${SLOT}`) || '[]').map(m => m.text);

// -- 5X3 -----------------------------------------------------------------------------------------

test('5X3: a read the app dropped does not hold `settled()` for ever: once the pane gave up on it, what waited for the reads goes on', async () => {
  const app = appKeeps();
  try {
    const cx = context();
    cx.started = true;
    app.disk.lost.add('readTextFile');
    let started = 0;
    opened('s', cx, () => (started += 1));
    await turns();
    let over = false;
    app.settled().then(() => (over = true));
    await turns();
    assert.equal(over, false, 'a read is still on its way');
    cx.elapse(6000);
    await turns();
    assert.equal(started, 1, 'the pane started with nothing kept');
    assert.equal(over, true, 'and nothing waits for its reads any more');
    assert.equal(await settles(app), true, 'nor does a wait that begins now');
  } finally {
    app.end();
  }
});

test('5X3: a read whose pane closed (no clock asks again) is over after as long as a lost write', async () => {
  const app = appKeeps();
  try {
    const cx = context();
    cx.started = true;
    app.disk.lost.add('readTextFile');
    opened('s', cx, () => {});
    await turns();
    app.disk.lost.clear();
    assert.equal(
      await settles(app),
      false,
      'on its way, as far as anyone knows'
    );
    clock.now += 16000;
    assert.equal(await settles(app), true);
  } finally {
    app.end();
  }
});

// -- 5X2 -----------------------------------------------------------------------------------------

// An app where the conversation of tab A has a message that was on its way when its pane
// closed, and a pane for it that started with nothing kept: no read was answered in 6 s.
async function startedWithout({ draft = null } = {}) {
  const app = world();
  keepTabRecord('A', { slot: SLOT, cwd: '/w', machine: null });
  kept.of(SLOT).sending.set(SENT);
  if (draft) kept.of(SLOT).draft.set(draft);
  await app.settled();
  app.restart();
  const late = holds(app);
  const a = await app.pane(app.copy(), 'A', { settle: false });
  for (let frame = 0; frame < 50; frame += 1) await a.frame();
  assert.equal(a.v.ready, true, 'started all the same');
  assert.equal(a.v.composer.text(), '', 'with nothing kept');
  // The person types (the box holds `text`); the pane's clock comes by.
  a.typed = text => {
    a.v.composer.input.text = text;
    a.copy.run(() => {
      a.v.composer.changed(a.cx);
      a.cx.elapse(1000);
    });
  };
  return { app, a, late };
}

test('5X2: the files answer after the pane started without them and the box is still empty: the message that was on its way is back in the box, said as at a start', async () => {
  const { app, a, late } = await startedWithout();
  try {
    await late();
    await late(); // (the writes' own reads)
    await app.settled();
    assert.equal(a.v.composer.text(), 'deploy it');
    assert.match(a.v.failed?.text ?? '', BACK);
    assert.equal(
      unsent(a.v.session)?.uuid,
      'u1',
      'sent again it is the same message'
    );
    // In the draft from now on, and kept on for its name (10H1: `drafted`).
    assert.equal(app.file(`draft-${SLOT}`), 'deploy it');
    assert.deepEqual(unsentIn(app), ['deploy it']);
    assert.equal(JSON.parse(app.file(`sending-${SLOT}`))[0].drafted, true);
  } finally {
    app.over();
  }
});

test('5X2: the draft that was kept comes with it, under the message, as at a start', async () => {
  const { app, a, late } = await startedWithout({ draft: 'and then' });
  try {
    await late();
    await late();
    await app.settled();
    assert.equal(a.v.composer.text(), 'deploy it\nand then');
    assert.equal(app.file(`draft-${SLOT}`), 'deploy it\nand then');
  } finally {
    app.over();
  }
});

test('5X2: the person has typed since: the box is left as it is, a line says a message is kept and how it comes back, and the file still holds it; it comes when the box is empty', async () => {
  const { app, a, late } = await startedWithout();
  try {
    a.typed('typed since');
    await late();
    await late();
    await app.settled();
    assert.equal(a.v.composer.text(), 'typed since');
    assert.match(a.v.failed?.text ?? '', /on its way when the pane closed/);
    assert.match(a.v.failed?.text ?? '', /when the box is empty/);
    assert.deepEqual(unsentIn(app), ['deploy it'], 'not lost');
    // A message of the pane's own goes out and arrives: the kept one is still in the file.
    a.v.composer.keepUnsent(7, { text: 'mine', files: [] });
    await app.settled();
    assert.deepEqual(unsentIn(app).sort(), ['deploy it', 'mine']);
    a.v.composer.keepUnsent(7, null);
    await app.settled();
    assert.deepEqual(unsentIn(app), ['deploy it']);
    assert.equal(a.v.failed?.stays?.(), true, 'the line stays while it waits');

    // The box is emptied (sent, or cleared): the message comes back, said as at a start.
    a.typed('');
    await turns();
    await app.settled();
    assert.equal(a.v.composer.text(), 'deploy it');
    assert.match(a.v.failed?.text ?? '', BACK);
    assert.equal(unsent(a.v.session)?.uuid, 'u1');
    assert.equal(app.file(`draft-${SLOT}`), 'deploy it');
    assert.deepEqual(unsentIn(app), ['deploy it']);
    assert.equal(JSON.parse(app.file(`sending-${SLOT}`))[0].drafted, true);
  } finally {
    app.over();
  }
});

test("5X2: the pane's own message is on its way when the files answer: neither takes the other's place in the file", async () => {
  const { app, a, late } = await startedWithout();
  try {
    a.v.composer.keepUnsent(7, { text: 'mine', files: [] }); // (the box is empty: it was sent)
    await late();
    await late();
    await app.settled();
    assert.equal(a.v.composer.text(), 'deploy it', 'back in the empty box');
    assert.deepEqual(
      unsentIn(app),
      ['mine', 'deploy it'],
      "the pane's own is still kept while on its way, beside the name of the one that came back"
    );
    assert.equal(app.file(`draft-${SLOT}`), 'deploy it');
  } finally {
    app.over();
  }
});

test('5X2: a pane that waits for a kept message and closes leaves it in the file: the next pane of the conversation offers it', async () => {
  const { app, a, late } = await startedWithout();
  try {
    a.typed('typed since');
    await late();
    await late();
    await app.settled();
    app.again();
    late.over();
    const back = await app.pane(app.copy(), 'A');
    assert.equal(back.v.composer.text(), 'deploy it\ntyped since');
    assert.match(back.v.failed?.text ?? '', BACK);
  } finally {
    app.over();
  }
});
