import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h6.test.mjs
// Found by the walk (the ledger's "Left by box23"): Enter over a selected line break
// writes what stood there, and `rewritten` took that for a key of his inside what a
// paste was keyed over ("it holds his new key now"). Where the box takes Enter's break
// out again (the Enter waits for that paste), the line break is the one the paste was
// keyed over, as it was (boxmarks.js `unwritten`).
// Red before the fix: 3 of 3.
import { FAR, clean, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const { BoxMarks } = await import('../mod/boxmarks.js');

test('23H6: a line break selected, ⌘V over it, Enter, the cursor moved: the paste takes the place of the line break, and that goes', async t => {
  const m = await onMac(t, FAR);
  m.put('\nfoo');
  m.c.setRange({ start: 0, end: 1 });
  await m.paste('dist');
  await m.enter();
  assert.equal(m.c.text(), '\nfoo');
  m.c.setRange({ start: 4, end: 4 });
  await m.lands('');
  await over(m);
  // (The paste went in before the line break: "dist⏎foo" was sent.)
  assert.deepEqual(went(m, 'user'), ['distfoo']);
});

test('23H6: the marks give back what a key that wrote what stood there took, where that key was Enter; any edit since, and it stays his', () => {
  const marks = new BoxMarks('a\nb');
  const mark = marks.lands({ start: 1, end: 2 });
  mark.was = '\n';
  marks.rewritten(2);
  assert.equal(mark.was, null);
  marks.unwritten();
  assert.equal(mark.was, '\n');
  // (A key of his own, then another edit: nothing comes back.)
  marks.rewritten(2);
  marks.across({ at: 3, del: 0, ins: 'c' }, { own: true });
  marks.unwritten();
  assert.equal(mark.was, null);
});

test('23H6: the walk that had the flag (sent-not-shown) is clean', async () => {
  await clean(
    'selHalfToken(0.44,0.30) caretEnd(0.18,0.66) button(0.88,0.33) shiftEnter(0.57,0.84) pasteBang(0.30,0.09) selLine(0.48,0.18) pasteShort(0.32,0.85) enter(0.92,0.29) letter(0.19,0.08) undo(0.14,0.32)'
  );
});
