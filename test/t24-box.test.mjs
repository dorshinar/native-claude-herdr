// tools/test.sh node test/t24-box.test.mjs
// Pass 24's tests lens, the box's share (24T4 and the mutants that lived in box24's
// ground): each test here is one condition of the box that could go with every other
// test green.
//
// 24T4, `cameSelected`'s leave of ONE character (composer.js: "no longer than what came
// in, but for what an undo takes: one character, a key"). box24-h2's two tests of it
// pass without it: the text his cut left (`cutFrom`) carries them. It is needed where
// that text is another by then: a SECOND cut since (`cutFrom` is one text). His lines,
// their own first letter typed over all of them, a word typed and cut, undos back to
// them: they come back selected, one character longer than what the two texts say
// came in, and without the leave they were a paste's token he could not read or edit.
// So the leave stays, pinned by the first two tests.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  FAR,
  LONG,
  line,
  over,
  typedOver,
  undone,
  went,
} from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';
import { lifecycle, logged } from './stubs/pane.mjs';

// Lines typed by hand: each letter a key, each line break a Shift+Enter.
const lines = (m, n) => {
  for (let i = 0; i < n; i += 1) {
    m.type(`line ${i}`);
    if (i < n - 1) typedOver(m, m.c.range(), '\n');
  }
};
// A text that comes through the field in one change, at the cursor or over what is
// selected, and stands selected from `from` up to `to` (the box's end without one).
const arrives = (m, text, from, to) => {
  m.c.input.replace(text);
  m.c.setRange({ start: from, end: to ?? m.c.text().length });
  m.c.input.say('change', {});
};

for (const [letter, what, word] of [
  ['l', 'first', 'long'],
  ['3', 'last', '3rd'],
])
  test(`24T4: his fourteen lines, their own ${what} letter typed over all of them, a word typed behind it and cut (the text his last cut left is that word now), undos back: his lines come back selected and stand as they stood`, async t => {
    const m = await onMac(t, FAR);
    lines(m, 14);
    const box = m.c.text();
    typedOver(m, { start: 0, end: box.length }, letter);
    m.type(word.slice(1));
    typedOver(m, { start: 1, end: word.length }, '');
    // (The second cut: what `cameSelected` knows of a cut is this text, not his lines.)
    assert.equal(m.c.cutFrom, word);
    undone(m, word, { start: 1, end: word.length });
    for (let n = word.length - 1; n >= 1; n -= 1)
      undone(m, word.slice(0, n), n);
    undone(m, box, { start: 0, end: box.length });
    assert.equal(m.c.text(), box);
    assert.equal(m.c.pastes.size, 0);
  });

// -- what no undo leaves: a long text that arrives selected so is a paste, folded -------------
// (An undo selects what it brought back, between the text that stood around what it
// took: `cameSelected`'s other three conditions, each of which could go.)

test('"ab", fourteen lines and a "b" come in behind it in one change, the lines alone selected: the text around the selection is longer than the box was: no undo, folded', async t => {
  const m = await onMac(t, FAR);
  m.type('ab');
  arrives(m, `${LONG}b`, 2, 2 + LONG.length);
  assert.equal(m.c.pastes.size, 1);
  assert.match(m.c.text(), /^ab\[Pasted text #1 \+14 lines\]$/);
});

test('"xy", all of it selected, "ab" and fourteen lines put over it in one change, the lines selected: the text before the selection is not what stood there: no undo, folded', async t => {
  const m = await onMac(t, FAR);
  m.type('xy');
  m.c.setRange({ start: 0, end: 2 });
  arrives(m, `ab${LONG}`, 2);
  assert.equal(m.c.pastes.size, 1);
  assert.equal(m.c.text(), '[Pasted text #1 +14 lines]');
});

test('…and fourteen lines and "ab" put over it, the lines selected: the text behind the selection is not what stood there: folded', async t => {
  const m = await onMac(t, FAR);
  m.type('xy');
  m.c.setRange({ start: 0, end: 2 });
  arrives(m, `${LONG}ab`, 0, LONG.length);
  assert.equal(m.c.pastes.size, 1);
  assert.equal(m.c.text(), '[Pasted text #1 +14 lines]');
});

// -- a key that wrote what stood there, while a paste is being read (boxmarks.js `rewritten`) --
// It is his new key, and the paste goes in before it, only where it wrote ALL that the
// paste was keyed over (24H1). The two conditions that say "that one character, the
// cursor behind it" could each go: no test had ONE character selected and the same
// character written somewhere else, or a mark that was no longer that one character.

// `sel` of `text` selected, ⌘V of "P", then `acts` before the read answers: the box.
async function raced(t, acts, text, sel) {
  const m = await onMac(t, FAR);
  m.put(text.slice(0, -1));
  m.type(text.at(-1));
  m.c.setRange({ start: sel[0], end: sel[1] });
  await m.paste('P');
  for (const act of acts) act(m);
  await m.lands('');
  await over(m);
  return m.c.text();
}
const key = (at, letter) => m =>
  typedOver(m, { start: at, end: at + 1 }, letter);

for (const [what, at, letter] of [
  ['a letter elsewhere', 4, 'b'],
  ['the first letter of the box', 0, 'a'],
  ['the blank right before it', 1, ' '],
])
  test(`"a x b", "x" selected, ⌘V, then the same character over ${what}: nothing he selected changed, the paste takes its place`, async t => {
    assert.equal(await raced(t, [key(at, letter)], 'a x b', [2, 3]), 'a P b');
  });

test('"a xx b", the first "x" selected, ⌘V, Backspace, the blank before it typed over itself, undo (the "x" is back, as it stood): the paste takes its place', async t => {
  const box = await raced(
    t,
    [
      m => typedOver(m, { start: 2, end: 3 }, ''),
      key(1, ' '),
      m => undone(m, 'a xx b', { start: 2, end: 3 }),
    ],
    'a xx b',
    [2, 3]
  );
  assert.equal(box, 'a Px b');
});

// -- 24H3's line goes when the box runs again (composer.js `underNote`) ------------------------

let names = 0;
// A Stop gives a queued message back.
const back = async (m, text) => {
  const uuid = `t24-${(names += 1)}`;
  logged(m.v, m.cx, 'u', { type: 'user', uuid, text, images: [], files: [] });
  logged(m.v, m.cx, 'c', lifecycle(uuid, 'cancelled'));
  await over(m);
};
const UNDER =
  'What came back stands above what you typed: Enter here says all of it to Claude as words, and does not take your line for a command or a shell command.';

test('"!make test", a message comes back above it, and he types "!" before the words: the box is a shell line again, the line that said "as words" goes, and Enter runs it', async t => {
  const m = await onMac(t, FAR);
  m.type('!make test');
  await back(m, 'fix the bug');
  assert.equal(line(m), UNDER);
  typedOver(m, { start: 0, end: 0 }, '!');
  assert.equal(m.c.text(), '!fix the bug\n!make test');
  assert.equal(m.c.bang, true);
  assert.equal(line(m), null);
  await m.enter();
  await over(m);
  assert.deepEqual(
    [went(m, 'user'), went(m, 'bash')],
    [[], ['fix the bug\n!make test']]
  );
});

test("…and where he writes a command of the pane over the words above: the line goes too (Enter there is the command's)", async t => {
  const m = await onMac(t, FAR);
  m.type('!make test');
  await back(m, 'fix the bug');
  typedOver(m, { start: 0, end: 'fix the bug'.length }, '/clear');
  assert.equal(m.c.text(), '/clear\n!make test');
  assert.equal(line(m), null);
});
