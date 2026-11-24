// tools/test.sh node test/main10-pane.test.mjs
// Pass 10's pane lens.
// 10C1: a send that got no answer and arrived all the same is taken out of the box a
// moment after the log shows it; a message the same read of the log gave back had
// landed in the box by then, and went with it: out of the box, its row already gone.
// 10C2: a command the person typed for Claude Code ("/deploy") that waited and came
// back stood above the draft as words: Enter sent both as one message.
// 10C3: `plain()` read the box with its blanks and Enter without: the scripted `send`
// of "/ " took the "/" list's pick.
// 10C4: a send still unanswered whose message the log gave back, and which then
// failed, put its words into the box a second time.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, realPane, storage } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

const feed = (v, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
};
const sent = far => far.asked.filter(a => a.op === 'user').map(a => a.text);

// A pane with one message waiting behind a turn.
async function waiting(t, ops = {}) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const far = farSide({ ops });
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  const { uuid, text } = v.session.state.queue[0];
  return { far, v, cx, c: v.composer, uuid, text };
}

// The state as a person makes it: typed, Enter, and the send gets no answer: the words
// are back in the box with the red line. Answers the name the message went under.
const NO_ANSWER = { user: () => ({ ok: false, error: 'no answer' }), bash: () => ({ ok: false, error: 'no answer' }) };
async function unanswered({ far, cx, c }, text) {
  c.setText(text, cx);
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.equal(c.text(), text, 'back in the box');
  assert.match(c.error, /^Not (sent|run): no answer/);
  return far.asked.findLast(a => a.op === 'user' || a.op === 'bash').uuid;
}
// …and the log shows that it arrived all the same.
function arrived(v, late, text) {
  const bash = text.startsWith('!');
  feed(v, 'u', { type: 'user', uuid: late, text, images: [], files: [], ...(bash ? { bash: true } : {}) });
  if (!bash) feed(v, 'c', lifecycle(late, 'started'));
}

for (const [what, said] of [
  ['a "!" line', '!make test'],
  ['a message', 'did this arrive?'],
])
  test(`10C1: ${what} shown arrived and a waiting message given back, in one read: the one that came back stays`, async t => {
    const at = await waiting(t, NO_ANSWER);
    const { v, cx, c, uuid, text } = at;
    const late = await unanswered(at, said);
    arrived(v, late, said);
    feed(v, 'c', lifecycle(uuid, 'cancelled'));
    v.changed(cx);
    cx.elapse(0);
    assert.equal(c.said(), text, 'the copy of what arrived is gone, what came back is in the box');
    cx.frame(v);
    cx.elapse(0);
    assert.equal(c.said(), text, 'and a frame later too');
  });

test('10C1: asked by a frame, the copy goes a moment later, and only if the box still holds it', async t => {
  const at = await waiting(t, NO_ANSWER);
  const { v, cx, c } = at;
  const late = await unanswered(at, 'did this arrive?');
  arrived(v, late, 'did this arrive?');
  cx.frame(v);
  assert.equal(c.text(), 'did this arrive?', 'not within the frame');
  c.setText('did this arrive? and more', cx);
  cx.elapse(0);
  assert.equal(c.text(), 'did this arrive? and more', 'changed since: it stays');
});

// 10T5: the frame itself asks (main.js `render` → `takeReturned(cx, true)`): the box's
// text is not set within it, and the copy is gone the moment after.
test('10T5: a frame that finds the copy of an arrived message leaves the box as it is until the moment after', async t => {
  const at = await waiting(t, NO_ANSWER);
  const { v, cx, c } = at;
  const late = await unanswered(at, 'did this arrive?');
  arrived(v, late, 'did this arrive?');
  c.takeReturned(cx, true);
  assert.equal(c.text(), 'did this arrive?', 'not within the frame');
  assert.equal(c.error, 'Not sent: no answer');
  cx.elapse(0);
  assert.equal(c.text(), '', 'the copy went');
  assert.equal(c.error, null, 'and the red line with it');
});

test('10C2: a waiting command of Claude Code comes back alone, never above a draft', async t => {
  const { far, v, cx, c } = await waiting(t);
  const q = v.session.state.queue[0];
  q.text = '/deploy';
  c.setText('then look at why the tests are slow', cx);
  feed(v, 'c', lifecycle(q.uuid, 'cancelled'));
  v.changed(cx);
  cx.elapse(0);
  assert.equal(c.text(), 'then look at why the tests are slow');
  assert.equal(v.error, '"/deploy" was not carried out. It is kept: ↑ in an empty box brings it back.');
  assert.equal(c.sent[0], '/deploy', 'where ↑ brings it back');
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(sent(far), ['then look at why the tests are slow']);
});

test('10C2: into an empty box it comes as it was typed', async t => {
  const { v, cx, c } = await waiting(t);
  const q = v.session.state.queue[0];
  q.text = '/deploy staging';
  feed(v, 'c', lifecycle(q.uuid, 'cancelled'));
  v.changed(cx);
  cx.elapse(0);
  assert.equal(c.text(), '/deploy staging');
});

// (23T1: Enter takes the list's pick only where the list is drawn. "/ " and "/⏎" draw
// none: they are a "/" for Claude to Enter, and plain words to a scripted send, which
// reads the box as Enter does. They were `false` here while Enter took the pick.)
test('10C3: what Enter reads as a name still being typed is not plain words to a scripted send', async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  for (const [fill, plain] of [
    ['/ ', true],
    ['/\n', true],
    ['/', false],
    ['/pl ', false],
    ['/ foo', true],
    [' /clear', true],
    ['!', true],
    ['hello ', true],
  ]) {
    c.setText(fill, cx);
    assert.equal(c.plain(), plain, JSON.stringify(fill));
  }
});

test('10C4: a send that fails after the log gave its message back: the words are in the box once', async t => {
  let fail = null;
  const { v, cx, c } = await waiting(t, {
    user: () => new Promise(resolve => (fail = () => resolve({ ok: false, error: 'no answer' }))),
  });
  v.session.state.queue = [];
  c.setText('run the linter too', cx);
  const sending = c.submit(cx, { person: true });
  await cx.settle();
  const uuid = v.session.outbox.at(-1).uuid;
  feed(v, 'u', { type: 'user', uuid, text: 'run the linter too', images: [], files: [], queued: true });
  feed(v, 'c', lifecycle(uuid, 'queued'));
  v.changed(cx);
  cx.elapse(0);
  feed(v, 'c', lifecycle(uuid, 'cancelled'));
  v.changed(cx);
  cx.elapse(0);
  assert.equal(c.text(), 'run the linter too');
  fail();
  await sending;
  await cx.settle();
  cx.elapse(0);
  assert.equal(c.text(), 'run the linter too');
  // (12H4: no red line of the send: the log gave the message back, and the line stood
  // or went by which of the two came first.)
  assert.equal(c.error, null);
});

// Pass 10's rows lens.
test('10B1: a message sent at rest that Claude Code started is delivered, as one that waited is', async t => {
  const { createState, isBusy } = await import('../mod/store.js');
  const state = createState();
  const go = (d, k = 'c') => apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
  go({ type: 'spawn', cwd: '/w' }, 'b');
  go({ type: 'system', subtype: 'session_state_changed', state: 'idle' });
  go({ type: 'user', uuid: 'u1', text: 'compact please', images: [], files: [] }, 'u');
  assert.equal(state.byId.get('user:u1').delivery, 'sending');
  const drawn = state.byId.get('user:u1').rev ?? 0;
  go(lifecycle('u1', 'started'));
  assert.equal(state.byId.get('user:u1').delivery, 'delivered');
  assert.ok(state.byId.get('user:u1').rev > drawn, 'the row is marked changed: its view is drawn again');
  // Claude Code ends before it said the message back: nothing goes back into the box.
  go({ type: 'exit', code: 1 }, 'b');
  assert.deepEqual(state.returned, []);
  assert.equal(state.byId.get('user:u1').delivery, 'delivered');
  assert.equal(isBusy(state), false);
  void t;
});

test('10B3: a send that failed keeps its red bubble past the next line of the log, until the next send', async t => {
  let answer = { ok: false, error: 'no room' };
  const far = farSide({ ops: { user: () => answer } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  // (As the person sends it: a command of the pane's that Claude Code carries out.)
  assert.equal(await v.say('/rename new name', cx), false);
  const red = () => texts(cx.frame(v)).includes('Not sent');
  assert.deepEqual(v.session.outbox.map(m => Boolean(m.failed)), [true]);
  assert.equal(red(), true, 'drawn red beside the box');
  feed(v, 'c', { type: 'system', subtype: 'session_state_changed', state: 'idle' });
  v.changed(cx);
  assert.equal(v.session.outbox.length, 1, 'a line of the log about something else leaves it');
  assert.equal(red(), true);
  // 10T4: nor does it "leave a box" it never was in, when the draft is kept next.
  v.composer.setText('and then', cx);
  v.composer.saveDraft();
  cx.elapse(1000);
  assert.equal(red(), true, 'typing and the kept draft leave it');
  v.composer.setText('', cx);
  answer = { ok: true };
  await v.session.user({ text: 'next' });
  assert.deepEqual(v.session.outbox.map(m => m.text), ['next']);
  assert.equal(red(), false, 'gone with the next send');
  void far;
});
