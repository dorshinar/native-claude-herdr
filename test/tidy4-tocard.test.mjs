// tools/test.sh node
// The key that takes the keyboard to a waiting card past a draft, and back (Ctrl+G): a
// card takes the keyboard by itself only from an empty box, and with a draft there the
// person had only the mouse to reach it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, keyboardAt, realPane, released } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

const { KEYS, keyAt, keyRows, keysOn } = await import('../mod/commands.js');

holdClock();

// A key going down on an element of the drawn pane.
async function press({ v, cx }, on, key, more = {}) {
  const e = {
    key,
    key_char: key.length === 1 ? key : undefined,
    modifiers: {},
    ...more,
  };
  given(v.render(cx), `${v.key}-${on}`, 'on_key_down')[0](e, cx);
  await cx.settle();
}
const CTRL = { modifiers: { control: true } };

// A pane whose card waits while a draft is in the box, the keyboard in the box.
async function drafting({ shown = 1000, ...which } = {}) {
  farSide();
  const card = await askingPane(which);
  const { v, cx } = card;
  v.composer.input.focus();
  v.composer.input.set_value('wait, first');
  v.changed(cx);
  v.render(cx);
  cx.elapse(shown);
  return card;
}
const boxKey = name => keysOn('box', 'linux').find(k => k.keystroke === name);

test('to a card past a draft: Ctrl+G in the box takes the keyboard to the card that waits, Ctrl+G on the card takes it back', async () => {
  const card = await drafting();
  const { v, cx } = card;
  assert.equal(v.keyboard.where(), 'box', 'the card took nothing from a draft');
  const key = boxKey('ctrl-g');
  assert.ok(key, "Ctrl+G is one of the box's keys");
  assert.equal(key.action, 'my_claude_card');
  key.run(v, cx);
  assert.equal(v.keyboard.where(), 'card');
  assert.equal(v.composer.text(), 'wait, first', 'the draft stays');
  // (The key goes no further: the pane itself, which hears a card's keys after the card,
  // would send the keyboard straight back.)
  let stopped = 0;
  cx.stop_propagation = () => {
    stopped += 1;
  };
  await press(card, 'asks', 'g', CTRL);
  assert.equal(stopped, 1);
  assert.equal(v.keyboard.where(), 'box');
  assert.equal(v.composer.text(), 'wait, first', 'and no "g" is typed into it');
  assert.deepEqual(card.answers(), []);
  // From the pane itself too (after a click on the transcript).
  given(v.render(cx), `${v.key}-root`, 'track_focus')[0].focus();
  await press(card, 'root', 'g', CTRL);
  assert.equal(v.keyboard.where(), 'card');
  // The key is the person's own: the key after it is meant for the card, at once.
  await press(card, 'asks', 'enter');
  assert.equal(card.answers().length, 1);
  assert.equal(v.keyboard.where(), 'box', 'answered: back to the draft');
});

test('to a card past a draft: a card that only just appeared still takes no answer, and with no card the key does nothing', async () => {
  const fresh = await drafting({ shown: 100 });
  boxKey('ctrl-g').run(fresh.v, fresh.cx);
  await press(fresh, 'asks', 'enter');
  assert.deepEqual(fresh.answers(), [], 'in its first moment');
  fresh.cx.elapse(600);
  released(fresh.v, 'enter');
  await press(fresh, 'asks', 'enter');
  assert.equal(fresh.answers().length, 1);
  // No card.
  farSide();
  const plain = await realPane();
  plain.v.composer.input.focus();
  boxKey('ctrl-g').run(plain.v, plain.cx);
  assert.equal(plain.v.keyboard.where(), 'box');
  // A form: to its first field.
  const form = await drafting({
    fixture: 'elicitation.jsonl',
    until: Infinity,
  });
  boxKey('ctrl-g').run(form.v, form.cx);
  assert.equal(form.v.keyboard.where(), 'field');
  const [first] = [...form.v.asks.state(form.ask).inputs.values()];
  assert.equal(keyboardAt(), first);
});

test('to a card past a draft: the key is in the table: /help has its row, and a card takes it and the keys of the box that type nothing', () => {
  const row = KEYS.find(r => r.keys.some(k => k.name === 'card'));
  assert.ok(row);
  assert.deepEqual(
    row.keys.map(k => [k.key, k.on]),
    [
      ['ctrl-g', ['box', 'pane']],
      ['ctrl-g', ['card']],
    ]
  );
  const [keys, help] = keyRows().find(([, words]) => words === row.help);
  assert.equal(keys, 'Ctrl+G');
  assert.match(help, /card/);
  assert.match(help, /back/);
  // (Beside it, what the box's keys do that are no typing: cards5-keys.test.mjs.)
  assert.deepEqual(
    keysOn('card', 'linux').map(k => k.keystroke),
    ['ctrl-enter', 'escape', 'shift-tab', 'ctrl-v', 'ctrl-g', 'ctrl-b', 'ctrl-r']
  );
  // The same chord, no modifier more and none less.
  const e = (key, modifiers) => ({ key, modifiers });
  assert.ok(keyAt('card', e('g', { control: true }), 'linux'));
  assert.equal(keyAt('card', e('g', {}), 'linux'), undefined);
  assert.equal(
    keyAt('card', e('g', { control: true, shift: true }), 'linux'),
    undefined
  );
});

