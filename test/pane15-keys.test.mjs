// tools/test.sh node test/pane15-keys.test.mjs
// 15C3: a key of the table means the same by either door, its bound action and the key
// going down (keyboard.js `does`: `act`, `down`). The second door had a rule of its own:
// through a card's, with the keyboard in a field of its form, Shift+Tab cycled the mode,
// Ctrl+G went to the box, Ctrl+B and Ctrl+R ran, and a Linux Ctrl+V (no name: that door
// alone) put the clipboard into the box. Ctrl+O on "Background work" has one reader.
// 15C4: Ctrl+O pressed in the box under a sheet that does not unfold by it is nothing.
// 15H5: a Mac's paste into the find bar's field is looked for, whatever the kit says.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, keyboardAt, realPane } from './stubs/pane.mjs';
import { elements, given } from './stubs/tree.mjs';

await import('../mod/main.js');
const { SCRIPTED, keysOn } = await import('../mod/commands.js');
const { openFind } = await import('../mod/findbar.js');

holdClock();

const withId = (root, id) =>
  elements(root).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === id)
  );
const handlers = el =>
  new Map(
    el.calls.filter(([n]) => n === 'on_action').map(([, a]) => [a[0], a[1]])
  );
const paneKeys = (v, cx) => handlers(elements(v.render(cx))[0]);
const cardKeys = (v, cx) => handlers(withId(v.render(cx), `${v.key}-asks`));
const boxKeys = (v, cx) => handlers(withId(v.render(cx), `${v.key}-field`));
// A chord as a key going down: "shift-tab", "ctrl-v".
const chord = stroke => {
  const parts = stroke.split('-');
  const key = parts.pop();
  return {
    key,
    key_char: null,
    modifiers: {
      control: parts.includes('ctrl'),
      shift: parts.includes('shift'),
      alt: parts.includes('alt'),
      platform: parts.includes('cmd'),
    },
  };
};
// The context with its stops counted: whether a key went no further.
const counting = cx => {
  let stops = 0;
  const kcx = new Proxy(cx, {
    get: (o, k) => (k === 'stop_propagation' ? () => (stops += 1) : o[k]),
  });
  return { kcx, stopped: () => stops };
};
// A key going down on the card (as it comes from a field of its form too), at the root.
const cardDown = (v, cx, stroke) =>
  given(v.render(cx), `${v.key}-asks`, 'on_key_down')[0](chord(stroke), cx);
const rootDown = (v, cx, stroke) =>
  given(v.render(cx), `${v.key}-root`, 'on_key_down')[0](chord(stroke), cx);
// What a key that ran would have left.
const left = (v, far) => ({
  asked: far.asked
    .filter(a => a.op !== 'status' && a.op !== 'ensure')
    .map(a => a.request?.subtype ?? a.op),
  search: Boolean(v.composer.search),
  find: Boolean(v.find),
  details: v.allOpen,
  sheet: v.sheet?.what ?? null,
  box: v.composer.text(),
  files: v.composer.files.length,
});
async function inForm(second = false) {
  const pane = await askingPane({
    fixture: 'elicitation.jsonl',
    until: Infinity,
  });
  const { v, cx } = pane;
  v.changed(cx);
  pane.draw();
  cx.elapse(3000);
  const fields = [...v.asks.state(pane.ask).inputs.values()];
  fields[second ? 1 : 0].focus();
  assert.equal(v.keyboard.where(), 'field');
  return { ...pane, fields };
}
async function plain(t, sheet = null) {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.composer.prompts = [];
  v.composer.input.focus();
  v.render(cx);
  cx.elapse(1000);
  if (sheet) {
    SCRIPTED.sheet(v, sheet, cx);
    await cx.settle();
    v.render(cx);
    cx.elapse(1000);
  }
  return { far, v, cx };
}
function onMac(t) {
  globalThis.__window = { platform: 'macos' };
  globalThis.__exec = async () => ({ stdout: '', stderr: '', code: 0 });
  t.after(() => {
    delete globalThis.__window;
    delete globalThis.__exec;
  });
}

// -- 15C3: the card's second door ---------------------------------------------------------------------

test("15C3: in a field of a server's form each named key of a card is the same going down as by its action: Shift+Tab the field before, the others nothing, and each ends there", async () => {
  const named = keysOn('card', 'linux').filter(k => k.action);
  assert.ok(named.length > 3);
  for (const k of named) {
    const seen = {};
    for (const door of ['action', 'down']) {
      const { v, cx, side, fields, answers } = await inForm(true);
      const { kcx, stopped } = counting(cx);
      if (door === 'action') cardKeys(v, cx).get(k.action)({}, kcx);
      else cardDown(v, kcx, k.keystroke);
      await cx.settle();
      seen[door] = {
        ...left(v, side),
        at: fields.indexOf(keyboardAt()),
        answers: answers().length,
      };
      if (door === 'down')
        assert.equal(stopped(), 1, `${k.keystroke} goes no further`);
    }
    assert.deepEqual(seen.down, seen.action, k.keystroke);
    // (Nothing ran: no mode asked, no earlier prompts, nothing to the background; the
    // keyboard is in the form, in the field before for Shift+Tab.)
    assert.deepEqual(seen.down.asked, [], k.keystroke);
    assert.equal(seen.down.search, false, k.keystroke);
    assert.equal(
      seen.down.at,
      k.keystroke === 'shift-tab' ? 0 : 1,
      k.keystroke
    );
  }
});

test("15C3: a Linux Ctrl+V going down in a field of a form is that field's own: the pane does not stop it, puts nothing in the box and takes the keyboard nowhere", async () => {
  const { v, cx, side, fields } = await inForm();
  cx.read_from_clipboard = () => 'from the clipboard';
  const before = left(v, side);
  const { kcx, stopped } = counting(cx);
  cardDown(v, kcx, 'ctrl-v');
  await cx.settle();
  assert.equal(
    stopped(),
    0,
    'the key goes on to the field, which pastes by itself'
  );
  assert.deepEqual(left(v, side), before);
  assert.equal(keyboardAt(), fields[0]);
  assert.equal(
    fields[0].value(),
    '',
    'and the pane pastes nothing there beside it'
  );
  // The same at the pane's own door.
  rootDown(v, kcx, 'ctrl-v');
  await cx.settle();
  assert.equal(stopped(), 0);
  assert.deepEqual(left(v, side), before);
});

test('15C3: on the card itself, and on the pane, a Linux Ctrl+V going down is still the paste into the box', async () => {
  for (const door of [cardDown, rootDown]) {
    const pane = await askingPane();
    const { v, cx } = pane;
    pane.draw();
    cx.elapse(3000);
    if (door === rootDown)
      given(pane.draw(), `${v.key}-root`, 'track_focus')[0].focus();
    else v.keyboard.card.focus();
    assert.equal(v.keyboard.where(), door === rootDown ? 'pane' : 'card');
    cx.read_from_clipboard = () => 'from the clipboard';
    const { kcx, stopped } = counting(cx);
    door(v, kcx, 'ctrl-v');
    await cx.settle();
    assert.equal(v.composer.text(), 'from the clipboard');
    assert.equal(keyboardAt(), v.composer.input);
    assert.equal(stopped(), 1);
  }
});

test("15C3: a Mac's paste going down on a card with the keyboard in a field of its form goes into that field, once, as by its action", async t => {
  onMac(t);
  const { v, cx, side, fields } = await inForm();
  cx.read_from_clipboard = () => 'pasted';
  const before = left(v, side);
  cardDown(v, cx, 'cmd-v');
  await cx.settle();
  assert.equal(fields[0].value(), 'pasted');
  assert.deepEqual(left(v, side), before);
  assert.equal(keyboardAt(), fields[0]);
});

// -- 15C3: the pane's second door ---------------------------------------------------------------------

test("15C3: the pane's named keys going down beside /rename's field are what their actions are there: nothing behind the sheet, and each ends there", async t => {
  const { far, v, cx } = await plain(t, 'rename');
  assert.equal(v.keyboard.where(), 'field');
  const field = keyboardAt();
  const before = left(v, far);
  const named = keysOn('pane', 'linux').filter(k => k.action);
  for (const k of named) {
    const { kcx, stopped } = counting(cx);
    rootDown(v, kcx, k.keystroke);
    await cx.settle();
    assert.equal(stopped(), 1, k.keystroke);
    assert.deepEqual(left(v, far), before, k.keystroke);
    assert.equal(keyboardAt(), field, k.keystroke);
  }
});

test('15C3: Ctrl+O going down on "Background work" is what its action is there: it unfolds', async t => {
  const { v, cx } = await plain(t, 'tasks');
  assert.equal(v.sheet?.what, 'tasks');
  rootDown(v, cx, 'ctrl-o');
  assert.equal(v.allOpen, true);
  paneKeys(v, cx).get('my_claude_details')({}, cx);
  assert.equal(v.allOpen, false);
  // Under a sheet that does not unfold by it: nothing, by either door.
  SCRIPTED.sheet(v, 'help', cx);
  await cx.settle();
  rootDown(v, cx, 'ctrl-o');
  paneKeys(v, cx).get('my_claude_details')({}, cx);
  assert.equal(v.allOpen, false);
});

test("15C3: the keys with no name keep their own door: Esc on the pane closes a sheet and is left for the app to hear; Home beside a field is the field's, on the pane the conversation's top", async t => {
  const { v, cx } = await plain(t, 'help');
  given(v.render(cx), `${v.key}-root`, 'track_focus')[0].focus();
  assert.equal(v.keyboard.where(), 'pane');
  let { kcx, stopped } = counting(cx);
  rootDown(v, kcx, 'escape');
  assert.equal(v.sheet, null);
  assert.equal(stopped(), 0);
  const moved = [];
  v.scrollKey = what => moved.push(what);
  // Beside /rename's field.
  SCRIPTED.sheet(v, 'rename', cx);
  await cx.settle();
  v.render(cx);
  cx.elapse(1000);
  assert.equal(v.keyboard.where(), 'field');
  ({ kcx, stopped } = counting(cx));
  rootDown(v, kcx, 'home');
  assert.deepEqual([moved, stopped()], [[], 0]);
  rootDown(v, kcx, 'escape');
  assert.equal(v.sheet, null, "Esc beside a field in use is the pane's");
  // On the pane itself.
  given(v.render(cx), `${v.key}-root`, 'track_focus')[0].focus();
  ({ kcx, stopped } = counting(cx));
  rootDown(v, kcx, 'home');
  assert.deepEqual([moved, stopped()], [['top'], 1]);
});

// 15T10: the test under this one reads the source for `key.run` and `key.instead`, and
// another spelling of the same (`k.run`, `const { run } = key`, a key looked up under
// another name) is not seen by it. This one holds what that reading is for, by what
// runs: through every door, whatever the table says a key does (`run`, `instead`) is
// called by the keyboard's one decision (keyboard.js `act`, `down`) and by nobody else.
// (What a key would do is not the question here: each stands in as a note of who called.)
test("15C3, by what runs: through every door of the pane, of a card and of a sheet, a key of the table is run by the keyboard's one decision alone", async t => {
  let within = 0;
  let decided = 0;
  let sheets = 0;
  const outside = [];
  const table = [...keysOn('pane', 'linux'), ...keysOn('card', 'linux')];
  const real = table.map(k => [k, k.run, k.instead]);
  t.after(() => {
    for (const [k, run, instead] of real) Object.assign(k, { run, instead });
  });
  for (const [k, run, instead] of real) {
    const noted = what => () => {
      if (within) decided += 1;
      else outside.push(`${k.keystroke} ${what}`);
    };
    k.run = run && noted('run');
    k.instead = instead && noted('instead');
  }
  const watched = v => {
    for (const name of ['act', 'down']) {
      const decide = v.keyboard[name].bind(v.keyboard);
      v.keyboard[name] = (...args) => {
        within += 1;
        try {
          return decide(...args);
        } finally {
          within -= 1;
        }
      };
    }
    return v;
  };
  const strokes = place => keysOn(place, 'linux').map(k => k.keystroke);
  const all = (v, cx, { card = false, sheet = false } = {}) => {
    for (const handler of paneKeys(v, cx).values()) handler({}, cx);
    for (const stroke of strokes('pane')) rootDown(v, cx, stroke);
    if (card) {
      for (const handler of cardKeys(v, cx).values()) handler({}, cx);
      for (const stroke of strokes('card')) cardDown(v, cx, stroke);
    }
    // (A sheet's own door, where the sheet has one.)
    if (sheet)
      for (const stroke of [...strokes('pane'), ...strokes('card')]) {
        const heard = given(v.render(cx), `${v.key}-sheet`, 'on_key_down');
        if (heard) sheets += 1;
        heard?.[0](chord(stroke), cx);
      }
  };
  // The pane alone; under a sheet with no field; beside /rename's field.
  for (const sheet of [null, 'help', 'rename']) {
    const { v, cx } = await plain(t, sheet);
    watched(v);
    all(v, cx, { sheet: Boolean(sheet) });
    await cx.settle();
  }
  // A card with the keyboard on it; a form of a server with the keyboard in a field.
  const asking = await askingPane();
  watched(asking.v);
  asking.v.changed(asking.cx);
  asking.draw();
  asking.cx.elapse(3000);
  all(asking.v, asking.cx, { card: true });
  await asking.cx.settle();
  const form = await inForm();
  watched(form.v);
  all(form.v, form.cx, { card: true });
  await form.cx.settle();
  assert.deepEqual(outside, []);
  assert.ok(decided > 20, `the doors were gone through: ${decided}`);
  assert.ok(sheets > 0, "a sheet's door among them");
});

test('15C3: no door runs a key of the table by itself: the pane, a card and a sheet ask the keyboard', () => {
  const read = name =>
    fs
      .readFileSync(new URL(`../mod/${name}`, import.meta.url), 'utf8')
      .replace(/\/\/[^\n]*/g, '');
  for (const name of ['main.js', 'sheets.js', 'sheet.js', 'asks.js'])
    assert.equal(/\bkey\.(run|instead)\b/.test(read(name)), false, name);
  assert.equal(
    /keyAt\(/.test(read('sheets.js')),
    false,
    'a sheet looks no key up in the table'
  );
  // (The one decision, and the places that always take their keys: the box, the find bar.)
  assert.equal(read('keyboard.js').match(/key\.run\b/g).length, 1);
  assert.equal(read('commands.js').match(/key\.run\(/g).length, 1);
});

// -- 15C4 ---------------------------------------------------------------------------------------------

test('15C4: Ctrl+O pressed in the box unfolds the conversation, and "Background work" over it; under any other sheet nothing', async t => {
  const { v, cx } = await plain(t);
  const press = () => boxKeys(v, cx).get('my_claude_details')({}, cx);
  press();
  assert.equal(v.allOpen, true);
  press();
  assert.equal(v.allOpen, false);
  for (const sheet of ['help', 'btw']) {
    if (sheet === 'btw') v.sheet = { what: 'btw' };
    else {
      SCRIPTED.sheet(v, sheet, cx);
      await cx.settle();
    }
    v.composer.input.focus();
    assert.equal(v.sheet?.what, sheet);
    press();
    assert.equal(v.allOpen, false, `under ${sheet}`);
  }
  SCRIPTED.sheet(v, 'tasks', cx);
  await cx.settle();
  v.composer.input.focus();
  press();
  assert.equal(v.allOpen, true, 'the sheet that unfolds by it');
});

// -- 15H5 ---------------------------------------------------------------------------------------------

test("15H5: a Mac's paste into the find bar's field is looked for at once, and the field's own word of the change after it looks no second time", async t => {
  onMac(t);
  const { v, cx } = await plain(t);
  openFind(v, cx);
  v.render(cx);
  cx.elapse(100);
  const field = v.find.input;
  assert.equal(keyboardAt(), field);
  assert.equal(v.keyboard.where(), 'field');
  cx.read_from_clipboard = () => 'needle';
  paneKeys(v, cx).get('my_claude_paste')({}, cx);
  await cx.settle();
  assert.equal(field.value(), 'needle');
  assert.equal(
    v.find.query,
    'needle',
    'looked for without a word from the kit'
  );
  const scan = v.find.scan;
  field.say('change', {});
  assert.equal(v.find.scan, scan, 'the same search');
  assert.equal(v.composer.text(), '');
});

// -- 15T: held until now by older files alone (j01, j02, j05, k13) ------------------------------

const typedOnRoot = (v, cx, ch) =>
  given(v.render(cx), `${v.key}-root`, 'on_key_down')[0](
    { key: ch, key_char: ch, modifiers: {} },
    cx
  );

test("15T: a letter going down on the pane's root is typed into the box only with no sheet open and no field in use", async t => {
  // (j01: beside /rename's field. j02: under a sheet with no field.)
  for (const sheet of ['rename', 'help']) {
    const { v, cx } = await plain(t, sheet);
    if (sheet === 'help') given(v.render(cx), `${v.key}-root`, 'track_focus')[0].focus();
    assert.equal(v.keyboard.where(), sheet === 'rename' ? 'field' : 'pane');
    typedOnRoot(v, cx, 'x');
    assert.equal(v.composer.text(), '', sheet);
  }
  // A field in use with no sheet over the pane: a form of a server.
  const form = await inForm();
  typedOnRoot(form.v, form.cx, 'x');
  assert.equal(form.v.composer.text(), '');
  // With neither, on the pane itself: into the box.
  const { v, cx } = await plain(t);
  given(v.render(cx), `${v.key}-root`, 'track_focus')[0].focus();
  typedOnRoot(v, cx, 'x');
  assert.equal(v.composer.text(), 'x');
});

test("15T: a key of the table going down on a card is the table's alone: the card's own reading of keys does not get it too", async () => {
  // (j05)
  const pane = await askingPane();
  const { v, cx } = pane;
  v.changed(cx);
  pane.draw();
  cx.elapse(3000);
  const heard = [];
  const own = v.asks.key.bind(v.asks);
  v.asks.key = (e, kcx) => (heard.push(e.key), own(e, kcx));
  const named = keysOn('card', 'linux').filter(k => k.action);
  assert.ok(named.length > 3);
  for (const k of named) cardDown(v, cx, k.keystroke);
  assert.deepEqual(heard, []);
  // Any other key is the card's to read.
  cardDown(v, cx, 'f9');
  assert.deepEqual(heard, ['f9']);
});

test('15T: before the pane is ready no place takes its keys: a key of the table is what it is instead, or nothing', async t => {
  // (k13)
  const { v } = await plain(t);
  const details = keysOn('pane', 'linux').find(k => k.action === 'my_claude_details');
  assert.deepEqual([v.keyboard.takes('pane'), v.keyboard.does('pane', details)], [true, details.run]);
  v.ready = false;
  assert.deepEqual([v.keyboard.takes('pane'), v.keyboard.does('pane', details)], [false, details.instead]);
  const find = keysOn('pane', 'linux').find(k => !k.instead);
  assert.equal(v.keyboard.does('pane', find), null);
});
