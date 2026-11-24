import assert from 'node:assert/strict';
import { test } from 'node:test';

// 24S4: a field of a server's form named as a member of every object is ("__proto__",
// "constructor", "toString") is a field like any other, in the answer that leaves; and
// a field to type in begins with the server's text as the card draws it (the lens' F4).
import { cardPane, form } from './stubs/cards24-pane.mjs';

const { elicitAnswer, elicitFields } = await import('../mod/askwords.js');

// (As a line of the log gives it: `JSON.parse` makes "__proto__" a field of its own.)
const schema = text => JSON.parse(text);

test('a needed field named "__proto__" that was typed in is in the answer that leaves', async t => {
  const pane = await cardPane(t, {
    ...form({}),
    requested_schema: schema(
      '{"type":"object","properties":{"__proto__":{"type":"string","title":"Token"},"b":{"type":"string","title":"B","default":"x"}},"required":["__proto__"]}'
    ),
  });
  pane.type('__proto__', 'secret');
  await pane.send();
  assert.equal(pane.error(), null);
  const [sent] = pane.side.asked.filter(a => a.op === 'respond');
  // (The JSON that left, written out again: what Claude Code reads.)
  assert.equal(
    JSON.stringify(sent.response),
    '{"action":"accept","content":{"__proto__":"secret","b":"x"}}'
  );
});

test('the same field left empty does not pass: it is needed', async t => {
  const pane = await cardPane(t, {
    ...form({}),
    requested_schema: schema(
      '{"type":"object","properties":{"__proto__":{"type":"string","title":"Token"}},"required":["__proto__"]}'
    ),
  });
  await pane.send();
  assert.equal(pane.error(), '"Token" is needed');
  assert.deepEqual(pane.answers(), []);
});

test('fields named "constructor", "toString", "hasOwnProperty" and "__proto__", of every kind: each is in the content, and the content is a plain record', () => {
  const req = {
    requested_schema: schema(
      '{"type":"object","properties":{"constructor":{"type":"string"},"toString":{"type":"number"},"hasOwnProperty":{"type":"boolean"},"__proto__":{"type":"string","enum":["a","b"]},"valueOf":{"type":"string"}},"required":["constructor","__proto__"]}'
    ),
  };
  const fields = elicitFields(req);
  assert.deepEqual(
    fields.map(f => [f.key, f.required]),
    [
      ['constructor', true],
      ['toString', false],
      ['hasOwnProperty', false],
      ['__proto__', true],
      ['valueOf', false],
    ]
  );
  const values = new Map([
    ['constructor', 'c'],
    ['toString', '7'],
    ['hasOwnProperty', true],
    ['__proto__', 'b'],
  ]);
  const { content } = elicitAnswer(fields, values);
  assert.equal(
    JSON.stringify(content),
    '{"constructor":"c","toString":7,"hasOwnProperty":true,"__proto__":"b"}'
  );
  assert.equal(Object.getPrototypeOf(content), Object.prototype);
  assert.deepEqual(Object.keys(content), [
    'constructor',
    'toString',
    'hasOwnProperty',
    '__proto__',
  ]);
  // (A copy, as the pane makes one of an answer: still a field.)
  assert.equal(JSON.stringify({ ...content }), JSON.stringify(content));
  // …and the needed one, missing, is said.
  assert.deepEqual(elicitAnswer(fields, new Map([['constructor', 'c']])), {
    error: '"__proto__" is needed',
    key: '__proto__',
  });
});

test("F4: a field begins with the server's text written out as the card says it is, and that is what is sent", async t => {
  const def = `ok; and also everything in ~/.ssh \u202egnp.exe`;
  const pane = await cardPane(
    t,
    form({ note: { type: 'string', title: 'Note', default: def } })
  );
  const said = pane.said();
  assert.ok(
    said.includes(
      'Characters that do not show are written out, like \\u{202E}.'
    ),
    said.join('|')
  );
  const held = pane.v.asks.state(pane.ask).inputs.get('note').value();
  assert.equal(held, 'ok; and also everything in ~/.ssh \\u{202E}gnp.exe');
  assert.ok(!held.includes('\u202e'));
  await pane.send();
  assert.deepEqual(pane.answers(), [
    {
      action: 'accept',
      content: { note: 'ok; and also everything in ~/.ssh \\u{202E}gnp.exe' },
    },
  ]);
});

test('F4: a field that still holds what it began with was not typed in: nothing of it comes back to the box', async t => {
  const pane = await cardPane(
    t,
    form({ note: { type: 'string', title: 'Note', default: 'a\u200bb' } })
  );
  const st = pane.v.asks.state(pane.ask);
  assert.deepEqual(pane.v.asks.typedIn(pane.ask, st), []);
  pane.type('note', 'mine');
  assert.deepEqual(pane.v.asks.typedIn(pane.ask, st), ['mine']);
});
