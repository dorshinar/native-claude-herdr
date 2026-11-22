// tools/test.sh node test/agents24-names.test.mjs
// 13A1, the naming: a pane learns its own name from the app's word a moment after a
// press in it (keyboard.js `pressed`). Where the focus moved within that moment the
// name is another pane's; and where that is another pane of the same conversation,
// nothing else tells the two apart: both copies went by one pane (they shared its
// stand-in, or took each other's), for as long as nobody pressed the misnamed pane
// again. A name that another open pane of the conversation knows itself by is kept by
// neither. A pane's Keyboard alone, as test/tests4-keyboard.test.mjs makes one.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { context, elsewhere, field, holdClock } from './stubs/pane.mjs';

const { Keyboard } = await import('../mod/keyboard.js');

holdClock();

const open = [];
function paneOf(slot, tab = 'T') {
  const cx = context();
  cx.bind_keys = () => {};
  const k = new Keyboard({ p: { tab }, slot }, cx);
  k.field(field(), { place: 'box' });
  elsewhere();
  open.push(k);
  return { k, cx };
}
// The mouse goes down in a pane, and the app names `focused` a moment later.
function press(pane, focused) {
  pane.k.pressed(pane.cx);
  globalThis.__focused = { pane: focused, tab: 'T' };
  pane.cx.elapse(120);
}

beforeEach(() => {
  globalThis.__panes = ['p1', 'p2', 'p3'].map(pane => ({
    pane,
    mod: 'my-claude',
    tab: 'T',
  }));
});
afterEach(() => {
  for (const k of open.splice(0)) k.close();
  delete globalThis.__panes;
  delete globalThis.__focused;
});

test('13A1: a press that names this pane what another open pane of its conversation knows itself by names neither: this one stays as it was, the other forgets', () => {
  const a = paneOf('one');
  const b = paneOf('one');
  press(b, 'p2');
  assert.equal(b.k.paneId, 'p2');
  // A press in the first pane, and the focus moves to the second within the moment.
  press(a, 'p2');
  assert.equal(a.k.paneId, null, 'not the other pane’s name');
  assert.equal(b.k.paneId, null, 'which of the two is wrong, nothing says');
  // The next press in either names it.
  press(b, 'p2');
  assert.equal(b.k.paneId, 'p2');
  press(a, 'p1');
  assert.deepEqual([a.k.paneId, b.k.paneId], ['p1', 'p2']);
});

test('13A1: the name a pane had before such a press stays', () => {
  const a = paneOf('one');
  const b = paneOf('one');
  press(a, 'p1');
  press(b, 'p2');
  press(a, 'p2');
  assert.deepEqual([a.k.paneId, b.k.paneId], ['p1', null]);
});

test('13A1: the wrong name came first, the other pane knew none: a press in that one takes the wrong name away, and its next press names it', () => {
  const a = paneOf('one');
  const b = paneOf('one');
  press(a, 'p2'); // (nothing speaks against it yet)
  assert.equal(a.k.paneId, 'p2');
  press(b, 'p2');
  assert.deepEqual([a.k.paneId, b.k.paneId], [null, null]);
  press(b, 'p2');
  assert.deepEqual([a.k.paneId, b.k.paneId], [null, 'p2']);
});

test('13A1: a pane that is named again what it is stays so, whatever the others of its conversation are named', () => {
  const a = paneOf('one');
  const b = paneOf('one');
  press(a, 'p1');
  press(b, 'p2');
  press(a, 'p1');
  press(b, 'p2');
  assert.deepEqual([a.k.paneId, b.k.paneId], ['p1', 'p2']);
});

test('13A1: the name of another conversation’s pane is taken as before, and that pane keeps its own (the layout tells those two apart: agent.js `disowns`)', () => {
  const a = paneOf('one');
  const other = paneOf('two');
  press(other, 'p3');
  press(a, 'p3');
  assert.deepEqual([a.k.paneId, other.k.paneId], ['p3', 'p3']);
});

test('13A1: a pane that closed knows no name any more: the pane that has it now is named by its press', () => {
  const a = paneOf('one');
  const b = paneOf('one');
  press(b, 'p2');
  b.k.close();
  press(a, 'p2');
  assert.equal(a.k.paneId, 'p2');
  assert.equal(b.k.paneId, 'p2', 'the closed one is asked nothing');
});
