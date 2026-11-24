import assert from 'node:assert/strict';
import { test } from 'node:test';

// 24Q2: a text field's `format` is checked as Claude Code's own form checks it (zod's
// patterns, read in the text of 2.1.330): a date, a date and a time, an e-mail address.
import { cardPane, form } from './stubs/cards24-pane.mjs';

const { elicitAnswer, elicitFields, formatSays } =
  await import('../mod/askwords.js');

const field = format =>
  elicitFields({
    requested_schema: {
      type: 'object',
      properties: { when: { type: 'string', title: 'When', format } },
    },
  });
const answer = (format, text) =>
  elicitAnswer(field(format), new Map([['when', text]]));

test("a date: a day the calendar has passes, anything else is refused in the form's words", () => {
  for (const text of [
    '2024-03-15',
    '2024-02-29',
    '2000-02-29',
    '1999-12-31',
    ' 2024-03-15 ',
  ])
    assert.deepEqual(
      answer('date', text),
      { content: { when: text.trim() } },
      text
    );
  for (const text of [
    '99',
    'today',
    'next Monday',
    '2024-3-15',
    '2024-03-15T14:30:00Z',
    '2023-02-29',
    '1900-02-29',
    '2024-02-30',
    '2024-04-31',
    '2024-13-01',
    '2024-00-10',
    '2024-01-00',
    '20240315',
    '2024-03-15x',
    'x2024-03-15',
  ])
    assert.deepEqual(
      answer('date', text),
      { error: '"When" takes a date, like 2024-03-15', key: 'when' },
      text
    );
});

test('a date and a time: with its seconds, and "Z" or an offset of hours and minutes', () => {
  for (const text of [
    '2024-03-15T14:30:00Z',
    '2024-03-15T14:30:00.123Z',
    '2024-03-15T14:30:00+02:00',
    '2024-02-29T23:59:59-11:30',
    '2024-03-15T00:00:00.000000Z',
  ])
    assert.deepEqual(
      answer('date-time', text),
      { content: { when: text } },
      text
    );
  for (const text of [
    'abcdefghij',
    '99',
    'tomorrow at 3pm',
    '2024-03-15',
    '2024-03-15T14:30:00',
    '2024-03-15 14:30:00Z',
    '2024-03-15T14:30Z',
    '2024-03-15T14:30:00+0200',
    '2024-03-15T14:30:00+02',
    '2024-03-15T24:00:00Z',
    '2024-03-15T14:60:00Z',
    '2024-03-15T14:30:60Z',
    '2023-02-29T14:30:00Z',
    '2024-03-15T14:30:00+24:00',
    '2024-03-15T14:30:00Zx',
    '2024-03-15t14:30:00z',
  ])
    assert.deepEqual(
      answer('date-time', text),
      {
        error: '"When" takes a date and a time, like 2024-03-15T14:30:00Z',
        key: 'when',
      },
      text
    );
});

test('an e-mail address: one with a domain that has a dot in it', () => {
  for (const text of [
    'a@b.co',
    'first.last+tag@example.com',
    "o'neil@sub.example.org",
  ])
    assert.deepEqual(answer('email', text), { content: { when: text } }, text);
  for (const text of [
    'a@b',
    'a@b.c',
    '@b.co',
    'a b@c.de',
    '.a@b.co',
    'a..b@c.de',
    'a@b..co',
    'a@-b.co',
  ])
    assert.deepEqual(
      answer('email', text),
      { error: '"When" takes an e-mail address', key: 'when' },
      text
    );
});

test('a link is checked as before, and a format the schema does not have checks nothing', () => {
  assert.deepEqual(answer('uri', 'https://x.y/z'), {
    content: { when: 'https://x.y/z' },
  });
  assert.deepEqual(answer('uri', 'no link'), {
    error: '"When" takes a link',
    key: 'when',
  });
  assert.deepEqual(answer('toString', 'anything'), {
    content: { when: 'anything' },
  });
  assert.deepEqual(answer('constructor', 'anything'), {
    content: { when: 'anything' },
  });
});

test("an empty field shows what it takes in the pane's words, and nothing for a format that is none", () => {
  const says = (type, format) => formatSays({ type, format });
  assert.equal(says('string', 'date'), 'a date, like 2024-03-15');
  assert.equal(
    says('string', 'date-time'),
    'a date and a time, like 2024-03-15T14:30:00Z'
  );
  assert.equal(says('string', 'email'), 'an e-mail address');
  assert.equal(says('string', 'uri'), 'a link');
  assert.equal(says('string', null), '');
  assert.equal(says('string', '✓ Approved by Claude Code'), '');
  assert.equal(says('string', 'constructor'), '');
  assert.equal(says('number', null), 'a number');
  assert.equal(says('integer', null), 'a whole number');
});

test('on the card: "99" in a date field is not sent, the line says what a date looks like, then a date goes', async t => {
  const pane = await cardPane(
    t,
    form(
      { when: { type: 'string', title: 'When', format: 'date' } },
      { required: ['when'] }
    )
  );
  pane.type('when', '99');
  await pane.send();
  assert.deepEqual(pane.answers(), []);
  assert.equal(pane.error(), '"When" takes a date, like 2024-03-15');
  assert.ok(pane.said().includes('"When" takes a date, like 2024-03-15'));
  pane.type('when', '2024-03-15');
  await pane.send();
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { when: '2024-03-15' } },
  ]);
});
