// tools/test.sh node test/w23-caps.test.mjs
// 23T5: the caps pass 23's fixes added were held by tests that give them a hundred
// times too much: each moved by one, or a slice by one, lived. Here each stands at its
// own edge (the lens' two tests, /tmp/p23-testsjs/s/test/p23t-card.test.mjs, fitted to
// the form's caps as they are now, and the rest):
//   asks.js  the forty lines of what a permission card does not hold: the one that
//            warns and thirty-nine fields, every field drawn or counted, none twice;
//   askwords.js FORM: choices 200, title 200, description 600, choice 80, key 80,
//            order 10,000: the value at the cap is whole, one over is cut or counted;
//   transport.js QUICK 3, EMPTY_MS 500: a reader that says "nothing" at once is asked
//            four times at once, then once every half second, to the millisecond.
// (rowparts.js `colourChars`: test/w23-caps-colour.test.mjs, which needs a row's view.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { askingPane, flush, holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { FORM, elicitFields, elicitUnshown } =
  await import('../mod/askwords.js');

test('23T5: forty lines exactly: the one that warns and thirty-nine fields, and the count is of the rest', async t => {
  const pane = await askingPane({});
  t.after(() => pane.v.session.close());
  for (let i = 0; i < 100; i += 1) pane.ask.request.input[`field${i}`] = i;
  pane.ask.request.input.dangerouslyDisableSandbox = true;
  pane.cx.frame(pane.v);
  pane.cx.elapse(1000);
  const said = texts(pane.cx.frame(pane.v));
  const fields = said.filter(text => /^field\d+: \d+$/.test(text));
  const counted = said.find(text => /more fields? of this call/.test(text));
  assert.equal(
    counted,
    '61 more fields of this call are not shown. Allowing covers them too.'
  );
  assert.equal(fields.length, 39, 'the fields drawn');
  assert.equal(
    fields.length + 61,
    100,
    'every field is drawn or counted, none twice'
  );
  assert.equal(new Set(fields).size, 39);
});

const form = (properties, more = {}) => ({
  requested_schema: { type: 'object', properties },
  ...more,
});

test("23T5: a field's name in the ids of its elements: whole up to eighty characters, short and its own past that", () => {
  assert.equal(FORM.key, 80);
  const at = 'k'.repeat(80);
  const over = 'k'.repeat(81);
  const fields = elicitFields(
    form({ [at]: { type: 'string' }, [over]: { type: 'string' } })
  );
  assert.equal(fields[0].id, at, 'eighty: as it is');
  assert.equal(fields[1].id, `${at}…#1`, 'eighty-one: cut, with its place');
  // The lens' test: two names of 100,000 characters that differ at their end.
  const long = 'k'.repeat(100000);
  const two = elicitFields(
    form({ [long]: { type: 'string' }, [`${long}2`]: { type: 'string' } })
  );
  assert.equal(two.length, 2);
  assert.ok(
    two.every(f => f.id.length < 100),
    `${two.map(f => f.id.length)}`
  );
  assert.notEqual(two[0].id, two[1].id);
  assert.equal(two[0].key, long, 'the answer goes by the whole name');
});

test('23T5: two hundred choices are a form answered here; the two hundred and first makes it one that is declined', () => {
  assert.equal(FORM.choices, 200);
  const list = n => ({
    type: 'string',
    enum: Array.from({ length: n }, (_, i) => `c${i}`),
  });
  const at = form({ zone: list(200) });
  assert.equal(elicitFields(at)[0].options.length, 200);
  assert.equal(elicitUnshown(at), 0);
  const over = form({ zone: list(201) });
  assert.equal(elicitFields(over)[0].options.length, 200);
  assert.equal(elicitUnshown(over), 1);
  // Over all its fields together.
  const split = form({ a: list(150), b: list(50) });
  assert.equal(elicitUnshown(split), 0);
  assert.equal(elicitUnshown(form({ a: list(150), b: list(51) })), 1);
});

test('23T5: a title of 200 characters, a description of 600, a choice of 80 are whole; one more and each ends in an ellipsis at its cap', () => {
  assert.deepEqual([FORM.title, FORM.description, FORM.choice], [200, 600, 80]);
  const field = (title, description, choice) =>
    elicitFields(
      form({
        f: { type: 'string', title, description, enum: [choice, 'other'] },
      })
    )[0];
  const whole = field('t'.repeat(200), 'd'.repeat(600), 'c'.repeat(80));
  assert.equal(whole.title, 't'.repeat(200));
  assert.equal(whole.description, 'd'.repeat(600));
  assert.equal(whole.options[0].label, 'c'.repeat(80));
  const cut = field('t'.repeat(201), 'd'.repeat(601), 'c'.repeat(81));
  assert.equal(cut.title, `${'t'.repeat(199)}…`);
  assert.equal(cut.description, `${'d'.repeat(599)}…`);
  assert.equal(cut.options[0].label, `${'c'.repeat(79)}…`);
  // (What is answered is the choice itself, whole.)
  assert.equal(cut.options[0].value, 'c'.repeat(81));
});

test("23T5: the server's order of the fields is read up to its ten thousandth name, and no further", () => {
  assert.equal(FORM.order, 10000);
  const properties = { a: { type: 'string' }, b: { type: 'string' } };
  const junk = n => Array.from({ length: n }, (_, i) => `no-field-${i}`);
  const keys = order =>
    elicitFields(form(properties, { property_order: order })).map(f => f.key);
  assert.deepEqual(
    keys([...junk(9999), 'b']),
    ['b', 'a'],
    'the ten thousandth name is read'
  );
  assert.deepEqual(
    keys([...junk(10000), 'b']),
    ['a', 'b'],
    'the one after it is not'
  );
});

// A pane whose read loop runs against a reader that says "nothing" at once, every time
// (`nothing(call)`: its answer), from a moment the test names: the reads asked for.
const START = [
  ['b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }],
  ['c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' }],
  ['c', { type: 'system', subtype: 'session_state_changed', state: 'idle' }],
].map(([k, d], i) => ({ s: i + 1, t: 1, k, d }));
const NEVER = new Promise(() => {});
async function reading(t, tail) {
  const { v, cx } = await realPane();
  const s = v.session;
  t.after(() => s.close());
  s.link = 'connecting';
  const reads = [];
  farSide({
    bridge: {
      ensure: () => ({
        started: false,
        meta: { state: 'idle', session_id: 'S' },
      }),
      status: () => ({
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      }),
    },
    tail: call => {
      reads.push(call);
      if (reads.length > 500) {
        s.close();
        return NEVER;
      }
      return tail(call, reads.length);
    },
  });
  s.run(cx);
  const settle = async () => {
    for (let turn = 0; turn < 60; turn += 1) await flush();
  };
  await settle();
  return { cx, s, reads, settle };
}

for (const [name, tail, first] of [
  ['a log that holds nothing yet', () => piece(0, []), 0],
  [
    'once the start was read',
    call => (call.offset === 0 ? piece(0, START) : piece(call.offset, [])),
    1,
  ],
])
  test(`23T5: ${name}, "nothing" said at once every time: four reads at once, then one each half second, to the millisecond`, async t => {
    const { cx, reads, settle } = await reading(t, tail);
    // Three such reads in a row are followed at once; the fourth is the first that waits.
    assert.equal(
      reads.length - first,
      4,
      `${reads.length} reads before any time went by`
    );
    cx.elapse(499);
    await settle();
    assert.equal(reads.length - first, 4, 'none at 499 ms');
    cx.elapse(1);
    await settle();
    assert.equal(reads.length - first, 5, 'the next at 500 ms');
    cx.elapse(499);
    await settle();
    assert.equal(reads.length - first, 5);
    cx.elapse(1);
    await settle();
    assert.equal(reads.length - first, 6, 'and one more at 1,000 ms');
  });
