// tools/test.sh node test/keep12-answers.test.mjs
// 7R3: an answer to a question that waits no more (Claude Code took it back, another
// pane answered it) was told "ok" by the daemon: the words of a "no" were taken for
// delivered. The daemon now refuses it with a word of its own (`over`: test_keep12.py),
// and the pane puts the words back and says why, with no card to answer again. Where
// the answer failed and the log shows that the call ran all the same (allowed from
// elsewhere), the words reached nobody and come back too. A form whose answer failed
// with no card coming back says so and gives what was typed in its fields to the box.
// 6T4: a question card answered with typed words whose answer fails with no card
// coming back gives the words to the box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock, logged, settled } from './stubs/pane.mjs';

holdClock();

const WORDS = 'no: do it in smaller steps, first the parser, then the tests';
const REFUSED = { ok: false, error: 'the socket closed' };
// What the daemon answers for a question that waits no more (bridge.py ANSWERED).
const OVER = {
  ok: false,
  error: 'the question was already answered (or taken back)',
  over: true,
};

// A pane at a card whose answer the test lets through or not: `answer(reply)`.
async function asking(t, more = {}) {
  let answer = null;
  const pane = await askingPane({
    ...more,
    far: { ops: { respond: () => new Promise(resolve => (answer = resolve)) } },
  });
  t.after(() => pane.v.session.close());
  pane.v.changed(pane.cx); // (a form's fields are made when its card arrives)
  pane.draw();
  pane.cx.elapse(1000); // (the card's first moment is over)
  return Object.assign(pane, {
    c: pane.v.composer,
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

// The log's own lines: another pane's answer, and what Claude Code made of the call.
const answeredElsewhere = ({ v, cx, ask }, behavior = 'allow') =>
  logged(v, cx, 'u', {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: ask.id,
      response: { behavior },
    },
  });
const ran = ({ v, cx, ask }) =>
  logged(v, cx, 'c', {
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: ask.toolId,
          content: 'ran fine',
          is_error: false,
        },
      ],
    },
  });
const takenBack = ({ v, cx, ask }) =>
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: ask.id });

test('a "no" with words for a question the daemon says is over: no card comes back, the words are in the box, and a line says why', async t => {
  const pane = await asking(t);
  const { v, cx, c, ask } = pane;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '');
  // (The log has not said yet that the question is over: by it the card still waits.)
  assert.equal(v.session.state.waiting.has(ask.id), true);
  await pane.answer(OVER);
  await going;
  assert.equal(pane.open(), false, 'nothing to answer again');
  assert.equal(c.text(), WORDS);
  assert.equal(
    v.error,
    'Not answered: the question was already answered (or taken back). Your words are back in the box.'
  );
  assert.equal(
    v.session.state.tools.get(ask.toolId).feedback ?? null,
    null,
    'the call does not show words that reached nobody'
  );
});

test('a plain yes for a question that is over says so too', async t => {
  const pane = await asking(t);
  const { v } = pane;
  const going = pane.click('allow');
  await pane.answer(OVER);
  await going;
  assert.equal(pane.open(), false);
  assert.equal(
    v.error,
    'Not answered: the question was already answered (or taken back).'
  );
});

test('the answer failed and the call ran all the same (allowed from another pane): the words reached nobody, and are in the box', async t => {
  const pane = await asking(t);
  const { v, cx, c } = pane;
  c.setText(WORDS, cx);
  const going = c.submit(cx, { person: true });
  await settled();
  answeredElsewhere(pane);
  ran(pane);
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), false);
  assert.equal(c.text(), WORDS, 'not lost');
  assert.match(v.error, /^Not answered: .*back in the box/);
});

test('a plain answer that failed while Claude Code took its question back says that it was not answered; one the log shows answered says nothing', async t => {
  const back = await asking(t);
  let going = back.click('allow');
  await settled();
  takenBack(back);
  await back.answer(REFUSED);
  await going;
  assert.equal(back.open(), false);
  assert.equal(back.v.error, 'Not answered: Claude Code no longer waits for this answer.');
  back.v.session.close();
  // The answer arrived and only its reply was lost: the log has it.
  const arrived = await asking(t);
  going = arrived.click('allow');
  await settled();
  answeredElsewhere(arrived);
  await arrived.answer(REFUSED);
  await going;
  assert.equal(arrived.open(), false);
  assert.equal(arrived.v.error, null);
});

test('a form whose answer failed with no card coming back says so, and what was typed in its fields is in the box', async t => {
  for (const reply of [REFUSED, OVER]) {
    const pane = await asking(t, {
      fixture: 'elicitation.jsonl',
      until: Infinity,
    });
    const { v, cx, c, ask } = pane;
    const st = v.asks.state(ask);
    st.inputs.get('summary').set_value('the list jumps when a row is added');
    st.inputs.get('email').set_value('dor@example.com');
    c.setText('a draft', cx);
    const going = v.asks.submitForm(ask, cx);
    await settled();
    assert.equal(pane.open(), false);
    if (reply === REFUSED) takenBack(pane);
    await pane.answer(reply);
    await going;
    assert.equal(pane.open(), false, 'no card to fill in again');
    assert.equal(
      c.text(),
      'the list jumps when a row is added\ndor@example.com\na draft'
    );
    assert.match(
      v.error,
      /^Not answered: .* What you typed in the form is back in the box\.$/
    );
    v.session.close();
  }
});

test('a form whose answer failed and whose card is back keeps its fields: nothing goes to the box', async t => {
  const pane = await asking(t, {
    fixture: 'elicitation.jsonl',
    until: Infinity,
  });
  const { v, cx, c, ask } = pane;
  v.asks.state(ask).inputs.get('summary').set_value('the list jumps');
  const going = v.asks.submitForm(ask, cx);
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true);
  assert.equal(c.text(), '');
  assert.equal(
    v.asks.state(ask).inputs.get('summary').value(),
    'the list jumps'
  );
  assert.match(v.error, /^Answer not sent: /);
});

test('6T4 a question card answered with typed words, the answer failing and no card coming back: the words are in the box', async t => {
  for (const reply of [REFUSED, OVER]) {
    const pane = await asking(t, { fixture: 'question.jsonl', until: 117 });
    const { v, cx, c, ask } = pane;
    // (Two questions: the second is answered by a pick, the first by the words.)
    v.asks.pickOption(ask, 1, 0, cx);
    c.setText('neither: use the third way', cx);
    const going = c.submit(cx, { person: true });
    await settled();
    assert.equal(c.text(), '', 'the words went to the card as its answer');
    c.setText('typed since', cx);
    if (reply === REFUSED) takenBack(pane);
    await pane.answer(reply);
    await going;
    assert.equal(pane.open(), false);
    assert.equal(c.text(), 'neither: use the third way\ntyped since');
    assert.match(v.error, /^Not answered: .*back in the box/);
    v.session.close();
  }
});

test('6T4 the same card sent by its own button after the words were typed: they come back as well', async t => {
  const pane = await asking(t, { fixture: 'question.jsonl', until: 117 });
  const { v, cx, c, ask } = pane;
  c.setText('neither: use the third way', cx);
  await c.submit(cx, { person: true }); // (the second question is still open: nothing is sent)
  v.asks.pickOption(ask, 1, 0, cx);
  const going = v.asks.submitQuestions(ask, cx);
  await settled();
  takenBack(pane);
  await pane.answer(REFUSED);
  assert.equal(await going, false);
  assert.equal(pane.open(), false);
  assert.equal(c.text(), 'neither: use the third way');
});
