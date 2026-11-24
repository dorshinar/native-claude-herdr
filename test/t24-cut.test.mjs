// tools/test.sh node test/t24-cut.test.mjs
// Found while judging a mutant of pass 24's tests lens (X09: composer.js `changed`,
// "the text his last cut left" kept only for a change the FIELD says). 24H2's second
// half: his lines, a word they end with put over all of them, another key, two undos:
// the lines come back selected, more of them selected than the two texts say came in,
// and they stand as they stood because the box holds the very text his cut left
// (`cutFrom`). box24's test puts the word in through the field. A PASTE does not come
// through the field: the pane lands it itself (`pasted`; on the Mac `land`, once the
// clipboard's script answered) and says its change, which was no "person's" change, so
// the cut was not kept: ⌘V of "foo " over his fourteen lines, Backspace, undo, undo,
// and his lines were "[Pasted text #1 +14 lines]", which he cannot read or edit.
// A paste over what he selected is his cut too: every change that is read here is his
// (what the pane puts in by itself is not read as a change: `place`, `put`).
// (Whether the field's undo gives back what a landed paste took, selected, is box24's
// open look in the app; the stand-in's undo is the one seen for a deletion.)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FAR, LONG, over, typedOver, undone } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const lines = (m, n) => {
  for (let i = 0; i < n; i += 1) {
    m.type(`line ${i}`);
    if (i < n - 1) typedOver(m, m.c.range(), '\n');
  }
};
// His fourteen lines and "foo ", all of it selected.
async function selected(t) {
  const m = await onMac(t, FAR);
  lines(m, 14);
  m.type('foo ');
  const box = m.c.text();
  m.c.setRange({ start: 0, end: box.length });
  return { m, box };
}
// Backspace, then two undos: the paste is back, then what it took, selected.
const andBack = (m, box) => {
  typedOver(m, { start: 3, end: 4 }, '');
  undone(m, 'foo ', 4);
  undone(m, box, { start: 0, end: box.length });
};

test('his fourteen lines and "foo ", all selected, "foo " PASTED over them (the pane puts it in at the cursor), Backspace, two undos: they stand as they stood', async t => {
  const { m, box } = await selected(t);
  m.c.pasted([], 'foo ', null, m.cx);
  assert.equal(m.c.text(), 'foo ');
  andBack(m, box);
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
});

test('…and by ⌘V on the Mac, where the paste lands once its script has answered: the same', async t => {
  const { m, box } = await selected(t);
  await m.paste('foo ');
  await m.lands('');
  await over(m);
  assert.equal(m.c.text(), 'foo ');
  andBack(m, box);
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
});

test('the twin: with such a cut behind him, a long text PASTED behind "ab" is a paste, folded', async t => {
  const { m } = await selected(t);
  m.c.pasted([], 'ab', null, m.cx);
  m.c.pasted([], LONG, null, m.cx);
  assert.equal(m.c.text(), 'ab[Pasted text #1 +14 lines]');
});
