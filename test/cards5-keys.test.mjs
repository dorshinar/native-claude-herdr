// tools/test.sh node
// Keys on a card and on the pane itself: a letter typed on a card in its first moment is
// the next message's, not lost; Option with a digit is a character, not an answer; and
// the keys of the box that are no typing (the mode, paste, the background, the prompt
// search) act the same with the keyboard on the pane or on a card.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, keyboardAt, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

const { keyAt, keysOn } = await import('../mod/commands.js');

holdClock();

const handleOf = ({ v, cx }, name) =>
  given(v.render(cx), `${v.key}-${name}`, 'track_focus')[0];

// A key going down on an element of the drawn pane ("asks": the card; "root": the pane
// itself). What it counts: how often the key was stopped there.
async function press(pane, on, key, more = {}) {
  const { v, cx } = pane;
  const e = {
    key,
    key_char: key.length === 1 ? key : undefined,
    modifiers: {},
    ...more,
  };
  const before = cx.stop_propagation;
  let stopped = 0;
  cx.stop_propagation = () => {
    stopped += 1;
  };
  given(v.render(cx), `${v.key}-${on}`, 'on_key_down')[0](e, cx);
  cx.stop_propagation = before;
  await cx.settle();
  return stopped;
}

// A pane whose card was drawn `shown` ms ago and has the keyboard.
async function onCard({ shown = 1000, ...which } = {}) {
  const far = farSide();
  const pane = await askingPane({ far: null, ...which });
  pane.far = pane.side ?? far;
  pane.draw();
  handleOf(pane, 'asks').focus();
  pane.cx.elapse(shown);
  return pane;
}

// -- a card's first moment ----------------------------------------------------------------------------

test('letters typed on a card in its first moment go to the box, with the keyboard: the first letters of the next message are not lost', async () => {
  const pane = await onCard({ shown: 10 });
  const { v } = pane;
  assert.equal(await press(pane, 'asks', 'o'), 1, 'the key goes no further');
  assert.equal(v.composer.text(), 'o');
  assert.equal(keyboardAt(), v.composer.input);
  // (From there on the keys are the box's own; one that still reaches the card is typed.)
  await press(pane, 'asks', 'k');
  await press(pane, 'asks', ' ', { key: 'space', key_char: ' ' });
  assert.equal(v.composer.text(), 'ok ');
  assert.deepEqual(pane.answers(), []);
  assert.equal(pane.open(), true);
});

test('in its first moment a card still takes no digit and no Enter, and types neither; Esc is its "no"', async () => {
  const pane = await onCard({ shown: 10 });
  const { v } = pane;
  for (const key of ['1', '2', 'enter', 'right']) {
    assert.equal(await press(pane, 'asks', key), 1, `${key} goes no further`);
    assert.deepEqual(pane.answers(), [], key);
    assert.equal(v.composer.text(), '', `${key} is not typed`);
    assert.equal(
      keyboardAt(),
      handleOf(pane, 'asks'),
      `${key} leaves the keyboard on the card`
    );
  }
  await press(pane, 'asks', 'escape');
  assert.equal(pane.answers()[0].behavior, 'deny');
});

// -- Option with a digit --------------------------------------------------------------------------------

test('Option held with a digit on a card is a character for the box (¡ on a Mac), not an answer', async () => {
  const pane = await onCard();
  await press(pane, 'asks', '1', { key_char: '¡', modifiers: { alt: true } });
  assert.deepEqual(pane.answers(), []);
  assert.equal(pane.v.composer.text(), '¡');
  assert.equal(pane.open(), true);
  // The digit alone answers.
  const plain = await onCard();
  await press(plain, 'asks', '1');
  assert.equal(plain.answers().length, 1);
});

// -- the box's keys, off the box --------------------------------------------------------------------------

const modeAsked = far =>
  far.asked
    .filter(a => a.request?.subtype === 'set_permission_mode')
    .map(a => a.request.mode);
const backgrounded = far =>
  far.asked.filter(a => a.request?.subtype === 'background_tasks').length;
const SHIFT_TAB = ['tab', { modifiers: { shift: true } }];
const CTRL = key => [key, { modifiers: { control: true } }];

test('the table gives the pane and a card the keys of the box that type nothing: the mode, the background, the prompt search, paste', () => {
  for (const place of ['pane', 'card'])
    for (const platform of ['linux', 'macos']) {
      const keys = keysOn(place, platform).map(k => k.keystroke);
      for (const key of ['shift-tab', 'ctrl-b', 'ctrl-r', 'ctrl-v'])
        assert.ok(keys.includes(key), `${key} on ${place}, ${platform}`);
      assert.equal(
        keys.includes('cmd-v'),
        platform === 'macos',
        `cmd-v on ${place}, ${platform}`
      );
      // Each is found by its own chord, and by no other.
      const e = (key, modifiers) => ({ key, modifiers });
      assert.ok(keyAt(place, e('tab', { shift: true }), platform));
      assert.equal(keyAt(place, e('tab', {}), platform), undefined);
      assert.equal(keyAt(place, e('b', {}), platform), undefined);
      assert.equal(
        keyAt(place, e('r', { control: true, shift: true }), platform),
        undefined
      );
    }
  // In the box the text field pastes by itself where it is not a Mac: nothing is bound.
  assert.equal(
    keysOn('box', 'linux').some(k => k.keystroke === 'ctrl-v'),
    false
  );
});

test('Shift+Tab, Ctrl+B and Ctrl+R with the keyboard on the pane itself do what they do in the box', async () => {
  const far = farSide();
  const pane = await realPane();
  handleOf(pane, 'root').focus();
  assert.equal(await press(pane, 'root', ...SHIFT_TAB), 1);
  assert.equal(modeAsked(far).length, 1, 'the next mode was asked for');
  await press(pane, 'root', ...CTRL('b'));
  assert.equal(backgrounded(far), 1);
  await press(pane, 'root', ...CTRL('r'));
  assert.ok(pane.v.composer.search, 'the prompt search is open');
  assert.equal(keyboardAt(), pane.v.composer.search.input);
  // Under a sheet the pane takes only Esc, as before.
  const under = await realPane();
  under.v.sheet = { what: 'help' };
  handleOf(under, 'root').focus();
  const asked = modeAsked(far).length;
  await press(under, 'root', ...SHIFT_TAB);
  assert.equal(modeAsked(far).length, asked);
});

test('the same keys on a card: the mode changes and the keyboard stays on the card; none of them answers it', async () => {
  const pane = await onCard();
  const { v, far } = pane;
  assert.equal(
    await press(pane, 'asks', ...SHIFT_TAB),
    1,
    'taken on the card: the pane does not hear it again'
  );
  assert.equal(modeAsked(far).length, 1);
  assert.equal(keyboardAt(), handleOf(pane, 'asks'));
  await press(pane, 'asks', ...CTRL('b'));
  assert.equal(backgrounded(far), 1);
  // Tab alone still only takes the keyboard to the box.
  await press(pane, 'asks', 'tab');
  assert.equal(modeAsked(far).length, 1);
  assert.equal(keyboardAt(), v.composer.input);
  handleOf(pane, 'asks').focus();
  await press(pane, 'asks', ...CTRL('r'));
  assert.ok(v.composer.search);
  assert.equal(keyboardAt(), v.composer.search.input);
  assert.deepEqual(pane.answers(), []);
  assert.equal(pane.open(), true);
  // In a card's first moment too: the key was on its way to the box, where it does the same.
  const fresh = await onCard({ shown: 10 });
  await press(fresh, 'asks', ...SHIFT_TAB);
  assert.equal(modeAsked(fresh.far).length, 1);
});

test('paste with the keyboard on the pane or on a card puts the text in the box, and the keyboard with it', async () => {
  for (const [platform, chord] of [
    ['linux', CTRL('v')],
    ['macos', ['v', { modifiers: { platform: true } }]],
    ['macos', CTRL('v')],
  ]) {
    globalThis.__window = { platform };
    farSide();
    const pane = await realPane();
    pane.cx.read_from_clipboard = () => 'copied words';
    handleOf(pane, 'root').focus();
    assert.equal(await press(pane, 'root', ...chord), 1, platform);
    assert.equal(pane.v.composer.text(), 'copied words', platform);
    assert.equal(keyboardAt(), pane.v.composer.input, platform);

    const card = await onCard();
    card.cx.read_from_clipboard = () => 'no, like this';
    await press(card, 'asks', ...chord);
    assert.equal(card.v.composer.text(), 'no, like this', platform);
    assert.equal(keyboardAt(), card.v.composer.input, platform);
    assert.deepEqual(card.answers(), []);
  }
  globalThis.__window = undefined;
});
