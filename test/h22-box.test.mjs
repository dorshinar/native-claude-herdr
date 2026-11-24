// 22H2, 22H3, 22H4: what he does between a paste's key (⌘V over a selection) and its
// landing, where the two texts or the mark's span said something else than he did.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { onMac as paneOnMac } from './stubs/mac.mjs';
import { holdClock } from './stubs/pane.mjs';

await import('../mod/main.js');
holdClock();

const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};
const LONG = Array.from({ length: 14 }, (_, i) => `r${i + 1}`).join('\n');

async function onMac(t) {
  const mac = await paneOnMac(t, {
    far: { ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } } },
  });
  const { c, cx } = mac;
  cx.elapse(3000);
  const keys = text => {
    c.input.replace(text);
    c.input.say('change', {});
  };
  return Object.assign(mac, {
    keys,
    del: () => keys(''),
    sel: (start, end = start) => c.setRange({ start, end }),
    // The field's undo: the text as it was, said as a change.
    undoTo(text, at) {
      c.input.set_value(c.bang ? text.slice(1) : text);
      c.setRange({ start: at, end: at });
      c.input.say('change', {});
    },
  });
}

// The box after: the text, `sel` selected, ⌘V of `clip`, `act` before the read answers.
async function raced(t, { text, sel, clip, act }) {
  const mac = await onMac(t);
  const { c, cx } = mac;
  mac.put(text);
  mac.sel(sel[0], sel[1]);
  await mac.paste(clip);
  await act(mac);
  await turns();
  while (c.pasting && mac.runs.length) await mac.lands('');
  await turns();
  await cx.settle();
  return c.text();
}

const CASES = [
  // 22H2: the same words beside what he selected and then deleted: the paste stands
  // where the deleted ones stood, and the ones he kept stay.
  ['22H2: the first of two "foo " deleted in the read', 'a foo foo b', [2, 6], 'BAR', m => m.del(), 'a BARfoo b'],
  ['22H2: the first of two same lines deleted in the read', 'ls\nls\nmake', [0, 3], 'BAR', m => m.del(), 'BARls\nmake'],
  ['22H2: "foofoo", the first deleted', 'foofoo', [0, 3], 'BAR', m => m.del(), 'BARfoo'],
  ['22H2: one of three line breaks deleted', 'a\n\n\nb', [1, 2], 'BAR', m => m.del(), 'aBAR\n\nb'],
  ['22H2: the second of two deleted (as before)', 'a foo foo b', [6, 10], 'BAR', m => m.del(), 'a foo BARb'],
  ['22H2: a long paste, the first of two same words deleted', 'a foo foo b', [2, 6], LONG, m => m.del(), 'a [Pasted text #1 +14 lines]foo b'],
  ['22H2: deleted, and the same word typed at the end', 'foo bar', [0, 3], 'P', m => (m.del(), m.sel(4), m.type(' foo')), 'P bar foo'],
  // 22H3: a key that wrote what stood there: his new key stays, the paste before it.
  ['22H3: Shift+Enter over the selected line break', 'one\ntwo', [3, 4], 'BAR', m => m.keys('\n'), 'oneBAR\ntwo'],
  ['22H3: the same letter typed over the selected letter', 'a x b', [2, 3], 'BAR', m => m.keys('x'), 'a BARx b'],
  // 22H4: a letter typed right in front of the selected word is no part of it.
  ['22H4: typed right in front of the selected word', 'fix foo and bar', [4, 7], 'P', m => (m.sel(4), m.type('x')), 'fix xP and bar'],
  ['22H4: the same in a shell line', '!rm -rf build', [8, 13], 'dist', m => (m.sel(8), m.type('x')), '!rm -rf xdist'],
  // As before these fixes.
  ['typed over the selection', 'fix foo and bar', [4, 7], 'P', m => m.type('x'), 'fix Px and bar'],
  ['typed over the selection, then undo', 'fix foo and bar', [4, 7], 'P', m => (m.type('x'), m.undoTo('fix foo and bar', 7)), 'fix P and bar'],
  ['deleted the selection, then undo', 'fix foo and bar', [4, 7], 'P', m => (m.del(), m.undoTo('fix foo and bar', 7)), 'fix P and bar'],
  ['all selected at the key, typed over', 'fix foo', [0, 7], 'P', m => m.type('y'), 'Py'],
  ['typed right behind the selected word', 'fix foo and bar', [4, 7], 'P', m => (m.sel(7), m.type('d')), 'fix Pd and bar'],  // 22C1: his undo of a deletion, where what follows the selection begins as it does:
  // the undo was "a change behind every place", and the paste landed in front.
  ['22C1: one of two flags deleted, then undo', '!rm --force --recursive x', [4, 12], 'P ', m => (m.del(), m.undoTo('!rm --force --recursive x', 12)), '!rm P --recursive x'],
  ['22C1: the same, the undo leaves the cursor where the deletion was', '!rm --force --recursive x', [4, 12], 'P ', m => (m.del(), m.undoTo('!rm --force --recursive x', 4)), '!rm P --recursive x'],
  ['22C1: the first of two same words deleted, then undo', 'a foo foo b', [2, 6], 'BAR', m => (m.del(), m.undoTo('a foo foo b', 6)), 'a BARfoo b'],
  ['22C1: typed over the selection, then undo, the same letter follows', 'a foo fy', [2, 6], 'P', m => (m.type('x'), m.undoTo('a foo fy', 6)), 'a Pfy'],
  ['22C1: one of a doubled blank deleted, then undo', 'ab  cd', [2, 3], 'P', m => (m.del(), m.undoTo('ab  cd', 3)), 'abP cd'],
  ['22C1: a line deleted, the next begins alike, then undo', 'git add a\ngit add b', [0, 10], 'P\n', m => (m.del(), m.undoTo('git add a\ngit add b', 10)), 'P\ngit add b'],
  // 22C2: a key that wrote what stood there INSIDE the selected words: one answer for
  // its first letter and its last. (It was "the paste lands in front" for both; since
  // 24H1 the paste takes the words' place for both: the same character over a part of
  // what was selected changed nothing he selected, and the field keeps no undo step
  // for it. test/box24-h1.test.mjs.)
  ['22C2: the same letter over the first letter of the selected word', 'a foo b', [2, 5], 'BAR', m => (m.sel(2, 3), m.keys('f')), 'a BAR b'],
  ['22C2: the same letter over the last letter of the selected word', 'a foo b', [2, 5], 'BAR', m => (m.sel(4, 5), m.keys('o')), 'a BAR b'],
  ['22C2: Shift+Enter over the break inside the selected lines', 'a\nb c', [0, 3], 'BAR', m => (m.sel(1, 2), m.keys('\n')), 'BAR c'],
  // 22T6: …and the same letter over a letter ELSEWHERE leaves the paste its place.
  ['22T6: the same letter over a letter elsewhere', 'fix foo and bar', [4, 7], 'P', m => (m.sel(12, 13), m.keys('b')), 'fix P and bar'],
];

for (const [name, text, sel, clip, act, want] of CASES)
  test(name, async t => {
    assert.equal(await raced(t, { text, sel, clip, act }), want);
  });
