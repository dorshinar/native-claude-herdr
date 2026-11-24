import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23b-t2.test.mjs
// 23T2 (pass 23's tests lens): lines he typed by hand, all selected and deleted, then
// one undo: the lines came back in one step, and a long text that arrives in one step
// was folded: the box showed "[Pasted text #1 +14 lines]" for his own words, which he
// could no longer read or edit (what went was whole). 23H8 had held this only where the
// deletion took a paste. The text the box held before his last change, coming back, is
// his undo: it stands as it stood.
// Red before the fix: 3 of 6 (green: the two that hold what is still folded, and the one
// that holds 23H8's rule for a text put in again at another place, red without `limbo`).
import {
  FAR,
  LONG,
  over,
  typedOver,
  undone,
  went,
} from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

// Lines typed by hand: each letter a key, each line break a Shift+Enter.
const lines = (m, n, from = 0) => {
  for (let i = from; i < from + n; i += 1) {
    m.type(`line ${i}`);
    if (i < from + n - 1) typedOver(m, m.c.range(), '\n');
  }
};

test('23T2: fourteen lines typed by hand, all selected, Backspace, one undo: the box holds his lines, no token, and Enter sends them', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  assert.equal(box.split('\n').length, 14);
  typedOver(m, { start: 0, end: box.length }, '');
  assert.equal(m.c.text(), '');
  undone(m, box);
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'user'), [box]);
});

test('23T2: the same with a bare cursor behind them after the undo: the rule is the text, not the cursor', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, '');
  undone(m, box, box.length);
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
});

test('23T2: twelve of his lines deleted out of the middle and undone: they stand as they stood', async t => {
  const m = await onMac(t, FAR);
  m.type('see:');
  typedOver(m, m.c.range(), '\n');
  lines(m, 12);
  typedOver(m, m.c.range(), '\n');
  m.type('and say why');
  const box = m.c.text();
  const [start, end] = [box.indexOf('line 0'), box.indexOf('\nand say why')];
  typedOver(m, { start, end }, '');
  assert.equal(m.c.text(), 'see:\n\nand say why');
  undone(m, box);
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
});

test('23T2: his lines with a pasted log among them, cut and pasted in again further up: they stand as they stood, the log behind its token (the rule of 23H8, which no test held for another place)', async t => {
  const m = await onMac(t, FAR);
  m.type('top');
  typedOver(m, m.c.range(), '\n');
  lines(m, 12);
  typedOver(m, m.c.range(), '\n');
  await m.paste(LONG);
  await m.lands('');
  const box = m.c.text();
  const cut = box.slice(4);
  assert.match(cut, /^line 0\n(.+\n){11}\[Pasted text #1 \+14 lines\]$/);
  typedOver(m, { start: 4, end: box.length }, '');
  assert.equal(m.c.text(), 'top\n');
  m.c.setRange({ start: 0, end: 0 });
  await m.paste(cut);
  await m.lands('');
  // (Folded, it was "[Pasted text #2 +13 lines]top⏎", the log gone with the old token.)
  assert.equal(m.c.text(), `${cut}top\n`);
  assert.equal(m.c.pastes.get(1), LONG);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'user'), [`${cut.replace('[Pasted text #1 +14 lines]', LONG)}top`]);
});

// -- what is folded as before

test('23T2: a long text that arrives in one step where his last change took another: folded, as a paste is', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, '');
  // (Not his undo: other words than the box held.)
  typedOver(m, { start: 0, end: 0 }, LONG);
  assert.equal(m.c.text(), '[Pasted text #1 +14 lines]');
  assert.equal(m.c.pastes.get(1), LONG);
});

test('23T2: a long text that arrives in one step behind his words: folded, as a paste is', async t => {
  const m = await onMac(t, FAR);
  m.type('see ');
  typedOver(m, { start: 4, end: 4 }, LONG);
  assert.equal(m.c.text(), 'see [Pasted text #1 +14 lines]');
  assert.equal(m.c.pastes.get(1), LONG);
});

// Seen in the app (0.1.17): all deleted, a letter typed, undo (the letter goes), undo:
// the lines come back in one change and SELECTED WHOLE; a paste leaves a bare cursor.
test('23T2, two steps back: his fourteen lines deleted, a letter typed, two undos: the lines come back selected and stand as they stood', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, '');
  m.type('x');
  undone(m, '');
  undone(m, box);
  assert.deepEqual(m.c.range(), { start: 0, end: box.length });
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'user'), [box]);
});

test('23T2, two steps back, a bare cursor behind what came in: that is a paste, folded as ever', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, '');
  m.type('x');
  undone(m, '');
  undone(m, box, box.length);
  assert.equal(m.c.pastes.size, 1);
  assert.match(m.c.text(), /^\[Pasted text #1 \+14 lines\]$/);
});

test('23T2, two steps back over a key: his lines selected, "/" typed over them, a blank, two undos: the lines come back selected in place of the "/" and stand as they stood', async t => {
  const m = await onMac(t, FAR);
  lines(m, 14);
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, '/');
  m.type(' ');
  undone(m, '/');
  undone(m, box);
  assert.deepEqual(m.c.range(), { start: 0, end: box.length });
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.size, 0);
});
