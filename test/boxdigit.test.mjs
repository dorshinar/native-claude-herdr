// A digit typed in the box while a card waits is text. The app hands the pane the keys
// typed in the box as well (LOG.md), and the pane's own digits answer a card: "no, use v1"
// approved the call at its "1" (seen in the app, 2026-11-19).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

holdClock();

async function asking() {
  const { v, cx, answers } = await askingPane();
  v.render(cx);
  cx.elapse(1000);
  const key = async char => {
    const e = { key: char, key_char: char, modifiers: {} };
    given(v.render(cx), `${v.key}-root`, 'on_key_down')[0](e, cx);
    await cx.settle();
  };
  return { v, cx, key, answers };
}

test('a digit typed in the box while a card waits answers nothing: it is a letter of the message', async () => {
  for (const digit of ['1', '2', '3']) {
    const pane = await asking();
    pane.v.composer.input.focus();
    pane.v.composer.input.text = 'no, use v';
    await pane.key(digit);
    assert.deepEqual(pane.answers(), [], `"${digit}" in the box is no answer`);
    assert.equal(pane.v.session.state.asks.length, 1, 'the card still waits');
    assert.match(pane.v.composer.text(), new RegExp(`${digit}$`), 'the digit is in the box');
  }
});

// The pane itself: its own handle has the keyboard, as after a click on the
// conversation's background (seen in the app). After a press on a message's text none of
// the pane's places has it, and a digit is a letter there: keys7-digit.test.mjs.
test('the same digit on the pane itself, the keyboard not in the box, answers the card', async () => {
  const pane = await asking();
  pane.v.keyboard.pane.focus();
  await pane.key('1');
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'allow');
});

// One click later: the keyboard on the pane (he clicked a row to read what Claude asks
// about), a draft in the box. Letters typed there go on into the box; so does a digit.
test('with a draft in the box a digit typed on the pane goes on with the draft', async () => {
  for (const digit of ['1', '2', '3']) {
    const pane = await asking();
    pane.v.composer.input.text = 'use v';
    pane.v.keyboard.pane.focus();
    await pane.key(digit);
    assert.deepEqual(pane.answers(), [], `"${digit}" after "use v" is no answer`);
    assert.equal(pane.v.session.state.asks.length, 1, 'the card still waits');
    assert.equal(pane.v.composer.text(), `use v${digit}`);
  }
});

test('Option held with a digit is a character (¡ on a Mac), not an answer', async () => {
  const pane = await asking();
  pane.v.keyboard.pane.focus();
  const e = { key: '1', key_char: '¡', modifiers: { alt: true } };
  given(pane.v.render(pane.cx), `${pane.v.key}-root`, 'on_key_down')[0](e, pane.cx);
  await pane.cx.settle();
  assert.deepEqual(pane.answers(), []);
});
