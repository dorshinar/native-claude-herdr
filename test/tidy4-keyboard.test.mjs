// tools/test.sh node
// Where the keyboard is, as the pane's rules read it: which of its places has it (the
// box, a card, a sheet, the pane itself, a text field of its own), what a key typed where
// no typing is taken does, and where the keyboard goes when what had it goes. The
// stand-in kit has one keyboard (stubs/focus.mjs): a test moves it as a click would, and
// the pane hears of it only as it does in the app.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  elsewhere,
  holdClock,
  keyboardAt,
  realPane,
} from './stubs/pane.mjs';
import { given, theme } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { openSheet } = await import('../mod/sheet.js');
const { closeFind } = await import('../mod/findbar.js');

holdClock();

// The app names no pane as focused in these (`focused()` is null): the pane has the
// keyboard only where one of its own places has it.
async function pane() {
  farSide();
  const p = await realPane();
  elsewhere();
  return p;
}

// The handle an element of the drawn pane tracks: the card's, the sheet's, the pane's own.
const handleOf = ({ v, cx }, name) =>
  given(v.render(cx), `${v.key}-${name}`, 'track_focus')[0];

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

test('keyboard: the pane has it while its box, a card, a sheet or the pane itself has it, and not when none of them has', async () => {
  const p = await pane();
  const { v, cx } = p;
  assert.equal(v.hasKeyboard(), false, 'the person is in a terminal');
  v.composer.input.focus();
  assert.equal(v.hasKeyboard(), true, 'the box');
  elsewhere();
  assert.equal(v.hasKeyboard(), false, 'the box lost it');
  handleOf(p, 'root').focus();
  assert.equal(v.hasKeyboard(), true, 'the pane itself, clicked');
  elsewhere();
  openSheet(v, 'help', {}, cx);
  assert.equal(
    keyboardAt(),
    handleOf(p, 'sheet'),
    'a sheet takes it as it opens'
  );
  assert.equal(v.hasKeyboard(), true, 'a sheet');
  elsewhere();
  assert.equal(v.hasKeyboard(), false);
  // A card: with the person elsewhere it did not take the keyboard; a click on it does.
  farSide();
  const card = await askingPane();
  elsewhere();
  assert.equal(card.v.hasKeyboard(), false);
  handleOf(card, 'asks').focus();
  assert.equal(card.v.hasKeyboard(), true, 'a card');
  // The window behind another app's: not even then.
  globalThis.__window = { active: false };
  assert.equal(card.v.hasKeyboard(), false);
  delete globalThis.__window;
});

test('keyboard: a text field of the pane has it: the find bar, the prompt search, a field of a form', async () => {
  const find = await pane();
  await find.v.command('find', find.cx);
  assert.equal(keyboardAt(), find.v.findInput);
  assert.equal(find.v.hasKeyboard(), true, 'the find bar');
  elsewhere();
  assert.equal(find.v.hasKeyboard(), false, 'the find bar lost it');

  const search = await pane();
  search.v.composer.openSearch(search.cx);
  assert.equal(keyboardAt(), search.v.composer.search.input);
  assert.equal(search.v.hasKeyboard(), true, 'the prompt search');
  elsewhere();
  assert.equal(search.v.hasKeyboard(), false, 'the prompt search lost it');

  farSide();
  const form = await realPane({ fixture: 'elicitation.jsonl' });
  elsewhere();
  form.v.changed(form.cx);
  const [first] = [
    ...form.v.asks.state(form.v.session.state.asks[0]).inputs.values(),
  ];
  first.focus();
  assert.equal(form.v.hasKeyboard(), true, 'a field of a form');
  elsewhere();
  assert.equal(form.v.hasKeyboard(), false, 'the field lost it');
});

test('keyboard: beside a text field in use, a key that reaches the pane is not typed into the box', async () => {
  for (const open of [
    async ({ v, cx }) => {
      await v.command('find', cx);
      return v.findInput;
    },
    async ({ v, cx }) => {
      v.composer.openSearch(cx);
      return v.composer.search.input;
    },
  ]) {
    const p = await pane();
    const field = await open(p);
    await press(p, 'root', 'a');
    assert.equal(p.v.composer.text(), '', 'nothing in the box');
    assert.equal(field.value(), '', 'the field types for itself');
    assert.equal(keyboardAt(), field, 'and keeps the keyboard');
  }
  // A field of a form, too.
  farSide();
  const form = await realPane({ fixture: 'elicitation.jsonl' });
  form.v.changed(form.cx);
  const [first] = [
    ...form.v.asks.state(form.v.session.state.asks[0]).inputs.values(),
  ];
  first.focus();
  await press(form, 'root', 'a');
  assert.equal(form.v.composer.text(), '');
  assert.equal(keyboardAt(), first);
});

test('keyboard: a key typed on the pane itself goes to the box, with the keyboard; not Enter, Tab or a key with Ctrl or Cmd', async () => {
  const p = await pane();
  const { v } = p;
  const root = handleOf(p, 'root');
  root.focus();
  await press(p, 'root', 'a');
  assert.equal(v.composer.text(), 'a');
  assert.equal(keyboardAt(), v.composer.input, 'the keyboard is in the box');
  for (const [key, more] of [
    ['c', { modifiers: { control: true } }],
    ['v', { modifiers: { platform: true } }],
    ['enter', { key_char: '\n' }],
    ['tab', { key_char: '\t' }],
  ]) {
    root.focus();
    await press(p, 'root', key, more);
    assert.equal(v.composer.text(), 'a', `${key} types nothing`);
    assert.equal(keyboardAt(), root, `${key} moves nothing`);
  }
});

test('keyboard: typed on the pane while the prompt search is open, a letter goes to the search, not into the draft under it', async () => {
  const p = await pane();
  const { v, cx } = p;
  v.composer.input.set_value('a draft');
  v.composer.openSearch(cx);
  const field = v.composer.search.input;
  // A click on the transcript: the search stays a moment longer (it closes 250 ms after
  // its field lost the keyboard).
  handleOf(p, 'root').focus();
  await press(p, 'root', 'd');
  assert.equal(field.value(), 'd');
  assert.equal(v.composer.text(), 'a draft', 'the draft is untouched');
  assert.equal(keyboardAt(), field, 'the keyboard is in the search again');
  cx.elapse(300);
  assert.ok(v.composer.search, 'which stays open: its field has the keyboard');
});

test('keyboard: the prompt search closes a moment after its field lost the keyboard, unless it has it again by then', async () => {
  const p = await pane();
  const { v, cx } = p;
  v.composer.openSearch(cx);
  cx.elapse(50);
  const field = v.composer.search.input;
  elsewhere();
  cx.elapse(249);
  assert.ok(v.composer.search, 'not yet');
  cx.elapse(2);
  assert.equal(v.composer.search, null, 'closed');
  assert.notEqual(
    keyboardAt(),
    v.composer.input,
    'and the keyboard is not taken back'
  );
  // A click on a row of its list takes the keyboard for a moment and gives it back.
  v.composer.openSearch(cx);
  cx.elapse(50);
  elsewhere();
  cx.elapse(100);
  field.focus();
  cx.elapse(400);
  assert.ok(v.composer.search, 'still open');
});

test('keyboard: a bar or a search that closed has the keyboard no more, whether or not its field said so', async () => {
  // The kit's word does not reach a field that is drawn no more: the pane must not go on
  // taking it to have the keyboard (no card could take it from the empty box after, and
  // no key typed on the pane reached the box).
  const find = await pane();
  await find.v.command('find', find.cx);
  find.v.findInput.silent = true;
  closeFind(find.v, find.cx);
  assert.equal(
    keyboardAt(),
    find.v.composer.input,
    'closing gives the box the keyboard'
  );
  assert.equal(
    find.v.keyboardFree(),
    true,
    'which is empty: a card may take it'
  );
  handleOf(find, 'root').focus();
  await press(find, 'root', 'a');
  assert.equal(
    find.v.composer.text(),
    'a',
    "a key on the pane is the box's again"
  );

  const search = await pane();
  search.v.composer.openSearch(search.cx);
  search.v.composer.search.input.silent = true;
  search.v.composer.closeSearch(search.cx);
  assert.equal(keyboardAt(), search.v.composer.input);
  assert.equal(search.v.keyboardFree(), true);
  handleOf(search, 'root').focus();
  await press(search, 'root', 'a');
  assert.equal(search.v.composer.text(), 'a');
});

test('keyboard: a letter typed on a card goes to the box, with the keyboard; Tab takes the keyboard there and types nothing', async () => {
  farSide();
  const card = await askingPane();
  card.draw();
  card.cx.elapse(1000);
  handleOf(card, 'asks').focus();
  await press(card, 'asks', 'n');
  assert.equal(card.v.composer.text(), 'n');
  assert.equal(keyboardAt(), card.v.composer.input);
  assert.deepEqual(card.answers(), [], 'a letter is no answer');

  // (Whether or not the kit calls Tab a character.)
  for (const more of [{}, { key_char: '\t' }]) {
    farSide();
    const tab = await askingPane();
    tab.draw();
    tab.cx.elapse(1000);
    handleOf(tab, 'asks').focus();
    await press(tab, 'asks', 'tab', more);
    assert.equal(tab.v.composer.text(), '');
    assert.equal(keyboardAt(), tab.v.composer.input);
  }
  // A key with Ctrl is neither.
  farSide();
  const ctrl = await askingPane();
  ctrl.draw();
  ctrl.cx.elapse(1000);
  const handle = handleOf(ctrl, 'asks');
  handle.focus();
  await press(ctrl, 'asks', 'c', { modifiers: { control: true } });
  assert.equal(ctrl.v.composer.text(), '');
  assert.equal(keyboardAt(), handle);
});

// A pane whose daemon said the folder waits for the person's word: the question is open.
async function untrusted({ typing = true } = {}) {
  farSide();
  const p = await realPane();
  if (typing) p.v.composer.input.focus();
  else elsewhere();
  const s = p.v.session.state;
  const logged = d => {
    apply(s, { s: s.seq + 1, t: Date.now(), k: 'b', d });
    p.v.changed(p.cx);
  };
  logged({ type: 'untrusted', cwd: '/w/clone' });
  assert.equal(p.v.sheet?.what, 'trust');
  return { ...p, logged };
}

test('keyboard: the folder question answered elsewhere gives the box the keyboard it had, and takes none it had not', async () => {
  const had = await untrusted();
  assert.equal(
    keyboardAt(),
    handleOf(had, 'sheet'),
    'it took the keyboard from the empty box'
  );
  had.logged({ type: 'spawn', cwd: '/w/clone' });
  assert.equal(had.v.sheet, null);
  assert.equal(keyboardAt(), had.v.composer.input);
  // The person was in a terminal: the question only showed.
  const away = await untrusted({ typing: false });
  assert.equal(keyboardAt(), null);
  away.logged({ type: 'spawn', cwd: '/w/clone' });
  assert.equal(away.v.sheet, null);
  assert.equal(keyboardAt(), null, 'nothing is taken from the terminal');
});

test('keyboard: a letter typed on the folder question goes to the box, with the keyboard; a key with Ctrl or Cmd does not', async () => {
  const p = await untrusted();
  const sheet = handleOf(p, 'sheet');
  for (const modifiers of [{ control: true }, { platform: true }]) {
    await press(p, 'sheet', 'c', { modifiers });
    assert.equal(p.v.composer.text(), '');
    assert.equal(keyboardAt(), sheet);
  }
  await press(p, 'sheet', 'f');
  assert.equal(p.v.composer.text(), 'f');
  assert.equal(keyboardAt(), p.v.composer.input);
});

test("keyboard: the box's edge says whether the keyboard is in it", async () => {
  const p = await pane();
  const { v, cx } = p;
  const edge = () =>
    given(v.composer.render(theme), `${v.key}-box`, 'border_color')[0];
  const without = edge();
  v.composer.input.focus();
  const within = edge();
  assert.notEqual(within, without);
  elsewhere();
  assert.equal(edge(), without);
  // Each change is drawn: the box says so itself.
  const before = cx.notified;
  v.composer.input.focus();
  assert.ok(cx.notified > before);
  // The prompt search stands in for the box: the edge is the search's.
  v.composer.openSearch(cx);
  assert.equal(edge(), within);
});
