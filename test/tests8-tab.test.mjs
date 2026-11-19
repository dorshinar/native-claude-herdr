// tools/test.sh node test/tests8-tab.test.mjs
// Which tab a pane with a slot of its own takes for its own (mod/main.js `learnTab`): the
// second look. A tab is guessed at one look of the pane's clock and taken at the next,
// when a frame came after the guess and the guess is not old. test/agents5-pane.test.mjs
// draws only at the tick, where the rule that the pane was drawn in the last second and
// a half hides both halves of that (5M2); each has its own moment here. And the two
// rules around them: a pane that was not drawn guesses nothing, and a tab with none of
// the mod's panes is no guess.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

holdClock();

// Tab A has this pane, B another of the mod's panes, T a terminal only.
const show = tab => {
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/w',
      tabs: ['A', 'B', 'T'].map(id => ({ id, active: id === tab })),
    },
  ];
};
async function pane() {
  farSide();
  const { v, cx } = await realPane();
  globalThis.__panes = [
    { pane: 'pa', mod: 'my-claude', tab: 'A' },
    { pane: 'pb', mod: 'my-claude', tab: 'B' },
    { pane: 'pt', mod: 'terminal', tab: 'T' },
  ];
  return {
    v,
    cx,
    tab: () => v.p.tab ?? null,
    // The app draws the pane: only ever while its own tab, A, is the one shown.
    drawnInA(then) {
      show('A');
      v.render(cx);
      show(then);
    },
    end() {
      globalThis.__panes = undefined;
      globalThis.__spaces = undefined;
      v.session.close();
    },
  };
}
// The pane's own tab is still learned afterwards: a look, a frame, a look.
function learnsA(p) {
  p.drawnInA('A');
  p.cx.elapse(1000);
  assert.equal(p.tab(), null, 'not at the first look');
  p.v.render(p.cx);
  p.cx.elapse(1000);
  assert.equal(p.tab(), 'A');
}

test("drawn in its own tab under half a second before the clock looked, another pane's tab shown at that look and the next: the frame was before the guess, and the tab is not taken", async () => {
  const p = await pane();
  try {
    p.cx.elapse(600);
    p.drawnInA('B');
    p.cx.elapse(400); // the look: B is the guess, a frame is asked for, and none comes
    assert.equal(p.tab(), null);
    p.cx.elapse(1000); // the next look: 1.4 s after the frame, 1 s after the guess
    assert.equal(p.tab(), null, "another pane's tab");
    p.cx.elapse(5000);
    assert.equal(p.tab(), null);
    learnsA(p);
  } finally {
    p.end();
  }
});

test("a guess a minute old does not count: drawn in its own tab again, the other pane's tab shown at the look, and the tab is not taken", async () => {
  const p = await pane();
  try {
    p.drawnInA('B');
    p.cx.elapse(1000); // the look: B is the guess
    p.cx.elapse(60_000); // a minute in B: the pane is not drawn
    assert.equal(p.tab(), null);
    p.drawnInA('B'); // a frame after the guess, and B is shown at the next look
    p.cx.elapse(1000);
    assert.equal(p.tab(), null, 'the guess was a minute old');
    // (That look guessed B anew; no frame comes in B.)
    p.cx.elapse(5000);
    assert.equal(p.tab(), null);
    learnsA(p);
  } finally {
    p.end();
  }
});

test('a pane that was not drawn in the last second and a half guesses no tab and asks for no frame', async () => {
  const p = await pane();
  try {
    show('B');
    p.cx.elapse(2000); // (never drawn so far)
    const asked = p.cx.notified;
    p.cx.elapse(5000);
    assert.equal(p.v.tabGuess, null);
    assert.equal(p.cx.notified, asked, 'frames asked for in five seconds');
    // Drawn, then left alone for longer than that: the same.
    p.drawnInA('T');
    p.cx.elapse(2000);
    const later = p.cx.notified;
    p.cx.elapse(5000);
    assert.equal(p.v.tabGuess, null);
    assert.equal(p.cx.notified, later);
  } finally {
    p.end();
  }
});

test("a tab with none of the mod's panes is no guess: drawn a moment ago with a terminal's tab shown, the pane asks for no frame", async () => {
  const p = await pane();
  try {
    // (Its first frame, and what that asks for, a while ago.)
    p.drawnInA('T');
    p.cx.elapse(2600);
    p.drawnInA('T');
    const asked = p.cx.notified;
    p.cx.elapse(400);
    assert.equal(p.v.tabGuess, null);
    assert.equal(p.cx.notified, asked);
    assert.equal(p.tab(), null);
    learnsA(p);
  } finally {
    p.end();
  }
});
