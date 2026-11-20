// tools/test.sh node test/pane11-late.test.mjs
// A kept draft that is read too late comes into the box when the box is still empty. Its
// "[Pasted text #1 …]" was then read by the pane's own pastes where the pane had some by
// then (a text pasted and deleted again keeps its number): other words than were kept
// would have gone out. It comes written out there, as it does beside what was typed.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

holdClock();

const lines = word => Array.from({ length: 20 }, (_, i) => `${word} ${i + 1}`).join('\n');
const KEPT = lines('kept');
const OWN = lines('own');
const DRAFT = 'look at this: [Pasted text #1 +20 lines] and say why';
const found = { draft: DRAFT, pastes: JSON.stringify([[1, KEPT]]), sending: null };

test('6C5 a late draft in an empty box whose pane had a paste of its own goes out with what was kept, not with the pane\'s paste of the same number', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  // He pasted a long text and deleted it again: the box is empty, and the paste went
  // with its token (7S2: test/keep12-pastes.test.mjs).
  c.input.replace(OWN);
  c.input.say('change', {});
  assert.equal(c.text(), '[Pasted text #1 +20 lines]');
  c.setText('', cx);
  assert.equal(c.pastes.size, 0);
  c.late(found, cx);
  assert.ok(c.said().includes(KEPT), 'what was kept is what goes out');
  assert.equal(c.said().includes(OWN), false);
  assert.equal(c.said(), DRAFT.replace('[Pasted text #1 +20 lines]', KEPT));
  // The next paste is folded under a number of its own.
  c.input.set_selected_range({ start: c.text().length, end: c.text().length });
  c.input.replace(lines('next'));
  c.input.say('change', {});
  assert.match(c.text(), /\[Pasted text #2 \+20 lines\]$/);
  assert.ok(c.said().endsWith(lines('next')));
});

test('6C5 with no paste of its own the pane takes the kept ones: the draft stays folded', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  c.late(found, cx);
  assert.equal(c.text(), DRAFT);
  assert.equal(c.pastes.get(1), KEPT);
  assert.equal(c.said(), DRAFT.replace('[Pasted text #1 +20 lines]', KEPT));
});
