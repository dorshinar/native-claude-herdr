import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box24-h1.test.mjs
// 24H1 (pass 24's pane lens): a paste keyed over a selection, its read under way, and
// a key of his that writes the character it is typed over (the text is as it was).
// Since pass 22 every such key inside what the paste was keyed over made those words
// "his new key" (boxmarks.js `rewritten`: the mark lost its `was`), and the paste went
// in before them. The field keeps no undo step for such a key (seen in the app), so
// nothing gave `was` back: "a" selected, ⌘V, a word typed over it, a letter of the word
// typed over itself, undo: the "a" stood there again, every key of his undone, and the
// paste went in before it; the "a" went out with the message.
// The rule now: the key is his new key only where it wrote ALL that the paste was
// keyed over, while that stands as it stood (one character selected, ⌘V, the same
// character typed: in a plain field the paste stands before it: 22H3). The same
// character over a PART of what was selected changed nothing he selected: the paste
// takes its place.
// Red before: 7 of 15.
import { FAR, clean, over, typedOver, undone } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const TEXT = 'fix foo and bar';
// "foo" selected, ⌘V of "P", then `acts` before the read answers: the box.
async function raced(t, acts, text = TEXT, sel = [4, 7]) {
  const m = await onMac(t, FAR);
  // (Typed, the last letter as his last edit: what an undo takes where the key
  // before it was no step.)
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
// His undo of the edit before the paste's key: the last letter goes.
const undoLast = m => undone(m, m.c.text().slice(0, -1), m.c.text().length - 1);

for (const [name, acts, box, text, sel] of [
  // -- a different character typed over part of what was selected
  [
    'another letter over its first letter: before what is left of it',
    [key(4, 'x')],
    'fix Pxoo and bar',
  ],
  [
    '…and one undo (the letter is back): in its place',
    [key(4, 'x'), m => undone(m, TEXT, 5)],
    'fix P and bar',
  ],
  // -- the same character typed over itself inside what was selected
  [
    'the same letter over its first letter: in its place',
    [key(4, 'f')],
    'fix P and bar',
  ],
  [
    'the same letter over a letter in its middle: in its place',
    [key(5, 'o')],
    'fix P and bar',
  ],
  [
    '…and one undo (it takes the edit before, the last letter): in its place',
    [key(4, 'f'), undoLast],
    'fix P and ba',
  ],
  // -- outside it
  [
    'the same letter over a letter elsewhere: in its place',
    [key(12, 'b')],
    'fix P and bar',
  ],
  ['…and one undo: in its place', [key(12, 'b'), undoLast], 'fix P and ba'],
  // -- right at its end, and right before it
  [
    'the same letter over its last letter: in its place',
    [key(6, 'o')],
    'fix P and bar',
  ],
  [
    'the same blank over the blank right behind it: in its place',
    [key(7, ' ')],
    'fix P and bar',
  ],
  [
    'the same blank over the blank right before it: in its place',
    [key(3, ' ')],
    'fix P and bar',
  ],
  ['…and one undo: in its place', [key(6, 'o'), undoLast], 'fix P and ba'],
  // -- his key wrote ALL of it: one character selected, the same character typed
  [
    'one letter selected, the same letter typed over it: before his new key (22H3)',
    [key(2, 'x')],
    'a Px b',
    'a x b',
    [2, 3],
  ],
  [
    '…and one undo (the last letter goes; his key is no step): before his key still',
    [key(2, 'x'), undoLast],
    'a Px ',
    'a x b',
    [2, 3],
  ],
  // -- what the walk found (27020015): he typed over all of it, wrote a letter of his
  // word again, and undid: what was selected stands as it stood.
  [
    'a word typed over it, a letter of the word over itself, undo: in its place',
    [
      m => typedOver(m, { start: 4, end: 7 }, 'x'),
      key(4, 'x'),
      m => undone(m, TEXT),
    ],
    'fix P and bar',
  ],
])
  test(`24H1: a paste keyed over "foo", then ${name}: ${JSON.stringify(box)}`, async t => {
    assert.equal(await raced(t, acts, text, sel), box);
  });

test('24H1: the walk that had the flag left once the stand-in was right (seed 27020015, the wide bag) is clean', async () => {
  await clean(
    'letter(0.73,0.12) bang(0.18,0.43) pasteBang(0.43,0.75) letter(0.05,0.89) selAny(0.71,0.99) pasteShort(0.59,0.92) word(0.68,0.37) sameKey(0.94,0.55) undoTwo(0.63,0.12)'
  );
});
