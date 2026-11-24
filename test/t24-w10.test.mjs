// tools/test.sh node test/t24-w10.test.mjs
// 24W10 (pass 24's words lens, in the cards' ground): beside a field of several choices
// the card says how many to pick (askwords.js `pickSays`), from the server's `minItems`
// and `maxItems` as they came. A server's schema may hold anything there, and the card
// said "pick 3 to 1", "pick at most 0", "pick 1.5 to 2": nothing a person can do.
// Now the bounds are read as counts he can pick (whole numbers: at least 1.5 is 2
// choices, at most 2.5 is 2; a least of none or less bounds nothing), and where no
// number of choices fits them (a least above the most, a most of none, a least above
// the number of choices) the card says what he CAN do: "pick none" where the field is
// not needed, "no pick fits: decline the form" where it is. The field's check says the
// same at Send, in one sentence, where it said "needs at least 3" and then "takes at
// most 1" in turn.
// The first test holds three things to each other for every pair of bounds: the
// sentence, the check, and the server's own schema.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardPane, form } from './stubs/cards24-pane.mjs';

const { elicitAnswer, elicitFields, pickSays } =
  await import('../mod/askwords.js');

const CHOICES = ['alpha', 'beta', 'gamma'];
const tags = more => ({
  type: 'array',
  title: 'Tags',
  items: { type: 'string', enum: CHOICES },
  ...more,
});
const fieldOf = (more, needed) =>
  elicitFields({
    requested_schema: {
      type: 'object',
      properties: { a: tags(more) },
      required: needed ? ['a'] : [],
    },
  })[0];
// Whether `k` picked choices pass the field's own check.
const passes = (field, k) =>
  !elicitAnswer([field], new Map([['a', CHOICES.slice(0, k)]])).error;
// …and whether the server's schema takes them: its bounds as numbers, where they are
// numbers; none picked is no field in the answer, which a needed field does not take.
const number = x => typeof x === 'number' && Number.isFinite(x);
const serverTakes = (more, needed, k) =>
  k === 0
    ? !needed
    : (!number(more.minItems) || k >= more.minItems) &&
      (!number(more.maxItems) || k <= more.maxItems);
// What a sentence lets him pick: the counts of 0 to 3 that it names.
function meant(says, needed) {
  const none = needed ? [] : [0];
  const all = [1, 2, 3];
  let m;
  if (says === 'pick any') return [...none, ...all];
  if (says === 'pick none') return [0];
  if (says === 'no pick fits: decline the form') return [];
  if ((m = /^pick at least (\d+)$/.exec(says)))
    return [...none, ...all.filter(k => k >= Number(m[1]))];
  if ((m = /^pick at most (\d+)$/.exec(says)))
    return [...none, ...all.filter(k => k <= Number(m[1]))];
  if ((m = /^pick (\d+) to (\d+)$/.exec(says)))
    return [
      ...none,
      ...all.filter(k => k >= Number(m[1]) && k <= Number(m[2])),
    ];
  if ((m = /^pick (\d+)$/.exec(says)))
    return [...none, ...all.filter(k => k === Number(m[1]))];
  return null;
}

const BOUNDS = [
  undefined,
  null,
  0,
  1,
  2,
  3,
  4,
  5,
  0.5,
  1.5,
  2.5,
  -1,
  -3,
  1e9,
  '2',
  true,
  {},
];

test('24W10: for every pair of bounds a schema may hold, needed or not: the sentence names counts a person can pick, the check takes exactly those, and so does the server', () => {
  const wrong = [];
  let pairs = 0;
  for (const minItems of BOUNDS)
    for (const maxItems of BOUNDS)
      for (const needed of [false, true]) {
        pairs += 1;
        const more = { minItems, maxItems };
        const field = fieldOf(more, needed);
        const says = pickSays(field);
        const what = `${JSON.stringify([minItems, maxItems])}${needed ? ' needed' : ''}: "${says}"`;
        const counts = meant(says, needed);
        if (counts === null) {
          wrong.push(`${what} is no sentence of the card's`);
          continue;
        }
        const checked = [0, 1, 2, 3].filter(k => passes(field, k));
        const server = [0, 1, 2, 3].filter(k => serverTakes(more, needed, k));
        if (String(counts) !== String(checked))
          wrong.push(`${what} means ${counts}, the check takes ${checked}`);
        if (String(checked) !== String(server))
          wrong.push(
            `${what}: the check takes ${checked}, the server ${server}`
          );
        // (Never "pick none" of a needed field, never a way to pick where none passes.)
        if (!checked.length && says !== 'no pick fits: decline the form')
          wrong.push(`${what} where nothing passes`);
        if (String(checked) === '0' && says !== 'pick none')
          wrong.push(`${what} where only none passes`);
      }
  assert.equal(pairs, BOUNDS.length * BOUNDS.length * 2);
  assert.deepEqual(wrong.slice(0, 8), [], `${wrong.length} of ${pairs}`);
});

test('24W10: the sentences, one by one', () => {
  const says = (minItems, maxItems, needed = false) =>
    pickSays(fieldOf({ minItems, maxItems }, needed));
  // (As before.)
  assert.equal(says(undefined, undefined), 'pick any');
  assert.equal(says(1, 3), 'pick 1 to 3');
  assert.equal(says(2, 2), 'pick 2');
  assert.equal(says(1, undefined), 'pick at least 1');
  assert.equal(says(undefined, 2), 'pick at most 2');
  // Whole counts.
  assert.equal(says(1.5, 2), 'pick 2');
  assert.equal(says(0.5, 2.5), 'pick 1 to 2');
  assert.equal(says(-1, 2.5), 'pick at most 2');
  // No number of choices fits.
  assert.equal(says(3, 1), 'pick none');
  assert.equal(says(undefined, 0), 'pick none');
  assert.equal(says(undefined, -2), 'pick none');
  assert.equal(says(5, undefined), 'pick none');
  assert.equal(says(3, 1, true), 'no pick fits: decline the form');
  assert.equal(says(undefined, 0, true), 'no pick fits: decline the form');
  // (All three of three is a pick.)
  assert.equal(says(3, undefined, true), 'pick at least 3');
});

test('24W10: what the check says where no number of choices fits: one sentence, with what the form asks for', () => {
  const check = (more, picked, needed = false) =>
    elicitAnswer([fieldOf(more, needed)], new Map([['a', picked]]));
  assert.deepEqual(check({ minItems: 3, maxItems: 1 }, ['alpha']), {
    error: '"Tags" takes no choice: the form asks for at least 3 and at most 1',
    key: 'a',
  });
  assert.deepEqual(check({ minItems: 3, maxItems: 1 }, CHOICES), {
    error: '"Tags" takes no choice: the form asks for at least 3 and at most 1',
    key: 'a',
  });
  assert.deepEqual(check({ maxItems: 0 }, ['alpha']), {
    error: '"Tags" takes no choice: the form asks for at most 0',
    key: 'a',
  });
  assert.deepEqual(check({ minItems: 5 }, CHOICES), {
    error: '"Tags" takes no choice: the form asks for at least 5 of its 3',
    key: 'a',
  });
  assert.deepEqual(check({ minItems: 3, maxItems: 1 }, []), { content: {} });
  for (const picked of [[], ['alpha'], CHOICES])
    assert.deepEqual(check({ minItems: 3, maxItems: 1 }, picked, true), {
      error:
        '"Tags" is needed, and no pick fits it (the form asks for at least 3 and at most 1): decline the form',
      key: 'a',
    });
  // (A fraction, as the count it is.)
  assert.deepEqual(check({ minItems: 1.5 }, ['alpha']), {
    error: '"Tags" needs at least 2 choices',
    key: 'a',
  });
  assert.deepEqual(check({ maxItems: 1.5 }, ['alpha', 'beta']), {
    error: '"Tags" takes at most 1 choice',
    key: 'a',
  });
});

test('24W10, on the card: a field that is not needed and takes no pick says "pick none"; a pick is refused in the same words, and without it the form goes', async t => {
  const pane = await cardPane(
    t,
    form({ a: tags({ minItems: 3, maxItems: 1 }), note: { type: 'string' } })
  );
  const said = pane.said();
  assert.ok(said.includes('pick none'), said.slice(-12).join('|'));
  assert.ok(!said.some(word => /pick 3 to 1/.test(word)));
  await pane.click('-a-0');
  await pane.click('-send');
  assert.equal(
    pane.error(),
    '"Tags" takes no choice: the form asks for at least 3 and at most 1'
  );
  assert.deepEqual(pane.answers(), []);
  await pane.click('-a-0');
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [{ action: 'accept', content: {} }]);
});

test('24W10, on the card: a needed field that takes no pick says to decline, Send says why, and the form is declined', async t => {
  const pane = await cardPane(
    t,
    form({ a: tags({ maxItems: 0 }) }, { required: ['a'] })
  );
  const said = pane.said();
  assert.ok(
    said.includes('no pick fits: decline the form'),
    said.slice(-12).join('|')
  );
  assert.ok(!said.some(word => /pick at most 0/.test(word)));
  await pane.click('-send');
  assert.equal(
    pane.error(),
    '"Tags" is needed, and no pick fits it (the form asks for at most 0): decline the form'
  );
  assert.deepEqual(pane.answers(), []);
  await pane.click('-decline');
  assert.deepEqual(pane.answers(), [{ action: 'decline' }]);
});
