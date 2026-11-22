// tools/test.sh node test/keys15-handed.test.mjs
// 15H1: a key the pane binds, pressed where its place does not take it (in a field of a
// form or of a sheet, under a sheet), ends in the pane's handler. Seen live: the kit
// matches the pane's binding before the field sees the key, and an action a handler
// hands on (`cx.propagate()`) is no key for the field: it goes to the handlers above
// (a card's to the pane's), and one nobody took is carried out by the app as a command
// of the mod by its name. Shift+Tab in a field of a server's form changed the mode;
// Ctrl+R in /rename's field opened the earlier prompts under the sheet.
// So no handler hands an action on, and the key's row says what it is there instead
// (commands.js KEYS `instead`; keyboard.js `takes` is the one rule).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  context,
  elsewhere,
  holdClock,
  keyboardAt,
  realPane,
  windowAsked,
} from './stubs/pane.mjs';
import { elements, given } from './stubs/tree.mjs';

await import('../mod/main.js');
const { KEYS, SCRIPTED, keysOn } = await import('../mod/commands.js');

holdClock();

const withId = (root, id) =>
  elements(root).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === id)
  );
// The handlers a place's element was given, by action: the pane's own are on the
// outermost element, a card's on the card, the box's on the box's field.
const handlers = el =>
  new Map(
    el.calls.filter(([n]) => n === 'on_action').map(([, a]) => [a[0], a[1]])
  );
const paneKeys = (v, cx) => handlers(elements(v.render(cx))[0]);
const cardKeys = (v, cx) => handlers(withId(v.render(cx), `${v.key}-asks`));
const boxKeys = (v, cx) => handlers(withId(v.render(cx), `${v.key}-field`));
// The bound keys of a place by name, each pressed once (the stand-in context throws on
// an action handed on): what the kit's window was asked meanwhile.
function pressAll(keys, cx, but = []) {
  const names = [...keys.keys()].filter(name => !but.includes(name));
  assert.ok(names.length > 3, names.join(' '));
  return windowAsked(() => {
    for (const name of names) keys.get(name)({}, cx);
  });
}
// What a key that ran would have left: asked of the far side, opened, moved.
const left = (v, far) => ({
  asked: far.asked.filter(a => a.op !== 'status' && a.op !== 'ensure').length,
  search: Boolean(v.composer.search),
  find: Boolean(v.find),
  details: v.allOpen,
  sheet: v.sheet?.what ?? null,
  box: v.composer.text(),
  files: v.composer.files.length,
});
async function renaming(t) {
  const far = farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.prompts = [];
  v.composer.input.focus();
  v.render(cx);
  cx.elapse(1000);
  SCRIPTED.sheet(v, 'rename', cx);
  await cx.settle();
  v.render(cx);
  cx.elapse(1000);
  assert.equal(v.keyboard.where(), 'field', 'the keyboard is in the name');
  return { far, v, cx, field: keyboardAt() };
}
async function inForm() {
  const pane = await askingPane({
    fixture: 'elicitation.jsonl',
    until: Infinity,
  });
  const { v, cx } = pane;
  v.changed(cx);
  const fields = [...v.asks.state(pane.ask).inputs.values()];
  fields[0].focus();
  assert.equal(v.keyboard.where(), 'field');
  return { ...pane, fields };
}

test('no handler of the mod hands an action on, and the stand-in context refuses one that does', () => {
  const dir = new URL('../mod/', import.meta.url);
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
    const code = fs
      .readFileSync(new URL(name, dir), 'utf8')
      .replace(/\/\/[^\n]*/g, '');
    assert.equal(
      /\.propagate\(/.test(code),
      false,
      `${name} calls propagate()`
    );
  }
  assert.throws(() => context().propagate(), /a command to the app/);
});

test("in a field of a server's form Shift+Tab is the field before, once, and the mode stays; the card's other keys do nothing there", async () => {
  const { v, cx, side, fields, answers } = await inForm();
  const before = left(v, side);
  const keys = cardKeys(v, cx);
  assert.deepEqual(
    [...keys.keys()].sort(),
    [
      ...new Set(
        keysOn('card', 'linux')
          .map(k => k.action)
          .filter(Boolean)
      ),
    ].sort()
  );
  // (From the form's first field nothing; from its second, the first. The kit's window
  // is not asked: its stop before the first field is outside the form.)
  assert.deepEqual(
    windowAsked(() => keys.get('my_claude_mode')({}, cx)),
    []
  );
  assert.equal(keyboardAt(), fields[0]);
  fields[1].focus();
  assert.deepEqual(
    windowAsked(() => cardKeys(v, cx).get('my_claude_mode')({}, cx)),
    []
  );
  // Ctrl+Enter, Ctrl+B, Ctrl+R, Ctrl+G: nothing, and nothing asked of the window.
  assert.deepEqual(pressAll(keys, cx, ['my_claude_mode']), []);
  await cx.settle();
  assert.deepEqual(left(v, side), before);
  assert.equal(keyboardAt(), fields[0], 'the keyboard is where it was');
  assert.deepEqual(answers(), []);
});

// 15T6 (m11): the pane's own bound keys beside a field in use (15H1's class). The test
// above presses the card's keys; Ctrl+O is the pane's, and what it is "instead" was
// asked under a sheet only.
test("15T6: in a field of a server's form Ctrl+O by the binding unfolds nothing behind the card, and the pane's other bound keys do nothing there", async () => {
  const { v, cx, side, fields, answers } = await inForm();
  fields[1].focus();
  const before = left(v, side);
  assert.equal(before.details, false);
  assert.deepEqual(
    windowAsked(() => paneKeys(v, cx).get('my_claude_details')({}, cx)),
    []
  );
  assert.equal(v.allOpen, false);
  assert.deepEqual(pressAll(paneKeys(v, cx), cx, ['my_claude_mode', 'my_claude_paste']), []);
  await cx.settle();
  assert.deepEqual(left(v, side), before);
  assert.equal(keyboardAt(), fields[1], 'the keyboard is where it was');
  assert.deepEqual(answers(), []);
});

test("in /rename's field the pane's bound keys do nothing behind the sheet: no mode, no earlier prompts, no find; Shift+Tab leaves the keyboard in it", async t => {
  const { far, v, cx, field } = await renaming(t);
  const before = left(v, far);
  const keys = paneKeys(v, cx);
  assert.deepEqual(
    windowAsked(() => keys.get('my_claude_mode')({}, cx)),
    []
  );
  assert.equal(keyboardAt(), field, 'the keyboard stays in the name');
  assert.deepEqual(pressAll(keys, cx, ['my_claude_mode']), []);
  await cx.settle();
  assert.deepEqual(left(v, far), before);
  assert.equal(before.sheet, 'rename');
  assert.equal(keyboardAt(), field);
});

test('on a sheet with no field the bound keys of the pane are nothing, Shift+Tab too: the keyboard stays on the sheet', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.composer.prompts = [];
  SCRIPTED.sheet(v, 'help', cx);
  await cx.settle();
  v.render(cx);
  assert.equal(v.keyboard.where(), 'sheet');
  const before = left(v, far);
  assert.deepEqual(pressAll(paneKeys(v, cx), cx), []);
  await cx.settle();
  assert.deepEqual(left(v, far), before);
  assert.equal(v.keyboard.where(), 'sheet');
  // The keyboard on the pane itself under the sheet (a button of the sheet was clicked): the same.
  given(v.render(cx), `${v.key}-root`, 'track_focus')[0].focus();
  assert.equal(v.keyboard.where(), 'pane');
  assert.deepEqual(pressAll(paneKeys(v, cx), cx), []);
  await cx.settle();
  assert.deepEqual(left(v, far), before);
});

test('Ctrl+O by the binding unfolds on "Background work", the sheet that unfolds by it, and under no other', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  SCRIPTED.sheet(v, 'tasks', cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'tasks');
  paneKeys(v, cx).get('my_claude_details')({}, cx);
  assert.equal(v.allOpen, true);
  paneKeys(v, cx).get('my_claude_details')({}, cx);
  assert.equal(v.allOpen, false);
  SCRIPTED.sheet(v, 'help', cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'help');
  paneKeys(v, cx).get('my_claude_details')({}, cx);
  assert.equal(v.allOpen, false);
  assert.equal(far.asked.filter(a => a.op === 'user').length, 0);
});

test("a card's key pressed on a text of the card is the pane's, by the card's handler alone; under a sheet it is nothing", async () => {
  const pane = await askingPane();
  const { v, cx, side } = pane;
  const modes = () =>
    side.asked.filter(a => a.request?.subtype === 'set_permission_mode').length;
  // (The kit's text has the keyboard: none of the pane's places, and the app names the
  // pane. Here: the pane's own handle.)
  given(pane.draw(), `${v.key}-root`, 'track_focus')[0].focus();
  assert.equal(v.keyboard.where(), 'pane');
  cardKeys(v, cx).get('my_claude_mode')({}, cx);
  await cx.settle();
  assert.equal(modes(), 1);
  // Ctrl+G there: to the box, as on the card.
  cardKeys(v, cx).get('my_claude_box')({}, cx);
  assert.equal(keyboardAt(), v.composer.input);
  given(pane.draw(), `${v.key}-root`, 'track_focus')[0].focus();
  v.sheet = { what: 'help' };
  assert.deepEqual(pressAll(cardKeys(v, cx), cx), []);
  await cx.settle();
  assert.equal(modes(), 1);
  assert.equal(v.keyboard.where(), 'pane');
});

// -- a Mac's paste: Cmd+V and Ctrl+V are bound on the pane and on a card ----------------------------

async function onMac(t) {
  globalThis.__window = { platform: 'macos' };
  const execs = [];
  globalThis.__exec = async (...call) => {
    execs.push(call);
    return { stdout: '', stderr: '', code: 0 };
  };
  t.after(() => {
    delete globalThis.__window;
    delete globalThis.__exec;
  });
  return execs;
}

test("a Mac's paste in a field of a server's form goes into that field at its cursor, on one line; the box gets nothing", async t => {
  const execs = await onMac(t);
  const { v, cx, side, fields } = await inForm();
  const field = fields[0];
  field.set_value('ab');
  field.set_selected_range({ start: 1, end: 1 });
  cx.read_from_clipboard = () => 'one\n  two';
  const before = left(v, side);
  const keys = cardKeys(v, cx);
  assert.ok(keys.has('my_claude_paste'), 'bound on a card on a Mac');
  keys.get('my_claude_paste')({}, cx);
  await cx.settle();
  assert.equal(field.value(), 'aone twob');
  assert.deepEqual(left(v, side), before);
  assert.equal(keyboardAt(), field);
  // A picture or copied files (the key brings no text): nothing is read, nothing attached.
  cx.read_from_clipboard = () => null;
  keys.get('my_claude_paste')({}, cx);
  await cx.settle();
  assert.equal(field.value(), 'aone twob');
  assert.deepEqual(left(v, side), before);
  assert.deepEqual(execs, []);
});

test("a Mac's paste in /rename's field goes into the name; in a file's view, where nothing is typed, and on a sheet's list it goes nowhere", async t => {
  const execs = await onMac(t);
  const { far, v, cx, field } = await renaming(t);
  field.set_value('');
  cx.read_from_clipboard = () => 'a name';
  const before = left(v, far);
  paneKeys(v, cx).get('my_claude_paste')({}, cx);
  await cx.settle();
  assert.equal(field.value(), 'a name');
  assert.deepEqual(left(v, far), before);
  // A file's view: a field of the pane with the keyboard, but nothing is typed in it.
  v.openFile(cx, 'a.js', null);
  await cx.settle();
  const editor = v.sheet.state;
  // (A click into its text: the kit's code view has the keyboard, no handle of the pane.)
  elsewhere();
  for (const [call, args] of elements(editor)[0].calls)
    if (call === 'on' && args[0] === 'focus') args[1]({}, cx);
  assert.equal(v.keyboard.where(), 'field');
  assert.equal(v.keyboard.typed(), null);
  paneKeys(v, cx).get('my_claude_paste')({}, cx);
  await cx.settle();
  assert.equal(
    elements(editor)[0].calls.some(([call]) => call === 'replace'),
    false
  );
  // A sheet's list.
  SCRIPTED.sheet(v, 'help', cx);
  await cx.settle();
  assert.equal(v.keyboard.where(), 'sheet');
  paneKeys(v, cx).get('my_claude_paste')({}, cx);
  await cx.settle();
  assert.equal(v.composer.text(), '');
  assert.equal(field.value(), 'a name');
  assert.deepEqual(execs, []);
});

// -- the box's own keys -------------------------------------------------------------------------------

test('PgUp and PgDn pressed in the box do not move the conversation under a sheet; the keys of the box itself go on (the mode)', async t => {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 60 });
  t.after(() => v.session.close());
  v.composer.input.focus();
  const moved = [];
  v.scrollKey = what => moved.push(what);
  const press = name => boxKeys(v, cx).get(name)({}, cx);
  press('my_claude_scroll_prev');
  assert.deepEqual(moved, ['prev']);
  v.sheet = { what: 'btw' };
  for (const name of [
    'scroll_prev',
    'scroll_next',
    'scroll_top',
    'scroll_bottom',
  ])
    press(`my_claude_${name}`);
  assert.deepEqual(moved, ['prev']);
  // (The box is not under the sheet: its mode is the box's to change.)
  press('my_claude_mode');
  await cx.settle();
  assert.equal(
    far.asked.filter(a => a.request?.subtype === 'set_permission_mode').length,
    1
  );
});

test('the table says what a key is instead only for keys of the pane or of a card', () => {
  const rows = KEYS.flatMap(row => row.keys).filter(k => k.instead);
  // (The pane's Esc has no name: it comes as a key going down alone, and is the
  // pane's under a sheet and beside a field too.)
  assert.deepEqual([...new Set(rows.map(k => k.name ?? k.key))].sort(), [
    'details',
    'escape',
    'mode',
    'paste',
  ]);
  for (const k of rows)
    assert.ok(k.on.includes('pane') && typeof k.instead === 'function', k.name);
});
