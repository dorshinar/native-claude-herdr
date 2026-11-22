// tools/test.sh node test/main12-box.test.mjs
// Pass 12, the main session's fixes in the box: the marks remembered for an undo have
// an end (12H2), no red line of a send for a message the log gave back (12H4), and a
// copy the log gives back later is one that came back (12H5).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  flush,
  holdClock,
  lifecycle,
  realPane,
  storage,
} from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

const types = (v, cx, text) => {
  v.composer.setValue(text);
  v.composer.input.set_selected_range({ start: text.length, end: text.length });
  v.composer.changed(cx);
};
// Lines arrive in the pane's log, in one read.
const reads = (v, cx, ...lines) => {
  const s = v.session.state;
  for (const [k, d] of lines) apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.session.settle();
  v.changed(cx);
};
async function moment(cx) {
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
}
// A frame and the moment after it: what it says.
const drawn = (v, cx) => {
  const said = texts(cx.frame(v));
  cx.elapse(0);
  return said;
};
const u = (uuid, text) => [
  'u',
  { type: 'user', uuid, text, images: [], files: [] },
];
const red = said =>
  said.filter(x => /^Not sent|^Not run|^Back in the box/.test(x));
// Lines the log holds by the time a frame is drawn: read, and nobody told yet but the
// ledger (the frame itself asks what arrived: composer.js `takeReturned(cx, true)`).
const shows = (v, ...lines) => {
  const s = v.session.state;
  for (const [k, d] of lines) apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.session.settle();
};
const BUSY = { fixture: 'interrupt.jsonl', until: 172 }; // a turn runs

// A far side whose every send waits until the test answers it.
function world(t, ops = ['user']) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const calls = [];
  const op = cmd => new Promise(resolve => calls.push({ cmd, resolve }));
  farSide({ ops: Object.fromEntries(ops.map(name => [name, op])) });
  const h = {
    st,
    calls,
    fail: i => calls[i].resolve({ ok: false, error: 'no answer (sending)' }),
    ok: i => calls[i].resolve({ ok: true }),
    async asked(n) {
      for (let i = 0; i < 80 && calls.length < n; i += 1) await flush();
      assert.equal(calls.length, n, 'the far side was asked');
    },
    // Typed and Enter; over when the far side has the send.
    async enter({ v, cx }, text) {
      if (text !== null) types(v, cx, text);
      const n = calls.length;
      const going = v.composer.submit(cx, { person: true });
      await cx.settle();
      await h.asked(n + 1);
      return { going, uuid: calls[n].cmd.uuid, n };
    },
    // …and that send gets no answer.
    async noAnswer({ cx }, sent) {
      h.fail(sent.n);
      await sent.going;
      await cx.settle();
    },
  };
  return h;
}

test('12H2: a copy he deleted himself, of a message that arrived after all: the same words typed again are his words, and stay', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'continue');
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), 'continue', 'its copy is back in the box');
  // He takes the copy out himself; then the log shows that it arrived.
  types(v, cx, '');
  drawn(v, cx);
  await moment(cx);
  reads(v, cx, u(a.uuid, 'continue'));
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.session.sent.get(a.uuid).log, 'shown');
  // The same word typed anew is no copy of that message.
  types(v, cx, 'continue');
  drawn(v, cx);
  await moment(cx);
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'continue', 'not cut as the copy of the one that arrived');
  // …and with a line under it, all of it is sent.
  const b = await h.enter(pane, 'continue\nand run the tests');
  assert.equal(h.calls[b.n].cmd.text, 'continue\nand run the tests');
  assert.notEqual(b.uuid, a.uuid);
});

test('12H2: …while the message is not over, the text as it was has its mark again (his undo)', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const a = await h.enter(pane, 'continue');
  await h.noAnswer(pane, a);
  types(v, cx, 'continue!');
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.copyOf(a.uuid) ?? null, null);
  types(v, cx, 'continue');
  drawn(v, cx);
  await moment(cx);
  assert.ok(v.composer.copyOf(a.uuid), 'the copy is the message again');
  assert.equal(v.session.sent.get(a.uuid).box, true);
});

test('12H4: a send fails for a message the log gave back: no "Not sent", whichever came first', async t => {
  for (const first of ['the give-back', 'the failure']) {
    const h = world(t);
    const pane = await realPane(BUSY);
    const { v, cx } = pane;
    const a = await h.enter(pane, 'waits and comes back');
    const back = [u(a.uuid, 'waits and comes back'), ['c', lifecycle(a.uuid, 'cancelled')]];
    if (first === 'the give-back') {
      reads(v, cx, ...back);
      await moment(cx);
      await h.noAnswer(pane, a);
    } else {
      // (The log holds it, and nobody was told yet but the ledger: the frame lands it.)
      shows(v, ...back);
      await h.noAnswer(pane, a);
    }
    drawn(v, cx);
    await moment(cx);
    assert.equal(v.composer.text(), 'waits and comes back', `${first} first: the words are in the box once`);
    assert.deepEqual(red(drawn(v, cx)), [], `${first} first: no red line`);
    assert.equal(v.composer.failed, null);
    v.session.close();
  }
});

test('12H5: a copy whose send got no answer, given back by the log with one typed after it: in the order typed', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  // The first send hangs; the second, typed after it, is taken; then the first gets no answer.
  const a = await h.enter(pane, 'first');
  const b = await h.enter(pane, 'second');
  h.ok(b.n);
  await b.going;
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), 'first');
  // The log: both had arrived, and a Stop gave both back.
  reads(
    v,
    cx,
    u(a.uuid, 'first'),
    u(b.uuid, 'second'),
    ['c', lifecycle(a.uuid, 'cancelled')],
    ['c', lifecycle(b.uuid, 'cancelled')]
  );
  await moment(cx);
  drawn(v, cx);
  await moment(cx);
  assert.equal(v.composer.text(), 'first\nsecond');
});

// 12T5: what comes back into the box after a send that failed is shown as it was typed
// (`was`): only words that were not typed so (a paste behind its token) go in as a
// token. A "!" line with a file is words to Enter and begins as a shell line does:
// without what was typed it came back as "[Pasted text #1]". (Found with a lone "!",
// which Enter sent as words then: a shell line with no command, it sends nothing now.)
test('12T5: a "!" line with a file went to Claude as words and got no answer: back in the box as he typed it, no token of a paste, and Enter sends it under its name', async t => {
  const h = world(t);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.files = [{ name: 'a.txt', path: '/w/a.txt', there: Promise.resolve('/there/a.txt') }];
  const a = await h.enter(pane, '!see');
  assert.equal(h.calls[a.n].cmd.text, '!see');
  await h.noAnswer(pane, a);
  assert.equal(v.composer.text(), '!see', 'as he typed it');
  assert.equal(v.composer.mode, 'bash', 'and the box shows what it begins as');
  assert.deepEqual(red(drawn(v, cx)), ['Not sent: no answer (sending)']);
  await moment(cx);
  const b = await h.enter(pane, null);
  assert.deepEqual([h.calls[b.n].cmd.text, b.uuid], ['!see', a.uuid]);
});

// Found writing 12T5 (12T7): shown as typed above words typed since, the
// "!" line made a "!" line of those words (what `asMessage` folds a token for, and what
// `withAbove` keeps a kept "!" line from: "only where it is all the box holds").
test('12T5: …and where he typed since, the "!" that comes back above his words makes no shell line of them: Enter sends words to Claude', async t => {
  const h = world(t, ['user', 'bash']);
  const pane = await realPane(BUSY);
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.files = [{ name: 'a.txt', path: '/w/a.txt', there: Promise.resolve('/there/a.txt') }];
  const a = await h.enter(pane, '!see');
  types(v, cx, 'and the tests');
  await h.noAnswer(pane, a);
  assert.equal(v.composer.said(), '!see\nand the tests');
  assert.notEqual(v.composer.mode, 'bash', 'no "!" line');
  drawn(v, cx);
  await moment(cx);
  const b = await h.enter(pane, null);
  const { op, text } = h.calls[b.n].cmd;
  assert.deepEqual([op, text], ['user', '!see\nand the tests']);
});
