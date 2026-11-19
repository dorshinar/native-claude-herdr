// A digit typed in the box while a card waits is text. The app hands the pane the keys
// typed in the box as well (LOG.md), and the pane's own digits answer a card: "no, use v1"
// approved the call at its "1" (seen in the app, 2026-11-19).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

holdClock();

async function asking() {
  const side = farSide();
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 86 });
  v.render(cx);
  cx.elapse(1000);
  const key = async char => {
    const e = { key: char, key_char: char, modifiers: {} };
    given(v.render(cx), `${v.key}-root`, 'on_key_down')[0](e, cx);
    await cx.settle();
  };
  const answers = () => side.asked.filter(a => a.op === 'respond').map(a => a.response);
  return { v, cx, key, answers };
}

test('a digit typed in the box while a card waits answers nothing: it is a letter of the message', async () => {
  for (const digit of ['1', '2', '3']) {
    const pane = await asking();
    pane.v.composer.hasFocus = true;
    pane.v.composer.input.text = 'no, use v';
    await pane.key(digit);
    assert.deepEqual(pane.answers(), [], `"${digit}" in the box is no answer`);
    assert.equal(pane.v.session.state.asks.length, 1, 'the card still waits');
    assert.match(pane.v.composer.text(), new RegExp(`${digit}$`), 'the digit is in the box');
  }
});

test('the same digit on the pane itself, the keyboard not in the box, answers the card', async () => {
  const pane = await asking();
  pane.v.composer.hasFocus = false;
  await pane.key('1');
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'allow');
});
