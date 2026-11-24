import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h7.test.mjs
// Found by the walk (the ledger's "Left by box23"): a place inside what an edit took is
// at the edit's start (boxmarks.js `moved` said so, and kept it as far from the edit's
// end as it was): a paste keyed over words that an earlier paste then took the place of
// landed inside the earlier paste's text, and inside its token the paste was gone.
// Red before the fix: 4 of 4.
import { FAR, LONG, clean, over } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const { moved } = await import('../mod/boxmarks.js');

test('23H7: all selected and ⌘V, then the last word selected and ⌘V, before the first read answers: the second paste lands behind the first, not inside it', async t => {
  const m = await onMac(t, FAR);
  m.put('abcdef');
  m.c.setRange({ start: 0, end: 6 });
  await m.paste('UVWXYZ');
  m.c.setRange({ start: 4, end: 6 });
  await m.paste('x');
  await m.lands('');
  await m.lands('');
  await over(m);
  // (It was "UVWXxYZ".)
  assert.equal(m.c.text(), 'UVWXYZx');
});

test("23H7: …and where the first is a long one: its token stays whole, with its paste", async t => {
  const m = await onMac(t, FAR);
  m.put('see the lines]');
  m.c.setRange({ start: 0, end: 14 });
  await m.paste(LONG);
  m.c.setRange({ start: 8, end: 14 });
  await m.paste('x');
  await m.lands('');
  await m.lands('');
  await over(m);
  // (The token ends as the words did, "lines]": the second paste took the place of
  // that, "[Pasted text #1 +14 x", and the first paste was gone.)
  assert.equal(m.c.text(), '[Pasted text #1 +14 lines]x');
  assert.equal(m.c.pastes.get(1), LONG);
});

test('23H7: a place inside what an edit took is at its start; behind it, as much further on; inside a token that only took another number, as far into it', () => {
  const e = { at: 3, del: 4, ins: 'a long text put in' };
  assert.deepEqual(
    [2, 3, 4, 6, 7, 9].map(place => moved(e, place)),
    [2, 3, 3, 3, 7 + 14, 9 + 14]
  );
  assert.equal(moved({ at: 3, del: 4, ins: '12345', keeps: true }, 5), 6);
});

test('23H7: the walk that had the flag (landing) is clean', async () => {
  await clean(
    'pasteBang(0.49,0.28) undo(0.45,0.54) selAll(0.09,0.29) pasteLong(0.69,0.60) selWord(0.89,0.73) pasteShort(0.97,0.26)'
  );
});
