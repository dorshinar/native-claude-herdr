// tools/test.sh node test/box14-undelivered.test.mjs
// 8H1 (c), 8B1: two places in the store end a message Claude Code will not take: its own
// word for it (`cancelled`, `discarded`, `refused`) and its end (`gone`). Only the
// second knew a message whose row still says "Sending…" (sent while the conversation
// was read as at rest: a wake-up's turn began that moment, then a Stop): the first
// changed the row's word and no more. Nothing went back to the box, the turn the pane
// had begun for the message never ended ("working" with nothing under way), and a
// `refused` row said nothing and stayed in the "Go back" list. One `undelivered` now.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { apply, createState, isBusy, notSent } = await import('../mod/store.js');
const { rewindTargets } = await import('../mod/sheets.js');
const { userBubble } = await import('../mod/transcript.js');

holdClock();

const feed = (state, d, k = 'c') =>
  apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const said = (state, uuid, text, more = {}) =>
  feed(
    state,
    { type: 'user', uuid, text, images: [], files: [], ...more },
    'u'
  );
const state_changed = word => ({
  type: 'system',
  subtype: 'session_state_changed',
  state: word,
});
// A conversation at rest, as Claude Code says it.
function atRest() {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, state_changed('idle'));
  return state;
}
const WORDS = ['cancelled', 'discarded', 'refused'];

test('a message still "Sending…" that Claude Code will not take goes back to the box, and the turn begun for it ends', () => {
  for (const word of WORDS) {
    const state = atRest();
    said(state, 'u1', 'are you there', {
      images: ['/x/shot.png'],
      files: ['/x/trace.log'],
    });
    const row = state.byId.get('user:u1');
    assert.equal(row.delivery, 'sending');
    assert.equal(isBusy(state), true, 'the pane began a turn for it');
    feed(state, lifecycle('u1', word));
    assert.equal(row.delivery, word, word);
    assert.deepEqual(
      state.returned.map(r => [
        r.uuid,
        r.text,
        r.images.length,
        r.files,
        r.reason,
        r.maybeRan,
      ]),
      [['u1', 'are you there', 1, ['/x/trace.log'], word, false]],
      word
    );
    assert.equal(isBusy(state), false, `${word}: nothing is under way`);
    assert.equal(state.run.since, 0);
    assert.equal(state.run.state, 'idle');
    // Said a second time (or by Claude Code's end after it): given back once.
    feed(state, lifecycle('u1', word));
    feed(state, { type: 'exit', code: 0 }, 'b');
    assert.equal(state.returned.length, 1, `${word}: once`);
    assert.equal(row.delivery, word);
  }
});

test("…while a turn of Claude Code's own runs (a wake-up began as the message went): given back, and the turn goes on", () => {
  const state = atRest();
  said(state, 'u1', 'are you there');
  feed(state, {
    ...lifecycle('wake-1', 'started'),
    wakeup_source: 'loop_wakeup',
  });
  feed(state, state_changed('running'));
  feed(state, lifecycle('u1', 'cancelled'));
  assert.deepEqual(
    state.returned.map(r => r.text),
    ['are you there']
  );
  assert.equal(isBusy(state), true, 'the wake-up is under way');
  assert.ok(state.run.since > 0);
  feed(state, state_changed('idle'));
  assert.equal(isBusy(state), false);
});

test('…with another message waiting behind it the turn is not ended', () => {
  const state = atRest();
  said(state, 'u1', 'first');
  said(state, 'u2', 'second');
  assert.deepEqual(
    state.queue.map(q => q.uuid),
    ['u2']
  );
  feed(state, lifecycle('u1', 'discarded'));
  assert.deepEqual(
    state.returned.map(r => r.text),
    ['first']
  );
  assert.equal(isBusy(state), true);
});

test('…while a card waits for an answer, the card still waits', () => {
  const state = atRest();
  said(state, 'u1', 'are you there');
  state.run.state = 'requires_action';
  feed(state, lifecycle('u1', 'refused'));
  assert.equal(state.run.state, 'requires_action');
  assert.equal(state.run.since, 0);
});

test('a message Claude Code took is not given back by a late word', () => {
  const state = atRest();
  said(state, 'u1', 'hello');
  feed(state, {
    type: 'user',
    uuid: 'u1',
    isReplay: true,
    message: { role: 'user', content: [{ type: 'text', text: 'hello' }] },
  });
  feed(state, lifecycle('u1', 'cancelled'));
  assert.equal(state.byId.get('user:u1').delivery, 'delivered');
  assert.deepEqual(state.returned, []);
});

// (It left no row; since 7R7 it leaves one that says so: test/rows15-stopped.test.mjs.)
test('a message that waited behind a turn and is taken back by a Stop: given back, with a row that says so', () => {
  const state = atRest();
  said(state, 'u1', 'first');
  said(state, 'u2', 'second');
  feed(state, lifecycle('u2', 'cancelled'));
  assert.deepEqual(state.queue, []);
  assert.deepEqual(
    state.returned.map(r => [r.text, r.reason]),
    [['second', 'cancelled']]
  );
  assert.equal(state.byId.get('user:u2')?.delivery, 'cancelled');
  assert.equal(isBusy(state), true, 'the turn it waited behind goes on');
});

test("Claude Code's end: a waiting message and one being sent are both given back, each with a row that says so", () => {
  for (const [line, unseen] of [
    [{ type: 'exit', code: 1 }, false],
    [{ type: 'bridge_exit' }, true],
  ]) {
    const state = atRest();
    said(state, 'u1', 'first');
    said(state, 'u2', 'second');
    feed(state, line, 'b');
    assert.deepEqual(
      state.returned.map(r => [r.text, r.reason, r.maybeRan]),
      [
        ['first', 'discarded', unseen],
        ['second', 'discarded', unseen],
      ]
    );
    assert.deepEqual(
      ['u1', 'u2'].map(u => state.byId.get(`user:${u}`)?.delivery),
      ['discarded', 'discarded']
    );
    assert.deepEqual(state.queue, []);
  }
});

test('a row Claude Code refused says "Not sent", has no arrow, and is not in the "Go back" list', async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  for (const word of WORDS) {
    const row = {
      id: 'user:u1',
      kind: 'user',
      uuid: 'u1',
      text: 'hello',
      images: [],
      files: [],
      delivery: word,
    };
    assert.equal(notSent(row), true, word);
    assert.ok(texts(userBubble(v, row)).includes('Not sent'), word);
    assert.deepEqual(rewindTargets({ items: [row] }), [], word);
  }
  for (const word of ['sending', 'delivered', undefined]) {
    const row = {
      id: 'user:u1',
      kind: 'user',
      uuid: 'u1',
      text: 'hello',
      images: [],
      files: [],
      delivery: word,
    };
    assert.equal(notSent(row), false);
    assert.ok(!texts(userBubble(v, row)).includes('Not sent'));
    assert.equal(rewindTargets({ items: [row] }).length, 1);
  }
});

test('in the pane: a message sent at rest that Claude Code refuses is in the box again, and the pane is at rest', async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const s = v.session.state;
  logged(v, cx, 'c', state_changed('idle'));
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'u1',
    text: 'are you there',
    images: [],
    files: [],
  });
  assert.equal(isBusy(s), true);
  v.composer.input.text = 'typed since';
  v.composer.changed(cx);
  logged(v, cx, 'c', lifecycle('u1', 'refused'));
  assert.equal(v.composer.text(), 'are you there\ntyped since');
  assert.equal(isBusy(s), false);
  assert.equal(s.byId.get('user:u1').delivery, 'refused');
});
