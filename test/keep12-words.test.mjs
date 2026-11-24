// tools/test.sh node test/keep12-words.test.mjs
// 7R2: the words of a "no" leave the box when the answer is sent, and until the answer
// got through (or failed and brought them back) they were in the pane's memory alone,
// for up to most of a minute over a link that hangs: a mod loaded again or an app that
// quit in that time lost them. The same for words typed for one question of several,
// which stay on the card until the last is answered. They are kept beside the draft as
// a message on its way is, and the next pane of the conversation has them in its box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  holdClock,
  logged,
  realPane,
  settled,
  storage,
  unsent,
} from './stubs/pane.mjs';

const { appHome } = await import('herdr');

holdClock();

const WORDS = 'no: do it in smaller steps, first the parser, then the tests';
const PASTED = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n');
const REFUSED = { ok: false, error: 'the socket closed' };

// A pane at a card whose answer the test lets through or not (`answer(reply)`), in an
// app that keeps files: `kept` is what it keeps.
async function asking(t, more = {}) {
  const kept = storage();
  t.after(() => kept.end());
  // (The app's folder of a test that keeps files has no sender: put there, or every
  // answer fails by itself.)
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  let answer = null;
  const pane = await askingPane({
    ...more,
    far: { ops: { respond: () => new Promise(resolve => (answer = resolve)) } },
  });
  t.after(() => pane.v.session.close());
  pane.v.changed(pane.cx);
  pane.draw();
  pane.cx.elapse(1000); // (the card's first moment is over)
  return Object.assign(pane, {
    kept,
    c: pane.v.composer,
    // What is kept beside the draft, as the next pane would read it.
    beside: () => JSON.parse(kept.get('sending:t') ?? '[]'),
    async answer(reply) {
      for (let i = 0; i < 300 && !answer; i += 1) await settled(1);
      assert.ok(answer, 'an answer is out');
      answer(reply);
      answer = null;
      await pane.cx.settle();
      await settled();
    },
  });
}

test('while a "no" with words is out, the words are kept beside the draft; once the answer got through, no longer', async t => {
  const pane = await asking(t);
  const { v, cx, c, kept } = pane;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '', 'the words went with the answer');
  assert.deepEqual(pane.beside(), [{ text: WORDS, was: WORDS, card: true }]);
  await kept.app.settled();
  assert.deepEqual(
    JSON.parse(kept.app.file(`sending-${v.slot}`)),
    [{ text: WORDS, was: WORDS, card: true }],
    'in its file'
  );
  await pane.answer({ ok: true });
  await going;
  assert.deepEqual(pane.beside(), [], 'Claude Code has them');
  assert.equal(c.text(), '');
  assert.equal(v.error, null);
});

test('…and when the answer failed they are the draft again, not kept twice', async t => {
  const pane = await asking(t);
  const { cx, c, kept } = pane;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  await pane.answer(REFUSED);
  await going;
  assert.equal(c.text(), WORDS);
  assert.equal(kept.get('draft:t'), WORDS);
  assert.deepEqual(pane.beside(), []);
});

test('a paste folded into the words is kept written out, with the words as the box showed them', async t => {
  const pane = await asking(t);
  const { cx, c } = pane;
  c.setText('no, run this instead: ', cx);
  c.input.replace(PASTED);
  c.input.say('change', {});
  const typed = 'no, run this instead: [Pasted text #1 +20 lines]';
  assert.equal(c.text(), typed);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.deepEqual(pane.beside(), [
    { text: `no, run this instead: ${PASTED}`, was: typed, card: true },
  ]);
  await pane.answer({ ok: true });
  await going;
});

test('the pane that opens after the app ended with a "no" out has the words in its box, and a line says so', async t => {
  const pane = await asking(t);
  const { cx, c, kept } = pane;
  c.setText(WORDS, cx);
  c.submit(cx, { person: true }); // (never answered: the app ends first)
  await settled();
  await kept.app.settled();
  assert.equal(c.text(), '');
  // The next pane of the conversation, over what the files hold. (The app ended: the
  // first pane runs no more. One that did would still hold the words out itself.)
  pane.v.session.close();
  farSide();
  const next = await realPane();
  t.after(() => next.v.session.close());
  assert.equal(next.v.composer.text(), WORDS);
  assert.match(
    next.v.error,
    /^Back in the box: the pane closed while these words were your answer/
  );
  assert.equal(
    unsent(next.v.session),
    null,
    'no message to send again under its old name'
  );
  assert.equal(kept.get('sending:t'), undefined, 'the draft has them now');
  assert.equal(kept.get('draft:t'), WORDS);
  // The line goes with the words.
  next.v.composer.setText('', next.cx);
  assert.equal(next.v.error, null);
});

test('words typed for one question of two stay on the card and are kept until the card is answered', async t => {
  const pane = await asking(t, { fixture: 'question.jsonl', until: 117 });
  const { v, cx, c, ask } = pane;
  c.setText('neither: use the third way', cx);
  await c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '', 'the words are on the card');
  assert.equal(v.asks.state(ask).other.get(0), 'neither: use the third way');
  assert.equal(pane.open(), true, 'which still waits for its second question');
  assert.deepEqual(pane.beside(), [
    {
      text: 'neither: use the third way',
      was: 'neither: use the third way',
      card: true,
    },
  ]);
  // Other words for the same question replace them: one copy is kept, the newer.
  c.setText('placeholder', cx);
  v.asks.state(ask).other.delete(0);
  await c.submit(cx, { person: true });
  assert.deepEqual(
    pane.beside().map(m => m.text),
    ['placeholder']
  );
  // The second question is picked and the card sent: the answer has the words.
  v.asks.pickOption(ask, 1, 0, cx);
  const going = v.asks.submitQuestions(ask, cx);
  await settled();
  assert.deepEqual(
    pane.beside().map(m => m.text),
    ['placeholder'],
    'kept while the answer is out'
  );
  await pane.answer({ ok: true });
  assert.equal(await going, true);
  assert.deepEqual(pane.beside(), []);
  // (16R2: the words that were replaced went with no answer, and are the box's again.)
  assert.equal(c.text(), 'neither: use the third way');
});

test('a question card that Claude Code takes back with typed words on it: the words are in the box again, with a line', async t => {
  const pane = await asking(t, { fixture: 'question.jsonl', until: 117 });
  const { v, cx, c, ask, kept } = pane;
  c.setText('neither: use the third way', cx);
  await c.submit(cx, { person: true });
  assert.equal(c.text(), '');
  c.setText('typed since', cx);
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: ask.id });
  assert.equal(pane.open(), false);
  assert.equal(c.text(), 'neither: use the third way\ntyped since');
  assert.match(v.error, /^Not answered: .*back in the box/);
  assert.equal(kept.get('draft:t'), 'neither: use the third way\ntyped since');
  assert.deepEqual(pane.beside(), []);
});

test('the answer of a question card fails and the card is back: the words stay on it, and stay kept', async t => {
  const pane = await asking(t, { fixture: 'question.jsonl', until: 117 });
  const { v, cx, c, ask } = pane;
  v.asks.pickOption(ask, 1, 0, cx);
  c.setText('neither: use the third way', cx);
  const going = c.submit(cx, { person: true });
  await settled();
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true);
  assert.equal(v.asks.state(ask).other.get(0), 'neither: use the third way');
  assert.equal(c.text(), '', 'on the card, not in the box a second time');
  assert.deepEqual(
    pane.beside().map(m => m.text),
    ['neither: use the third way']
  );
});
