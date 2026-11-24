import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h1.test.mjs
// 23H1: a paste keyed at a BARE cursor keeps its place when an edit takes out the words
// it stood in, or right behind, and the text comes back (boxmarks.js `spans`: it
// remembered only a mark with a selection). What a person does and meets (the lens'
// probes B1, B3, B4 of `/tmp/p23-pane/src/test/p23-two.mjs`), the marks alone, and the
// shortest walks that had a flag (test/box23-walk.test.mjs: the walk itself).
// Red before the fix: 6 of 6.
import { FAR, clean, over, typedOver, undone, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const { BoxMarks } = await import('../mod/boxmarks.js');

test('23H1: "!rm -rf  build", ⌘V before "build", "-rf  build" typed over and undone, Enter: the shell runs the line with the paste where its key was', async t => {
  const m = await onMac(t, FAR);
  m.put('!rm -rf  build');
  m.c.setRange({ start: 9, end: 9 });
  await m.paste('old-');
  typedOver(m, { start: 4, end: 14 }, 'z');
  assert.equal(m.c.text(), '!rm z');
  undone(m, '!rm -rf  build');
  await m.enter();
  await m.lands('');
  await over(m);
  // (It ran "rm old--rf  build", and no line said so.)
  assert.deepEqual(went(m, 'bash'), ['rm -rf  old-build']);
  assert.deepEqual(went(m, 'user'), []);
});

test('23H1: the same with no Enter: the paste lands where its key found the cursor', async t => {
  const m = await onMac(t, FAR);
  m.put('git add  b');
  m.c.setRange({ start: 8, end: 8 });
  await m.paste('a.txt');
  typedOver(m, { start: 4, end: 10 }, 'z');
  undone(m, 'git add  b');
  await m.lands('');
  await over(m);
  assert.equal(m.c.text(), 'git add a.txt b');
});

test("23H1: Enter's own line break over a selection the cursor of the paste stood in: what goes is the box of the key with the paste in its place", async t => {
  const m = await onMac(t, FAR);
  m.type('b');
  await m.paste('foo ');
  m.type('x');
  m.c.setRange({ start: 0, end: 2 });
  await m.enter();
  await m.lands('');
  await over(m);
  // (As where the read answers at once: "bfoo x". It went as "foo bx".)
  assert.deepEqual(went(m, 'user'), ['bfoo x']);
});

test('23H1: the words right before the cursor deleted and undone: the paste lands behind them again', async t => {
  const m = await onMac(t, FAR);
  m.type('z');
  await m.paste('P1 ');
  typedOver(m, { start: 0, end: 1 }, '');
  undone(m, 'z');
  await m.lands('');
  await over(m);
  assert.equal(m.c.text(), 'zP1 ');
});

test('23H1: the marks remember a bare cursor inside or at the end of what an edit took, and the same text has it again', () => {
  for (const [took, collapsed, left] of [
    [{ at: 1, del: 3, ins: 'z' }, 1, 'azd'], // "b c" typed over: the cursor stood inside it
    [{ at: 0, del: 3, ins: '' }, 0, 'cd'], // "ab " deleted: the cursor stood right behind it
  ]) {
    const marks = new BoxMarks('ab cd');
    const mark = marks.lands({ start: 3, end: 3 });
    marks.across(took, { own: true });
    assert.deepEqual([mark.start, mark.end], [collapsed, collapsed]);
    assert.equal(
      marks.spans?.text,
      'ab cd',
      'the text before the edit is remembered'
    );
    marks.read('ab cd', true, 5);
    assert.deepEqual([mark.start, mark.end], [3, 3]);
    // (…and the text before the way back is remembered in its turn: 23C2.)
    assert.equal(marks.spans.text, left);
  }
  // (Words taken from the cursor on leave it where it is, and the text before them is
  // remembered all the same. Turned by 23C2: nothing was, and a character deleted right
  // behind a bare cursor and undone, the cursor before it, moved the paste behind it:
  // the walk's seed 36000605.)
  const marks = new BoxMarks('ab cd');
  const mark = marks.lands({ start: 3, end: 3 });
  marks.across({ at: 3, del: 2, ins: '' }, { own: true });
  assert.deepEqual([mark.start, marks.spans?.text], [3, 'ab cd']);
  marks.read('ab cd', true, 3);
  assert.deepEqual([mark.start, marks.spans.text], [3, 'ab ']);
});

test('23H1: the shortest walks that had a flag (landing, sent-not-shown, answer-not-shown) are clean', async () => {
  await clean(
    'letter(0.95,0.86) pasteShort(0.10,0.89) backspace(0.35,0.42) undo(0.74,0.72)'
  );
  await clean(
    'letter(0.28,0.74) pasteShort(0.61,0.94) letter(0.63,0.70) selWord(0.89,0.50) enter(0.19,0.94)'
  );
  await clean(
    'letter(0.09,0.25) card(0.60,0.02) caretAny(0.36,0.46) letter(0.87,0.76) pasteShort(0.58,0.90) selAll(0.69,0.74) enter(0.88,0.45)'
  );
});
