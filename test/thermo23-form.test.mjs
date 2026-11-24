// tools/test.sh node test/thermo23-form.test.mjs
// 23C1: a card holds forty fields of a server's form and two hundred choices over all of
// them (askwords.js `FORM`), but "can only be declined" asked about the fields alone. A
// list of 200 choices followed by a needed "Priority" of three: Priority drew no choice,
// Send was drawn, and Send said "Priority is needed" for ever; not needed, the answer
// went without the "normal" the form began with. One rule now: a form any part of which
// the card does not draw (a field over the forty, a choice over the two hundred, a choice
// the log cut out) can only be declined, and the card says so in one sentence.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, settled } from './stubs/pane.mjs';
import { click, ids, texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply } = await import('../mod/store.js');
const { FORM, UNSHOWN_SAYS, elicitFields, elicitUnshown } =
  await import('../mod/askwords.js');

const RECORDED = fs
  .readFileSync(
    new URL('../fixtures/elicitation.jsonl', import.meta.url),
    'utf8'
  )
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));

// A real pane at the recorded form with `properties` and `required` in place of its own.
async function formPane(t, properties, required = []) {
  const side = farSide({});
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  for (const line of RECORDED) {
    const env = structuredClone(line);
    if (env.s === 6) {
      env.d.request.requested_schema.properties = properties;
      env.d.request.requested_schema.required = required;
      delete env.d.request.property_order;
    }
    apply(v.session.state, env);
  }
  const ask = v.session.state.asks[0];
  v.changed(cx);
  cx.frame(v);
  cx.elapse(1000);
  return {
    v,
    cx,
    ask,
    st: v.asks.state(ask),
    draw: () => cx.frame(v),
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
  };
}

const zone = n => ({
  type: 'string',
  title: 'Time zone',
  enum: Array.from({ length: n }, (_, i) => `zone-${i}`),
});
const PRIORITY = {
  type: 'string',
  title: 'Priority',
  enum: ['low', 'normal', 'high'],
  default: 'normal',
};

// Every door of a form's yes, tried on a form that can only be declined: nothing is
// sent, the card waits and says why, and its Decline answers.
async function onlyDeclined(pane, name) {
  const { v, cx, ask, st } = pane;
  let root = pane.draw();
  assert.ok(elicitUnshown(ask.request) > 0, name);
  assert.ok(texts(root).includes(UNSHOWN_SAYS), `${name}: the card says it`);
  assert.ok(!ids(root).includes(`${v.key}-el-${ask.id}-send`), `${name}: Send`);
  assert.ok(
    !ids(root).some(id => /-el-el-1-(zone|priority)-\d+$/.test(id)),
    `${name}: a choice to click`
  );
  // (What a click on the first choice set, had it been drawn.)
  st.values.set('zone', 'zone-0');
  await v.asks.submitForm(ask, cx);
  for (const key of ['enter', '1', 'y']) v.cardKey({ key, modifiers: {} }, cx);
  await v.asks.answerWithText('fill it in for me', cx);
  await cx.settle();
  await settled();
  assert.deepEqual(pane.answers(), [], name);
  assert.equal(v.session.state.asks[0]?.id, ask.id, `${name}: the card waits`);
  assert.equal(st.error, UNSHOWN_SAYS, name);
  root = pane.draw();
  await click(root, `${v.key}-el-${ask.id}-decline`, cx);
  await cx.settle();
  await settled();
  assert.deepEqual(pane.answers(), [{ action: 'decline' }], name);
}

test('23C1: a list that takes all two hundred choices, then a needed field of three: the form can only be declined, and says so', async t => {
  const pane = await formPane(
    t,
    { zone: zone(FORM.choices), priority: PRIORITY },
    ['zone', 'priority']
  );
  // (Priority has no choice left to draw: Send said "Priority is needed" for ever.)
  const [, priority] = elicitFields(pane.ask.request);
  assert.deepEqual(priority.options, []);
  await onlyDeclined(pane, 'needed');
});

test('23C1: the same with the second field not needed: no answer goes without the "normal" the form began with', async t => {
  const pane = await formPane(
    t,
    { zone: zone(FORM.choices), priority: PRIORITY },
    ['zone']
  );
  // (As it was: Send sent { zone: "zone-0" }.)
  await onlyDeclined(pane, 'not needed');
  // One choice of the three drawn is a list cut as well.
  const one = await formPane(
    t,
    { zone: zone(FORM.choices - 1), priority: PRIORITY },
    ['zone']
  );
  assert.equal(elicitUnshown(one.ask.request), 2);
  await onlyDeclined(one, 'one of three');
});

test('23C1: a list cut alone, by the two hundred or by the log: the form can only be declined', async t => {
  const long = await formPane(t, { zone: zone(FORM.choices + 1) });
  assert.equal(elicitUnshown(long.ask.request), 1);
  await onlyDeclined(long, 'one choice over');
  // (The log's item where the middle of a long list was: the choice the form began
  // with is among those cut.)
  const cut = await formPane(t, {
    zone: {
      type: 'string',
      title: 'Time zone',
      enum: ['zone-0', '… [900 items cut] …', 'zone-901'],
      default: 'zone-450',
    },
  });
  assert.equal(elicitUnshown(cut.ask.request), 900);
  await onlyDeclined(cut, 'cut by the log');
});

test('23C1: a form within both caps is answered here, with what it began with', async t => {
  const pane = await formPane(
    t,
    { zone: zone(FORM.choices - 3), priority: PRIORITY },
    ['zone']
  );
  const { v, cx, ask } = pane;
  assert.equal(elicitUnshown(ask.request), 0);
  let root = pane.draw();
  assert.ok(!texts(root).includes(UNSHOWN_SAYS));
  assert.ok(ids(root).includes(`${v.key}-el-${ask.id}-send`));
  // All three of Priority's choices are there to click, after Time zone's 197.
  assert.equal(
    ids(root).filter(id => /-el-el-1-priority-\d+$/.test(id)).length,
    3
  );
  await click(root, `${v.key}-el-${ask.id}-zone-0`, cx);
  root = pane.draw();
  await click(root, `${v.key}-el-${ask.id}-send`, cx);
  await cx.settle();
  await settled();
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { zone: 'zone-0', priority: 'normal' } },
  ]);
});
