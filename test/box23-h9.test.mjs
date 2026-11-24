import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h9.test.mjs
// Found by the walk at 60 acts, and opened by 23H5 (the ledger's "Left by box23"):
// Enter's line break goes into the text as a key of his, read from the two texts, and
// comes out as a splice the box says (`unbroken`). Where the text begins with a line
// break and all of it is selected, the two disagree about which break it was, and a
// paste keyed right behind the first one went in behind everything. The places before
// a line break of his are remembered while a paste is under way (boxmarks.js
// `remember`), and the text as it was has them again.
// Red before the fix: 3 of 3.
import { FAR, clean, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const { BoxMarks } = await import('../mod/boxmarks.js');

test('23H9: a box that begins with a line break, ⌘V right behind it, all selected, Enter: the paste lands where its key was, and that goes', async t => {
  const m = await onMac(t, FAR);
  m.put('\nbc');
  m.c.setRange({ start: 1, end: 1 });
  await m.paste('P');
  m.c.setRange({ start: 0, end: 3 });
  await m.enter();
  assert.equal(m.c.text(), '\nbc');
  await m.lands('');
  await over(m);
  // (It went as "bcP".)
  assert.deepEqual(
    went(m, 'user').map(text => text.trim()),
    ['Pbc']
  );
});

test('23H9: the marks remember the places as they are, once for a text, and the text again has them whatever edit made it', () => {
  const marks = new BoxMarks('\nbc');
  const mark = marks.lands({ start: 1, end: 1 });
  marks.remember();
  marks.remember();
  assert.equal(marks.spans.text, '\nbc');
  assert.equal(marks.spans.older, null);
  // (The break over all of it, read as "bc" taken out behind the first break; then
  // said as the break at the start giving way to all three characters.)
  marks.across({ at: 1, del: 2, ins: '' }, { own: true });
  marks.across({ at: 0, del: 1, ins: '\nbc' }, { own: true, read: true });
  // (The text between is remembered in its turn: 23C2.)
  assert.deepEqual([mark.start, mark.end, marks.spans.text], [1, 1, '\n']);
  // (With no paste under way there is nothing to remember.)
  marks.landed(mark);
  marks.remember();
  assert.equal(marks.spans, null);
});

test('23H9: the walk that had the flag (answer-not-shown) is clean', async () => {
  await clean(
    'card(0.81,0.22) pasteLong(0.38,0.08) caretStart(0.10,0.30) shiftEnter(0.43,0.58) pasteLines(0.03,0.92) selAll(0.99,0.43) enter(0.01,0.06)'
  );
});
