// tools/test.sh node test/card23-throws.test.mjs
// 23R2: drawing had a boundary around each ROW and none around what is no row. A card,
// the count of background work in the heading or the model's name under the box that
// threw, threw out of every frame, and again at every start of that conversation.
//  (a) `render` draws each part that is no row inside a boundary of its own (main.js
//      `part`): a line in its place, the conversation and the box still drawn. A card
//      that could not be drawn is declined by Esc and approved by nothing.
//  (b) The nine places the reviewer's fuzz found (every path of the recordings' JSON
//      times thirty hostile values) read a shape that is off without throwing: these
//      are its mutants, each through the real store and three frames of the real pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, realPane, settled } from './stubs/pane.mjs';
import { ids, texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

const recorded = name =>
  fs
    .readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));

const MISSING = Symbol('missing');
const LONG = 'A'.repeat(100000);
// What stood where a list was expected.
const NO_LIST = [
  0,
  1e308,
  LONG,
  true,
  -1,
  Infinity,
  { a: 1 },
  12345,
  'NaN',
  '',
  {},
  'str',
  { length: 3, map: 'x' },
];

// [recording, the line's number, the path to what is replaced ('*': every item), the values]
const MUTANTS = [
  ['elicitation.jsonl', 6, ['d', 'request_id'], [MISSING]],
  [
    'elicitation.jsonl',
    6,
    ['d', 'request', 'requested_schema', 'properties'],
    [
      'NaN',
      'str',
      LONG,
      'a\ud800b',
      7,
      true,
      [],
      [null],
      Array.from({ length: 10000 }, () => ({ type: 'string' })),
    ],
  ],
  [
    'elicitation.jsonl',
    6,
    ['d', 'request', 'requested_schema', 'properties', '*'],
    [null, 'str', 5, [null]],
  ],
  [
    'elicitation.jsonl',
    6,
    ['d', 'request', 'requested_schema', 'required'],
    NO_LIST,
  ],
  [
    'elicitation.jsonl',
    6,
    ['d', 'request', 'property_order'],
    [...NO_LIST, [null, 5, {}]],
  ],
  [
    'elicitation.jsonl',
    6,
    ['d', 'request', 'requested_schema', 'properties', 'priority', 'enum'],
    [[null], [{}, []], ['… [5 items cut] …']],
  ],
  [
    'logged-out-turn.jsonl',
    4,
    ['d', 'response', 'response', 'models'],
    [[null], [null, 5, 'str']],
  ],
  [
    'logged-out-turn.jsonl',
    4,
    ['d', 'response', 'response', 'models', '*'],
    [null],
  ],
  [
    'workflow.jsonl',
    447,
    ['d', 'tasks'],
    [...NO_LIST, [null], [null, 5, 'str']],
  ],
  ['workflow.jsonl', 447, ['d', 'tasks', '*'], [null]],
  [
    'question.jsonl',
    117,
    ['d', 'request', 'input', 'questions'],
    [...NO_LIST, [null], MISSING],
  ],
  [
    'question.jsonl',
    117,
    ['d', 'request', 'input', 'questions', '*'],
    [null, 'str', 5],
  ],
  [
    'question.jsonl',
    117,
    ['d', 'request', 'input', 'questions', '*', 'options'],
    [...NO_LIST, [null]],
  ],
  [
    'question.jsonl',
    117,
    ['d', 'request', 'input', 'questions', '*', 'options', '*'],
    [null, 'str', 5],
  ],
  ['permission.jsonl', 86, ['d', 'request', 'input'], [LONG, 5, null, [null]]],
];

// `value` put at `path` of `root` (at every item, for a '*').
function put(root, path, value) {
  const [head, ...rest] = path;
  if (!root || typeof root !== 'object')
    throw new Error(`no ${head} to replace in the recording`);
  const keys = head === '*' ? Object.keys(root) : [head];
  if (head === '*' && !keys.length)
    throw new Error('nothing under the * of the path');
  for (const key of keys) {
    if (rest.length) put(root[key], rest, value);
    else if (value === MISSING) delete root[key];
    else root[key] = structuredClone(value);
  }
}

const shown = value =>
  value === MISSING
    ? 'missing'
    : typeof value === 'string' && value.length > 40
      ? `a text of ${value.length}`
      : JSON.stringify(value)?.slice(0, 60);

// (A test for each place: three frames of the real pane, nothing throws.)
for (const [name, at, path, values] of MUTANTS)
  test(`23R2 (b): ${name} line ${at}, ${path.slice(1).join('.')} of a shape that is off`, async () => {
    let ran = 0;
    const lines = recorded(name);
    const index = lines.findIndex(line => line.s === at);
    assert.ok(index >= 0, `${name} has no line ${at}`);
    for (const value of values)
      // Up to the line that is off (its card waits), and the recording whole.
      for (const until of [index + 1, lines.length]) {
        const what = `${name}:${at} ${path.join('.')} := ${shown(value)}${until <= index + 1 ? ', to that line' : ''}`;
        const { v, cx } = await realPane({});
        try {
          for (const line of lines.slice(0, until)) {
            const env = structuredClone(line);
            if (env.s === at) put(env, path, value);
            apply(v.session.state, env);
          }
          const from = performance.now();
          let root = null;
          assert.doesNotThrow(() => v.changed(cx), what);
          for (let frame = 0; frame < 3; frame += 1) {
            assert.doesNotThrow(() => (root = cx.frame(v)), what);
            assert.doesNotThrow(() => cx.elapse(200), what);
          }
          // (The fuzz's two slow ones: a form of 10,000 "fields", a call that is a text
          // of 100,000 characters: 5 s and 2 s.)
          assert.ok(
            performance.now() - from < 1500,
            `${what}: ${Math.round(performance.now() - from)} ms`
          );
          // At its place, not by the boundary around the part: no line says so.
          const said = texts(root).filter(text =>
            /could not be drawn|could not read one of/.test(text)
          );
          assert.deepEqual(said, [], what);
          assert.equal(v.faults.size, 0, what);
          ran += 1;
        } finally {
          v.session.close();
        }
      }
    assert.equal(ran, values.length * 2);
  });

// A real pane at a permission card whose drawing throws: the call's command cannot be read.
const RAW =
  "Cannot read properties of null (reading 'secret words of the call')";
async function broken(t, far = {}) {
  const pane = await askingPane({ far });
  t.after(() => pane.v.session.close());
  const input = pane.ask.request.input;
  Object.defineProperty(input, 'command', {
    configurable: true,
    enumerable: true,
    get() {
      throw new TypeError(RAW);
    },
  });
  pane.mend = () =>
    Object.defineProperty(input, 'command', {
      value: 'echo one > a.txt',
      enumerable: true,
    });
  pane.frame = () => pane.cx.frame(pane.v);
  return pane;
}
const CARD =
  'This card could not be drawn: what it shows has a shape my-claude does not know. Esc denies it. /status lists the fault.';

test('23R2 (a): a card that cannot be drawn leaves a line in its place; the heading, the conversation and the box are drawn', async t => {
  const pane = await broken(t);
  const { v } = pane;
  let root = null;
  assert.doesNotThrow(() => (root = pane.frame()));
  const said = texts(root);
  assert.ok(said.includes(CARD), JSON.stringify(said.slice(-8)));
  // Not the JS message, which is kept for whoever debugs.
  assert.ok(
    !said.some(text => text.includes('secret words')),
    'the JS message is on screen'
  );
  assert.match(v.faults.get('card').fault, /secret words of the call/);
  const drawn = ids(root);
  for (const part of ['head', 'box', 'field', 'asks', 'scroll'])
    assert.ok(drawn.includes(`${v.key}-${part}`), part);
  // The conversation's rows are there (what the person asked, in the recording).
  assert.ok(
    said.some(text => text.includes('a.txt')),
    'no row of the conversation'
  );
  // …and again at the next frames, with the fault counted, not thrown.
  pane.cx.elapse(1000);
  assert.doesNotThrow(() => pane.frame());
  assert.ok(v.faults.get('card').times >= 2);
});

test('23R2 (a): no key, click or word says yes to a card that is not drawn; Esc declines it', async t => {
  const pane = await broken(t);
  const { v, cx, ask } = pane;
  pane.frame();
  cx.elapse(1000); // (past the card's first moment, in which no key answers anyway)
  pane.frame();
  const key = (name, where = 'card') => {
    const e = { key: name, modifiers: {} };
    if (where === 'card') v.cardKey(e, cx);
    else v.rootKey(e, cx);
  };
  for (const name of ['enter', '1', '2', '3', 'y', 'right', 'enter']) key(name);
  for (const name of ['1', '2', 'y']) key(name, 'pane');
  await cx.settle();
  await settled();
  // The doors themselves, as a click on a button that is not there would reach them.
  await v.asks.answer(ask, 'allow', cx);
  await v.asks.answer(ask, 'always', cx);
  v.asks.digit(ask, 1, cx);
  await cx.settle();
  await settled();
  assert.deepEqual(pane.answers(), []);
  assert.equal(v.session.state.asks[0]?.id, ask.id, 'the card still waits');
  assert.match(String(v.error), /could not be drawn, so nothing is approved/);
  // Esc reads nothing of the card: the call is refused.
  v.composer.clearText(cx);
  v.escape(cx);
  await cx.settle();
  await settled();
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'deny');
  assert.equal(v.session.state.asks.length, 0);
});

test('23R2 (a): a card that is drawn again takes its answers again', async t => {
  const pane = await broken(t);
  const { v, cx, ask } = pane;
  pane.frame();
  cx.elapse(1000);
  assert.equal(v.asks.blind(ask), true);
  pane.mend();
  v.cache.clear();
  const root = pane.frame();
  assert.ok(!texts(root).includes(CARD));
  assert.equal(v.asks.blind(ask), false);
  await pane.click('allow');
  assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
});

test('23R2 (a): a question card that is not drawn takes no pick and no answer typed in the box', async t => {
  const side = farSide({});
  const { v, cx } = await realPane({ fixture: 'question.jsonl', until: 117 });
  t.after(() => v.session.close());
  const ask = v.session.state.asks[0];
  assert.equal(ask.kind, 'question');
  Object.defineProperty(ask.request.input.questions[0], 'question', {
    get() {
      throw new RangeError('Maximum call stack size exceeded');
    },
  });
  const said = texts(cx.frame(v));
  assert.ok(
    said.includes(
      'This card could not be drawn: what it shows is too large or nested too deep. Esc skips it. /status lists the fault.'
    )
  );
  cx.elapse(1000);
  cx.frame(v);
  v.asks.pickOption(ask, 0, 0, cx);
  v.asks.digit(ask, 1, cx);
  await v.asks.submitQuestions(ask, cx);
  await v.asks.answerWithText('the second one', cx);
  await cx.settle();
  await settled();
  assert.deepEqual(
    side.asked.filter(a => a.op === 'respond'),
    []
  );
  assert.equal(v.asks.state(ask).picked.size, 0);
  assert.equal(v.asks.state(ask).other.size, 0);
});

test('23R2 (a): each other part that is no row: a line in its place, the rest of the pane drawn', async t => {
  const pane = await askingPane({});
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const frame = () => cx.frame(v);
  frame();
  const fails = (holder, name, error) => {
    const was = holder[name];
    holder[name] = () => {
      throw error;
    };
    return () => (holder[name] = was);
  };
  const PARTS = [
    [
      v,
      'header',
      new TypeError(RAW),
      "The pane's heading could not be drawn: what it shows has a shape my-claude does not know. /status lists the fault.",
      'head',
    ],
    [
      v,
      'todos',
      new RangeError(RAW),
      'The checklist could not be drawn: what it shows is too large or nested too deep. /status lists the fault.',
      'todos',
    ],
    [
      v,
      'queue',
      new Error(RAW),
      'The messages that wait could not be drawn: my-claude ran into a fault of its own. They still go in their turn. /status lists the fault.',
      'queue',
    ],
    [
      v,
      'working',
      new TypeError(RAW),
      'The line that says what Claude is doing could not be drawn: what it shows has a shape my-claude does not know. /status lists the fault.',
      'working',
    ],
    [
      v.composer,
      'render',
      new TypeError(RAW),
      "The box's controls could not be drawn: what it shows has a shape my-claude does not know. Typing and Enter still work. /status lists the fault.",
      'box',
    ],
  ];
  for (const [holder, name, error, line, part] of PARTS) {
    const mend = fails(holder, name, error);
    let root = null;
    assert.doesNotThrow(() => (root = frame()), name);
    const said = texts(root);
    assert.ok(
      said.includes(line),
      `${name}: ${JSON.stringify(said.filter(text => /could not/.test(text)))}`
    );
    assert.ok(!said.some(text => text.includes('secret words')), name);
    assert.match(v.faults.get(part).fault, /secret words/);
    // The card is there with its buttons, and so is a box to type in.
    const drawn = ids(root);
    assert.ok(drawn.includes(`${pane.id}-allow`), `${name}: no card`);
    assert.ok(drawn.includes(`${v.key}-box`), `${name}: no box`);
    mend();
  }
  // The box that stands in for one that could not be drawn holds the box's own field.
  const mend = fails(v.composer, 'render', new TypeError(RAW));
  const { elements } = await import('./stubs/tree.mjs');
  const fields = elements(frame()).filter(el => el.kind === 'Textarea.new');
  assert.equal(fields.length, 1);
  assert.equal(fields[0].args[0], v.composer.input);
  mend();
  // What covers the conversation (a sheet): its line stands over it.
  v.sheet = new Proxy(
    {},
    {
      get: () => {
        throw new TypeError(RAW);
      },
    }
  );
  let root = null;
  assert.doesNotThrow(() => (root = frame()));
  assert.ok(
    texts(root).includes(
      'What is open over the conversation could not be drawn: what it shows has a shape my-claude does not know. Esc closes it. /status lists the fault.'
    )
  );
  v.sheet = null;
  assert.doesNotThrow(() => frame());
});
