// tools/test.sh node test/box14-form.test.mjs
// 8H1 (b), 8W1: a form whose answer failed with no card coming back gave what was typed
// in its fields to the box by a copy of `wordsBack` that lacked its rule "the log shows
// that the answer arrived". Where the answer arrived and only its reply was lost, the
// pane said "Not answered: Claude Code no longer waits for this answer. What you typed
// in the form is back in the box.": the person read "Not answered" and sent the fields
// again, as a message. The form goes through `wordsBack` now: where the log's copy of
// the answer is this form's own, nothing comes back and nothing is said (as after a
// plain click); where the log shows another answer, the fields come back and the line
// says what is true.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { askingPane, holdClock, logged, settled } from './stubs/pane.mjs';

holdClock();

const REFUSED = { ok: false, error: 'the socket closed' };
const ANSWERED =
  'This question was answered, perhaps not by this form. What you typed in it is back in the box: look above before sending it.';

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

test('a form whose answer arrived while its reply was lost: nothing is said, and nothing goes to the box', async t => {
  const pane = await form(t);
  const { v, cx, c, ask } = pane;
  pane.fill(FIELDS);
  c.setText('a draft', cx);
  const going = v.asks.submitForm(ask, cx);
  await settled();
  // The daemon wrote the answer to Claude Code and logged it; its "ok" never came.
  const [sent] = pane.answers();
  assert.equal(sent.content.summary, FIELDS.summary);
  echoed(pane, JSON.parse(JSON.stringify(sent)));
  await pane.answer(REFUSED);
  await going;
  assert.equal(pane.open(), false, 'no card to fill in again');
  assert.equal(v.error, null);
  assert.equal(c.text(), 'a draft');
});

test('a form that another answer closed while its own was lost: the fields are in the box, and the line says the question was answered', async t => {
  for (const other of [
    { action: 'cancel' },
    {
      action: 'accept',
      content: { summary: 'typed in another pane', priority: 'low' },
    },
  ]) {
    const pane = await form(t);
    const { v, cx, c, ask } = pane;
    pane.fill(FIELDS);
    c.setText('a draft', cx);
    const going = v.asks.submitForm(ask, cx);
    await settled();
    echoed(pane, other);
    await pane.answer(REFUSED);
    await going;
    assert.equal(pane.open(), false);
    assert.equal(c.text(), `${FIELDS.summary}\n${FIELDS.email}\na draft`);
    assert.equal(v.error, ANSWERED);
    v.session.close();
  }
});

test("…and where the log's copy of the answer does not hold what was sent (a log line with no answer in it)", async t => {
  const pane = await form(t);
  const { v, cx, c, ask } = pane;
  pane.fill(FIELDS);
  const going = v.asks.submitForm(ask, cx);
  await settled();
  echoed(pane, undefined);
  await pane.answer(REFUSED);
  await going;
  assert.equal(c.text(), `${FIELDS.summary}\n${FIELDS.email}`);
  assert.equal(v.error, ANSWERED);
});

test('a form that Claude Code took back while its answer was lost still says "Not answered"', async t => {
  const pane = await form(t);
  const { v, cx, c, ask } = pane;
  pane.fill(FIELDS);
  const going = v.asks.submitForm(ask, cx);
  await settled();
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: ask.id });
  await pane.answer(REFUSED);
  await going;
  assert.equal(c.text(), `${FIELDS.summary}\n${FIELDS.email}`);
  assert.equal(
    v.error,
    'Not answered: Claude Code no longer waits for this answer. What you typed in the form is back in the box.'
  );
});

test('what was typed in a form goes into the box as a message: a field that begins as a shell line is no "!" line there', async t => {
  const pane = await form(t);
  const { v, cx, c, ask } = pane;
  pane.fill({ summary: '!rm -rf build fails with EBUSY' });
  c.setText('a draft', cx);
  c.input.set_selected_range({ start: 2, end: 7 });
  const going = v.asks.submitForm(ask, cx);
  await settled();
  echoed(pane, { action: 'decline' });
  await pane.answer(REFUSED);
  await going;
  assert.equal(c.said(), '!rm -rf build fails with EBUSY\na draft');
  assert.match(c.text(), /^\[Pasted text #1 \+1 lines\]\na draft$/);
  const { start, end } = c.input.selected_range();
  assert.equal(
    c.text().slice(start, end),
    'draft',
    'what was selected still is'
  );
});

test('the line that Claude Code waits no more is written once in asks.js', () => {
  const source = fs.readFileSync(
    new URL('../mod/asks.js', import.meta.url),
    'utf8'
  );
  assert.equal(
    source.split('Claude Code no longer waits for this answer').length - 1,
    1
  );
});
