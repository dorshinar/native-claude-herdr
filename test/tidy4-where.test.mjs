// tools/test.sh node
// keyboard.js: the one place that says where the keyboard is, for one pane. `where()` on
// its own first (the handles, the fields, the app's word), then what came right with it:
// the name in /rename is a field of the pane, and a letter typed on a card while the
// prompt search stands in for the box goes to the search.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  context,
  elsewhere,
  field,
  holdClock,
  keyboardAt,
  order,
  realPane,
} from './stubs/pane.mjs';
import { given, texts, theme } from './stubs/tree.mjs';

const { Keyboard, openPanes, types } = await import('../mod/keyboard.js');
const { openRename } = await import('../mod/screens.js');
const { openSheet, sheetView } = await import('../mod/sheet.js');

holdClock();

// A pane's Keyboard alone, with the box and one other field made known to it.
function alone(view = { p: {} }) {
  const cx = context();
  const k = new Keyboard(view, cx);
  const box = k.field(field(), { place: 'box' });
  const bar = k.field(field());
  elsewhere();
  return { k, cx, box, bar };
}

test('where: one answer: the box, another field, the card, a sheet, the pane itself, or nowhere', () => {
  const { k, box, bar } = alone();
  assert.equal(k.where(), null);
  for (const [take, place] of [
    [() => box.focus(), 'box'],
    [() => bar.focus(), 'field'],
    [() => k.card.focus(), 'card'],
    [() => k.sheet.focus(), 'sheet'],
    [() => k.pane.focus(), 'pane'],
    [() => box.focus(), 'box'],
    [elsewhere, null],
  ]) {
    take();
    assert.equal(k.where(), place);
    assert.equal(k.place(), place);
    assert.equal(k.holds(box), place === 'box');
    assert.equal(k.holds(bar), place === 'field');
  }
  k.close();
});

test('where: the kit promises no order between the field that lost the keyboard and the one that got it', () => {
  const { k, box, bar } = alone();
  for (const focusFirst of [false, true]) {
    order.focusFirst = focusFirst;
    box.focus();
    bar.focus();
    assert.equal(k.where(), 'field', `got first: ${focusFirst}`);
    box.focus();
    assert.equal(k.where(), 'box', `got first: ${focusFirst}`);
    elsewhere();
    assert.equal(k.where(), null);
  }
  order.focusFirst = false;
  k.close();
});

test('where: what a field last said counts only while the field is drawn', () => {
  const { k, cx, box } = alone();
  let open = true;
  const bar = k.field(field(), { drawn: () => open });
  bar.focus();
  assert.equal(k.where(), 'field');
  // The bar closes, and the kit's word does not reach a field that is drawn no more.
  bar.silent = true;
  open = false;
  elsewhere();
  assert.equal(k.where(), null, 'it has the keyboard no more');
  assert.equal(k.holds(bar), false);
  // The next field to speak is where the keyboard is.
  box.focus();
  assert.equal(k.where(), 'box');
  // A field with nothing to say of being drawn always is.
  const plain = k.field(field());
  plain.focus();
  assert.equal(k.where(), 'field');
  k.close();
  assert.ok(cx);
});

test("where: a handle's word comes first: a field that never said it lost the keyboard hides no card that has it", () => {
  const { k, bar } = alone();
  bar.focus();
  bar.silent = true;
  k.card.focus();
  assert.equal(k.where(), 'card');
  assert.equal(k.holds(bar), false);
  k.sheet.focus();
  assert.equal(k.where(), 'sheet');
  k.pane.focus();
  assert.equal(k.where(), 'pane');
  k.close();
});

test('where: a field that is let go for good takes its word with it, and says whether the keyboard was in it', () => {
  const { k, box, bar } = alone();
  bar.focus();
  assert.equal(k.release(bar), true, 'the keyboard was in it');
  assert.equal(bar.released, true);
  assert.equal(k.where(), null, 'and is nowhere now');
  const other = k.field(field());
  box.focus();
  assert.equal(k.release(other), false, 'the keyboard was elsewhere');
  assert.equal(other.released, true);
  assert.equal(k.where(), 'box');
  k.close();
});

test('where: a field is told what else happens when it gets and loses the keyboard, with the context of the kit', () => {
  const cx = context();
  const k = new Keyboard({ p: {} }, cx);
  const said = [];
  const input = k.field(field(), {
    took: with_ => said.push(['took', with_ === cx]),
    lost: with_ => said.push(['lost', with_ === cx]),
  });
  assert.equal(input.value(), '', 'the field itself comes back');
  input.focus();
  elsewhere();
  assert.deepEqual(said, [
    ['took', true],
    ['lost', true],
  ]);
  k.close();
});

test("where: with none of its places holding it, the app's word that this pane is focused is 'pane'", () => {
  const before = openPanes();
  const { k, cx } = alone({ p: { tab: 'T' } });
  assert.equal(openPanes(), before + 1);
  try {
    globalThis.__panes = [
      { pane: 'p1', mod: 'my-claude', tab: 'T' },
      { pane: 't1', terminal: 'x', tab: 'T' },
    ];
    globalThis.__focused = { pane: 'p1', tab: 'T' };
    assert.equal(k.where(), 'pane', 'the only native pane of its tab');
    assert.equal(k.place(), null, 'though none of its places has it');
    globalThis.__focused = { terminal: 'x', tab: 'T' };
    assert.equal(k.where(), null, 'a terminal: the app names no pane');
    globalThis.__focused = { pane: 'p1', tab: 'U' };
    assert.equal(k.where(), null, 'another tab');
    // Two native panes in the tab: which one the app means is known once this one was
    // clicked.
    globalThis.__panes.push({ pane: 'p2', mod: 'my-claude', tab: 'T' });
    globalThis.__focused = { pane: 'p1', tab: 'T' };
    assert.equal(k.where(), null);
    k.pressed(cx);
    cx.elapse(120);
    assert.equal(k.paneId, 'p1');
    assert.equal(k.where(), 'pane');
    // Not while a place of another pane of the mod holds the keyboard.
    const beside = alone({ p: { tab: 'T' } });
    beside.box.focus();
    assert.equal(k.where(), null);
    assert.equal(beside.k.where(), 'box');
    beside.k.close();
    assert.equal(k.where(), 'pane', 'a pane that closed is asked nothing');
  } finally {
    delete globalThis.__panes;
    delete globalThis.__focused;
    k.close();
  }
  assert.equal(openPanes(), before);
});

test('types: a key that types has a character and is neither Enter nor Tab, with neither Ctrl nor Cmd down', () => {
  const e = (key, more = {}) => ({
    key,
    key_char: key,
    modifiers: {},
    ...more,
  });
  assert.equal(types(e('a')), true);
  assert.equal(types(e('A', { modifiers: { shift: true } })), true);
  assert.equal(types(e('1')), true);
  assert.equal(types({ key: 'left', modifiers: {} }), false);
  assert.equal(types(e('enter', { key_char: '\n' })), false);
  assert.equal(types(e('tab', { key_char: '\t' })), false);
  assert.equal(types(e('c', { modifiers: { control: true } })), false);
  assert.equal(types(e('v', { modifiers: { platform: true } })), false);
  assert.equal(
    types({ key: 'a', key_char: 'a' }),
    true,
    'no word on modifiers'
  );
});

// -- the pane's rules, read from where() ------------------------------------------------------------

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
test("the name in /rename is a field of the pane: while it is typed the keyboard is in the pane, and a key that reaches the pane is not the box's", async () => {
  farSide();
  const p = await realPane();
  const { v, cx } = p;
  elsewhere();
  openRename(v, cx);
  cx.elapse(40);
  const name = v.sheet.kept.input;
  assert.equal(keyboardAt(), name);
  assert.equal(v.keyboard.where(), 'field');
  assert.equal(
    v.hasKeyboard(),
    true,
    'though the app names no pane as focused'
  );
  // Closed, the field is drawn no more: its word counts no longer, said or not.
  name.silent = true;
  v.sheet = null;
  elsewhere();
  assert.equal(v.keyboard.where(), null);
  assert.equal(v.hasKeyboard(), false);
});

test('typed on a card while the prompt search is open, a letter goes to the search, not into the draft under it', async () => {
  farSide();
  const card = await askingPane();
  const { v, cx } = card;
  v.composer.input.focus();
  v.composer.input.set_value('a draft');
  v.render(cx);
  cx.elapse(1000);
  v.composer.openSearch(cx);
  cx.elapse(50);
  const search = v.composer.search.input;
  // A click on the card: the search stays a moment longer.
  given(v.render(cx), `${v.key}-asks`, 'track_focus')[0].focus();
  assert.equal(v.keyboard.where(), 'card');
  await press(card, 'asks', 'd');
  assert.equal(search.value(), 'd');
  assert.equal(v.composer.text(), 'a draft', 'the draft is untouched');
  assert.equal(keyboardAt(), search);
  assert.equal(v.keyboard.where(), 'field');
});

test('the folder question says its Enter only while the keyboard is on it', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.composer.input.focus();
  openSheet(
    v,
    'trust',
    { path: '/w', directory: '/w', root: null, start: true },
    cx
  );
  assert.ok(texts(sheetView(v, theme)).includes('Trust and start  ⏎'));
  v.composer.input.focus();
  assert.ok(texts(sheetView(v, theme)).includes('Trust and start'));
  assert.equal(
    texts(sheetView(v, theme)).includes('Trust and start  ⏎'),
    false
  );
});

// -- each field's own wiring ------------------------------------------------------------------------

test('each field of the pane counts only while it is drawn: the box under the prompt search, the search and the find bar once closed, a form whose card is not the one on show', async () => {
  // The box, told to take the keyboard while the prompt search stands in for it.
  farSide();
  const under = await realPane();
  under.v.composer.input.focus();
  under.v.composer.openSearch(under.cx);
  under.cx.elapse(50);
  under.v.composer.input.focus();
  assert.notEqual(under.v.keyboard.where(), 'box', 'the box is not on screen');
  assert.equal(under.v.keyboardFree(), false, 'no card may take the keyboard from there');

  // The search, closed without its field saying so and without the box taking over.
  farSide();
  const search = await realPane();
  search.v.composer.openSearch(search.cx);
  search.cx.elapse(50);
  search.v.composer.search.input.silent = true;
  search.v.composer.closeSearch(search.cx, false);
  assert.equal(search.v.keyboard.where(), null);

  // The find bar, gone without a word.
  farSide();
  const find = await realPane();
  await find.v.command('find', find.cx);
  find.cx.elapse(50);
  assert.equal(find.v.keyboard.where(), 'field');
  find.v.findInput.silent = true;
  find.v.find = null;
  assert.equal(find.v.keyboard.where(), null);

  // A form's field, its card no longer the one on show.
  farSide();
  const form = await realPane({ fixture: 'elicitation.jsonl' });
  form.v.changed(form.cx);
  const ask = form.v.session.state.asks[0];
  const [first] = [...form.v.asks.state(ask).inputs.values()];
  first.focus();
  assert.equal(form.v.keyboard.where(), 'field');
  first.silent = true;
  form.v.session.state.asks.unshift({ ...structuredClone(ask), id: 'before' });
  assert.equal(form.v.keyboard.where(), null);
});

test('the box says each time the keyboard comes and goes, to be drawn; a pane that closes is counted no more', async () => {
  farSide();
  const { v, cx } = await realPane();
  elsewhere();
  const open = openPanes();
  let drawn = cx.notified;
  v.composer.input.focus();
  assert.ok(cx.notified > drawn, 'got it');
  drawn = cx.notified;
  elsewhere();
  assert.ok(cx.notified > drawn, 'lost it');
  await v.close(cx);
  assert.equal(openPanes(), open - 1);
});

test('with the find bar open the box is not free for a card to take the keyboard from, though the keyboard is in it', async () => {
  farSide();
  const { v, cx } = await realPane();
  await v.command('find', cx);
  cx.elapse(50);
  v.composer.input.focus();
  assert.equal(v.keyboard.where(), 'box');
  assert.equal(v.keyboardFree(), false);
  v.find = null;
  assert.equal(v.keyboardFree(), true);
});

test('a key typed on the pane is the box\'s whole: what follows the text happens, and the key goes no further; a key with Ctrl is left to the app', async () => {
  farSide();
  const card = await askingPane();
  const { v, cx } = card;
  elsewhere();
  v.render(cx);
  const root = given(v.render(cx), `${v.key}-root`, 'track_focus')[0];
  root.focus();
  let stopped = 0;
  cx.stop_propagation = () => {
    stopped += 1;
  };
  // Ctrl+1 in the card's first moment: neither the card's nor the box's.
  await press(card, 'root', '1', { modifiers: { control: true } });
  assert.equal(stopped, 0, 'the app hears it');
  assert.equal(v.composer.text(), '');
  cx.elapse(1000);
  await press(card, 'root', '/');
  assert.equal(stopped, 1);
  assert.equal(v.composer.text(), '/');
  assert.equal(v.composer.mode, 'slash', 'the box read its text: a command is being typed');
});

test("where: a pane pressed before another learns nothing from the app's word, and one whose own place has the keyboard is named whatever the others hold", () => {
  const a = alone({ p: { tab: 'T' } });
  const b = alone({ p: { tab: 'T' } });
  try {
    globalThis.__panes = [
      { pane: 'p1', mod: 'my-claude', tab: 'T' },
      { pane: 'p2', mod: 'my-claude', tab: 'T' },
      { pane: 't1', terminal: 'x', tab: 'T' },
    ];
    a.k.pressed(a.cx);
    b.k.pressed(b.cx);
    globalThis.__focused = { pane: 'p2', tab: 'T' };
    a.cx.elapse(120);
    b.cx.elapse(120);
    assert.equal(a.k.paneId, null, 'the other was pressed after it');
    assert.equal(b.k.paneId, 'p2');
    // What the app names is no pane of the mod: nothing is learnt.
    a.k.pressed(a.cx);
    globalThis.__focused = { pane: 't1', tab: 'T' };
    a.cx.elapse(120);
    assert.equal(a.k.paneId, null);
    // The app's word alone, asked of the pane whose own box has the keyboard.
    globalThis.__focused = { pane: 'p2', tab: 'T' };
    b.box.focus();
    assert.equal(b.k.named(), true);
  } finally {
    delete globalThis.__panes;
    delete globalThis.__focused;
    a.k.close();
    b.k.close();
  }
});

test('an answer that arrives after the person took the keyboard off the next card hands it to that card again, its first moment anew', async () => {
  farSide();
  const card = await askingPane();
  const { v, cx } = card;
  const second = { ...structuredClone(card.ask), id: 'second' };
  v.session.state.asks.push(second);
  v.composer.input.focus();
  v.changed(cx);
  v.render(cx);
  cx.elapse(1000);
  assert.equal(v.keyboard.where(), 'card');
  let arrived = null;
  v.session.respond = () => new Promise(resolve => (arrived = resolve));
  given(v.render(cx), `${v.key}-asks`, 'on_key_down')[0]({ key: 'enter', modifiers: {} }, cx);
  for (let turn = 0; turn < 300 && !arrived; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
  assert.ok(arrived, 'the answer is on its way');
  assert.equal(v.keyboard.where(), 'card', 'the next card has the keyboard at once');
  cx.elapse(2000);
  assert.equal(v.asks.fresh(second), false);
  // A click into the empty box meanwhile.
  v.composer.input.focus();
  arrived();
  await cx.settle();
  assert.equal(v.keyboard.where(), 'card');
  assert.equal(v.asks.fresh(second), true);
});
