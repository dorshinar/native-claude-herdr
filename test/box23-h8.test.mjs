import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h8.test.mjs
// Found by the walk at 60 acts (the ledger's "Left by box23"): what his last change
// took out of the box with a paste in it, coming back in one step (his undo), is no
// paste: it was folded as one, a new token whose words held the old token and nothing
// behind it. The paste was gone, no line said so (the box shows one live token), and
// Claude was sent "[Pasted text #1 +14 lines]" for the log.
// Red before the fix: 2 of 2.
import { FAR, LONG, clean, over, typedOver, undone, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

test('23H8: twelve lines typed by hand and a pasted log, all selected and deleted, undone: the box is as it was, the paste behind its token, and Enter sends the log', async t => {
  const m = await onMac(t, FAR);
  for (let i = 0; i < 12; i += 1) {
    m.type(`line ${i}`);
    m.c.input.replace('\n');
    m.c.input.say('change', {});
  }
  await m.paste(LONG);
  await m.lands('');
  const box = m.c.text();
  assert.match(box, /^line 0\n(.+\n){11}\[Pasted text #1 \+14 lines\]$/);
  typedOver(m, { start: 0, end: box.length }, '');
  assert.equal(m.c.text(), '');
  undone(m, box);
  // (It was one new token: his own lines a paste, and the log gone.)
  assert.equal(m.c.text(), box);
  assert.equal(m.c.pastes.get(1), LONG);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'user'), [box.replace('[Pasted text #1 +14 lines]', LONG)]);
});

test('23H8: the walk that had the flag (undo-dead-token) is clean', async () => {
  await clean(
    'pasteLong(0.32,0.55) failNext(0.53,0.36) ctrlEnter(0.79,0.80) letter(0.30,0.74) backspace(0.05,0.06) pasteBang(0.16,0.61) word(0.61,0.67) cardGone(0.94,0.15) selAll(0.81,0.69) backspace(0.15,0.63) undo(0.84,0.87)'
  );
});
