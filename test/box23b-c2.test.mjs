import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23b-c2.test.mjs
// 23C2 (pass 23's thermo lens): "the same text has the places it had" held only for
// some ways back to the text. The marks remembered a text where an edit reached into a
// place, and asked the memory only where the reading of a change did not take its short
// way, or where the change looked like an undo (`undone`, thirty lines of it): whether
// the same words typed again key by key were his, or what the paste was keyed over
// still, came out of which of those happened to apply. "fix foo and bar", "foo"
// selected, a paste keyed, f-o-o typed: "fix AAfoo and bar"; the same with a second
// paste keyed at the text's end: "fix AA and barBB".
// Now: every edit across the marks remembers the text before it, and a text that is
// remembered is never reached by the short way. One answer: the same text, the same
// places, however he came back to it.
// Red before: 5 of 6 (green: the row with a second paste at the text's end, which had
// this answer already).
import { FAR, clean, over, typedOver, undone } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

for (const [name, text, sel, second, box] of [
  ['one paste', 'fix foo and bar', [4, 7], null, 'fix AA and bar'],
  ['a second paste keyed at the end', 'fix foo and bar', [4, 7], 15, 'fix AA and barBB'],
  ['a second paste keyed at the start', 'fix foo and bar', [4, 7], 0, 'BBfix AA and bar'],
  ['the word at the end of the text', 'fix and foo', [8, 11], null, 'fix and AA'],
])
  test(`23C2: a paste keyed over "foo", and f-o-o typed over it key by key, ${name}: the box is the box of the key, and the paste takes the place it was keyed over`, async t => {
    const m = await onMac(t, FAR);
    m.put(text);
    m.c.setRange({ start: sel[0], end: sel[1] });
    await m.paste('AA');
    if (second !== null) {
      m.c.setRange({ start: second, end: second });
      await m.paste('BB');
      m.c.setRange({ start: sel[0], end: sel[1] });
    }
    m.type('foo');
    assert.equal(m.c.text(), text);
    await m.lands('');
    if (second !== null) await m.lands('');
    await over(m);
    assert.equal(m.c.text(), box);
  });

test('23C2: a paste keyed between two of the same letter, the second deleted (Delete: the cursor stays) and undone: the paste lands between them, where its key was', async t => {
  const m = await onMac(t, FAR);
  m.put('aa');
  m.c.setRange({ start: 1, end: 1 });
  await m.paste('X');
  typedOver(m, { start: 1, end: 2 }, '');
  // (The cursor before the letter that came back: one of the places the app was not
  // seen at. The text before the deletion was not remembered, a bare cursor right
  // before what went, and the letter was read as put in before the cursor: "aaX".)
  undone(m, 'aa', 1);
  await m.lands('');
  await over(m);
  assert.equal(m.c.text(), 'aXa');
});

test('23C2: the walk that had the flag (landing; seed 36000605, which no walk before had drawn) is clean', async () => {
  await clean(
    'bang(0.66,0.39) bang(0.04,0.82) selAny(0.50,0.45) pasteBang(0.60,0.62) delete(0.75,0.35) undo(0.08,0.02)'
  );
});
