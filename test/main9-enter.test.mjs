// tools/test.sh node test/main9-enter.test.mjs
// 9C4: the send button (and every send that is not the box's own Enter) took the last
// change of the text for the Enter's line break: a break put in with Shift+Enter as the
// last thing typed went out of "foo⏎bar", which was sent as "foobar". Only the box's
// own Enter writes a line break that is no part of the message.
// 9C5: a paste that was under way when words came back above the box's text (a message
// that did not go) landed at its old place: inside the words that came back.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

await import('../mod/main.js');

holdClock();

const types = (v, cx, text, at) => {
  v.composer.input.text = text;
  if (at !== undefined) v.composer.input.set_selected_range({ start: at, end: at });
  v.composer.changed(cx);
};
const sent = far => far.asked.filter(a => a.op === 'user').map(a => a.text);

async function pane(t) {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  return { far, v, cx, c: v.composer };
}

test('the send button sends a line break typed last: it is the person’s', async t => {
  const { far, v, cx, c } = await pane(t);
  types(v, cx, 'foobar');
  types(v, cx, 'foo\nbar', 4);
  // (The button as the frame has it: what it says of the press is what is under test.
  // Called with the right words from here, a button that said "Enter" stayed green.)
  click(cx.frame(v), `${v.key}-send`, cx);
  await cx.settle();
  assert.equal(c.text(), '');
  assert.deepEqual(sent(far), ['foo\nbar']);
});

test('the box’s own Enter still takes its line break out', async t => {
  const { far, v, cx, c } = await pane(t);
  types(v, cx, 'foobar');
  types(v, cx, 'foo\nbar', 4);
  // (The kit's own word of the key, to what the box wired to it.)
  c.input.say('submit', {});
  await cx.settle();
  assert.equal(c.text(), '');
  assert.deepEqual(sent(far), ['foobar']);
});

test('a paste under way lands in the words it was typed into, not in those that came back', async t => {
  const { v, cx, c } = await pane(t);
  types(v, cx, 'look at ', 8);
  const mark = { start: 8, end: 8 };
  c.landing.push(mark);
  c.above([{ text: 'the message that did not go' }], cx);
  assert.equal(c.text(), 'the message that did not go\nlook at ');
  c.land('this', mark, cx);
  assert.equal(c.text(), 'the message that did not go\nlook at this');
});
