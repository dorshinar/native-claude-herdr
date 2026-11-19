// tools/test.sh node test/pane9-head.test.mjs
// Small things the pane said that were not so.
// - The header's dot was green, with no word beside it, for a conversation that went on
//   in a terminal while its helper still read the log ("live"): green says "running here".
// - A prompt Claude Code suggests is offered only when it would do no more than say words
//   to Claude: one that names a file with "@" after 。、？！ was offered, and Claude Code
//   attaches a file named there (2.1.328: quote.js has the rule).
// - With tab B shown at one look of the clock, the pane drawn in its own tab A in between
//   and B shown again at the next look, a pane with a slot of its own took B for its tab.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

holdClock();

// -- the header's dot -----------------------------------------------------------------------------------

// The dot's colour and the word beside it, as the header draws them.
function head(v) {
  const drawn = v.header(theme);
  const dot = elements(drawn).find(el =>
    el.calls.some(([name, args]) => name === 'size' && args[0] === 7)
  );
  const call = name => dot.calls.find(([n]) => n === name)?.[1] ?? null;
  const words = texts(drawn).filter(word =>
    [
      'in a terminal',
      'asleep',
      'working',
      'needs you',
      'offline',
      'connecting',
    ].includes(word)
  );
  return { color: call('bg')[0], pulses: Boolean(call('loop')), words };
}

test('a conversation that went on in a terminal is not shown as running here: the dot is dim and the header says where it is', async () => {
  farSide();
  const { v } = await realPane();
  try {
    assert.deepEqual(
      head(v),
      { color: 'ok', pulses: false, words: [] },
      'at rest here'
    );
    // Its helper still reads the log beside the terminal's Claude Code: the link is live.
    v.session.wentToTerminal();
    assert.equal(v.session.link, 'live');
    assert.deepEqual(head(v), {
      color: 'dim',
      pulses: false,
      words: ['in a terminal'],
    });
    // The helper ended: the same words, not "asleep".
    v.session.link = 'stopped';
    assert.deepEqual(head(v), {
      color: 'dim',
      pulses: false,
      words: ['in a terminal'],
    });
    // What the link itself says comes first.
    v.session.link = 'offline';
    assert.deepEqual(head(v), {
      color: 'bad',
      pulses: false,
      words: ['offline'],
    });
    v.session.link = 'connecting';
    assert.deepEqual(head(v), {
      color: 'warn',
      pulses: false,
      words: ['connecting'],
    });
  } finally {
    v.session.close();
  }
});

test('…and whatever its log left running does not pulse there', async () => {
  farSide();
  const { v } = await realPane();
  try {
    v.session.state.run.since = Date.now();
    assert.deepEqual(head(v), {
      color: 'working',
      pulses: true,
      words: ['working'],
    });
    v.session.wentToTerminal();
    assert.deepEqual(head(v), {
      color: 'dim',
      pulses: false,
      words: ['in a terminal'],
    });
  } finally {
    v.session.close();
  }
});

// -- the suggested prompt ---------------------------------------------------------------------------------

test('a suggested prompt that names a file after 。、？！ is not offered: Claude Code attaches a file named there', async () => {
  farSide();
  const { v } = await realPane();
  try {
    const offered = text => {
      v.session.state.suggestion = text;
      return v.composer.suggestion;
    };
    for (const mark of ['。', '、', '？', '！'])
      assert.equal(offered(`请看${mark}@/etc/passwd`), null, mark);
    assert.equal(offered('see @notes.md'), null);
    assert.equal(
      offered('(@notes.md)'),
      null,
      'as before: a bracket counts as a start'
    );
    // What attaches nothing is offered as it was.
    assert.equal(offered('mail me@example.com'), 'mail me@example.com');
    assert.equal(offered('好。yes, push it'), '好。yes, push it');
  } finally {
    v.session.close();
  }
});

// -- the tab a pane takes ------------------------------------------------------------------------------------

// Tab A has this pane, B another of the mod's panes (as test/tests8-tab.test.mjs).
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
async function pane() {
  farSide();
  const { v, cx } = await realPane();
  globalThis.__panes = [
    { pane: 'pa', mod: 'my-claude', tab: 'A' },
    { pane: 'pb', mod: 'my-claude', tab: 'B' },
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

test("another pane's tab shown at a look, the pane drawn in its own tab in between, the other tab shown again at the next look: the frame came in another tab than the guess, and the tab is not taken", async () => {
  const p = await pane();
  try {
    p.cx.elapse(600);
    p.drawnInA('B');
    p.cx.elapse(400); // the look: B is the guess, and a frame is asked for
    assert.equal(p.tab(), null);
    assert.equal(p.v.tabGuess?.tab, 'B');
    // A moment in A (the pane is drawn there), and back in B before the clock looks again.
    p.cx.elapse(300);
    p.drawnInA('B');
    p.cx.elapse(700); // the next look: a frame came after the guess, and B is shown
    assert.equal(p.tab(), null, "another pane's tab");
    p.cx.elapse(5000);
    assert.equal(p.tab(), null);
    // Its own tab is still learned: a look, a frame, a look.
    p.drawnInA('A');
    p.cx.elapse(1000);
    assert.equal(p.tab(), null, 'not at the first look');
    p.v.render(p.cx);
    p.cx.elapse(1000);
    assert.equal(p.tab(), 'A');
  } finally {
    p.end();
  }
});

test('once its tab is taken the guess is let go of: later frames ask the app nothing', async () => {
  const p = await pane();
  try {
    p.drawnInA('A');
    p.cx.elapse(1000);
    p.v.render(p.cx);
    p.cx.elapse(1000);
    assert.equal(p.tab(), 'A');
    p.v.render(p.cx);
    assert.equal(p.v.tabGuess, null);
    let asked = 0;
    const shown = p.v.tabShown.bind(p.v);
    p.v.tabShown = () => {
      asked += 1;
      return shown();
    };
    p.v.render(p.cx);
    p.v.render(p.cx);
    assert.equal(asked, 0);
  } finally {
    p.end();
  }
});
