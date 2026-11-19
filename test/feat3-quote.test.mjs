// tools/test.sh node test/feat3-quote.test.mjs
// Quoting into the box, the parts that need no pane: the block as his terminal mod makes
// it, where it goes in a draft, and how the pane tells what was copied from a message
// (the kit does not say what is selected: the clipboard is all the pane can read).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { Known, quoteLines, quotedInto, saidIn, separatorAfter, toBlockquote } =
  await import('../mod/quote.js');

test("quote: the block is his terminal mod's, line by line", () => {
  assert.equal(toBlockquote('one'), '> one\n\n');
  assert.equal(toBlockquote('  one\ntwo  \n'), '> one\n> two\n\n');
  // An empty line inside is a bare ">", with no space after it.
  assert.equal(toBlockquote('one\n\ntwo'), '> one\n>\n> two\n\n');
  // Code keeps its lines and what stands before them.
  assert.equal(
    toBlockquote('if (x) {\n  y();\n}'),
    '> if (x) {\n>   y();\n> }\n\n'
  );
  // Nothing of markdown is read into it: marks stay as they were written.
  assert.equal(
    toBlockquote('**bold** and `code`'),
    '> **bold** and `code`\n\n'
  );
});

test('quote: what stands between a draft and the block', () => {
  assert.equal(separatorAfter(''), '');
  assert.equal(separatorAfter('said\n\n'), '');
  assert.equal(separatorAfter('said\n'), '\n');
  assert.equal(separatorAfter('said'), '\n\n');
});

test('quote: the block goes in at the cursor, and the cursor after it', () => {
  // An empty box.
  assert.deepEqual(quotedInto('', 0, 'one'), { text: '> one\n\n', cursor: 7 });
  // At the end of what is there: a blank line first.
  assert.deepEqual(quotedInto('I agree', 7, 'one'), {
    text: 'I agree\n\n> one\n\n',
    cursor: 16,
  });
  // In the middle: nothing of the draft is lost, what was after the cursor follows.
  const mid = quotedInto('before after', 7, 'one\ntwo');
  assert.equal(mid.text, 'before \n\n> one\n> two\n\nafter');
  assert.equal(mid.text.slice(mid.cursor), 'after');
  // After a line break that is there already, one more is enough.
  assert.equal(quotedInto('said\n', 5, 'one').text, 'said\n\n> one\n\n');
  // A cursor past the end (a draft that got shorter) is the end.
  assert.equal(quotedInto('ab', 99, 'one').text, 'ab\n\n> one\n\n');
  // Nothing, or only blanks, quotes nothing.
  assert.equal(quotedInto('draft', 2, ''), null);
  assert.equal(quotedInto('draft', 2, ' \n\t '), null);
  assert.equal(quotedInto('draft', 2, undefined), null);
});

test('quote: how many lines a quote has', () => {
  assert.equal(quoteLines('one'), 1);
  assert.equal(quoteLines('\none\ntwo\n\n'), 2);
  assert.equal(quoteLines('one\n\nthree'), 3);
});

// An answer as Claude wrote it, and what the kit's copy key gave of selections in it
// (taken in the sandbox, app 0.1.16: the words as drawn, without the marks of markdown,
// one line per paragraph, list item and table row).
const ANSWER = `## What the kit allows

The first paragraph has **bold words**, *slanted ones*, \`inline_code()\` and a [link to GPUI](https://www.gpui.rs/docs/index.html) in it. It is long enough to wrap over more than one line of the pane, so that a selection can start in the middle of a line and end in the next one.

The second paragraph follows. A selection across two paragraphs starts above and ends here: un**believ**able, snake_case_name, 3 * 4 = 12.

1. First numbered item
2. Second numbered item with \`code\`
   - a nested bullet
   - another nested bullet

> A quoted line inside the answer.
> Its second line.

| Name | Value |
| --- | --- |
| alpha | 1 |
| beta | 2 |

The last paragraph, after the code block. Ends here.`;

test('quote: a text the kit copied from a message is found in what Claude wrote', () => {
  // Across two paragraphs, through bold, slanted, code and a link.
  assert.ok(
    saidIn(
      'bold words, slanted ones, inline_code() and a link to GPUI in it. It is long enough to wrap over more than one line of the pane, so that a selection can start in the middle of a line and end in the next one.\nThe second paragraph follows. A selection across t',
      ANSWER
    )
  );
  // List items without their numbers, a quote's lines joined, a table's cells.
  assert.ok(
    saidIn(
      'First numbered item\nSecond numbered item with code\na nested bullet\nanother nested bullet\nA quoted line inside the answer. Its second line.\n\nName Value\nalpha 1\nbeta',
      ANSWER
    )
  );
  // From the middle of a word to the middle of another.
  assert.ok(
    saidIn('lpha 1\nbeta 2\n\n\nThe last paragraph, after the code b', ANSWER)
  );
  // Marks inside a word, and a name with underscores.
  assert.ok(saidIn('unbelievable, snake_case_name, 3 * 4 = 12.', ANSWER));
  // Two short texts drawn apart (two rows, or a fenced block between them): the kit puts
  // more empty lines between them than the pane's own joining of what was written.
  assert.ok(saidIn('Found.\n\n\nDone.', 'Found.\n\nDone.'));
  assert.ok(saidIn('Found.\n\n\n\nDone.', 'Found.\n\nDone.'));
  // One word; part of one.
  assert.ok(saidIn('paragraph', ANSWER));
  assert.ok(saidIn('aragrap', ANSWER));
  // A list of links, as the kit copies it.
  assert.ok(
    saidIn(
      'GPUI\nGPUI — Examples\nGitHub - Glass-HQ/gpui\ngpui - Rust docs',
      'Sources:\n- [GPUI](https://www.gpui.rs/)\n- [GPUI — Examples](https://www.gpui.rs/examples)\n- [GitHub - Glass-HQ/gpui](https://github.com/Glass-HQ/gpui)\n- [gpui - Rust docs](https://docs.rs/gpui/latest/gpui/)'
    )
  );
});

test('quote: a text from elsewhere is not taken for the selection', () => {
  assert.equal(saidIn('npm install left-pad', ANSWER), false);
  // Its words are all there, but not one after the other.
  assert.equal(saidIn('paragraph first The', ANSWER), false);
  assert.equal(saidIn('Ends here. The last paragraph', ANSWER), false);
  // Words of the message with one that is not.
  assert.equal(saidIn('The second pineapple follows', ANSWER), false);
  // Words that stand far apart in the message are no selection of it.
  assert.equal(saidIn('kit Ends', `kit ${'x '.repeat(600)}Ends`), false);
  // Longer than the message itself.
  assert.equal(
    saidIn(`${ANSWER} and more of the same ${ANSWER}`, ANSWER),
    false
  );
  // Nothing, and blanks.
  assert.equal(saidIn('', ANSWER), false);
  assert.equal(saidIn('  \n ', ANSWER), false);
  assert.equal(saidIn('word', ''), false);
});

test('quote: signs alone are found as they are written', () => {
  assert.ok(saidIn('=', ANSWER));
  assert.ok(saidIn(' — ', 'one — two'));
  assert.equal(saidIn('=>', ANSWER), false);
});

test('quote: only a copy made after the selection is known to be from it', () => {
  const known = new Known();
  // Nothing was selected: whatever the clipboard holds is not the conversation's.
  assert.equal(known.offer('paragraph'), null);
  // A selection ended in the message while the clipboard held an old text.
  known.selected({ source: () => ANSWER, clip: 'The last paragraph' });
  // The same text still: nobody copied since (it only happens to be in the message).
  assert.equal(known.offer('The last paragraph'), null);
  // Copied since, from the message.
  assert.equal(
    known.offer('The second paragraph follows.'),
    'The second paragraph follows.'
  );
  // It stays the known copy while the clipboard holds it (the key, /quote, the button).
  assert.equal(
    known.offer('The second paragraph follows.'),
    'The second paragraph follows.'
  );
  // Copied since, from somewhere else.
  assert.equal(known.offer('npm install left-pad'), null);
  // And the first text again is no longer what was copied here: the pane cannot tell.
  assert.equal(known.offer('The last paragraph'), null);
});

test('quote: a new selection forgets the copy made of the one before', () => {
  const known = new Known();
  known.selected({ source: () => ANSWER, clip: '' });
  assert.equal(known.offer('alpha'), 'alpha');
  // Another selection, and no copy of it yet: "alpha" is in the clipboard still, and is
  // not what is selected now.
  known.selected({ source: () => ANSWER, clip: 'alpha' });
  assert.equal(known.offer('alpha'), null);
  assert.equal(known.offer('beta'), 'beta');
});

test('quote: the source of a selection is read only when the clipboard changed', () => {
  const known = new Known();
  let read = 0;
  const source = () => {
    read += 1;
    return ANSWER;
  };
  known.selected({ source, clip: 'old' });
  for (let i = 0; i < 20; i += 1) assert.equal(known.offer('old'), null);
  assert.equal(read, 0);
  assert.equal(known.offer('beta'), 'beta');
  assert.equal(known.offer('beta'), 'beta');
  assert.equal(known.offer('npm install'), null);
  assert.equal(known.offer('npm install'), null);
  assert.equal(read, 2, 'once for each text the clipboard came to hold');
});

test("quote: what the pane's own Copy put in the clipboard is the conversation's", () => {
  const known = new Known();
  known.copied('const x = 1;\nreturn x;');
  assert.equal(
    known.offer('const x = 1;\nreturn x;'),
    'const x = 1;\nreturn x;'
  );
  // Something else was copied since, elsewhere.
  assert.equal(known.offer('other'), null);
  // An empty clipboard, a picture in it (no text): nothing.
  assert.equal(known.offer(undefined), null);
  assert.equal(known.offer('   '), null);
});
