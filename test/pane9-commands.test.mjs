// tools/test.sh node test/pane9-commands.test.mjs
// A scripted command that changes or sends something is one pane's to carry out: the one
// alone in its tab, or the one with the keyboard (main.js `aloneOrFocused`). A pane that
// does not know its tab (a recorded conversation never learns it; a pane with a slot of
// its own only after a moment on screen) counted every pane of the mod in the app: with
// two of them open in any tabs, `my-claude.fill:…` was ignored. A command reaches the
// panes of the tab being shown: such a pane counts the panes of that one.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, realPane } from './stubs/pane.mjs';

const { runScripted } = await import('../mod/commands.js');

const show = tab => {
  globalThis.__spaces = [
    { id: 'sp', active: true, folder: '/w', tabs: ['A', 'B'].map(id => ({ id, active: id === tab })) },
  ];
};
async function pane(panes) {
  farSide();
  const { v, cx } = await realPane();
  globalThis.__panes = panes;
  elsewhere(); // (the keyboard is in none of the pane's places)
  return {
    v,
    cx,
    fills: async text => {
      await runScripted(v, `fill:${text}`, cx);
      return v.composer.text();
    },
    end() {
      globalThis.__panes = undefined;
      globalThis.__spaces = undefined;
      v.session.close();
    },
  };
}
const ONE_EACH = [
  { pane: 'pa', mod: 'my-claude', tab: 'A' },
  { pane: 'pb', mod: 'my-claude', tab: 'B' },
];

test('a pane that does not know its tab, alone in the tab being shown, carries out a command though another tab has a pane of the mod', async () => {
  const p = await pane(ONE_EACH);
  try {
    show('A');
    assert.equal(p.v.p.tab ?? null, null);
    assert.equal(p.v.aloneOrFocused(), true);
    assert.equal(await p.fills('hello'), 'hello');
  } finally {
    p.end();
  }
});

test('…with a second pane of the mod in the tab being shown it does not, without the keyboard', async () => {
  const p = await pane([...ONE_EACH, { pane: 'pa2', mod: 'my-claude', tab: 'A' }]);
  try {
    show('A');
    assert.equal(p.v.aloneOrFocused(), false);
    assert.equal(await p.fills('hello'), '');
    // With the keyboard in it, it does.
    p.v.composer.input.focus();
    assert.equal(await p.fills('hello'), 'hello');
  } finally {
    p.end();
  }
});

test('a pane that knows its tab counts the panes of that one, whichever tab is shown', async () => {
  const p = await pane([...ONE_EACH, { pane: 'pb2', mod: 'my-claude', tab: 'B' }]);
  try {
    show('B');
    p.v.p.tab = 'A';
    assert.equal(p.v.aloneOrFocused(), true, 'alone in its own tab');
    p.v.p.tab = 'B';
    assert.equal(p.v.aloneOrFocused(), false);
  } finally {
    p.end();
  }
});

test('where the app names no tab at all, every pane of the mod counts, as before', async () => {
  const p = await pane(ONE_EACH);
  try {
    globalThis.__spaces = [];
    assert.equal(p.v.aloneOrFocused(), false);
    globalThis.__panes = [ONE_EACH[0]];
    assert.equal(p.v.aloneOrFocused(), true);
  } finally {
    p.end();
  }
});
