// tools/test.sh node test/t25-ends.test.mjs
// 25T6, the slot class: what the tests' pane makers promise (stubs/ends.mjs has the
// rules). Before it every pane of `realPane` was the slot "t", every pane of `drive`
// "scroll-test", and none was closed: 240 of 472 test files made a session beside an
// open one of its slot, and a test's pane met what the tests before it had left under
// the slot (a hand-over's record: seventeen tests red at a merge).
//
// The tests here go in pairs: one makes something and leaves it, the next finds what
// became of it. (They read the pane makers only: against the makers of before, five
// of the eight are red; the other three are the halves that leave something.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, storage } from './stubs/pane.mjs';

holdClock();
const { drive } = await import('./drive.mjs');
const { Session } = await import('../mod/transport.js');

const left = {}; // what one test leaves for the next to look at

test('a pane, and a session made by hand, left open by a test…', async () => {
  farSide();
  left.pane = (await realPane()).v;
  left.session = new Session({ slot: 'by-hand', machine: null, cwd: '/w' });
  left.drawn = drive([]).v;
  assert.deepEqual(
    [left.pane, left.drawn].map(v => v.session.closed),
    [false, false]
  );
  assert.equal(left.session.closed, false);
});

test('…are closed when that test has ended, and the next test’s pane has another slot', async () => {
  assert.equal(left.pane.session.closed, true, 'the pane of the test before');
  assert.equal(left.session.closed, true, 'its session made by hand');
  assert.equal(left.drawn.session.closed, true, 'its pane of drive()');
  farSide();
  const { v } = await realPane();
  assert.notEqual(v.slot, left.pane.slot);
  assert.notEqual(drive([]).v.slot, left.drawn.slot);
});

test('two panes of one test, with no word of a slot: two slots; the first closed, the next has its conversation again', async () => {
  farSide();
  const one = await realPane();
  const two = await realPane();
  assert.notEqual(two.v.slot, one.v.slot, 'two open panes, two slots');
  // (As after a start of the app: the pane before is gone, the conversation is the same.)
  one.v.session.close();
  const again = await realPane();
  assert.equal(again.v.slot, one.v.slot);
  // The same for the panes of drive().
  const a = drive([]);
  const b = drive([]);
  assert.notEqual(b.v.slot, a.v.slot);
  a.v.session.close();
  assert.equal(drive([]).v.slot, a.v.slot);
});

test('a test that asks has two open panes on one slot: `slot: "t"` is the test’s own', async () => {
  farSide();
  const one = await realPane();
  const two = await realPane({ slot: 't' });
  assert.equal(two.v.slot, one.v.slot);
  assert.equal(two.v.key, one.v.key);
  // A slot named otherwise is that name.
  const named = await realPane({ slot: 'mine' });
  assert.equal(named.v.slot, 'mine');
});

test('what the box keeps under "draft:t" is the test’s own pane’s: a pane made after it was kept starts with it', async t => {
  farSide();
  const kept = storage();
  t.after(() => kept.end());
  kept.set('draft:t', 'half a thought');
  const { v } = await realPane();
  assert.equal(v.composer.text(), 'half a thought');
  left.draft = v.slot;
});

test('…and the next test’s pane finds nothing of it', async t => {
  farSide();
  const kept = storage();
  t.after(() => kept.end());
  const { v } = await realPane();
  assert.notEqual(v.slot, left.draft);
  assert.equal(v.composer.text(), '');
});

// The state the class was found by (test/guards.test.mjs: a plain /terminal whose
// terminal is never listed, in a file that holds the clock: its record is under way
// for good, and the pane was never closed).
async function toTerminal() {
  globalThis.__ran = [];
  farSide({
    ops: {
      stop: { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' },
    },
  });
  const { v, cx } = await realPane();
  v.session.state.session.id = 'S';
  await v.runLocal('terminal', '', cx);
  await cx.settle();
  const opened = globalThis.__ran.filter(call => call[0] === 'terminal.open');
  globalThis.__ran = undefined;
  return { v, opened };
}

test('a hand-over that a test’s pane began and never ended…', async () => {
  const { v, opened } = await toTerminal();
  assert.equal(v.error, null);
  assert.equal(opened.length, 1);
});

test('…is not met by the next test’s pane: its own /terminal opens', async () => {
  const { v, opened } = await toTerminal();
  assert.equal(v.error, null);
  assert.equal(opened.length, 1, 'refused by the hand-over of the test before');
});
