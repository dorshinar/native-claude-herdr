// tools/test.sh node test/pane12-small.test.mjs
// 7H8, three small ones:
// - `rewindChoices(r, state = null)`: called without the conversation, the rule about a
//   message from before the last compaction was silently off. The conversation is
//   required: a call without it fails, loudly.
// - `submitQuestions` answered undefined (not every question answered), true (the answer
//   got through) or false (it did not): it answers whether the answer got through.
// - the four marks after which Claude Code begins a file's name (。、？！) were spelled
//   in three files: one list, in input.js, read by the "@" rule there, by the quote and
//   by the suggested prompt.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { attached, MARKS } from './stubs/mentions.mjs';
import { askingPane, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const input = await import('../mod/input.js');
const { toBlockquote } = await import('../mod/quote.js');
const { rewindChoices } = await import('../mod/sheets.js');

test('the choices of a rewind are asked with the conversation: without it the call fails', async () => {
  farSide();
  const { v } = await realPane();
  const sheet = { uuid: 'u1', files: { canRewind: true, filesChanged: ['a'] } };
  assert.deepEqual(
    rewindChoices(sheet, v.session.state).map(c => [c.key, c.off]),
    [
      ['both', false],
      ['conversation', false],
      ['code', false],
      ['fork', false],
    ]
  );
  assert.throws(() => rewindChoices(sheet));
  v.session.close();
});

test('submitQuestions answers whether the answer got through: false when nothing was sent', async () => {
  const pane = await askingPane({ fixture: 'question.jsonl', until: 117 });
  const { v, cx, ask } = pane;
  // Nothing picked: nothing is sent, and the line says why.
  assert.equal(await v.asks.submitQuestions(ask, cx), false);
  assert.match(v.error, /^Pick an answer for every question first/);
  assert.deepEqual(pane.answers(), []);
  // Every question answered: it goes, and got through.
  const questions = ask.request.input.questions;
  questions.forEach((_q, i) => v.asks.state(ask).picked.set(i, [0]));
  assert.equal(await v.asks.submitQuestions(ask, cx), true);
  assert.equal(pane.answers().length, 1);
  v.session.close();
});

test('the four marks after which Claude Code begins a name are one list, and the three rules read it', async () => {
  // The list, as a character class: those four and no other.
  const mark = new RegExp(`^[${input.NAME_MARKS}]$`);
  assert.deepEqual(
    [...MARKS].map(m => mark.test(m)),
    [true, true, true, true]
  );
  for (const other of ['.', ',', '?', '!', '，', '：', ' ', 'a', '\\', 'u'])
    assert.equal(mark.test(other), false, JSON.stringify(other));
  farSide();
  const { v } = await realPane();
  for (const m of MARKS) {
    const said = `see${m}@/tmp/secret.txt there`;
    assert.deepEqual(
      attached(said),
      ['/tmp/secret.txt'],
      'Claude Code reads the file there'
    );
    // input.js: a name with a blank and such an "@" has no form as one mention.
    assert.equal(
      input.unnamed(`a b${m}@c`),
      'a blank and an "@" in its name',
      m
    );
    // quote.js: in a quote the word stands in backticks, and names nothing.
    assert.deepEqual(attached(toBlockquote(said)), [], m);
    // composer.js: a suggested prompt that names a file so is not offered.
    v.session.state.suggestion = said;
    assert.equal(v.composer.suggestion, null, m);
  }
  v.session.state.suggestion = 'run the tests';
  assert.equal(v.composer.suggestion, 'run the tests');
  v.session.close();
  // Spelled in input.js alone: neither of the two other files has a mark in its code.
  for (const name of ['quote.js', 'composer.js']) {
    const code = fs
      .readFileSync(new URL(`../mod/${name}`, import.meta.url), 'utf8')
      .split('\n')
      .filter(line => !line.trim().startsWith('//'))
      .join('\n');
    assert.doesNotMatch(
      code,
      /[。、？！]|\\u3002|\\u3001|\\uff1f|\\uff01/i,
      name
    );
  }
});
