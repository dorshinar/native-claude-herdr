// tools/test.sh node test/came17-came.test.mjs
// 9H2 (a): "this message came back" has fewer holders.
// - The session owns what the log gave back (`came`) and what a send goes out as
//   (`sendsAs`); `unsent` is read from outside and written by the session alone.
// - The box keeps where the returned messages end as a mark that every change of its
//   text is asked of (`cameEnd`), not a copy of its start to compare with.
// - A box that has a message's words again is known in one place (composer.js `above`,
//   transport.js `inBox`): the "Not sent" beside it goes, the log's row and the bubble
//   of a send that failed from this box alike.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane, unsent } from './stubs/pane.mjs';
import { ids, texts } from './stubs/tree.mjs';

await import('../mod/main.js');
const { apply, createState, takenBack } = await import('../mod/store.js');

holdClock();

const types = (v, cx, text, at = text.length) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: at, end: at });
  v.composer.changed(cx);
};
const bubbles = (v, cx) =>
  ids(cx.frame(v)).filter(id => id.startsWith(`${v.key}-kid-out-`));
const users = far => far.asked.filter(a => a.op === 'user');

// A pane whose sends fail until `mend()`.
async function failing(t) {
  let fails = true;
  const far = farSide({
    ops: {
      user: () =>
        fails ? { ok: false, error: 'the socket closed' } : { ok: true },
    },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  return { far, v, cx, c: v.composer, mend: () => (fails = false) };
}

test('a send from the box that failed: the words are in the box, and no "Not sent" bubble says them beside it', async t => {
  const { far, v, cx, c, mend } = await failing(t);
  types(v, cx, 'first, run the linter');
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.equal(c.error, 'Not sent: the socket closed');
  assert.equal(c.text(), 'first, run the linter');
  assert.deepEqual(bubbles(v, cx), []);
  assert.equal(texts(cx.frame(v)).includes('Not sent'), false);
  // Sent again as it stands it is the same message, under the name it had.
  const { uuid } = unsent(v.session);
  mend();
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    users(far).map(a => a.uuid),
    [uuid, uuid]
  );
});

test('…also where the person typed on meanwhile: the words above the draft, no bubble', async t => {
  let fail = null;
  farSide({
    ops: {
      user: () =>
        new Promise(
          resolve =>
            (fail = () => resolve({ ok: false, error: 'the socket closed' }))
        ),
    },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, 'first, run the linter');
  const sending = c.submit(cx, { person: true });
  await cx.settle();
  types(v, cx, 'look at the tests');
  fail();
  await sending;
  await cx.settle();
  assert.equal(c.text(), 'first, run the linter\nlook at the tests');
  assert.deepEqual(bubbles(v, cx), []);
});

test('a command the pane sent for him that failed is in no box: its "Not sent" bubble stays, one however often it is tried', async t => {
  const { v, cx } = await failing(t);
  for (let tries = 1; tries <= 3; tries += 1) {
    assert.equal(await v.say('/compact', cx), false);
    assert.deepEqual(
      v.session.outbox.map(m => m.failed),
      ['the socket closed'],
      `after ${tries}`
    );
  }
  assert.equal(v.composer.text(), '');
  assert.deepEqual(bubbles(v, cx), [
    `${v.key}-kid-out-${unsent(v.session).uuid}`,
  ]);
  assert.equal(texts(cx.frame(v)).includes('Not sent'), true);
});

// -- the session ----------------------------------------------------------------------------

async function waiting(t) {
  farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  const { uuid, text } = v.session.state.queue[0];
  return { v, cx, c: v.composer, uuid, text };
}

test('the session holds what the log gave back, by uuid; what is unsent is read from the ledger alone', async t => {
  const { v, cx, uuid, text } = await waiting(t);
  logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
  assert.equal(v.session.sent.get(uuid).text, text);
  // (This pinned that the session's getter `unsent` cannot be written from outside. The
  // getter had no reader under mod/ and is gone, 11H9: there is nothing to write, and
  // the tests ask the ledger as `sendsAs` does: stubs/pane.mjs `unsent`.)
  assert.equal('unsent' in v.session, false);
  // Armed with it in either order, it is never unsent: one rule, where `unsent` is read.
  v.session.found({ uuid, text, images: [], files: [] });
  assert.equal(unsent(v.session), null);
  assert.notEqual(v.session.sendsAs({ text, images: [], files: [] }), uuid);
});

test('a send with no answer that the log then shows: the session says so once, and the box lets its copy go', async t => {
  const { v, cx, c } = await waiting(t);
  v.session.state.queue = [];
  const message = {
    uuid: 'u-late',
    text: 'did this arrive?',
    images: [],
    files: [],
  };
  v.session.found(message);
  assert.deepEqual(v.session.gotThrough(), [], 'the log does not show it yet');
  assert.equal(unsent(v.session).uuid, message.uuid);
  c.setText('did this arrive?', cx);
  logged(v, cx, 'u', { type: 'user', ...message });
  cx.elapse(0);
  assert.equal(c.text(), '');
  assert.equal(unsent(v.session), null);
  assert.deepEqual(v.session.gotThrough(), [], 'once');
});

test('a send with no answer whose row then says "Not sent" has not arrived: the session answers none', async t => {
  // (Read in one go, before any box is asked: the message waited and Claude Code
  // refused it. Taken for an arrival, the box let its copy of the words go.)
  const { v } = await waiting(t);
  const s = v.session;
  const message = {
    uuid: 'u-refused',
    text: 'did this arrive?',
    images: [],
    files: [],
  };
  s.found(message);
  const feed = (d, k) =>
    apply(s.state, { s: (s.state.seq ?? 0) + 1, t: 1000, k, d });
  feed({ type: 'user', ...message }, 'u');
  feed(lifecycle('u-refused', 'refused'), 'c');
  assert.equal(s.state.byId.get('user:u-refused')?.delivery, 'refused');
  assert.deepEqual(s.gotThrough(), []);
  // (Answered once: it is unsent no longer either way.)
  assert.equal(unsent(s), null);
});

test('store: the row of a message that may have run is not taken out by a box that has its words', () => {
  const state = createState();
  const feed = (d, k) =>
    apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
  feed({ type: 'spawn', cwd: '/w' }, 'b');
  feed(
    { type: 'system', subtype: 'session_state_changed', state: 'idle' },
    'c'
  );
  feed(
    { type: 'user', uuid: 'u1', text: 'continue', images: [], files: [] },
    'u'
  );
  feed({ type: 'bridge_exit' }, 'b');
  assert.equal(state.byId.get('user:u1').maybeRan, true);
  takenBack(state, 'u1');
  assert.equal(state.byId.get('user:u1')?.delivery, 'discarded');
});

// -- the mark -------------------------------------------------------------------------------

async function box(t) {
  const { v, cx, c } = await waiting(t);
  v.session.state.queue = [];
  const givenBack = (text, uuid) => {
    v.session.state.returned.push({
      uuid,
      text,
      images: [],
      files: [],
      reason: 'cancelled',
    });
    c.takeReturned(cx);
  };
  return { v, cx, c, givenBack };
}

test('the mark: typing in the draft below what came back leaves it; the next message goes below those before it', async t => {
  const { v, cx, c, givenBack } = await box(t);
  types(v, cx, 'typed since');
  givenBack('first typed', 'one');
  assert.equal(c.cameEnd, 'first typed'.length);
  types(v, cx, 'first typed\ntyped since, and more');
  types(v, cx, 'first typed\n\ntyped since, and more');
  assert.equal(c.cameEnd, 'first typed'.length);
  givenBack('second typed', 'two');
  assert.equal(c.text(), 'first typed\nsecond typed\n\ntyped since, and more');
  assert.equal(c.cameEnd, 'first typed\nsecond typed'.length);
});

test('the mark: a change of the returned words takes it, one of the same length too, and one written on at their end', async t => {
  for (const changed of [
    'FIRST typed\ntyped since',
    'first typed too\ntyped since',
    'first typedtyped since',
    'typed since',
  ]) {
    const { v, cx, c, givenBack } = await box(t);
    types(v, cx, 'typed since');
    givenBack('first typed', 'one');
    assert.equal(c.text(), 'first typed\ntyped since');
    assert.equal(c.cameEnd, 'first typed'.length);
    types(v, cx, changed);
    assert.equal(c.cameEnd, 0, changed);
    givenBack('second typed', 'two');
    assert.equal(c.text(), `second typed\n${changed}`);
    assert.equal(c.cameEnd, 'second typed'.length);
    // (The next pane of this test is the one to take what is given back.)
    v.session.close();
  }
});

test('the mark: the box emptied (the words were sent) has none; nothing stale meets the next draft', async t => {
  const { v, cx, c, givenBack } = await box(t);
  givenBack('first typed', 'one');
  assert.equal(c.cameEnd, 'first typed'.length);
  c.clear(cx);
  assert.equal(c.cameEnd, 0);
  types(v, cx, 'first typed\na new draft that begins as the old one did');
  givenBack('second typed', 'two');
  assert.equal(
    c.text(),
    'second typed\nfirst typed\na new draft that begins as the old one did'
  );
});

test('the mark: words that come back another way go above, as before, and the next returned message above them', async t => {
  const { v, cx, c, givenBack } = await box(t);
  types(v, cx, 'typed since');
  givenBack('first typed', 'one');
  c.giveBack(
    { text: 'an answer that did not get through', pastes: new Map() },
    cx
  );
  assert.equal(
    c.text(),
    'an answer that did not get through\nfirst typed\ntyped since'
  );
  assert.equal(c.cameEnd, 0);
  givenBack('second typed', 'two');
  assert.equal(
    c.text(),
    'second typed\nan answer that did not get through\nfirst typed\ntyped since'
  );
});

test('the mark: a cursor at the end of what came back stays there when the next one goes in behind it', async t => {
  const { v, cx, c, givenBack } = await box(t);
  types(v, cx, 'typed since');
  givenBack('first typed', 'one');
  c.input.set_selected_range({ start: 11, end: 11 });
  givenBack('second typed', 'two');
  assert.equal(c.input.selected_range().start, 11);
  // …and one in the draft stays in the draft.
  const at = c.text().indexOf('since');
  c.input.set_selected_range({ start: at, end: at });
  givenBack('third typed', 'three');
  assert.equal(c.text().slice(c.input.selected_range().start), 'since');
});

test('the mark: it is asked of the text the box holds now, not of the one it last reported (9T4)', async t => {
  const { v, cx, c, givenBack } = await box(t);
  types(v, cx, 'typed since');
  givenBack('first typed', 'one');
  assert.equal(c.cameEnd, 'first typed'.length);
  // The box holds other words by now and has not said so yet (the kit reports a change
  // a moment after it): the mark is of words that are gone, and nothing goes by it.
  c.input.text = 'other words the box has not reported';
  givenBack('second typed', 'two');
  assert.equal(
    c.text(),
    'second typed\nother words the box has not reported'
  );
  assert.equal(c.cameEnd, 'second typed'.length);
  // …also where the stale mark would fall on a line's end of the new words.
  c.input.text = 'twelve chars\nand a second line';
  givenBack('third typed', 'three');
  assert.equal(c.text(), 'third typed\ntwelve chars\nand a second line');
});
