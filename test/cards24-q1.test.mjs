import assert from 'node:assert/strict';
import { test } from 'node:test';

// 24Q1: a field of several choices of a server's form (`{type:"array", items:{enum}}`
// and `items:{anyOf:[{const,title}]}`: the two forms Claude Code 2.1.330's elicitation
// schema has) is choices of which several are picked, and its answer a list of them. It
// was a bare text field: none of the choices on the card, a text sent where the server
// asked for a list.
import { cardPane, form } from './stubs/cards24-pane.mjs';

const {
  FORM,
  UNSHOWN_SAYS,
  elicitAnswer,
  elicitFields,
  elicitUnshown,
  pickSays,
  pickedOf,
} = await import('../mod/askwords.js');

const plain = more => ({
  type: 'array',
  title: 'Tags',
  items: { type: 'string', enum: ['alpha', 'beta', 'gamma'] },
  ...more,
});
const titled = more => ({
  type: 'array',
  title: 'Areas',
  items: {
    anyOf: ['alpha', 'beta', 'gamma'].map(v => ({
      const: v,
      title: v.toUpperCase(),
    })),
  },
  ...more,
});
const req = properties => ({
  requested_schema: { type: 'object', properties },
});
// The chips of a field as drawn: [id's end, label] of each, by the field's name.
const chipsOf = (pane, name) =>
  pane
    .ids()
    .filter(id => new RegExp(`-el-${pane.id}-${name}-\\d+$`).test(id))
    .map(id => id.slice(id.lastIndexOf(`-${name}-`)));

test('read from the schema: both forms of `items` are a field of several, with its choices, bounds and what it starts with', () => {
  const [a, b] = elicitFields(
    req({
      a: plain({ minItems: 1, maxItems: 2, default: ['gamma', 'alpha'] }),
      b: titled(),
    })
  );
  assert.equal(a.type, 'several');
  assert.deepEqual(a.options, [
    { value: 'alpha', label: 'alpha' },
    { value: 'beta', label: 'beta' },
    { value: 'gamma', label: 'gamma' },
  ]);
  // (In the choices' order, whatever the server's list has.)
  assert.deepEqual(a.def, ['alpha', 'gamma']);
  assert.deepEqual([a.minItems, a.maxItems], [1, 2]);
  assert.equal(b.type, 'several');
  assert.deepEqual(b.options, [
    { value: 'alpha', label: 'ALPHA' },
    { value: 'beta', label: 'BETA' },
    { value: 'gamma', label: 'GAMMA' },
  ]);
  assert.deepEqual(b.def, []);
  assert.deepEqual([b.minItems, b.maxItems], [null, null]);
  assert.equal(elicitUnshown(req({ a: plain(), b: titled() })), 0);
});

test('what it starts with: only choices of the card, each once; a default that is no list starts with none', () => {
  const start = def => elicitFields(req({ a: plain({ default: def }) }))[0].def;
  assert.deepEqual(start(['beta', 'no choice', 'beta', 7, null]), ['beta']);
  assert.deepEqual(start('alpha'), []);
  assert.deepEqual(start({ 0: 'alpha', length: 1 }), []);
  assert.deepEqual(start(undefined), []);
  assert.deepEqual(
    pickedOf([{ value: 'a' }, { value: 'b' }, { value: 'a' }], ['b', 'a', 'a']),
    ['a', 'b']
  );
});

test("how many to pick, in the words beside the field's name", () => {
  const says = (minItems, maxItems) =>
    pickSays(elicitFields(req({ a: plain({ minItems, maxItems }) }))[0]);
  assert.equal(says(undefined, undefined), 'pick any');
  assert.equal(says(0, undefined), 'pick any');
  assert.equal(says(1, undefined), 'pick at least 1');
  assert.equal(says(undefined, 2), 'pick at most 2');
  assert.equal(says(0, 2), 'pick at most 2');
  assert.equal(says(1, 3), 'pick 1 to 3');
  assert.equal(says(2, 2), 'pick 2');
  // (A bound that is no number bounds nothing.)
  assert.equal(says('2', null), 'pick any');
});

test("the answer: a list of the picked choices in the card's order; none picked is an empty field", () => {
  const fields = elicitFields(req({ a: plain(), b: titled() }));
  const answer = (a, b) =>
    elicitAnswer(
      fields,
      new Map([
        ['a', a],
        ['b', b],
      ])
    );
  assert.deepEqual(answer(['gamma', 'alpha'], ['beta']), {
    content: { a: ['alpha', 'gamma'], b: ['beta'] },
  });
  assert.deepEqual(answer([], undefined), { content: {} });
  // (What is no choice of the card is nobody's pick; a text is no list.)
  assert.deepEqual(answer(['alpha', 'x', 'alpha'], 'beta'), {
    content: { a: ['alpha'] },
  });
});

test('"needed", `minItems` and `maxItems` in the form\'s words for a field that does not pass', () => {
  const check = (more, picked, required = []) => {
    const fields = elicitFields({
      requested_schema: {
        type: 'object',
        properties: { a: plain(more) },
        required,
      },
    });
    return elicitAnswer(fields, new Map([['a', picked]]));
  };
  assert.deepEqual(check({}, [], ['a']), { error: '"Tags" is needed', key: 'a' });
  assert.deepEqual(check({ minItems: 0 }, undefined, ['a']), {
    error: '"Tags" is needed',
    key: 'a',
  });
  assert.deepEqual(check({ minItems: 2 }, ['alpha']), {
    error: '"Tags" needs at least 2 choices',
    key: 'a',
  });
  assert.deepEqual(check({ minItems: 1 }, ['alpha']), {
    content: { a: ['alpha'] },
  });
  assert.deepEqual(check({ maxItems: 1 }, ['alpha', 'beta']), {
    error: '"Tags" takes at most 1 choice',
    key: 'a',
  });
  assert.deepEqual(check({ maxItems: 2 }, ['alpha', 'beta', 'gamma']), {
    error: '"Tags" takes at most 2 choices',
    key: 'a',
  });
  assert.deepEqual(check({ minItems: 1, maxItems: 2 }, ['beta', 'alpha']), {
    content: { a: ['alpha', 'beta'] },
  });
  // (Not needed, none picked: not in the answer, whatever the least is.)
  assert.deepEqual(check({ minItems: 2 }, []), { content: {} });
});

test('on the card: the choices are drawn with their titles and "pick any", no field to type in, and clicks pick and let go', async t => {
  const pane = await cardPane(
    t,
    form(
      { a: plain(), b: titled({ minItems: 1, maxItems: 2 }) },
      { required: ['b'] }
    )
  );
  const said = pane.said();
  for (const word of [
    'Tags',
    'Areas',
    'alpha',
    'beta',
    'gamma',
    'ALPHA',
    'BETA',
    'GAMMA',
    'pick any',
    'pick 1 to 2',
    'optional',
  ])
    assert.ok(said.includes(word), `${word} in ${said.slice(-40).join('|')}`);
  assert.deepEqual(chipsOf(pane, 'a'), ['-a-0', '-a-1', '-a-2']);
  assert.deepEqual(chipsOf(pane, 'b'), ['-b-0', '-b-1', '-b-2']);
  assert.equal(pane.v.asks.state(pane.ask).inputs.size, 0);
  assert.ok(!pane.has('-a-box') && !pane.has('-b-box'));
  await pane.click('-a-2');
  await pane.click('-a-0');
  await pane.click('-b-1');
  await pane.click('-b-2');
  await pane.click('-b-2'); // (let go again)
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { a: ['alpha', 'gamma'], b: ['beta'] } },
  ]);
});

test('on the card: a picked choice is drawn picked (its box ticked), the others not', async t => {
  const pane = await cardPane(t, form({ a: plain({ default: ['beta'] }) }));
  const { elements } = await import('./stubs/tree.mjs');
  // (The icons of the card, by their files' names.)
  const boxes = () =>
    elements(pane.draw())
      .map(el => /icons\/(square(?:-check)?)\.svg$/.exec(typeof el.args[0] === 'string' ? el.args[0] : '')?.[1])
      .filter(Boolean);
  assert.deepEqual(boxes(), ['square', 'square-check', 'square']);
  await pane.click('-a-0');
  assert.deepEqual(boxes(), ['square-check', 'square-check', 'square']);
  await pane.click('-a-1');
  assert.deepEqual(boxes(), ['square-check', 'square', 'square']);
});

test('seed 2654 of the lens\' walk: a default `["alpha"]` is picked at the start and Send sends a list', async t => {
  const pane = await cardPane(t, form({ f1: plain({ default: ['alpha'] }) }));
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { f1: ['alpha'] } },
  ]);
  assert.equal(
    JSON.stringify(
      pane.side.asked.find(a => a.op === 'respond').response.content
    ),
    '{"f1":["alpha"]}'
  );
});

test('on the card: a needed field of several with none picked, too few and too many are refused with the line, then it goes', async t => {
  const pane = await cardPane(
    t,
    form({ a: plain({ minItems: 2, maxItems: 2 }) }, { required: ['a'] })
  );
  await pane.click('-send');
  assert.equal(pane.error(), '"Tags" is needed');
  assert.ok(pane.said().includes('"Tags" is needed'));
  await pane.click('-a-0');
  // (A click on a choice takes the line off.)
  assert.equal(pane.error(), null);
  await pane.click('-send');
  assert.equal(pane.error(), '"Tags" needs at least 2 choices');
  await pane.click('-a-1');
  await pane.click('-a-2');
  await pane.click('-send');
  assert.equal(pane.error(), '"Tags" takes at most 2 choices');
  assert.deepEqual(pane.answers(), []);
  await pane.click('-a-2');
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { a: ['alpha', 'beta'] } },
  ]);
});

test("the caps count its choices as a single-choice list's: past them the form is declined only", async t => {
  const many = n => Array.from({ length: n }, (_, i) => `c${i}`);
  // 150 of one choice and 60 of several: ten more than a card holds.
  const both = req({
    one: { type: 'string', enum: many(150) },
    some: { type: 'array', items: { type: 'string', enum: many(60) } },
  });
  assert.equal(elicitUnshown(both), 150 + 60 - FORM.choices);
  assert.equal(elicitFields(both)[1].options.length, FORM.choices - 150);
  // …and alone: 201 choices are one too many, 200 are held.
  assert.equal(
    elicitUnshown(
      req({
        some: {
          type: 'array',
          items: { anyOf: many(201).map(v => ({ const: v, title: v })) },
        },
      })
    ),
    1
  );
  assert.equal(
    elicitUnshown(
      req({
        some: { type: 'array', items: { type: 'string', enum: many(200) } },
      })
    ),
    0
  );
  // (An item the log put where the middle of a long list was is no choice: it counts.)
  assert.equal(
    elicitUnshown(
      req({
        some: {
          type: 'array',
          items: { enum: ['a', '… [500 items cut] …', 'b'] },
        },
      })
    ),
    500
  );
  const pane = await cardPane(
    t,
    form({
      some: {
        type: 'array',
        title: 'Some',
        items: { type: 'string', enum: many(201) },
      },
    })
  );
  assert.ok(pane.said().includes(UNSHOWN_SAYS));
  assert.ok(!pane.has('-send'));
  assert.deepEqual(chipsOf(pane, 'some'), []);
  await pane.send();
  assert.deepEqual(pane.answers(), []);
});

test('a list field whose choices cannot be read is no text field: the form is declined only', async t => {
  for (const some of [
    { type: 'array', title: 'Some' },
    { type: 'array', title: 'Some', items: { type: 'string' } },
    { type: 'array', title: 'Some', items: 'alpha' },
    {
      type: 'array',
      title: 'Some',
      items: { anyOf: [{ const: 'a', title: 'A' }, { title: 'no constant' }] },
    },
    { type: 'array', title: 'Some', items: [{ enum: ['a'] }] },
  ]) {
    const r = req({ some, name: { type: 'string' } });
    assert.equal(elicitUnshown(r), 1, JSON.stringify(some));
    assert.equal(elicitFields(r)[0].type, 'several');
  }
  const pane = await cardPane(
    t,
    form({
      some: { type: 'array', title: 'Some', items: { type: 'string' } },
      name: { type: 'string' },
    })
  );
  assert.ok(pane.said().includes(UNSHOWN_SAYS));
  assert.ok(!pane.has('-send'));
  assert.equal(pane.v.asks.state(pane.ask).inputs.size, 0);
  await pane.click('-decline');
  assert.deepEqual(pane.answers(), [{ action: 'decline' }]);
});
