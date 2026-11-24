// tools/test.sh node test/card23-form.test.mjs
// 23R1: a server's form (an MCP elicitation) is a record of fields with no maximum, and
// its card drew and prepared every one of them at every frame: 1,000 fields were 39 to
// 49 ms a frame, 10,000 fields 450 ms and 235 ms more in `changed`. The pane stopped
// drawing while the card was open, and again at every start, so the form could not even
// be declined. A card now holds so much of a form whatever its size (askwords.js `FORM`):
// forty fields, two hundred choices over all of them, so many characters of a title, a
// description, a choice. A form with more fields or choices than that is listed, not
// filled in (23C1: the choices too): nothing is sent for what the person was not shown,
// so it can only be declined here, and the card says so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, settled } from './stubs/pane.mjs';
import { click, elements, ids, texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply } = await import('../mod/store.js');
const { FORM, UNSHOWN_SAYS, elicitAnswer, elicitFields, elicitUnshown, isForm } =
  await import('../mod/askwords.js');

const RECORDED = fs
  .readFileSync(
    new URL('../fixtures/elicitation.jsonl', import.meta.url),
    'utf8'
  )
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));

// A real pane at the recorded form, its request changed by `change(request)` before the
// pane reads it: { v, cx, ask, answers(), draw() }.
async function formPane(t, change) {
  const side = farSide({});
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  for (const line of RECORDED) {
    const env = structuredClone(line);
    if (env.s === 6) change(env.d.request);
    apply(v.session.state, env);
  }
  const ask = v.session.state.asks[0];
  return {
    v,
    cx,
    ask,
    draw: () => cx.frame(v),
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
  };
}

// A form of `n` text fields, none of them needed.
const fields = n => request => {
  const props = {};
  for (let i = 0; i < n; i += 1)
    props[`field${i}`] = {
      type: 'string',
      title: `Field ${i}`,
      description: 'one line',
    };
  request.requested_schema.properties = props;
  request.requested_schema.required = [];
  delete request.property_order;
};

// What a drawing costs, in calls of the kit: every element and every call on one.
const cost = root =>
  elements(root).reduce((sum, el) => sum + 1 + el.calls.length, 0);

// The pane's `changed` and three frames: [ms of the slowest step, calls of the last frame].
function spent(pane) {
  let slowest = 0;
  let root = null;
  for (const step of ['changed', 'frame', 'frame', 'frame']) {
    const from = performance.now();
    if (step === 'changed') pane.v.changed(pane.cx);
    else {
      root = pane.draw();
      pane.cx.elapse(50);
    }
    slowest = Math.max(slowest, performance.now() - from);
  }
  return { slowest, calls: cost(root), root };
}

test('23R1: a frame of a form costs no more with 1,000 or 10,000 fields than with forty', async t => {
  const small = spent(await formPane(t, fields(FORM.fields)));
  // (Forty are all there, each a field to type in.)
  assert.equal(
    ids(small.root).filter(id => /-el-el-1-field\d+-box$/.test(id)).length,
    FORM.fields
  );
  for (const n of [FORM.fields + 1, 1000, 10000]) {
    const pane = await formPane(t, fields(n));
    const large = spent(pane);
    assert.ok(
      large.calls <= small.calls,
      `${n} fields: ${large.calls} calls, forty: ${small.calls}`
    );
    // (As it was: 43 to 100 ms a frame at 1,000, 380 ms and 700 ms a frame at 10,000.)
    assert.ok(
      large.slowest < 150,
      `${n} fields: ${Math.round(large.slowest)} ms`
    );
    // …and nothing is made for a field that is not drawn: no input, no stop for Tab.
    assert.equal(pane.v.asks.state(pane.ask).inputs.size, 0);
    assert.equal(elicitFields(pane.ask.request).length, FORM.fields);
    assert.equal(elicitUnshown(pane.ask.request), n - FORM.fields);
  }
});

test('23R1: a form of 10,000 fields says what it does not show, and is declined by its button and by Esc', async t => {
  for (const how of ['button', 'esc']) {
    const pane = await formPane(t, fields(10000));
    const { v, cx, ask } = pane;
    v.changed(cx);
    const root = pane.draw();
    cx.elapse(1000);
    const said = texts(root);
    const line = UNSHOWN_SAYS;
    assert.equal(
      line,
      'This form has more fields or choices than are shown: it can only be declined here. Decline it; to fill it in, go on in a terminal with /terminal and have Claude ask again.'
    );
    assert.ok(said.includes(line), JSON.stringify(said.slice(-12)));
    // Its first fields are named, none is a field to type in, and there is no Send.
    assert.ok(
      said.includes('Field 0') && said.includes(`Field ${FORM.fields - 1}`)
    );
    assert.ok(!said.includes(`Field ${FORM.fields}`));
    const drawn = ids(root);
    assert.ok(
      !drawn.some(id => id.endsWith('-box') && id.includes('-el-')),
      'a field to type in'
    );
    assert.ok(!drawn.includes(`${v.key}-el-${ask.id}-send`), 'a Send button');
    if (how === 'button')
      await click(root, `${v.key}-el-${ask.id}-decline`, cx);
    else v.escape(cx);
    await cx.settle();
    await settled();
    assert.deepEqual(pane.answers(), [
      { action: how === 'button' ? 'decline' : 'cancel' },
    ]);
    assert.equal(v.session.state.asks.length, 0);
  }
});

test('23R1: no door sends an answer for a form with fields that are not shown', async t => {
  const pane = await formPane(t, request => {
    fields(1000)(request);
    // (One the person never saw is needed: no answer of his could hold it.)
    request.requested_schema.required = ['field900'];
  });
  const { v, cx, ask } = pane;
  v.changed(cx);
  pane.draw();
  cx.elapse(1000);
  const line = UNSHOWN_SAYS;
  // The door every yes of a form goes through (its button, Enter in a field).
  await v.asks.submitForm(ask, cx);
  await cx.settle();
  await settled();
  assert.deepEqual(pane.answers(), []);
  assert.equal(v.session.state.asks[0]?.id, ask.id, 'the card still waits');
  assert.equal(v.asks.state(ask).error, line);
  assert.ok(texts(pane.draw()).includes(line));
  // Enter and a digit on the card, and words sent from the box: nothing goes either.
  for (const key of ['enter', '1', 'y']) v.cardKey({ key, modifiers: {} }, cx);
  await v.asks.answerWithText('fill it in for me', cx);
  await cx.settle();
  await settled();
  assert.deepEqual(pane.answers(), []);
  assert.match(String(v.error), /can only be declined here/);
});

test('23R1: one field with 100,000 choices, a title and a description of 1 MB, an order of 1,000,000 names', async t => {
  const huge = 'x'.repeat(1 << 20);
  const shapes = {
    enum: request => {
      request.requested_schema.properties.priority.enum = Array.from(
        { length: 100000 },
        (_, i) => `p${i}`
      );
      delete request.requested_schema.properties.priority.enumNames;
      request.requested_schema.properties.priority.default = 'p70000';
    },
    oneOf: request => {
      const p = request.requested_schema.properties.priority;
      delete p.enum;
      delete p.enumNames;
      p.oneOf = Array.from({ length: 100000 }, (_, i) => ({
        const: `p${i}`,
        title: `P ${i}`,
      }));
    },
    texts: request => {
      const p = request.requested_schema.properties.summary;
      p.title = huge;
      p.description = huge;
      request.requested_schema.properties.priority.enumNames = [
        huge,
        huge,
        huge,
      ];
    },
    order: request => {
      request.property_order = Array.from(
        { length: 1000000 },
        (_, i) => `no${i}`
      );
    },
  };
  const plain = spent(await formPane(t, () => {}));
  for (const [name, change] of Object.entries(shapes)) {
    const pane = await formPane(t, change);
    const large = spent(pane);
    // (A frame of the recorded form, and what two hundred choices more take. The clock
    // is for a frame that never ends, not for a fast one: 173 ms at load 15.)
    assert.ok(
      large.calls <= plain.calls + FORM.choices * 20,
      `${name}: ${large.calls} calls`
    );
    assert.ok(large.slowest < 500, `${name}: ${Math.round(large.slowest)} ms`);
    for (const text of texts(large.root))
      assert.ok(text.length <= 1000, `${name}: a text of ${text.length}`);
    // All five fields are there. With every choice of them drawn the form is answered
    // here; with choices that are not (23C1) it can only be declined, as one with
    // fields that are not.
    const cut = name === 'enum' || name === 'oneOf';
    assert.equal(
      elicitUnshown(pane.ask.request),
      cut ? 100000 - FORM.choices : 0,
      name
    );
    assert.equal(
      ids(large.root).includes(`${pane.v.key}-el-${pane.ask.id}-send`),
      !cut,
      name
    );
  }
  // Of 100,000 choices so many are a card's, and the card says that it is not all.
  const [, priority] = elicitFields(
    Object.assign(structuredClone(RECORDED[5].d.request), {})
  );
  assert.equal(priority.options.length, 3);
  const many = structuredClone(RECORDED[5].d.request);
  shapes.enum(many);
  const field = elicitFields(many).find(f => f.key === 'priority');
  assert.equal(field.options.length, FORM.choices);
  // (The choice the form began with is not among them: nothing is picked that does
  // not show as picked, and no answer goes without it, as none goes.)
  assert.equal(field.def, undefined);
  const pane = await formPane(t, shapes.enum);
  pane.v.changed(pane.cx);
  assert.ok(texts(pane.draw()).includes(UNSHOWN_SAYS));
});

test('23R1: what a form starts with is a choice that shows, or nothing', () => {
  const req = {
    requested_schema: {
      properties: {
        a: { type: 'string', enum: ['x', 'y'], default: 'z' },
        b: { type: 'boolean', default: 'yes' },
        c: { type: 'boolean', default: false },
        d: { type: 'string', enum: ['x', 'y'], default: 'y' },
      },
    },
  };
  assert.deepEqual(
    elicitFields(req).map(f => [f.key, f.def]),
    [
      ['a', undefined],
      ['b', undefined],
      ['c', false],
      ['d', 'y'],
    ]
  );
  // What is worked out of a request is the same list while the request stands.
  assert.equal(elicitFields(req), elicitFields(req));
  assert.equal(isForm({ kind: 'elicitation', request: req }), true);
  assert.deepEqual(
    elicitAnswer(elicitFields(req), new Map([['d', 'y']])).content,
    { d: 'y' }
  );
});
