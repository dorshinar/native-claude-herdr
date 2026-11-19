// tools/test.sh node test/keys7-digit.test.mjs
// A digit answers a card only where the card shows its keycaps. After a press on a
// message's text the kit's text has the keyboard: none of the pane's own places, so the
// card drew no keycap and no "Ctrl+G" line (it draws by keyboard.js `place`), while the
// app named the pane focused and the pane's root, which went by `where`, handed the digit
// to the card. Selecting text and typing is how a reply with a quote starts: with the box
// empty, "2 things…" sent "Always allow" with its standing rule.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, elsewhere, holdClock } from './stubs/pane.mjs';
import { elements, given, texts } from './stubs/tree.mjs';

const { keySpelled } = await import('../mod/commands.js');
const { openSheet } = await import('../mod/sheet.js');

holdClock();

const RULE = {
  type: 'addRules',
  behavior: 'allow',
  destination: 'userSettings',
  rules: [{ toolName: 'Bash', ruleContent: 'echo:*' }],
};
const HINT = `${keySpelled('card')} brings the keyboard here`;
const DIGIT = /^[1-9]$/;

// A card that waits, past its first moment. `request`: what the test adds to the recorded
// request.
async function card(request = {}) {
  farSide();
  const pane = await askingPane({
    request: { permission_suggestions: [RULE], ...request },
  });
  const { v, cx } = pane;
  pane.draw();
  cx.elapse(1000);
  // The keycaps the card shows on its buttons ('' for a button without one).
  pane.keycaps = () => {
    const root = pane.draw();
    return ['allow', 'always', 'deny'].map(key => {
      const button = elements(root).find(el =>
        el.calls.some(
          ([name, args]) => name === 'id' && args[0] === `${pane.id}-${key}`
        )
      );
      const words = (button?.calls ?? []).flatMap(([name, args]) =>
        name === 'child' && typeof args[0] === 'string'
          ? [args[0]]
          : args.flatMap(arg => texts(arg))
      );
      return words.find(text => DIGIT.test(text)) ?? '';
    });
  };
  pane.hinted = () => texts(pane.draw()).includes(HINT);
  // A key going down that the pane's root hears.
  pane.key = async (key, modifiers = {}) => {
    const e = { key, key_char: key, modifiers };
    given(pane.draw(), `${v.key}-root`, 'on_key_down')[0](e, cx);
    await cx.settle();
  };
  return pane;
}

// The kit's text has the keyboard (a press on a message's text): none of the pane's
// places has it. `named`: the app names this pane the focused one, as it does then.
// The pane knows of it by the press itself (keyboard.js `onText`).
function onText({ v, cx, draw }, named = true) {
  elsewhere();
  if (named) {
    v.keyboard.paneId = 'p-keys7';
    globalThis.__focused = { pane: 'p-keys7' };
  }
  given(draw(), `${v.key}-root`, 'on_mouse_down')[1]({}, cx);
  cx.elapse(150);
}
const offText = () => {
  globalThis.__focused = undefined;
};

test("after a press on a message's text a digit answers no card: it is the first letter of the reply", async () => {
  for (const named of [true, false]) {
    const pane = await card();
    const { v } = pane;
    try {
      onText(pane, named);
      assert.equal(v.keyboard.place(), null);
      assert.equal(v.keyboard.where(), named ? 'pane' : null);
      // What the card shows there: no keycap.
      assert.deepEqual(pane.keycaps(), ['', '', '']);
      // "2 things…"
      await pane.key('2');
      assert.deepEqual(pane.answers(), [], 'no "Always allow" was sent');
      assert.equal(v.session.state.asks.length, 1, 'the card still waits');
      assert.equal(v.composer.text(), '2', 'the digit is in the box');
      await pane.key('1');
      assert.deepEqual(pane.answers(), []);
      assert.equal(v.composer.text(), '21');
    } finally {
      offText();
    }
  }
});

test("with the keyboard on the kit's text the card names the key that brings the keyboard to it", async () => {
  const pane = await card();
  try {
    onText(pane);
    assert.equal(pane.v.asks.away(pane.ask), true);
    assert.equal(pane.hinted(), true);
    assert.deepEqual(pane.keycaps(), ['', '', '']);
  } finally {
    offText();
  }
});

test("with the pane's own handle focused (a click that takes no typing) a digit still answers, as the keycaps say", async () => {
  const pane = await card();
  const { v } = pane;
  v.keyboard.pane.focus();
  assert.equal(v.keyboard.place(), 'pane');
  assert.deepEqual(pane.keycaps(), ['1', '2', '3']);
  assert.equal(pane.hinted(), false);
  await pane.key('2');
  assert.equal(pane.answers().length, 1);
  assert.equal(pane.answers()[0].behavior, 'allow');
  assert.deepEqual(
    pane.answers()[0].updatedPermissions,
    [RULE],
    'the rule goes with "Always allow"'
  );
  assert.equal(v.composer.text(), '');
});

// One rule for the key and for the drawing: wherever the keyboard is, a digit that
// reaches the pane's root answers the card exactly when the card shows its digits.
test('a digit on the pane answers the card exactly where the card shows its keycaps', async () => {
  const places = [
    [
      'the pane itself, the box empty',
      p => p.v.keyboard.pane.focus(),
      '',
      true,
    ],
    [
      'the pane itself, a draft in the box',
      p => p.v.keyboard.pane.focus(),
      'use v',
      false,
    ],
    ["a message's text, the box empty", p => onText(p), '', false],
    ["a message's text, a draft in the box", p => onText(p), 'use v', false],
    // (Nowhere this pane knows of: the key to the card would not be heard either.)
    [
      "a message's text, the app naming no pane",
      p => onText(p, false),
      '',
      false,
      false,
    ],
    ['the box, empty', p => p.v.composer.input.focus(), '', false],
    ['the box, a draft in it', p => p.v.composer.input.focus(), 'use v', false],
  ];
  for (const [name, go, draft, answers, hint = !answers] of places) {
    const pane = await card();
    const { v } = pane;
    try {
      v.composer.input.set_value(draft);
      go(pane);
      const shown = pane.keycaps().some(Boolean);
      assert.equal(shown, answers, `${name}: keycaps`);
      assert.equal(v.asks.digits(pane.ask), answers, name);
      // A card that shows no digit says how the keyboard gets to it.
      assert.equal(pane.hinted(), hint, `${name}: the key to the card`);
      await pane.key('1');
      assert.equal(pane.answers().length, answers ? 1 : 0, `${name}: answered`);
      assert.equal(
        v.composer.text(),
        answers ? draft : `${draft}1`,
        `${name}: the box`
      );
    } finally {
      offText();
    }
  }
});

test("under a sheet a digit on the pane is nobody's: the card shows none and the box gets none", async () => {
  const pane = await card();
  const { v, cx } = pane;
  openSheet(v, 'help', {}, cx);
  v.keyboard.pane.focus();
  assert.deepEqual(pane.keycaps(), ['', '', '']);
  await pane.key('1');
  assert.deepEqual(pane.answers(), []);
  assert.equal(v.composer.text(), '');
});

test('where no single key approves, a digit on the pane is a letter, as the card shows none', async () => {
  const pane = await card({ default_to_no: true });
  const { v } = pane;
  v.keyboard.pane.focus();
  assert.deepEqual(pane.keycaps(), ['', '', '']);
  await pane.key('1');
  assert.deepEqual(pane.answers(), []);
  assert.equal(v.session.state.asks.length, 1);
  assert.equal(v.composer.text(), '1');
});

test("in a card's first moment a digit on the pane is still taken by nobody", async () => {
  farSide();
  const pane = await askingPane({
    request: { permission_suggestions: [RULE] },
  });
  const { v, cx } = pane;
  pane.draw();
  v.keyboard.pane.focus();
  cx.elapse(100);
  const e = { key: '1', key_char: '1', modifiers: {} };
  given(pane.draw(), `${v.key}-root`, 'on_key_down')[0](e, cx);
  await cx.settle();
  assert.deepEqual(pane.answers(), []);
  assert.equal(
    v.composer.text(),
    '',
    'it may be an answer on its way to the card before'
  );
});
