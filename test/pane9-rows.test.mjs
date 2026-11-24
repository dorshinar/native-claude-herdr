// tools/test.sh node test/pane9-rows.test.mjs
// A fenced block whose lines the row's budget holds back, all of them (the blocks before
// it took what a drawing may cost): its frame showed, and under the head an empty band,
// the lines' own box with its padding and no line in it, above "Show N more lines".
// With no line to show the block is its head and the line that shows the rest.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { fakePane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

const { codeBlock, pagedBlock } = await import('../mod/transcript.js');
const { div } = await import('gpui-kit');

const CODE = Array.from({ length: 30 }, (_, i) => `const value${i} = ${i};`).join('\n');

// What a drawing may still take: `left` lines of any block, then none.
const budgetOf = left => ({
  policy: { finds: false, sure: false, held: 'held back', whole: '' },
  spent: false,
  pay() {},
  lines(want) {
    const lines = Math.min(want, left);
    left -= lines;
    return lines;
  },
  // (What a block's lines cost by their pieces, and what the colourer reads: all paid.)
  top: () => true,
  colours: () => true,
});
const pane = left => fakePane({ t: theme, budget: budgetOf(left) });

// The words an element holds, itself and what is in it.
const wordsOf = el =>
  el.calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : args.flatMap(arg => texts(arg))
  );
// The boxes of a drawing that have room of their own (padding above and below) and
// nothing in them: an empty band.
const bands = drawn =>
  elements(drawn).filter(
    el =>
      el.calls.some(([name, args]) => ['py', 'pt', 'pb'].includes(name) && args[0] > 0) &&
      !el.calls.some(([name]) => name === 'h') &&
      wordsOf(el).length === 0
  );

test('a fenced block with no budget left for its lines: the head and "Show N more lines", no empty band between them', () => {
  const drawn = codeBlock(pane(0), 'k-b1', CODE, 'ts', {});
  const words = texts(drawn);
  assert.ok(words.includes('ts'), 'its head');
  assert.ok(
    words.some(word => /^Show 30 more lines/.test(word)),
    words.join(' | ')
  );
  assert.ok(!words.some(word => word.startsWith('const value')), 'no line of it');
  assert.equal(bands(drawn).length, 0);
});

test('with lines to show the block draws them in their box, as before', () => {
  const drawn = codeBlock(pane(5), 'k-b2', CODE, 'ts', {});
  const words = texts(drawn);
  assert.ok(words.some(word => word.includes('value0')), words.join(' | '));
  assert.ok(!words.some(word => word.includes('value5')), 'five lines and no more');
  assert.ok(words.some(word => /^Show 25 more lines/.test(word)));
  // One line is a body too.
  const one = texts(codeBlock(pane(1), 'k-b4', CODE, 'ts', {}));
  assert.ok(one.some(word => word.includes('value0')), one.join(' | '));
});

test('an empty block is its head and its (empty) box, as it was: nothing is held back there', () => {
  const drawn = codeBlock(pane(100), 'k-b3', '', 'ts', {});
  assert.ok(texts(drawn).includes('ts'));
  assert.equal(bands(drawn).length, 0, 'its one line shows');
});

test('a block of no lines at all still draws what its body is: nothing was held back', () => {
  const drawn = pagedBlock(pane(0), 'k-b5', 0, 10, {}, () => div().child('(no output)'));
  assert.ok(texts(drawn).includes('(no output)'));
});
