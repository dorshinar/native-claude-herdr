import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box24-h2.test.mjs
// 24H2 (pass 24's pane lens): a long text that arrives SELECTED is his undo and is not
// folded (composer.js `cameSelected`: what the field's undo brings back arrives
// selected, a paste leaves a bare cursor; seen in the app). The rule asked only that
// the text around the selection was the text before: a selection that covers MORE than
// what came in counted too ("ab", fourteen lines come in behind it, all selected: by
// the selection that was "ab" taken and everything put in), and five thousand lines
// stood in the box unfolded.
// Now also: what is selected is no longer than what the change put in, as the two
// texts say it, but for ONE character: the key an undo takes may be the first or the
// last letter of what it brings back (the lens' own wording of the fix, "not longer
// than what the change put in", folds his lines there: the third test).
// Nothing the pane lands itself arrives selected: the last two tests.
// Red before: 2 of 7 (with the lens' wording as it stands, the third and the fourth).
import { FAR, LONG, over, typedOver, undone } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

// A text that comes through the field in one change and stands selected from `from`.
const arrives = (m, text, from) => {
  m.c.input.replace(text);
  m.c.setRange({ start: from, end: m.c.text().length });
  m.c.input.say('change', {});
};
// Lines typed by hand: each letter a key, each line break a Shift+Enter.
const lines = (m, n) => {
  for (let i = 0; i < n; i += 1) {
    m.type(`line ${i}`);
    if (i < n - 1) typedOver(m, m.c.range(), '\n');
  }
};

test('24H2: "ab", fourteen lines come in behind it in one change and ALL of the box is selected: more than came in, a paste, folded', async t => {
  const m = await onMac(t, FAR);
  m.type('ab');
  arrives(m, LONG, 0);
  assert.equal(m.c.text(), 'ab[Pasted text #1 +14 lines]');
  assert.equal(m.c.pastes.get(1), LONG);
});

test('24H2: "see: ab", fourteen lines behind it, selected from the "ab" on: more than came in, folded', async t => {
  const m = await onMac(t, FAR);
  m.type('see: ab');
  arrives(m, LONG, 5);
  assert.equal(m.c.text(), 'see: ab[Pasted text #1 +14 lines]');
});

test('24H2: his fourteen lines, all selected, their own first letter typed over them, a blank, two undos: they come back selected and stand as they stood (the key an undo takes may be a letter of what comes back)', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, 'l');
  m.type(' ');
  undone(m, 'l');
  undone(m, box, { start: 0, end: box.length });
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
});

test('24H2: …and their own last letter, a digit, typed over them: the same', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, '3');
  m.type(' ');
  undone(m, '3');
  undone(m, box, { start: 0, end: box.length });
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
});

test('24H2: "see: ", fourteen lines come in behind it and stand selected, they alone: that is what an undo looks like, not folded (as before)', async t => {
  const m = await onMac(t, FAR);
  m.type('see: ');
  arrives(m, LONG, 5);
  assert.equal(m.c.text(), `see: ${LONG}`);
  assert.equal(m.c.pastes.size, 0);
});

// What the pane lands itself leaves a bare cursor where `changed` reads it: were one of
// these ever to leave its text selected, a paste would be "his undo".
const spied = m => {
  const seen = [];
  const changed = m.c.changed.bind(m.c);
  m.c.changed = (cx, how) => {
    if (how?.said) seen.push({ ...m.c.range(), ins: how.said.ins.length });
    return changed(cx, how);
  };
  return seen;
};

test('24H2: a paste that lands by its mark (`land`) leaves a bare cursor behind its text when the change is read, with a selection of his made since too; folded', async t => {
  const m = await onMac(t, FAR);
  m.type('see: ab');
  const seen = spied(m);
  await m.paste(LONG);
  m.c.setRange({ start: 0, end: 7 });
  await m.lands('');
  await over(m);
  assert.deepEqual(seen, [
    { start: 7 + LONG.length, end: 7 + LONG.length, ins: LONG.length },
  ]);
  assert.equal(m.c.text(), 'see: ab[Pasted text #1 +14 lines]');
});

test('24H2: a paste that goes in at the cursor (`pasted`, where no script is asked) leaves a bare cursor behind its text when the change is read, over a selection too; folded', async t => {
  const m = await onMac(t, FAR);
  m.type('see: ab');
  const seen = spied(m);
  m.c.setRange({ start: 5, end: 7 });
  m.c.pasted([], LONG, null, m.cx);
  assert.deepEqual(seen, [
    { start: 5 + LONG.length, end: 5 + LONG.length, ins: LONG.length },
  ]);
  assert.equal(m.c.text(), 'see: [Pasted text #1 +14 lines]');
});
