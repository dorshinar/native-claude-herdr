// The pane's own lines for its place among Herdr's agents (mod/main.js), on a real pane
// over a scripted far side: which tab a pane with a slot of its own takes for its own
// (4A7), and the keyboard handed on by the pane's clock where no frame does it (4A3).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, holdClock, realPane } from './stubs/pane.mjs';

holdClock();
const { default: MyClaude } = await import('../mod/main.js');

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

// 4A3: with a pane zoomed, a jump to the agent zooms the stand-in in the pane's place
// (seen in a sandbox, 0.1.16): the pane is not drawn, so no frame of it hands the
// keyboard on, and what is typed goes to the stand-in's terminal.
test("the keyboard is in the stand-in's terminal and the pane is not drawn: the pane's clock hands it on", async () => {
  farSide();
  const { v, cx } = await realPane();
  const end = scene();
  const PANE = `p${'ab'.repeat(16)}`;
  try {
    // The pane's stand-in, as the app lists it: known by the labels on it.
    globalThis.__terminals = [
      {
        address: 't9',
        state: 'live',
        labels: { 'my-claude.agent': PANE, 'my-claude.slot': v.slot },
      },
    ];
    globalThis.__ran = [];
    // The keyboard is somewhere else: nothing is taken.
    globalThis.__focused = { pane: 'px', terminal: 't3' };
    cx.elapse(3000);
    assert.deepEqual(globalThis.__ran, []);
    // On the stand-in, and no frame of the pane comes.
    globalThis.__focused = { pane: 'ps', terminal: 't9' };
    v.composer.input.focused = false;
    cx.elapse(1000);
    assert.deepEqual(globalThis.__ran, [['pane.focus', { pane: PANE }]]);
    // The app focuses the pane; the keyboard goes to the box a moment later.
    globalThis.__focused = { pane: PANE, terminal: null };
    cx.elapse(200);
    assert.equal(v.composer.input.focused, true);
    // And that was all: the stand-in no longer has the keyboard.
    cx.elapse(5000);
    assert.equal(globalThis.__ran.length, 1);
  } finally {
    end();
    v.session.close();
  }
});

// Found with 4A9. The app gives each copy of a mod its own view of the mod's storage, as
// the storage was when the copy was made, and writes the whole of that view at each
// write (seen with a probe mod, 0.1.16: a key a newer copy wrote was gone from the file
// after an older copy's next write). So the record of a tab opened later was lost from
// the file as soon as an older pane saved its draft, and after the app's next start
// that tab's pane made up a new conversation. What a tab's pane goes by is kept where
// every copy reads it as it stands now (mod/kept.js), and the storage is written no more
// (4A10; test/store5-kept.test.mjs has the app's storage as it is).
test("a pane without props takes what its tab's pane told every copy: the same conversation, none made up; a tab nobody told of is looked up in the storage of before", () => {
  farSide();
  const end = scene();
  const kept = new Map();
  const storage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: key => void kept.delete(key),
  };
  globalThis.__shared = {
    'my-claude.tabs': {
      A: { slot: 'slot-of-a', cwd: '/a', machine: 'far', at: 1 },
    },
  };
  try {
    // What every copy reads comes first: the storage of before may hold anything.
    kept.set('tab:A', JSON.stringify({ slot: 'other', cwd: '/x', machine: null }));
    show('A');
    const cx = context();
    const v = new MyClaude();
    v.init({}, cx);
    v.render(cx);
    cx.elapse(120);
    assert.equal(v.ready, true);
    assert.equal(v.slot, 'slot-of-a');
    assert.deepEqual([v.p.cwd, v.p.machine, v.p.tab], ['/a', 'far', 'A']);
    v.session.close();
    // A tab nobody has told of: what the storage of before has is its conversation, and
    // is told from then on. The storage itself is written no more.
    kept.set('tab:B', JSON.stringify({ slot: 'slot-of-b', cwd: '/b', machine: null }));
    const before = JSON.stringify([...kept]);
    show('B');
    const cx2 = context();
    const w = new MyClaude();
    w.init({}, cx2);
    w.render(cx2);
    cx2.elapse(120);
    assert.equal(w.slot, 'slot-of-b');
    const { at, ...told } = globalThis.__shared['my-claude.tabs'].B;
    assert.deepEqual(told, { slot: 'slot-of-b', cwd: '/b', machine: null });
    assert.equal(typeof at, 'number');
    assert.equal(JSON.stringify([...kept]), before);
    w.session.close();
  } finally {
    end();
    globalThis.__shared = undefined;
    globalThis.localStorage = storage;
  }
});
