// tools/test.sh node test/rows15-form.test.mjs
// 8C6 (first line): what is typed in a form's fields is on its card and in no other
// place. A form whose answer failed with no card coming back gives it to the box
// (`wordsBack`, test/box14-form.test.mjs); one whose card did come back, to be answered
// again, and was then closed from elsewhere (another pane of the conversation answered,
// Claude Code took its question back or ended) let go of the fields with the card
// (`changed`), and nothing said so. So did a form that was never sent from here. They go
// to the box as the others do, by the same rule: nothing where the log's copy of the
// answer is what this form holds.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock, logged, settled } from './stubs/pane.mjs';

holdClock();

const REFUSED = { ok: false, error: 'the socket closed' };
const ANSWERED =
  'This question was answered, perhaps not by this form. What you typed in it is back in the box: look above before sending it.';
const WAITS_NO_MORE =
  'Not answered: Claude Code no longer waits for this answer. What you typed in the form is back in the box.';

// A pane at the recorded form, its answer let through or not by the test: `answer(reply)`.
async function form(t) {
  let answer = null;
  const pane = await askingPane({
    fixture: 'elicitation.jsonl',
    until: Infinity,
    far: { ops: { respond: () => new Promise(resolve => (answer = resolve)) } },
  });
  t.after(() => pane.v.session.close());
  pane.v.changed(pane.cx); // (a form's fields are made when its card arrives)
  pane.draw();
  pane.cx.elapse(1000);
  const st = pane.v.asks.state(pane.ask);
  return Object.assign(pane, {
    c: pane.v.composer,
    fill(values) {
      for (const [key, text] of Object.entries(values))
        st.inputs.get(key).set_value(text);
    },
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
// The log's copy of an answer Claude Code got for the form (the daemon's own line).
const echoed = ({ v, cx, ask }, response) =>
  logged(v, cx, 'u', {
    type: 'control_response',
    response: { subtype: 'success', request_id: ask.id, response },
  });
const FIELDS = {
  summary: 'the list jumps when a row is added',
  email: 'dor@example.com',
};
// The form sent, its answer refused with the question still open: the card is back.
async function cameBack(t) {
  const pane = await form(t);
  const { v, cx, c, ask } = pane;
  pane.fill(FIELDS);
  c.setText('a draft', cx);
  const going = v.asks.submitForm(ask, cx);
  await settled();
  const [sent] = pane.answers();
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), true, 'the card is back, to answer again');
  assert.equal(c.text(), 'a draft', 'and still holds the fields');
  return { ...pane, sent };
}

test('a form whose card came back after a failed answer, then answered from another pane: the fields are in the box, and a line says so', async t => {
  for (const other of [
    { action: 'cancel' },
    {
      action: 'accept',
      content: { summary: 'typed in another pane', priority: 'low' },
    },
  ]) {
    const pane = await cameBack(t);
    const { v, c } = pane;
    echoed(pane, other);
    assert.equal(pane.open(), false);
    assert.equal(c.text(), `${FIELDS.summary}\n${FIELDS.email}\na draft`);
    assert.equal(v.error, ANSWERED);
    v.session.close();
  }
});

test("…closed by the log's copy of the very answer it holds (it arrived late): nothing goes to the box", async t => {
  const pane = await cameBack(t);
  const { c } = pane;
  echoed(pane, JSON.parse(JSON.stringify(pane.sent)));
  assert.equal(pane.open(), false);
  assert.equal(c.text(), 'a draft');
});

test('…changed on the card since, then closed by the answer that was sent first: what the card holds now comes back', async t => {
  const pane = await cameBack(t);
  const { v, c } = pane;
  pane.fill({ summary: 'the list jumps twice' });
  echoed(pane, JSON.parse(JSON.stringify(pane.sent)));
  assert.equal(c.text(), `the list jumps twice\n${FIELDS.email}\na draft`);
  assert.equal(v.error, ANSWERED);
});

test('a form that was filled in and never sent, taken back by Claude Code or ended with it: the fields are in the box', async t => {
  for (const [k, line] of [
    ['c', ask => ({ type: 'control_cancel_request', request_id: ask.id })],
    ['b', () => ({ type: 'exit', code: 1 })],
  ]) {
    const pane = await form(t);
    const { v, cx, c, ask } = pane;
    pane.fill(FIELDS);
    c.setText('a draft', cx);
    logged(v, cx, k, line(ask));
    assert.equal(pane.open(), false);
    assert.equal(c.text(), `${FIELDS.summary}\n${FIELDS.email}\na draft`, k);
    assert.equal(v.error, WAITS_NO_MORE, k);
    v.session.close();
  }
});

test('a form nobody typed in, closed from elsewhere: nothing for the box, and nothing said', async t => {
  const pane = await form(t);
  const { v, cx, c } = pane;
  c.setText('a draft', cx);
  echoed(pane, { action: 'cancel' });
  assert.equal(pane.open(), false);
  assert.equal(c.text(), 'a draft');
  assert.equal(v.error, null);
});

test('a form answered from here leaves nothing in the box', async t => {
  const pane = await form(t);
  const { v, cx, c, ask } = pane;
  pane.fill(FIELDS);
  c.setText('a draft', cx);
  const going = v.asks.submitForm(ask, cx);
  await settled();
  // (The log's copy comes while the answer is still out, then the daemon's "ok".)
  echoed(pane, JSON.parse(JSON.stringify(pane.answers()[0])));
  await pane.answer({ ok: true });
  await going;
  logged(v, cx, 'c', { type: 'system', subtype: 'status', status: null });
  assert.equal(c.text(), 'a draft');
  assert.equal(v.error, null);
});
