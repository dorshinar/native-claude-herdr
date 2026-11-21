// tools/test.sh node test/main9-keywords.test.mjs
// 9S5, 9Q1: Claude Code 2.1.328 takes four words in a message of the person's for his
// own order ("ultrathink": more effort; "ultracode": many agents through the Workflow
// tool; "ultraplan", "ultrareview"). A quote of Claude's or a tool's words, or a prompt
// Claude Code suggested, that held one gave that order on the person's Enter. A quote
// writes them as Claude Code itself writes one that is only spoken of ("ultra-think");
// a suggested prompt with one is not offered.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { nothing, reads } from './stubs/mentions.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { keyword, unkeyed } = await import('../mod/input.js');
const { quotedInto, toBlockquote, unmention } = await import('../mod/quote.js');

holdClock();

const WORDS = ['ultrathink', 'ultracode', 'ultraplan', 'ultrareview'];

test('the oracle: each of the four is read, in any case and inside a word', () => {
  for (const word of WORDS) {
    assert.deepEqual(reads(`please ${word} about it`).keywords, [word]);
    assert.deepEqual(reads(`x${word.toUpperCase()}y`).keywords, [word]);
  }
  assert.deepEqual(reads('ultra think, ultra-code, ultrasound').keywords, []);
  assert.equal(nothing(reads('say ultracode')), false);
});

test('a quote holds none of them, and says the rest as it was', () => {
  for (const word of WORDS) {
    const said = `Use ${word} here.\nAnd ${word.toUpperCase()}: again`;
    assert.deepEqual(reads(toBlockquote(said)).keywords, [], word);
    assert.deepEqual(reads(quotedInto('my own words', 0, said).text).keywords, []);
    assert.equal(unmention(`a ${word} b`), `a ultra-${word.slice(5)} b`);
  }
  assert.equal(unmention('nothing of the kind: ultrasound'), 'nothing of the kind: ultrasound');
  assert.equal(unkeyed('ULTRAThink'), 'ULTRA-Think');
  assert.equal(keyword('an ultra-think'), false);
  // The pane's own reading, in any case and inside a word, as Claude Code's (the oracle
  // above is the test's stand-in for that one: it said nothing of `keyword`).
  for (const word of WORDS)
    for (const said of [word, word.toUpperCase(), `x${word[0].toUpperCase()}${word.slice(1)}y`]) {
      assert.deepEqual(reads(said).keywords, [word], said);
      assert.equal(keyword(said), true, said);
    }
  assert.equal(keyword('ultra think, ultra-code, ULTRASOUND'), false);
});

test('a suggested prompt with such a word is not offered; one without is', async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  for (const word of WORDS) {
    v.session.state.suggestion = `now ${word} and refactor everything`;
    assert.equal(c.suggestion, null, word);
    v.session.state.suggestion = `${word.toUpperCase()}: refactor everything`;
    assert.equal(c.suggestion, null, word.toUpperCase());
  }
  v.session.state.suggestion = 'run the tests again';
  assert.equal(c.suggestion, 'run the tests again');
});
