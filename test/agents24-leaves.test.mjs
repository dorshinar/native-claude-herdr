// tools/test.sh node test/agents24-leaves.test.mjs
// 13A1, the kept files: a pane that closes asks whether it left the app's list of
// panes (main.js `leaves`), by its own name where it knows one. A name is the app's
// word a moment after a press, and with the focus moved in that moment it is another
// pane's: of the same conversation, nothing else said so (keyboard.js `pressed` now
// refuses it where that pane knows its name; one that knows none cannot speak). With
// that other pane closed, and the mod loaded anew (or the app quitting) before a press
// put the name right, the pane found "itself" gone: the draft and the pastes of the
// conversation were removed under a pane that lives. The rule: whatever the name says,
// the files stay while another pane of the conversation is listed (by the stand-ins
// that carry its name), and while the pane's tab still lists a pane of the mod that no
// other open pane accounts for (with the switch off there are no stand-ins to ask).
// On the real pane and the real kept files.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();
const { turns, world } = await import('./robust5-world.mjs');

const SLOT = 'own-slot';
const PROPS = { slot: SLOT, cwd: '/w' };
const P1 = `p${'1'.repeat(32)}`;
const P2 = `p${'2'.repeat(32)}`;
const mine = name => name.endsWith(`-${SLOT}`);
const standIn = (pane, i, slot = SLOT) => ({
  address: `t${i + 1}`,
  state: 'live',
  labels: { 'my-claude.agent': pane, 'my-claude.slot': slot },
  created_ms: i,
});

// The world of test/agents16-leaves.test.mjs: P1 in the first of `tabs`, P2 in the
// second. `off`: the switch is off (`/agent off`), and nothing stands for any pane.
function files({ tabs = ['A', 'B'], off = false } = {}) {
  const app = world();
  const far = globalThis.__exec;
  globalThis.__exec = async (cmd, args, options) =>
    ['touch', 'find', 'chmod'].includes(cmd)
      ? { code: 0, stdout: '', stderr: '' }
      : far(cmd, args, options);
  globalThis.__panes = [
    { pane: P1, mod: 'my-claude', tab: tabs[0] },
    { pane: P2, mod: 'my-claude', tab: tabs[1] },
  ];
  globalThis.__terminals = off
    ? []
    : [P1, P2].map((pane, i) => standIn(pane, i));
  if (off)
    globalThis.__shared['my-claude.agent'] = {
      off: true,
      app: '*',
      why: 'a test',
      at: 0,
    };
  app.closes = async (a, pane, person) => {
    let done = false;
    a.copy.run(() => a.v.close(a.cx)).then(() => (done = true));
    await turns();
    if (person) {
      globalThis.__panes = globalThis.__panes.filter(p => p.pane !== pane);
      // (What stood for it ends with it: agent.js `close`.)
      globalThis.__terminals = globalThis.__terminals.filter(
        t => t.labels['my-claude.agent'] !== pane
      );
    }
    a.copy.run(() => a.cx.elapse(250));
    await turns();
    await app.settled();
    await turns();
    assert.equal(done, true, 'the close came to its end');
  };
  return app;
}
// A pane of the conversation in `tab`, which it knows for its own.
async function paneIn(app, tab, props = PROPS) {
  const a = await app.pane(app.copy(props), tab);
  a.v.p.tab = tab;
  return a;
}
// The pane that copy's agent took for its own (agent.js `at`).
const took = (a, pane, tab) => {
  a.v.agent.at = { machine: null, space: 'sp', tab, pane };
  assert.equal(a.v.agent.paneId, pane);
};

for (const tabs of [
  ['A', 'B'],
  ['A', 'A'],
])
  for (const off of [false, true]) {
    const where = tabs[0] === tabs[1] ? 'one tab' : 'two tabs';
    const how = off ? 'off' : 'on';
    test(`13A1: a pane named as the other pane of its conversation, that pane closed, and the mod loaded anew: the pane that lives keeps its draft (${where}, the switch ${how})`, async () => {
      const app = files({ tabs, off });
      try {
        const a = await paneIn(app, tabs[0]);
        const b = await paneIn(app, tabs[1]);
        await a.types('a draft');
        assert.equal(app.file(`draft-${SLOT}`), 'a draft');
        assert.equal(a.v.agent.wanted, !off);
        if (!off) {
          took(a, P1, tabs[0]);
          took(b, P2, tabs[1]);
        }
        // The press in the first pane that the app answered with the second's name.
        a.v.keyboard.paneId = P2;
        assert.equal(a.v.agent.own, P2);
        // The person closes the second pane: the first has the conversation.
        await app.closes(b, P2, true);
        assert.equal(app.file(`draft-${SLOT}`), 'a draft');
        // The mod is loaded anew: the first pane is closed, and stays listed.
        await app.closes(a, P1, false);
        assert.equal(app.file(`draft-${SLOT}`), 'a draft', 'the pane lives');
        assert.equal(app.names().filter(mine).length, 3);
      } finally {
        app.over();
      }
    });
  }

test('13A1: the same where its agent went by the wrong name meanwhile (it holds the pane that closed, and took that pane’s tab for its own)', async () => {
  const app = files();
  try {
    const a = await paneIn(app, 'A');
    const b = await paneIn(app, 'B');
    await a.types('a draft');
    a.v.keyboard.paneId = P2;
    took(a, P2, 'B');
    a.v.tabIs('B');
    took(b, P1, 'A');
    await app.closes(b, P2, true);
    await app.closes(a, P1, false);
    assert.equal(app.file(`draft-${SLOT}`), 'a draft', 'the pane lives');
  } finally {
    app.over();
  }
});

for (const off of [false, true])
  test(`13A1: a pane that knows its name, closed by the person beside a pane of another conversation that runs in its tab, takes its files with it as before (the switch ${off ? 'off' : 'on'})`, async () => {
    const app = files({ tabs: ['A', 'A'], off });
    try {
      const a = await paneIn(app, 'A');
      const other = await paneIn(app, 'A', { slot: 'another', cwd: '/w' });
      if (!off)
        globalThis.__terminals = [standIn(P1, 0), standIn(P2, 1, 'another')];
      await a.types('a draft');
      await other.types('its own');
      a.v.keyboard.paneId = P1;
      await app.closes(a, P1, true);
      assert.deepEqual(app.names().filter(mine), []);
      assert.equal(app.file('draft-another'), 'its own');
      // (Not left among the open panes of tab "A" for the tests after this one: 14A3.)
      other.v.keyboard.close();
    } finally {
      app.over();
    }
  });

for (const off of [false, true])
  test(`13A1: the last pane of the conversation, named, closed by the person: its files go (the switch ${off ? 'off' : 'on'})`, async () => {
    const app = files({ off });
    try {
      const a = await paneIn(app, 'A');
      const b = await paneIn(app, 'B');
      await a.types('a draft');
      a.v.keyboard.paneId = P1;
      await app.closes(b, P2, true);
      assert.equal(app.file(`draft-${SLOT}`), 'a draft');
      await app.closes(a, P1, true);
      assert.deepEqual(app.names().filter(mine), []);
    } finally {
      app.over();
    }
  });

test('13A1: a pane that knows its name and is closed by the person keeps the conversation’s files while another pane of the conversation is listed, though no copy runs for that one', async () => {
  const app = files();
  try {
    // The pane in tab B has not started in this run of the app.
    const a = await paneIn(app, 'A');
    await a.types('a draft');
    a.v.keyboard.paneId = P1;
    await app.closes(a, P1, true);
    assert.equal(app.file(`draft-${SLOT}`), 'a draft');
  } finally {
    app.over();
  }
});

// 13T10 (g04, g05, k11, k12). "More panes of the mod in its tab than other open panes
// account for" counts panes of the mod, in that tab, against the others that go by
// that tab: counted wider on either side, a pane that did leave kept its files, or
// one that lives lost them.
// (Tabs of their own, each test: a pane a test above left open still goes by its tab,
// and is one of the "other open panes" there for every test after it.)
for (const off of [false, true]) {
  const how = off ? 'off' : 'on';
  const [G, H, I] = ['G', 'H', 'I'].map(tab => `${tab}-${how}`);
  test(`13T10: a pane closed by the person beside a pane of another mod in its tab takes its files with it (the switch ${how})`, async () => {
    const app = files({ tabs: [G, G], off });
    try {
      globalThis.__panes = [
        { pane: P1, mod: 'my-claude', tab: G },
        { pane: P2, mod: 'terminal', tab: G },
      ];
      if (!off) globalThis.__terminals = [standIn(P1, 0)];
      const a = await paneIn(app, G);
      await a.types('a draft');
      assert.equal(app.file(`draft-${SLOT}`), 'a draft');
      a.v.keyboard.paneId = P1;
      await app.closes(a, P1, true);
      assert.deepEqual(app.names().filter(mine), []);
    } finally {
      app.over();
    }
  });

  test(`13T10: a pane closed by the person while a pane of another conversation runs in another tab takes its files with it (the switch ${how})`, async () => {
    const app = files({ tabs: [H, I], off });
    try {
      const a = await paneIn(app, H);
      const other = await paneIn(app, I, { slot: 'another', cwd: '/w' });
      if (!off)
        globalThis.__terminals = [standIn(P1, 0), standIn(P2, 1, 'another')];
      await a.types('a draft');
      await other.types('its own');
      assert.equal(app.file(`draft-${SLOT}`), 'a draft');
      a.v.keyboard.paneId = P1;
      await app.closes(a, P1, true);
      assert.deepEqual(app.names().filter(mine), []);
      assert.equal(app.file('draft-another'), 'its own');
    } finally {
      app.over();
    }
  });
}

test('13T10: the other open panes that go by a tab are counted without the pane that asks, and without those of other tabs', async () => {
  const app = files({ tabs: ['K', 'K'], off: true });
  try {
    const a = await paneIn(app, 'K');
    await paneIn(app, 'K');
    const c = await paneIn(app, 'L', { slot: 'another', cwd: '/w' });
    assert.deepEqual(['K', 'L', 'M'].map(tab => a.v.keyboard.othersIn(tab)), [1, 1, 0]);
    assert.deepEqual(['K', 'L'].map(tab => c.v.keyboard.othersIn(tab)), [2, 0]);
  } finally {
    app.over();
  }
});
