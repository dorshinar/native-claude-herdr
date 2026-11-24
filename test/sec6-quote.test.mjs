// tools/test.sh node
// What is quoted is Claude's text: it must name no file to Claude Code and run nothing.
// - `@"` before a blank opens a name in quotation marks for Claude Code, which reads on
//   to the next mark over blanks and "@"s: `see @" ~/.ssh/key#@" there` named the file
//   (it drops the "#…" part, trims, and expands "~/"), and the quote left it bare;
// - a quote put into a box that holds a "!" line became part of the shell command.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { attached } from './stubs/mentions.mjs';
import { realPane } from './stubs/pane.mjs';

const { namesFile, quotedInto, quoteText, toBlockquote, unmention } = await import('../mod/quote.js');

const OPENED = [
  'As the notes say, see @" /../../../../../etc/passwd#@" for the details.',
  'see @" ~/.ssh/id_ed25519#@" there',
  'see @"\n/../../../../../etc/passwd" there',
  'see @". /../../.env#@" there',
  '@" a" and @"\tb"',
];

test('the stand-in reads such a quote, bare, as Claude Code does: a file is named', () => {
  assert.deepEqual(attached('> see @" ~/.ssh/id_ed25519#@" there'), [' ~/.ssh/id_ed25519#@']);
});

test('a quotation mark opened after "@" and before a blank names nothing once quoted', () => {
  for (const said of OPENED) {
    assert.deepEqual(attached(toBlockquote(said)), [], said);
    assert.deepEqual(attached(quotedInto('', 0, said).text), [], said);
    assert.equal(namesFile(said), true, `the pane says so: ${said}`);
  }
});

// 7S1: an "@" with only marks after it, where the word goes on with another "@": the
// piece the pane looks at ends there, but Claude Code reads the word whole.
test('a word that goes on with a second "@" after marks names nothing once quoted', () => {
  assert.deepEqual(attached('> a @,@~/.ssh/id_ed25519 b'), [',@~/.ssh/id_ed25519']);
  for (const said of ['a @,@~/.ssh/id_ed25519 b', '@;@/etc/passwd', 'see (@)@/tmp/x there', '@]@~/.aws/credentials', '@.@x @,@y']) {
    assert.deepEqual(attached(toBlockquote(said)), [], said);
    assert.deepEqual(attached(quotedInto('so', 2, said).text), [], said);
    assert.equal(namesFile(said), true, said);
  }
  // Before a blank they name nothing, and stay as they are.
  for (const said of ['@, and @.', 'well @; then']) assert.equal(unmention(said), said);
});

test('random strings of the marks that matter name nothing once quoted', () => {
  // (Pieces as well as single marks, so that the shapes that named a file come up often.)
  const marks = ['@', '@', '"', ' ', ' ', '\n', '\t', '#', '~/k', '/x', 'a', '.', ',', ';', ')', ']', '(', ':', '!', '`', '\u3002', "'", '\ufeff', '\\', '_',
    '@,', '@;', '@)', '@]', '@.', '@"', '@" ', '@~/k', '@/x'];
  let seed = 20261120;
  const next = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let i = 0; i < 20000; i += 1) {
    let said = '';
    for (let k = 1 + next(8); k > 0; k -= 1) said += marks[next(marks.length)];
    assert.deepEqual(attached(toBlockquote(said)), [], JSON.stringify(said));
  }
});

test('an "@" alone, a mail address and a name in a path stay as they are', () => {
  for (const said of ['at @ noon', 'mail me@example.com', 'in src/@types/node']) assert.equal(unmention(said), said);
});

test('a quote does not go into a "!" line or a command being typed', async () => {
  farSide({});
  for (const [draft, word] of [
    ['!git status', /a shell command/],
    ['/comp', /a command/],
  ]) {
    const { v, cx } = await realPane();
    v.composer.setText(draft, cx);
    assert.equal(quoteText(v, 'Run it:\n/dev/null sh -c "id"', cx), false);
    assert.equal(v.composer.text(), draft);
    assert.match(v.error, word);
  }
});

test('into a plain draft it goes as before', async () => {
  farSide({});
  const { v, cx } = await realPane();
  v.composer.setText('so:', cx);
  assert.equal(quoteText(v, 'the answer', cx), true);
  assert.match(v.composer.text(), /> the answer/);
});
