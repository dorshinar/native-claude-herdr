// tools/test.sh node test/tests4-keyboard.test.mjs
// mod/keyboard.js: lines that could be broken with every other test still green (the
// tests4 table, rows B..). A pane's Keyboard alone, as test/tidy4-where.test.mjs makes
// one. Each test was seen to fail with its line broken.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { context, elsewhere, field, holdClock } from './stubs/pane.mjs';

const { Keyboard, openPanes } = await import('../mod/keyboard.js');

holdClock();

// How often the app's keymap was bound to, by any pane of this file.
let bound = 0;
function alone(view = { p: {} }) {
  const cx = context();
  cx.bind_keys = () => {
    bound += 1;
  };
  const k = new Keyboard(view, cx);
  const box = k.field(field(), { place: 'box' });
  elsewhere();
  return { k, cx, box };
}

// (First in the file: the keymap is the app's, one for every pane of a run.)
test('the keys of the pane and of a card are bound once in a run of the app, not by every pane', () => {
  const a = alone();
  const b = alone();
  assert.equal(bound, 1);
  a.k.close();
  b.k.close();
});

test("a bound key of the pane is not the pane's before the pane has started", () => {
  // (A pane opened without props waits for its first frame: no session, no box yet.)
  const view = { p: {}, ready: false, sheet: null };
  const { k } = alone(view);
  k.pane.focus();
  assert.equal(k.where(), 'pane');
  assert.equal(k.takes('pane'), false);
  view.ready = true;
  assert.equal(k.takes('pane'), true);
  k.close();
});

test('a pane whose handles are gone is asked once more and then counted no more', () => {
  const before = openPanes();
  const gone = alone({ p: { tab: 'T' } });
  const here = alone({ p: { tab: 'T' } });
  try {
    globalThis.__panes = [
      { pane: 'p1', mod: 'my-claude', tab: 'T' },
      { pane: 'p2', mod: 'my-claude', tab: 'T' },
    ];
    globalThis.__focused = { pane: 'p2', tab: 'T' };
    here.k.pressed(here.cx);
    here.cx.elapse(120);
    assert.equal(here.k.paneId, 'p2');
    assert.equal(openPanes(), before + 2);
    // The other pane went without a word (its view was dropped): its handles answer no more.
    gone.k.card.is_focused = () => {
      throw new Error('the handle was released');
    };
    assert.equal(here.k.where(), 'pane', 'it holds nothing back');
    assert.equal(openPanes(), before + 1);
  } finally {
    delete globalThis.__panes;
    delete globalThis.__focused;
    gone.k.close();
    here.k.close();
  }
});

test("a pane learns its name from the app's word a moment after the press, not at the press: the app still names the pane before", () => {
  const a = alone({ p: { tab: 'T' } });
  try {
    globalThis.__panes = [
      { pane: 'p1', mod: 'my-claude', tab: 'T' },
      { pane: 'p2', mod: 'my-claude', tab: 'T' },
    ];
    // The keyboard was in the other native pane of the tab.
    globalThis.__focused = { pane: 'p2', tab: 'T' };
    a.k.pressed(a.cx);
    a.cx.elapse(100);
    assert.equal(a.k.paneId, null, 'not yet');
    globalThis.__focused = { pane: 'p1', tab: 'T' };
    a.cx.elapse(20);
    assert.equal(a.k.paneId, 'p1');
  } finally {
    delete globalThis.__panes;
    delete globalThis.__focused;
    a.k.close();
  }
});
