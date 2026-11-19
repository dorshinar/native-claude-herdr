// tools/test.sh node
// "The keyboard to this field now, and again in 40 ms" was written out at seven places:
// what ends or is drawn right after a click takes the keyboard from the field that was
// clicked. One helper now (mod/ui.js `focusSoon`), and what each place needs of it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, elsewhere, holdClock, keyboardAt, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

const { closeFind } = await import('../mod/findbar.js');
const { openRename } = await import('../mod/screens.js');
const { sheetView } = await import('../mod/sheet.js');
const { focusSoon } = await import('../mod/ui.js');

holdClock();

test('focusSoon: the field has the keyboard now, and again 40 ms later, unless it is wanted no more by then', () => {
  const timers = [];
  const cx = { timer: { after: (ms, f) => timers.push([ms, f]) } };
  let taken = 0;
  const field = { focus: () => (taken += 1) };
  focusSoon(cx, field);
  assert.equal(taken, 1, 'now');
  assert.deepEqual(
    timers.map(([ms]) => ms),
    [40]
  );
  timers.shift()[1]();
  assert.equal(taken, 2, 'and again');
  let wanted = true;
  focusSoon(cx, field, () => wanted);
  timers.shift()[1]();
  assert.equal(taken, 4, 'while it is wanted');
  focusSoon(cx, field, () => wanted);
  wanted = false;
  timers.shift()[1]();
  assert.equal(taken, 5, 'not when it is wanted no more');
});

// A press of the mouse on the element `id` of a drawing.
const pressOn = (drawing, id, cx) => given(drawing, id, 'on_mouse_down').at(-1)({}, cx);

test('a click on the find field gives it the keyboard, and gives it back when the click took it away; not to a bar that closed', async () => {
  farSide();
  const { v, cx } = await realPane();
  await v.command('find', cx);
  const field = v.find.input;
  elsewhere();
  pressOn(v.render(cx), `${v.key}-find-field`, cx);
  assert.equal(keyboardAt(), field, 'at once');
  // (The pane around the field takes the keyboard when the click ends.)
  elsewhere();
  cx.elapse(50);
  assert.equal(keyboardAt(), field, 'and again a moment later');
  // The bar closes right after a click on its field: the field takes nothing any more.
  pressOn(v.render(cx), `${v.key}-find-field`, cx);
  closeFind(v, cx);
  elsewhere();
  cx.elapse(50);
  assert.notEqual(keyboardAt(), field);
  v.session.close();
});

test('the find bar opened and closed again within a moment leaves the keyboard where closing put it', async () => {
  farSide();
  const { v, cx } = await realPane();
  await v.command('find', cx);
  const field = v.find.input;
  assert.equal(keyboardAt(), field, 'opening it gives its field the keyboard');
  closeFind(v, cx);
  const after = keyboardAt();
  cx.elapse(50);
  assert.equal(keyboardAt(), after);
  assert.notEqual(keyboardAt(), field);
  v.session.close();
});

test("a click on a form's field gives it the keyboard, and gives it back when the card took it", async () => {
  const { v, cx, ask } = await askingPane({ fixture: 'elicitation.jsonl', until: Infinity });
  const fields = ask.request.requested_schema?.properties ?? {};
  // The first field of the form that is typed into. (Its fields are made when the card
  // arrives.)
  v.asks.prepareForms();
  const drawing = v.render(cx);
  const key = Object.keys(fields).find(name =>
    given(drawing, `${v.key}-el-${ask.id}-${name}-box`, 'on_mouse_down')
  );
  assert.ok(key, 'the form has a field to type in');
  elsewhere();
  pressOn(drawing, `${v.key}-el-${ask.id}-${key}-box`, cx);
  const field = keyboardAt();
  assert.ok(field, 'at once');
  elsewhere();
  cx.elapse(50);
  assert.equal(keyboardAt(), field, 'and again a moment later');
  v.session.close();
});

test('a click on the field of "Rename" gives it the keyboard, and gives it back when the sheet took it', async () => {
  farSide();
  const { v, cx } = await realPane();
  openRename(v, cx);
  cx.elapse(50);
  const field = v.sheet.kept.input;
  assert.equal(keyboardAt(), field, 'opened, its field has the keyboard');
  elsewhere();
  pressOn(sheetView(v, v.t), `${v.key}-scr-name-box`, cx);
  assert.equal(keyboardAt(), field, 'at once');
  elsewhere();
  cx.elapse(50);
  assert.equal(keyboardAt(), field, 'and again a moment later');
  v.session.close();
});
