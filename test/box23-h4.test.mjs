import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h4.test.mjs
// What the walk found once 23H1 to 23H3 were fixed (the fixer's fresh walks, the
// ledger's "Left by box23"): four more ways for a paste under way to lose the place of
// its key, all in what the marks remember of a text (boxmarks.js `spans`, `undone`).
// Each as what a person does and meets, and as the walk that had the flag.
// Red before the fix: 6 of 6.
import {
  FAR,
  clean,
  over,
  typedOver,
  undone,
  went,
} from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const { BoxMarks } = await import('../mod/boxmarks.js');

test('23H4: "dist", ⌘V behind it, Backspace twice, one undo: the paste lands behind the letter that came back', async t => {
  const m = await onMac(t, FAR);
  m.put('dist');
  await m.paste('P1 ');
  typedOver(m, { start: 3, end: 4 }, '');
  typedOver(m, { start: 2, end: 3 }, '');
  undone(m, 'dis', 2);
  await m.lands('');
  await over(m);
  // (One text was remembered, the first: "dis" had no places, and it was "diP1 s".)
  assert.equal(m.c.text(), 'disP1 ');
});

// (Turned by 23C2: the last eight were remembered, of the edits that reached into a
// place, and a text that was the box's again let go of those after it; now the text
// before every edit across the marks, sixty-four, a bound on what is kept: the way back
// is remembered as it goes, so thirty-two edits back fit.)
test('23H4: the marks remember the text before each edit, the last sixty-four: thirty-two edits back, each text has its place again', () => {
  const T = 'a'.repeat(70);
  const marks = new BoxMarks(T);
  const mark = marks.lands({ start: 70, end: 70 });
  for (let n = 69; n >= 0; n -= 1)
    marks.across({ at: n, del: 1, ins: '' }, { own: true });
  assert.equal(mark.start, 0);
  let held = 0;
  for (let s = marks.spans; s; s = s.older) held += 1;
  assert.equal(held, 64, 'no more than sixty-four');
  // (Back through them: each text has its place again.)
  for (let n = 1; n <= 32; n += 1) {
    marks.read(T.slice(0, n), true, n);
    assert.equal(mark.start, n, `${n} characters`);
  }
  held = 0;
  for (let s = marks.spans; s; s = s.older) held += 1;
  assert.equal(held, 64);
  // (The thirty-third back is not remembered: the place is read from the two texts, a
  // letter put in behind the cursor, where the text of that length had it at its end.)
  marks.read(T.slice(0, 33), true, 33);
  assert.equal(mark.start, 32);
});

test("23H4: a paste that took the place of its own selection leaves nothing remembered: Enter's line break over what a second paste was keyed over, taken out again, and the second lands over it", async t => {
  const m = await onMac(t, FAR);
  m.put('ab cd\nef');
  m.c.setRange({ start: 0, end: 2 });
  await m.paste('X');
  m.c.setRange({ start: 3, end: 6 });
  await m.paste('Y');
  await m.lands('');
  assert.equal(m.c.text(), 'X cd\nef');
  assert.deepEqual(m.c.range(), { start: 2, end: 5 });
  await m.enter();
  await m.lands('');
  await over(m);
  // (The text before the first paste landed was remembered, for nothing, and kept this
  // one from being remembered: the second went in behind "cd", and "X cdY⏎ef" was sent.)
  assert.deepEqual(went(m, 'user'), ['X Yef']);
});

test('23H4: what a paste was keyed over deleted and undone, where it begins as what follows it does (a blank): the paste lands over it', async t => {
  const m = await onMac(t, FAR);
  m.put('x yy z');
  m.c.setRange({ start: 1, end: 4 });
  await m.paste('P');
  typedOver(m, { start: 1, end: 4 }, '');
  assert.equal(m.c.text(), 'x z');
  undone(m, 'x yy z', { start: 1, end: 4 });
  await m.lands('');
  await over(m);
  // (Read from the two texts the words came back one character further on: "not what
  // the paste was keyed over", and it was "xP yy z".)
  assert.equal(m.c.text(), 'xP z');
});

test('23H4: his key over what a paste was keyed over wrote its first letter again, and the undo: the paste lands over it', async t => {
  const m = await onMac(t, FAR);
  m.put('aL1\nL2');
  m.c.setRange({ start: 0, end: 4 });
  await m.paste('x');
  typedOver(m, { start: 0, end: 4 }, 'a');
  assert.equal(m.c.text(), 'aL2');
  // (What his key took is selected again, as the app was seen to leave an undone
  // deletion: the two texts alone would say "L1⏎".)
  undone(m, 'aL1\nL2', { start: 0, end: 4 });
  await m.lands('');
  await over(m);
  // (Read from the two texts his key took "L1⏎" and the undo put that back: "not all
  // of what was selected", and it was "xaL1⏎L2".)
  assert.equal(m.c.text(), 'xL2');
});

test('23H4: the walks that had the flags (landing-fold, answer-not-shown, landing twice) are clean', async () => {
  await clean('pasteShort(0.31,0.29) pasteLong(0.18,0.96) backspace(0.53,0.46) backspace(0.67,0.14) undo(0.06,0.19)');
  await clean(
    'shiftEnter(0.63,0.81) pasteLines(0.53,0.90) pasteLong(0.54,0.54) pasteFile(0.78,0.22) caretEnd(0.90,0.99) selHalfToken(0.51,0.02) pasteLines(0.91,0.81) selLine(0.65,0.47) pasteLong(0.63,0.81) card(0.53,0.26) enter(0.23,0.57)'
  );
  await clean(
    'bang(0.64,0.06) selAll(0.47,1.00) pasteShort(0.64,0.20) pasteLong(0.40,0.94) word(0.97,0.84) selWord(0.05,0.50) letter(0.83,0.45) selAny(0.27,0.94) pasteSlash(0.40,0.74) cut(0.84,0.55) undo(0.93,0.52)'
  );
  await clean(
    'undo(0.15,0.07) undo(0.81,0.47) caretStart(0.35,0.44) letter(0.16,0.21) pasteLines(0.44,0.17) selLine(0.01,0.67) pasteShort(0.79,0.56) letter(0.12,0.15) undo(0.37,0.38)'
  );
});
