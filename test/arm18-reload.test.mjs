// tools/test.sh node test/arm18-reload.test.mjs
// 10R1: a send that got no answer ("Not sent: no answer"; the message had arrived), and
// then the mod is loaded again or the app restarted. The message's name lived in the
// session alone and its kept entry was removed with the answer: the next pane had the
// words as a plain draft, the log then showed the message and the box kept its copy, and
// Enter sent it under a new name: Claude ran it twice. Now the message stays in the kept
// file beside the draft, marked as in the draft already (`drafted`), for as long as the
// session holds it as unsent: the next pane is armed by it and says so, and puts no
// words in its box for it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane, storage, unsent } from './stubs/pane.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');

holdClock();

const BACK = /^Back in the box: the pane closed while this was being sent/;
// (11W1: of a message whose words the draft held already, its send having failed: no
// pane closed over it, and nothing came back.)
const STILL = /^Still in the box: this was sent, and nothing said that it arrived\. Look above before sending it again\.$/;
const types = (v, cx, text, at = text.length) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: at, end: at });
  v.composer.changed(cx);
};
const users = far => far.asked.filter(a => a.op === 'user');
const lines = far => far.asked.filter(a => a.op === 'bash');
const keptIn = st => JSON.parse(st.get('sending:t') ?? '[]');
const shown = (v, cx, uuid, text) =>
  logged(v, cx, 'u', { type: 'user', uuid, text, images: [], files: [] });
async function moment(cx) {
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
}

// A pane whose send of `text` got no answer: the words are back in its box.
async function failedOnce(t, text = 'deploy it once') {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  let fails = true;
  const answer = () =>
    fails ? { ok: false, error: 'no answer (sending)' } : { ok: true };
  const far = farSide({ ops: { user: answer, bash: answer } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  types(v, cx, text);
  await v.composer.submit(cx, { person: true });
  await cx.settle();
  const first = (text.startsWith('!') ? lines(far) : users(far))[0].uuid;
  assert.equal(v.composer.text(), text);
  assert.equal(unsent(v.session).uuid, first);
  // The mod is loaded again: this copy ends, the next one starts from what was kept.
  const reload = async () => {
    v.session.close();
    const next = await realPane();
    t.after(() => next.v.session.close());
    return { v: next.v, cx: next.cx, c: next.v.composer };
  };
  return { st, far, v, cx, first, reload, mend: () => (fails = false) };
}

test('the mod is loaded again after "Not sent: no answer": the next pane has the words once, knows the message, and says so', async t => {
  const { st, first, reload } = await failedOnce(t);
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.drafted]),
    [[first, 'deploy it once', true]]
  );
  assert.equal(st.get('draft:t'), 'deploy it once');
  const { v, c } = await reload();
  assert.equal(
    c.text(),
    'deploy it once',
    'the draft, and no second copy above it'
  );
  assert.equal(unsent(v.session)?.uuid, first);
  assert.match(v.error, STILL);
  // (And the pane after that one finds the same.)
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.drafted]),
    [[first, true]]
  );
});

test('…the log then shows that the message arrived: the copy in the box goes, and nothing is kept', async t => {
  const { st, far, first, reload, mend } = await failedOnce(t);
  const { v, cx, c } = await reload();
  shown(v, cx, first, 'deploy it once');
  await moment(cx);
  assert.equal(
    c.text(),
    '',
    'Enter here sent it a second time, under a new name'
  );
  assert.equal(unsent(v.session), null);
  assert.deepEqual(keptIn(st), []);
  mend();
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.equal(users(far).length, 1);
});

test('…or it is sent again as it stands: under the name it had, and its entry ends with the answer', async t => {
  const { st, far, first, reload, mend } = await failedOnce(t);
  const { v, cx, c } = await reload();
  mend();
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    users(far).map(x => x.uuid),
    [first, first]
  );
  assert.equal(c.text(), '');
  assert.equal(unsent(v.session), null);
  assert.deepEqual(keptIn(st), []);
  // The pane after that: an empty box, and no line.
  const after = await reload();
  assert.equal(after.c.text(), '');
  assert.equal(after.v.error ?? null, null);
});

test('twice over: the pane that was armed by the kept entry is loaded again too', async t => {
  const { far, first, reload, mend } = await failedOnce(t);
  await reload();
  const { v, cx, c } = await reload();
  assert.equal(c.text(), 'deploy it once');
  assert.equal(unsent(v.session)?.uuid, first);
  mend();
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.equal(users(far).at(-1).uuid, first);
});

test('the person changed the words: the entry ends with the draft that no longer holds them', async t => {
  const { st, v, cx, reload } = await failedOnce(t);
  types(v, cx, 'deploy it twice');
  // (The pane's clock keeps the draft.)
  v.composer.saveDraft();
  assert.deepEqual(keptIn(st), []);
  const next = await reload();
  assert.equal(next.c.text(), 'deploy it twice');
  assert.equal(unsent(next.v.session), null);
  assert.equal(next.v.error ?? null, null);
});

test('an entry whose words the kept draft does not hold puts nothing in the box, and arms nothing', async t => {
  const { st, reload } = await failedOnce(t);
  // (The draft was written after the person changed it; the entry's end was not.)
  st.set('draft:t', 'something else');
  const { v, c } = await reload();
  assert.equal(c.text(), 'something else');
  assert.equal(unsent(v.session), null);
  assert.equal(v.error ?? null, null);
  assert.deepEqual(keptIn(st), []);
});

test('words typed under the message that came back stay under it, once, in the next pane', async t => {
  const { first, v, cx, reload } = await failedOnce(t);
  types(v, cx, 'deploy it once\nand tell me when');
  v.composer.saveDraft();
  const next = await reload();
  assert.equal(next.c.text(), 'deploy it once\nand tell me when');
  assert.equal(unsent(next.v.session)?.uuid, first);
});

test('two panes of the conversation after the reload: both have the words once, and both know the message', async t => {
  const { st, far, first, v, mend } = await failedOnce(t);
  v.session.close();
  const one = await realPane();
  const two = await realPane();
  t.after(() => one.v.session.close());
  t.after(() => two.v.session.close());
  for (const { v } of [one, two]) {
    assert.equal(v.composer.text(), 'deploy it once');
    assert.equal(unsent(v.session)?.uuid, first);
    assert.match(v.error, STILL);
  }
  // Whichever sends it: the same message. Then the log shows it, and the other's copy goes.
  mend();
  await two.v.composer.submit(two.cx, { person: true });
  await two.cx.settle();
  assert.equal(users(far).at(-1).uuid, first);
  // (11R3: the file is all the panes'. The first still has the copy under its name.)
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.drafted]),
    [[first, true]]
  );
  shown(one.v, one.cx, first, 'deploy it once');
  await moment(one.cx);
  assert.equal(one.v.composer.text(), '');
  assert.deepEqual(keptIn(st), []);
});

test('a "!" line that got no answer: the next pane has it in the box and runs it under the name it had', async t => {
  const { st, far, first, reload, mend } = await failedOnce(t, '!make deploy');
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.drafted]),
    [[first, '!make deploy', true]]
  );
  const { v, cx, c } = await reload();
  assert.equal(c.text(), '!make deploy');
  assert.equal(unsent(v.session)?.uuid, first);
  // (12W2: a line runs, it does not arrive.)
  assert.equal(v.error, 'Still in the box: this was sent, and nothing said that it ran. Look above before running it again.');
  mend();
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    lines(far).map(x => x.uuid),
    [first, first]
  );
  assert.deepEqual(keptIn(st), []);
});

test('…and when the log shows that it ran, the copy in the next pane goes', async t => {
  const { st, first, reload } = await failedOnce(t, '!make deploy');
  const { v, cx, c } = await reload();
  assert.equal(c.text(), '!make deploy');
  shown(v, cx, first, '!make deploy');
  await moment(cx);
  assert.equal(c.text(), '');
  assert.deepEqual(keptIn(st), []);
});

test('in the pane itself the entry ends when the log shows the message', async t => {
  const { st, first, v, cx } = await failedOnce(t);
  assert.equal(keptIn(st).length, 1);
  shown(v, cx, first, 'deploy it once');
  await moment(cx);
  assert.equal(v.composer.text(), '');
  assert.deepEqual(keptIn(st), []);
});

test('a message that was still on its way when the pane closed: the pane that took it keeps its name on, for the pane after (10H1)', async t => {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  farSide();
  st.set('sending:t', JSON.stringify([{ text: 'ship it', uuid: 'u-flight', files: [] }]));
  const one = await realPane();
  t.after(() => one.v.session.close());
  assert.equal(one.v.composer.text(), 'ship it');
  assert.equal(unsent(one.v.session)?.uuid, 'u-flight');
  assert.match(one.v.error, BACK);
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.drafted]),
    [['u-flight', true]]
  );
});

// The kept files answered after the pane had started without them (composer.js `late`).
const HELD = JSON.stringify([
  { text: 'deploy it once', uuid: 'u-held', files: [], drafted: true },
]);
async function startedWithout(t) {
  const st = storage();
  t.after(() => st.end());
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  return { st, v, cx, c: v.composer };
}

test('the kept files answer late, the box still empty: the kept draft once, and the message it holds is known', async t => {
  const { st, v, cx, c } = await startedWithout(t);
  c.late({ draft: 'deploy it once\nand then rest', pastes: null, sending: HELD }, cx);
  await cx.settle();
  assert.equal(c.text(), 'deploy it once\nand then rest');
  assert.equal(unsent(v.session)?.uuid, 'u-held');
  assert.match(v.error, STILL);
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.drafted]),
    [['u-held', true]]
  );
});

test('…the person has typed since: it waits with the kept draft, and comes with it when the box is empty, once', async t => {
  const { v, cx, c } = await startedWithout(t);
  types(v, cx, 'typed since');
  c.late({ draft: 'deploy it once', pastes: null, sending: HELD }, cx);
  await cx.settle();
  assert.equal(c.text(), 'typed since');
  assert.equal(unsent(v.session), null);
  assert.match(v.error, /^The draft that was kept for this conversation comes back/);
  types(v, cx, '');
  await moment(cx);
  assert.equal(c.text(), 'deploy it once');
  assert.equal(unsent(v.session)?.uuid, 'u-held');
  assert.match(v.error, STILL);
});

test('…and one whose words the late draft does not hold is over: nothing in the box, nothing armed', async t => {
  const { st, v, cx, c } = await startedWithout(t);
  st.set('sending:t', HELD);
  c.late({ draft: 'other words', pastes: null, sending: HELD }, cx);
  await cx.settle();
  assert.equal(c.text(), 'other words');
  assert.equal(unsent(v.session), null);
  assert.equal(v.error ?? null, null);
  assert.deepEqual(keptIn(st), []);
});

// (11H3: this test pinned "the box holds its words and more: left as it is" for a line
// typed under the copy. A line of his own under the copy is no change of the copy: one
// rule says whether his change touched its lines, and by it the copy of a message that
// arrived goes and his line stays. It stayed, and Enter said the message a second time.)
test('the log shows the message while a line he typed stands under its copy: the copy goes, his line stays, and the entry is over', async t => {
  const { st, first, v, cx, reload } = await failedOnce(t);
  types(v, cx, 'deploy it once\nand tell me when');
  v.composer.saveDraft();
  assert.equal(keptIn(st).length, 1);
  shown(v, cx, first, 'deploy it once');
  await moment(cx);
  assert.equal(v.composer.text(), 'and tell me when');
  assert.deepEqual(v.composer.input.selected_range(), { start: 16, end: 16 }, 'the cursor where he types');
  assert.deepEqual(keptIn(st), []);
  const next = await reload();
  assert.equal(next.c.text(), 'and tell me when');
  assert.equal(unsent(next.v.session), null);
  assert.equal(next.v.error ?? null, null);
});

test('the log shows the message while the box holds its words as he wrote them again, and more: the box is left as it is, and the entry is over all the same', async t => {
  const { st, first, v, cx, reload } = await failedOnce(t);
  // (He changed the copy's line and wrote it as it was, with more under it: his words.)
  types(v, cx, 'deploy it once, now');
  types(v, cx, 'deploy it once\nand tell me when');
  v.composer.saveDraft();
  assert.equal(keptIn(st).length, 1);
  shown(v, cx, first, 'deploy it once');
  await moment(cx);
  assert.equal(v.composer.text(), 'deploy it once\nand tell me when');
  // (11C1: kept on, marked as shown, while the box holds the words: the next pane has
  // them under their name, says no line of a message that arrived, and a Stop's
  // give-back does not land them a second time.)
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.drafted, m.shown]),
    [[first, true, true]]
  );
  const next = await reload();
  assert.equal(next.c.text(), 'deploy it once\nand tell me when');
  assert.equal(unsent(next.v.session), null);
  assert.equal(next.v.error ?? null, null);
});

test('a message of a file alone that got no answer: kept with its file, the same message in the next pane, and over with its answer', async t => {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  let fails = true;
  const far = farSide({
    ops: { user: () => (fails ? { ok: false, error: 'no answer (sending)' } : { ok: true }) },
  });
  const one = await realPane();
  one.v.composer.reattach({ there: '/w/notes.txt' });
  await one.v.composer.submit(one.cx, { person: true });
  await one.cx.settle();
  const first = users(far)[0].uuid;
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.drafted, m.files.map(f => f.there)]),
    [[first, '', true, ['/w/notes.txt']]]
  );
  one.v.session.close();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  assert.deepEqual(
    v.composer.files.map(f => f.path),
    ['/w/notes.txt']
  );
  assert.equal(unsent(v.session)?.uuid, first);
  fails = false;
  await v.composer.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    users(far).map(x => [x.uuid, x.files]),
    [
      [first, ['/w/notes.txt']],
      [first, ['/w/notes.txt']],
    ]
  );
  assert.deepEqual(keptIn(st), []);
});
