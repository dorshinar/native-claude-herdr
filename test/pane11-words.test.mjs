// tools/test.sh node test/pane11-words.test.mjs
// A "no" on a card takes the words in the box with it (the box, what was pasted into it
// and the kept draft are emptied), before the answer is sent. When the answer did not get
// through (the link down as he answers after opening the lid, a call the app dropped)
// the card came back with "Answer not sent" and the words were nowhere; Esc did the same
// to a draft that stood in the box. And what was typed or picked on a question card or
// in a form went when the log brought a line while the answer was out. Nothing typed is
// lost by a failed answer: the words are back where they were.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  askingPane,
  holdClock,
  logged,
  settled,
  storage,
} from './stubs/pane.mjs';

holdClock();

const WORDS = 'no: do it in smaller steps, first the parser, then the tests';
const PASTED = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n');
const REFUSED = { ok: false, error: 'the socket closed' };

// A pane at a card whose answer the test lets through or not: `answer(reply)`.
async function asking(more = {}) {
  let answer = null;
  const pane = await askingPane({
    ...more,
    far: { ops: { respond: () => new Promise(resolve => (answer = resolve)) } },
  });
  pane.v.changed(pane.cx); // (a form's fields are made when its card arrives)
  pane.draw();
  pane.cx.elapse(1000); // (the card's first moment is over)
  return Object.assign(pane, {
    async answer(reply) {
      for (let i = 0; i < 300 && !answer; i += 1) await settled(1);
      answer?.(reply);
      answer = null;
      await pane.cx.settle();
      await settled();
    },
  });
}

test('6R2 a "no" with words whose answer did not get through: the card is back, and the words are in the box', async () => {
  const pane = await asking();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '', 'the words went with the answer');
  assert.equal(pane.open(), false);
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true, 'the card is back');
  assert.match(v.error, /^Answer not sent: the socket closed/);
  assert.equal(c.text(), WORDS, 'with the words');
  // Answered again, they go as before (the card that came back is past its first
  // moment again: 26H3).
  cx.elapse(1000);
  c.submit(cx, { person: true });
  await pane.answer({ ok: true });
  assert.equal(pane.answers().length, 2);
  assert.ok(pane.answers()[1].message.endsWith(WORDS));
  assert.equal(c.text(), '');
});

test('6R2 the words that came back are the kept draft at once, not at the next second of the clock', async t => {
  const kept = storage();
  t.after(() => kept.end());
  const pane = await asking();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  // (Run alone, the app that keeps files has no sender in its folder: the answer has
  // failed by itself, and there is none to let through.)
  await pane.answer(REFUSED);
  await going;
  await kept.app.settled();
  assert.match(v.error, /^Answer not sent: /);
  assert.equal(c.text(), WORDS);
  assert.equal(kept.get('draft:t'), WORDS);
});

test('6R2 the words come back as they stood: a folded paste as its token, above what was typed since', async () => {
  const pane = await asking();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText('no, run this instead: ', cx);
  c.input.replace(PASTED);
  c.input.say('change', {});
  const typed = 'no, run this instead: [Pasted text #1 +20 lines]';
  assert.equal(c.text(), typed);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '');
  assert.equal(c.pastes.size, 0);
  // (He goes on typing while the answer is out.)
  c.setText('and then', cx);
  await pane.answer(REFUSED);
  await going;
  assert.equal(c.text(), `${typed}\nand then`);
  assert.equal(c.pastes.get(1), PASTED, 'the paste is behind its token again');
  assert.ok(c.said().includes(PASTED));
});

test('6R2 Esc on a card with a draft in the box: the draft is back when the "no" did not get through', async () => {
  const pane = await asking();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText('a draft for later', cx);
  v.escape(cx);
  await settled();
  assert.equal(c.text(), '');
  await pane.answer(REFUSED);
  assert.equal(pane.open(), true);
  assert.equal(c.text(), 'a draft for later');
});

test('6R2 an answer that got through keeps the words: the box stays empty', async () => {
  const pane = await asking();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await pane.answer({ ok: true });
  await going;
  assert.equal(c.text(), '');
  assert.equal(pane.open(), false);
  assert.equal(v.error, null);
});

test('6R2 a "no" whose reply was lost while the log shows the call denied: the words arrived, and are not in the box a second time', async () => {
  const pane = await asking();
  const { v, cx, ask } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  // The log's own copies: the answer, and what Claude Code made of the call.
  logged(v, cx, 'u', {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: ask.id,
      response: { behavior: 'deny' },
    },
  });
  logged(v, cx, 'c', {
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: ask.toolId,
          is_error: true,
          content: `The user doesn't want to proceed with this tool use. The tool use was rejected. The user said:\n${WORDS}`,
        },
      ],
    },
  });
  assert.equal(v.session.state.tools.get(ask.toolId).state, 'denied');
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), false);
  assert.equal(c.text(), '');
});

test('6R2 a "no" whose question is gone when the answer fails (Claude Code ended): the words are back, and a line says why', async () => {
  const pane = await asking();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  await pane.answer(REFUSED);
  await going;
  assert.equal(
    pane.open(),
    false,
    'no card comes back for a Claude Code that is gone'
  );
  assert.equal(c.text(), WORDS);
  assert.match(v.error, /^Not answered: .*back in the box/);
});

test('6R2 a question card keeps what was picked and typed when the log brings a line while its answer is out, and the answer fails', async () => {
  const pane = await asking({ fixture: 'question.jsonl', until: 117 });
  const { v, cx, ask } = pane;
  const c = v.composer;
  // (Two questions: the second is answered by a pick, the first by the words.)
  v.asks.pickOption(ask, 1, 0, cx);
  c.setText('neither: use the third way', cx);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '', 'the words went to the card as its answer');
  assert.equal(pane.open(), false);
  // (Any line of the log: an agent in the background says something.)
  logged(v, cx, 'c', { type: 'system', subtype: 'status', status: null });
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true);
  const st = v.asks.state(ask);
  assert.equal(
    st.other.get(0),
    'neither: use the third way',
    'the typed answer is on the card'
  );
  assert.deepEqual(st.picked.get(1), [0], 'and the pick');
  assert.equal(c.text(), '', 'the words are on the card, not in the box a second time');
});

test("6R2 a form keeps its fields' text when the log brings a line while its answer is out, and the answer fails", async () => {
  const pane = await asking({ fixture: 'elicitation.jsonl', until: Infinity });
  const { v, cx, ask } = pane;
  const before = v.asks.state(ask);
  const [key] = [...before.inputs.keys()];
  const field = before.inputs.get(key);
  field.set_value('half an answer, typed with care');
  const going = v.asks.submitForm(ask, cx);
  await settled();
  assert.equal(pane.open(), false);
  logged(v, cx, 'c', { type: 'system', subtype: 'status', status: null });
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true);
  const st = v.asks.state(ask);
  assert.equal(st.inputs.get(key), field, 'the same field');
  assert.equal(field.value(), 'half an answer, typed with care');
  assert.notEqual(field.released, true);
  // Answered for good, what it held is let go.
  const again = v.asks.submitForm(ask, cx);
  await pane.answer({ ok: true });
  await again;
  assert.equal(v.asks.held.has(ask.id), false);
  assert.equal(field.released, true);
});
