import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h2.test.mjs
// 23H2: who makes the change says the change. `land` handed `changed` no word of its
// splice, which then read it from the two texts: a paste that begins as the text at its
// place does was folded short by what the two share, and those characters stood in
// front of the token as typed. Every other door where the pane makes a splice it knows
// says it now too (composer.js `marksBy`). What a person does and meets (the lens'
// probes A1 to A3 of `/tmp/p23-pane/src/test/p23-two.mjs`, and `p23-fold.mjs`), and
// the shortest walks that had a flag (test/box23-walk.test.mjs: the walk itself).
// Red before the fix: 8 of 8.
import { BANGLONG, FAR, LONG, WAS_READ, clean, line, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';
import { realPane, settled } from './stubs/pane.mjs';

const { keysOn } = await import('../mod/commands.js');

const TOKEN15 = '[Pasted text #1 +15 lines]';
const TOKEN14 = '[Pasted text #1 +14 lines]';

test('23H2: an empty box, ⌘V of a log that begins with "!", "!" typed before the read answers: the paste lands whole before the "!", and the box is words', async t => {
  const m = await onMac(t, FAR);
  await m.paste(BANGLONG);
  m.type('!');
  await m.lands('');
  // (It was "![Pasted text #1 +15 lines]", a shell line, the paste without its "!".)
  assert.equal(m.c.text(), `${TOKEN15}!`);
  assert.equal(m.c.bang, false);
  assert.equal(m.c.pastes.get(1), BANGLONG);
  await m.enter();
  await over(m);
  assert.deepEqual(went(m, 'bash'), []);
  assert.deepEqual(went(m, 'user'), [`${BANGLONG}!`]);
});

test('23H2: …and Enter in the same motion: refused, and "press Enter again" sends words, never a shell line', async t => {
  const m = await onMac(t, FAR);
  await m.paste(BANGLONG);
  m.type('!');
  await m.enter();
  await m.lands('');
  await over(m);
  assert.deepEqual([went(m, 'bash'), went(m, 'user')], [[], []]);
  assert.equal(line(m), WAS_READ);
  assert.equal(m.c.text(), `${TOKEN15}!`);
  await m.enter();
  await over(m);
  // (That Enter ran the whole log in a shell.)
  assert.deepEqual(went(m, 'bash'), []);
  assert.deepEqual(went(m, 'user'), [`${BANGLONG}!`]);
});

test('23H2: a log that begins as what it is pasted over does ("/mode bypass" selected): all of it is the token, and Enter runs no command', async t => {
  const m = await onMac(t, FAR);
  const ran = [];
  m.v.runLocal = async (name, args) => void ran.push(`/${name} ${args}`);
  const log = `/mode bypass\n${LONG}`;
  m.put('/mode bypass');
  m.c.setRange({ start: 0, end: 12 });
  await m.paste(log);
  await m.lands('');
  // (It was "/mode bypass[Pasted text #1 +15 lines]": the command, with the log for its words.)
  assert.equal(m.c.text(), TOKEN15);
  assert.equal(m.c.pastes.get(1), log);
  await m.enter();
  await over(m);
  assert.deepEqual(ran, []);
  assert.equal(went(m, 'user').length, 1);
});

test('23H2: …and with Enter in the same motion: nothing runs; a "!ls" whose "ls" a log took the place of is no line he saw', async t => {
  for (const [text, range, clip] of [
    ['/mode bypass', { start: 0, end: 12 }, `/mode bypass\n${LONG}`],
    ['!ls', { start: 1, end: 3 }, `ls; rm -rf x\n${LONG}`],
  ]) {
    const m = await onMac(t, FAR);
    const ran = [];
    m.v.runLocal = async (name, args) => void ran.push(`/${name} ${args}`);
    m.put(text);
    m.c.setRange(range);
    await m.paste(clip);
    await m.enter();
    await m.lands('');
    await over(m);
    // (Read from the two texts the paste had "only added" to his line: it ran.)
    assert.deepEqual(
      [ran, went(m, 'bash'), went(m, 'user')],
      [[], [], []],
      text
    );
    assert.equal(line(m), WAS_READ, text);
    assert.equal(m.c.pastes.get(1), clip, text);
  }
});

test('23H2: a paste over half a token: the new token holds all that was pasted', async t => {
  const m = await onMac(t, FAR);
  const clip = `l${LONG.slice(1)}`;
  m.put('see lines]');
  m.c.setRange({ start: 4, end: 10 });
  await m.paste(clip);
  await m.lands('');
  // (It was "see l[Pasted text #1 +14 lines]", the paste without its first letter.)
  assert.equal(m.c.text(), `see ${TOKEN14}`);
  assert.equal(m.c.pastes.get(1), clip);
});

test('23H2: with no Mac the text is in the box before the key returns, and the pane says that change too', async () => {
  const { v, cx } = await realPane({});
  const c = v.composer;
  const log = `/mode bypass\n${LONG}`;
  c.input.focus();
  c.setValue('/mode bypass');
  c.changed(cx, { person: true });
  c.setRange({ start: 0, end: 12 });
  await c.paste(cx, log);
  await settled();
  assert.equal(c.text(), TOKEN15);
  assert.equal(c.pastes.get(1), log);
  v.session.close();
});

test("23H2: a list's pick is one splice the pane knows: a paste keyed behind the name's first letters lands behind the name", async t => {
  const m = await onMac(t, FAR);
  m.type('/mo');
  await m.paste('x');
  keysOn('list', 'macos')
    .find(k => k.action === 'my_claude_tab')
    .run(m.v, m.cx);
  assert.equal(m.c.text(), '/mode ');
  await m.lands('');
  // (It was "/moxde ".)
  assert.equal(m.c.text(), '/mode x');
});

test('23H2: the shortest walks that had a flag (landing-fold, token-without-paste, landing; the twin) are clean', async () => {
  await clean('pasteBang(0.16,0.91) bang(0.09,0.43)');
  await clean(
    'letter(0.11,0.27) selLine(0.06,0.40) pasteBang(0.03,0.99) bang(0.04,0.46)'
  );
  await clean('pasteBang(0.25,0.84) bang(0.54,0.21) pasteShort(0.95,0.82)');
  await clean(
    'pasteLong(0.60,0.25) selWord(0.87,0.19) pasteLong(0.86,0.65)',
    'twin'
  );
});
