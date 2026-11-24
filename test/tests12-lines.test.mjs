// tools/test.sh node test/tests12-lines.test.mjs
// 6T8: single lines of the pane that pass 6's tests lens broke with every test still
// passing (tools/reviews/mutations-pass6.tsv; the breaks again in mutations-pass7.tsv).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';

const { quoteText } = await import('../mod/quote.js');

test('a quote goes in above a command when the cursor stands at the box’s start; a "!" line has no such place', async () => {
  // (It is refused inside such a line: Claude's words would run as part of it. Above
  // it the box begins with the quote, and is a message.)
  farSide({});
  {
    const { v, cx } = await realPane();
    v.composer.setText('/comp', cx);
    v.composer.input.set_selected_range({ start: 0, end: 0 });
    assert.equal(quoteText(v, 'the answer', cx), true);
    assert.equal(v.error ?? null, null);
    assert.match(v.composer.text(), /^> the answer\n/);
    assert.ok(v.composer.text().endsWith('/comp'), v.composer.text());
  }
  // A shell line's "!" is the mark beside the field: the cursor at the field's start
  // stands behind it, inside the line, and the quote is refused there as anywhere in it.
  const { v, cx } = await realPane();
  v.composer.setText('!git status', cx);
  v.composer.input.set_selected_range({ start: 0, end: 0 });
  assert.deepEqual(v.composer.range(), { start: 1, end: 1 });
  assert.equal(quoteText(v, 'the answer', cx), false);
  assert.equal(
    v.error,
    'Not quoted: the box holds a shell command, and the quote would run as part of it. Clear the box first.'
  );
  assert.equal(v.composer.text(), '!git status');
  assert.equal(v.composer.input.value(), 'git status');
});

test('a press of another button does not end the selection a held left button began', async () => {
  farSide({});
  const { v } = await realPane();
  const held = () => {
    v.quote.down = { row: { id: 'r1' }, x: 100, y: 40, count: 1 };
    return v.quote;
  };
  // The right button, pressed elsewhere while the left one is held: none of this.
  held().otherPress({ button: 'right', position: { x: 300, y: 200 } });
  assert.deepEqual([v.quote.down?.x, v.quote.down?.y], [100, 40]);
  // The left one's own press, heard again by the pane's root: the same.
  held().otherPress({ button: 'left', position: { x: 100, y: 40 } });
  assert.equal(v.quote.down?.x, 100);
  // A left press somewhere else: the button was let go where the pane did not hear it.
  held().otherPress({ button: 'left', position: { x: 300, y: 200 } });
  assert.equal(v.quote.down, null);
  // (A press that names no button is taken for the left one's.)
  held().otherPress({ position: { x: 300, y: 200 } });
  assert.equal(v.quote.down, null);
});

test('a turn that ended unseen is "done" only while the conversation rests: a pane that needs the person says so', async () => {
  farSide({});
  const { v } = await realPane();
  v.unseenDone = true;
  assert.equal(v.standing(), 'done');
  // A card came since (a background agent asks), or the daemon's process was stopped:
  // "done" over that told Herdr that nothing waits for the person.
  v.session.state.asks = [{ id: 'r1', kind: 'permission', request: {} }];
  assert.equal(v.standing(), 'blocked');
  v.session.state.asks = [];
  v.session.frozen = { pid: 4242 };
  assert.equal(v.standing(), 'blocked');
  v.session.frozen = null;
  assert.equal(v.standing(), 'done');
});
