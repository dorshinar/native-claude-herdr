import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23b-t1.test.mjs
// 23T1 (pass 23's tests lens; box23 had left it "for the main session"): Enter read the
// box without the blanks at its end and took the "/" list's pick, though no list is
// drawn for a name with a blank or a line break behind it: "/cl " and Enter restarted
// the conversation, "/e " stopped it, "/b " opened the background tasks.
// The rule: Enter takes a pick only where the list is drawn for the box as it stood;
// else the line goes as it is: a command where the name is one's whole name, and any
// other "/" line to Claude Code, as a name nobody knows always went ("/zz ").
// Red before the fix: 11 of 15 (the four that hold what stays were green).
import { FAR, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

// A pane on the Mac stand-in whose commands are noted instead of carried out.
const pane = async t => {
  const m = await onMac(t, FAR);
  m.ran = [];
  m.v.runLocal = async (name, args) =>
    void m.ran.push(args ? `${name} ${args}` : name);
  return m;
};
const HARD = ['restart', 'stop', 'control'];
const hard = m => m.side.asked.filter(a => HARD.includes(a.op)).map(a => a.op);

// (The lens' six, and two more names.)
for (const typed of [
  '/cl ',
  '/r ',
  '/n ',
  '/e ',
  '/q ',
  '/b ',
  '/mo ',
  '/cl  ',
])
  test(`23T1: ${JSON.stringify(typed)} and Enter: no list is drawn, no command runs, and the line goes to Claude Code as an unknown name does`, async t => {
    const m = await pane(t);
    m.type(typed);
    assert.equal(m.c.menu(), null, 'no list is drawn');
    await m.enter();
    await over(m);
    assert.deepEqual(m.ran, []);
    assert.deepEqual(hard(m), []);
    assert.deepEqual(went(m, 'user'), [typed.trimEnd()]);
    assert.equal(m.c.text(), '');
  });

test('23T1: what an unknown "/" line always did is what these do: "/zz " goes to Claude Code as "/zz"', async t => {
  const m = await pane(t);
  m.type('/zz ');
  assert.equal(m.c.menu(), null);
  await m.enter();
  await over(m);
  assert.deepEqual([m.ran, went(m, 'user')], [[], ['/zz']]);
});

test('23T1: "/", Shift+Enter, Enter: the list is closed by the line break, and no pick is taken', async t => {
  const m = await pane(t);
  m.type('/');
  assert.equal(m.c.menu()?.kind, 'slash');
  m.c.input.replace('\n');
  m.c.input.say('change', {});
  m.c.input.say('submit', { shift: true });
  assert.equal(m.c.menu(), null);
  await m.enter();
  await over(m);
  assert.deepEqual(m.ran, []);
  assert.deepEqual(hard(m), []);
  assert.deepEqual(went(m, 'user'), ['/']);
});

test('23T1: the send button and a scripted send read the box as Enter does: "/cl " runs nothing', async t => {
  const m = await pane(t);
  m.type('/cl ');
  assert.equal(
    m.c.plain(),
    false,
    'no plain words: a "/" line for Claude Code'
  );
  await m.c.submit(m.cx, { person: true });
  await over(m);
  assert.deepEqual([m.ran, hard(m), went(m, 'user')], [[], [], ['/cl']]);
});

test('23T1: "/ " is a "/" and a blank: plain words to Enter and to a scripted send, and no first line that needs an empty line above it', async t => {
  const m = await pane(t);
  m.type('/ ');
  assert.equal(m.c.menu(), null);
  assert.equal(m.c.plain(), true);
  assert.equal(m.c.opens('words\n/ ', '/ '), false);
  assert.equal(
    m.c.opens('words\n/-clear ', '/-clear '),
    false,
    'no list is drawn for it, and Claude Code reads it as words'
  );
  assert.equal(
    m.c.opens('words\n/', '/'),
    true,
    'a name still being typed: the list would open'
  );
  await m.enter();
  await over(m);
  assert.deepEqual([m.ran, went(m, 'user')], [[], ['/']]);
});

// -- what stays

test('23T1: "/cl" and Enter, the list drawn: its pick runs', async t => {
  const m = await pane(t);
  m.type('/cl');
  const list = m.c.menu();
  assert.equal(list?.items[list.pick]?.name, 'clear');
  await m.enter();
  await over(m);
  assert.deepEqual([m.ran, went(m, 'user')], [['clear'], []]);
});

for (const [typed, ran] of [
  ['/clear ', 'clear'],
  ['/mode  ', 'mode'],
])
  test(`23T1: ${JSON.stringify(typed)} and Enter: a command's whole name with a blank behind it runs`, async t => {
    const m = await pane(t);
    m.type(typed);
    assert.equal(m.c.menu(), null);
    await m.enter();
    await over(m);
    assert.deepEqual([m.ran, went(m, 'user')], [[ran], []]);
  });
