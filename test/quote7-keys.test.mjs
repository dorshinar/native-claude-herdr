// tools/test.sh node test/quote7-keys.test.mjs
// 5K1: after a selection in a message, what was typed reached neither the box nor a
// waiting card until the next click. Seen in the sandbox with a real drag and real keys
// (app 0.1.16): the pane's outermost element was a box with a key context and no id (the
// pane's own bound keys, around the root); with that, the first frame of the pane that
// drew something new (the hint by the pointer, the line over the box, a card that shows
// "Ctrl+G brings the keyboard here" once the keyboard left it) lost what the kit's
// selectable text held: the selection was drawn no more, the copy key copied nothing, and
// the keyboard the text had was nowhere, so no key reached the pane. With an id on that
// box the selection stays drawn through such frames and the keys reach the pane. Node
// cannot play the kit's part of it: this holds the id.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

holdClock();

const { drag, talked } = await import('./quote7-pane.mjs');

// What the outermost element of a drawing was called with, by a call's name.
const called = (root, name) =>
  elements(root)[0]
    .calls.filter(([n]) => n === name)
    .map(([, args]) => args[0]);

test("5K1: the pane's outermost element has an id, the same in every frame: without one the kit's text lost its selection and the keyboard when a frame drew something new", async () => {
  const t = await talked();
  const outer = t.draw();
  const [id] = called(outer, 'id');
  assert.equal(
    typeof id,
    'string',
    'the outermost element of the pane has no id'
  );
  assert.ok(id.startsWith(t.v.key), "the id is this pane's own");
  // It is the box of the pane's own bound keys, around the root.
  assert.deepEqual(called(outer, 'key_context'), ['MyClaudePane']);
  // A frame that draws something new (the hint by the pointer) has it as it was.
  drag(t);
  assert.equal(t.v.quote.chip?.kind, 'hint');
  assert.deepEqual(called(t.draw(), 'id'), [id]);
});
