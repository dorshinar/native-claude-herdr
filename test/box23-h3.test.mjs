import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h3.test.mjs
// 23H3: a held Enter's repeat is nobody's Enter, and leaves the line over the box. Its
// line break's own "change" took the line off like any change (seen by a probe: the
// line is gone after the repeat's "change", `deadSaid` stays, and the next Enter sent
// the words of a token with no paste behind it with no line standing). And those words
// go only from under that line. The walk that had the flag: seed 300136.
// Red before the fix: 4 of 4.
import { FAR, clean, line, over, repeat, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';
import { letGo, settled } from './stubs/pane.mjs';

const TOKEN14 = '[Pasted text #1 +14 lines]';
const DEAD = /is only these words: the text that was pasted is not in the box/;

test('23H3: Enter held over a token with no paste behind it: the line stands through the repeats, and the next Enter sends the words under it', async t => {
  const m = await onMac(t, FAR);
  m.put(`see ${TOKEN14}`);
  await m.enterDown();
  assert.match(line(m), DEAD);
  for (let i = 0; i < 3; i += 1) {
    await repeat(m);
    // (The first repeat took the line off, and `deadSaid` stayed: the next Enter sent
    // the words with no line standing.)
    assert.match(line(m) ?? '', DEAD, `repeat ${i + 1}`);
    assert.equal(m.c.text(), `see ${TOKEN14}`);
    assert.deepEqual(went(m, 'user'), []);
  }
  letGo(m.v, m.cx, 'enter');
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'user'), [`see ${TOKEN14}`]);
});

test("23H3: the pane's own line too: an Enter that waited for a read that brought nothing, still held", async t => {
  const m = await onMac(t, FAR);
  m.put('fix this');
  await m.paste('');
  await m.enterDown();
  await m.lands('');
  await over(m);
  const said = line(m);
  assert.match(said, /^Not sent: the paste could not be read/);
  await repeat(m);
  assert.equal(line(m), said);
  assert.equal(m.c.text(), 'fix this');
  assert.deepEqual(went(m, 'user'), []);
});

test('23H3: a line break of his own (Shift+Enter) is a change like any other: the line goes, and Enter says it again', async t => {
  const m = await onMac(t, FAR);
  m.put(`see ${TOKEN14}`);
  await m.enter();
  assert.match(line(m), DEAD);
  m.c.input.replace('\n');
  m.c.input.say('change', {});
  m.c.input.say('submit', { shift: true });
  await settled();
  assert.equal(line(m), null);
  assert.equal(m.c.text(), `see ${TOKEN14}\n`);
  await m.enter();
  await over(m);
  assert.match(line(m), DEAD);
  assert.deepEqual(went(m, 'user'), []);
});

test('23H3: the walk that had the flag (silent: seed 300136) is clean', async () => {
  await clean(
    'selLine(0.19,0.19) word(0.07,0.14) pasteLong(0.20,0.52) pasteFiles(0.26,0.15) selWord(0.36,0.26) caretAny(0.76,0.43) space(0.73,0.07) backspace(0.66,0.07) backspace(0.29,0.11) heldEnter(0.01,0.38)'
  );
});
