// The pane's own lines for its place among Herdr's agents (mod/main.js), on a real pane
// over a scripted far side: which tab a pane with a slot of its own takes for its own
// (4A7), and the keyboard handed on by the pane's clock where no frame does it (4A3).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

holdClock();

const show = tab => {
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/w',
      tabs: ['A', 'B'].map(id => ({ id, active: id === tab })),
    },
  ];
};
const scene = () => {
  globalThis.__panes = [
    { pane: 'pa', mod: 'my-claude', tab: 'A' },
    { pane: 'pb', mod: 'my-claude', tab: 'B' },
  ];
  return () => {
    globalThis.__panes = undefined;
    globalThis.__spaces = undefined;
    globalThis.__focused = undefined;
    globalThis.__terminals = undefined;
    globalThis.__ran = undefined;
  };
};

// 4A7
test('a pane with a slot of its own takes the tab being shown for its own only once it was drawn there again', async () => {
  farSide();
  const { v, cx } = await realPane();
  const end = scene();
  try {
    assert.equal(v.p.tab ?? null, null);
    // Drawn in tab A; then a quick change of tabs: B, with another native pane, is the
    // tab being shown when the pane's clock next looks.
    show('A');
    v.render(cx);
    show('B');
    cx.elapse(1000);
    assert.equal(v.p.tab ?? null, null, "another pane's tab");
    cx.elapse(3000);
    assert.equal(v.p.tab ?? null, null);
    // Back in its own tab: it asks to be drawn, is, and the tab is still the one shown.
    show('A');
    v.render(cx);
    const asked = cx.notified;
    cx.elapse(1000);
    assert.equal(v.p.tab ?? null, null, 'not at the first look');
    assert.ok(cx.notified > asked, 'it asks for a frame');
    v.render(cx);
    cx.elapse(1000);
    assert.equal(v.p.tab, 'A');
  } finally {
    end();
    v.session.close();
  }
});

// 4A7
test('drawn again in its own tab, and another tab is shown by the next look: not taken either', async () => {
  farSide();
  const { v, cx } = await realPane();
  const end = scene();
  try {
    show('B');
    v.render(cx);
    // The clock looks while B is shown (the pane was drawn a moment ago, in A or B: it
    // cannot tell), and asks for a frame; none comes: the pane is not in B.
    cx.elapse(1000);
    show('A');
    cx.elapse(1000);
    assert.equal(v.p.tab ?? null, null);
    // A frame in A, a look, a frame, a look: A it is.
    v.render(cx);
    cx.elapse(1000);
    v.render(cx);
    cx.elapse(1000);
    assert.equal(v.p.tab, 'A');
  } finally {
    end();
    v.session.close();
  }
});
