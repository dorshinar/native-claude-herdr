import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23b-t3.test.mjs
// 23T3 (pass 23's tests lens): the stand-in's undo left a bare cursor at a guessed
// place; the app puts back what a deletion took SELECTED (seen live, the test app
// 0.1.17: stubs/box23-walk.mjs says in its head what was seen and what is generalised
// from it). The stand-in answers so now, in the walk's `undo` and in `undone`, and the
// box's rules for an undo hold under it: these scenes, and test/box23-h1, -h4, -h8.
// And one answer turned under it: the pane read where his change ended by where what is
// selected BEGINS, which for a bare cursor is the same place and for what an undo
// brought back is its other end (composer.js `marksTo`).
// Red before: 4 of 5 by what `undone` leaves selected; with the stand-in as it is now
// and the pane as it was, 1 of 5 ("a foo foo b").
import { FAR, LONG, over, typedOver, undone, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

test('23T3: the stand-in: an undone deletion comes back selected, in one change; one character back leaves a bare cursor', async t => {
  const m = await onMac(t, FAR);
  m.put('one two three');
  typedOver(m, { start: 0, end: 13 }, '');
  undone(m, 'one two three');
  assert.deepEqual([m.c.text(), m.c.range()], ['one two three', { start: 0, end: 13 }]);
  // (Out of the middle, by what the two texts say; where words beside it begin or end
  // as it does they say another stretch, and the test says which was selected.)
  typedOver(m, { start: 4, end: 8 }, '');
  undone(m, 'one two three');
  assert.deepEqual([m.c.text(), m.c.range()], ['one two three', { start: 5, end: 9 }]);
  typedOver(m, { start: 4, end: 8 }, '');
  undone(m, 'one two three', { start: 4, end: 8 });
  assert.deepEqual(m.c.range(), { start: 4, end: 8 });
  // (A letter typed next takes the place of what is selected: the kit's own, seen live.)
  typedOver(m, m.c.range(), 'x');
  assert.equal(m.c.text(), 'one xthree');
  undone(m, 'one two three', { start: 4, end: 8 });
  typedOver(m, { start: 12, end: 13 }, '');
  undone(m, 'one two three');
  assert.deepEqual(m.c.range(), { start: 13, end: 13 });
  undone(m, 'one two thre', 5);
  assert.deepEqual(m.c.range(), { start: 5, end: 5 });
});

test('23T3: twelve lines and a pasted log, all deleted, undone (all selected), a letter typed over all of it, undone again: the log is behind its token, and Enter sends it', async t => {
  const m = await onMac(t, FAR);
  for (let i = 0; i < 12; i += 1) {
    m.type(`line ${i}`);
    typedOver(m, m.c.range(), '\n');
  }
  await m.paste(LONG);
  await m.lands('');
  const box = m.c.text();
  typedOver(m, { start: 0, end: box.length }, '');
  undone(m, box);
  assert.deepEqual(m.c.range(), { start: 0, end: box.length });
  assert.deepEqual([m.c.text(), m.c.pastes.get(1)], [box, LONG]);
  typedOver(m, m.c.range(), 'x');
  assert.deepEqual([m.c.text(), m.c.pastes.size], ['x', 0]);
  undone(m, box, { start: 0, end: box.length });
  assert.deepEqual([m.c.text(), m.c.pastes.get(1)], [box, LONG]);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'user'), [box.replace('[Pasted text #1 +14 lines]', LONG)]);
});

test('23T3: "a foo foo b", the first "foo " deleted, ⌘V inside the "foo" that is left, the undo (its words selected): the paste lands inside the word it was keyed in', async t => {
  const m = await onMac(t, FAR);
  m.put('a foo foo b');
  typedOver(m, { start: 2, end: 6 }, '');
  m.c.setRange({ start: 4, end: 4 });
  await m.paste('X');
  undone(m, 'a foo foo b', { start: 2, end: 6 });
  await m.lands('');
  await over(m);
  assert.equal(m.c.text(), 'a foo foXo b');
});

test('23T3: what a paste was keyed over deleted and undone, selected again as the app leaves it: the paste takes its place', async t => {
  const m = await onMac(t, FAR);
  m.put('rm --force build');
  m.c.setRange({ start: 3, end: 11 });
  await m.paste('-rf ');
  typedOver(m, { start: 3, end: 11 }, '');
  undone(m, 'rm --force build');
  assert.deepEqual(m.c.range(), { start: 3, end: 11 });
  await m.lands('');
  await over(m);
  assert.equal(m.c.text(), 'rm -rf build');
});

test('23T3: a word typed over a selection and undone, a paste keyed before it meanwhile: the paste lands where its key was', async t => {
  const m = await onMac(t, FAR);
  m.put('git add  b');
  m.c.setRange({ start: 8, end: 8 });
  await m.paste('a.txt');
  typedOver(m, { start: 4, end: 10 }, 'z');
  undone(m, 'git add  b');
  assert.deepEqual(m.c.range(), { start: 4, end: 10 });
  await m.lands('');
  await over(m);
  assert.equal(m.c.text(), 'git add a.txt b');
});
