import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h5.test.mjs
// 23H2's rule at two more doors, found by the walk (the ledger's "Left by box23"): who
// makes the change says the change. `unbroken` takes Enter's line break out again and
// knows which one it is; ↑ and a picked earlier prompt put a text in place of ALL the
// box held. Both were read from the two texts, and a paste under way lost its place.
// Red before the fix: 4 of 4.
import { FAR, LONG, clean, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const { keysOn } = await import('../mod/commands.js');
const up = m =>
  keysOn('list', 'macos')
    .find(k => k.action === 'my_claude_up')
    .run(m.v, m.cx);

test("23H5: a line break selected, ⌘V over it, the cursor moved in front and Enter: Enter's break comes out again as the one it is, and the paste takes the place of the selected one", async t => {
  const m = await onMac(t, FAR);
  m.put('\n');
  m.c.setRange({ start: 0, end: 1 });
  await m.paste(LONG);
  m.c.setRange({ start: 0, end: 0 });
  await m.enter();
  await m.lands('');
  await over(m);
  // (Read from the two texts, the break that came out was the selected one: the paste
  // was keyed over nothing any more and landed behind it, "⏎" and the log.)
  assert.deepEqual(went(m, 'user'), [LONG]);
});

test('23H5: ↑ to an earlier prompt, ⌘V at its end, ↑ again to one that begins as it does: the paste lands at the end of that one', async t => {
  const m = await onMac(t, FAR);
  for (const words of ['ygit add a', 'y']) {
    m.put(words);
    await m.enter();
    await over(m);
  }
  up(m);
  assert.equal(m.c.text(), 'y');
  await m.paste('P1 ');
  up(m);
  assert.equal(m.c.text(), 'ygit add a');
  await m.lands('');
  await over(m);
  // (It was "yP1 git add a": the second prompt read as words put in behind the "y".)
  assert.equal(m.c.text(), 'ygit add aP1 ');
});

test('23H5: the walks that had the flags (landing-fold with sent-after-edit, landing) are clean', async () => {
  await clean(
    'backspace(0.70,0.10) shiftEnter(0.45,0.76) selAll(0.03,0.73) pasteLong(0.38,0.91) pasteBang(0.98,0.99) caretAny(0.23,0.33) enter(0.91,0.06)'
  );
});

test('23H5: …and ↑ twice around a paste', async () => {
  await clean(
    'shiftEnter(0.57,0.74) tab(0.12,0.70) enter(0.63,0.52) letter(0.83,0.78) word(0.90,0.35) button(0.69,0.85) letter(0.72,0.88) enter(0.14,0.10) up(0.33,0.77) pasteShort(0.07,0.43) up(0.92,0.80)'
  );
});
