// tools/test.sh node test/pane9-keys.test.mjs
// Two things a card said or did that were not so.
// The line "Ctrl+G brings the keyboard here" showed whenever none of the pane's places
// had the keyboard: after a press on a message's text (true: the key reaches the pane
// from there), but also with the keyboard in a terminal, and when the pane's tab was
// shown again with the app naming the pane and nothing in it holding the keyboard (seen
// with real keys: the key did nothing until the next click). It shows where the key is
// heard: the box, the pane itself, and a text of the conversation the mouse was pressed on.
// And a digit held down past the card's answer wrote "111…" into the box: the keyboard
// goes to the box with the answer, and the key repeats there.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, elsewhere, holdClock } from './stubs/pane.mjs';
import { given, texts } from './stubs/tree.mjs';

const { keySpelled } = await import('../mod/commands.js');

holdClock();

const HINT = `${keySpelled('card')} brings the keyboard here`;
const PANE = 'p-pane9';

// A card that waits, past its first moment, in a pane the app lists.
async function card() {
  farSide();
  const pane = await askingPane();
  const { v, cx } = pane;
  globalThis.__panes = [{ pane: PANE, mod: 'my-claude', tab: 'A' }];
  pane.draw();
  cx.elapse(1000);
  pane.hinted = () => texts(pane.draw()).includes(HINT);
  // The app's word on where the keyboard is: this pane, or a terminal.
  pane.named = () => {
    globalThis.__focused = { pane: PANE, terminal: null };
  };
  pane.inTerminal = () => {
    elsewhere();
    globalThis.__focused = { pane: null, terminal: 't1' };
  };
  // The mouse goes down in the pane (its root hears every press), and the moment after
  // which the pane looks where that left the keyboard.
  pane.press = () => {
    given(pane.draw(), `${v.key}-root`, 'on_mouse_down')[1]({}, cx);
    cx.elapse(150);
  };
  // …on a text of the conversation: the kit's text takes the keyboard, none of the
  // pane's places has it, and the app names the pane.
  pane.pressText = () => {
    elsewhere();
    pane.named();
    pane.press();
  };
  // A key going down that the pane's root hears, and one let go.
  pane.key = async key => {
    const e = { key, key_char: key, modifiers: {} };
    given(pane.draw(), `${v.key}-root`, 'on_key_down')[0](e, cx);
    await cx.settle();
  };
  pane.up = key => given(pane.draw(), `${v.key}-root`, 'on_key_up')[0]({ key });
  // A key's repeat as the box gets it: the kit's field writes the character itself.
  pane.repeatInBox = key => {
    v.composer.input.replace(key);
    v.composer.input.say('change');
  };
  pane.end = () => {
    globalThis.__panes = undefined;
    globalThis.__focused = undefined;
    // (A pane that closes is open no more: one left open would be another pane of this
    // conversation that knows itself by this name, keyboard.js `pressed`.)
    v.keyboard.close();
    v.session.close();
  };
  return pane;
}

// -- the line that names the key --------------------------------------------------------------------

test("after a press on a message's text the card names the key that brings the keyboard, and the key is the pane's there", async () => {
  const pane = await card();
  try {
    pane.pressText();
    assert.equal(pane.v.keyboard.place(), null);
    assert.equal(pane.v.keyboard.onText(), true);
    assert.equal(pane.hinted(), true);
    assert.equal(pane.v.keyboard.takes('pane'), true, 'the bound key is taken');
  } finally {
    pane.end();
  }
});

test('with the keyboard in a terminal the card does not name a key that would not be heard', async () => {
  const pane = await card();
  try {
    pane.inTerminal();
    assert.equal(pane.v.keyboard.where(), null);
    assert.equal(pane.v.asks.away(pane.ask), false);
    assert.equal(pane.hinted(), false);
  } finally {
    pane.end();
  }
});

test("the pane's tab shown again, the app naming the pane and nothing in it holding the keyboard: no key is heard, and the card names none", async () => {
  const pane = await card();
  try {
    // The pane knows its own name from a press in its box.
    pane.v.composer.input.focus();
    pane.named();
    pane.press();
    assert.equal(pane.v.keyboard.paneId, PANE);
    assert.equal(pane.hinted(), true, 'in the box the key is bound');
    // Away to a terminal's tab, and back: the app names the pane again.
    pane.inTerminal();
    pane.cx.elapse(3000);
    pane.named();
    assert.equal(pane.v.keyboard.place(), null);
    assert.equal(pane.v.keyboard.where(), 'pane', "the app's word");
    assert.equal(pane.v.keyboard.onText(), false);
    assert.equal(pane.hinted(), false);
  } finally {
    pane.end();
  }
});

test('a text that had the keyboard loses it to a terminal: the line goes at the next look of the clock, and is not back with the tab', async () => {
  const pane = await card();
  try {
    // The frames the pane asks for while its clock ticks once.
    const frames = () => {
      const before = pane.cx.notified;
      pane.cx.elapse(1000);
      return pane.cx.notified - before;
    };
    frames(); // (what the first frames asked for is over)
    const idle = frames();
    pane.pressText();
    assert.equal(pane.hinted(), true);
    pane.inTerminal();
    assert.equal(frames(), idle + 1, 'the clock asked for a frame, once');
    assert.equal(frames(), idle);
    assert.equal(pane.hinted(), false);
    pane.named();
    assert.equal(
      pane.hinted(),
      false,
      'no press since: nothing in the pane has it'
    );
    // A press on a text again, and it is so again.
    pane.pressText();
    assert.equal(pane.hinted(), true);
  } finally {
    pane.end();
  }
});

test("a press that gives the keyboard to one of the pane's places is no press on a text", async () => {
  const pane = await card();
  try {
    pane.pressText();
    // (The next press lands in the box, with a draft in it.)
    pane.v.composer.input.set_value('use v2');
    pane.v.composer.input.focus();
    pane.press();
    // The keyboard leaves the box for nothing the pane knows of before anybody asked,
    // the app still naming the pane (a popup of the app; a tab away and back at once).
    elsewhere();
    assert.equal(pane.v.keyboard.onText(), false);
    assert.equal(pane.hinted(), false);
  } finally {
    pane.end();
  }
});

// -- a digit held past the answer ---------------------------------------------------------------------

test('a digit held down past the answer it gave writes nothing into the box', async () => {
  const pane = await card();
  const { v, cx } = pane;
  try {
    v.keyboard.pane.focus();
    await pane.key('1');
    assert.equal(pane.answers().length, 1, 'the digit answered');
    assert.equal(v.session.state.asks.length, 0);
    assert.equal(v.keyboard.place(), 'box', 'the keyboard went to the box');
    // The key is still down: its repeats come to the box, 30 ms apart.
    for (let n = 0; n < 20; n += 1) {
      cx.elapse(30);
      pane.repeatInBox('1');
    }
    assert.equal(v.composer.text(), '');
    // One that reaches the pane's root instead (the keyboard was left on the pane).
    v.keyboard.pane.focus();
    cx.elapse(30);
    await pane.key('1');
    assert.equal(v.composer.text(), '');
    // Let go, and pressed again as a person does: a digit like any other.
    pane.up('1');
    cx.elapse(200);
    pane.repeatInBox('1');
    assert.equal(v.composer.text(), '1');
    pane.repeatInBox('1');
    assert.equal(v.composer.text(), '11');
  } finally {
    pane.end();
  }
});

test('…nor into a draft: the draft stays as it was, the cursor where it stood', async () => {
  const pane = await card();
  const { v, cx } = pane;
  try {
    v.composer.setText('use v2 here', cx, 6);
    v.keyboard.card.focus();
    const e = { key: '1', key_char: '1', modifiers: {} };
    v.cardKey(e, cx);
    await cx.settle();
    assert.equal(pane.answers().length, 1);
    assert.equal(v.keyboard.place(), 'box');
    v.composer.input.set_selected_range({ start: 6, end: 6 });
    for (let n = 0; n < 5; n += 1) {
      cx.elapse(30);
      pane.repeatInBox('1');
    }
    assert.equal(v.composer.text(), 'use v2 here');
    assert.deepEqual(v.composer.input.selected_range(), { start: 6, end: 6 });
  } finally {
    pane.end();
  }
});

test('another digit, and the same one typed long after nobody heard it let go, are text', async () => {
  const pane = await card();
  const { v, cx } = pane;
  try {
    v.keyboard.pane.focus();
    await pane.key('1');
    assert.equal(pane.answers().length, 1);
    cx.elapse(30);
    pane.repeatInBox('2');
    assert.equal(v.composer.text(), '2', 'not the key that answered');
    // (The key was let go where the pane did not hear it: in another window.)
    cx.elapse(5000);
    pane.repeatInBox('1');
    assert.equal(v.composer.text(), '21');
  } finally {
    pane.end();
  }
});
