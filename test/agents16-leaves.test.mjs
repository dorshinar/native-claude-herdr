// tools/test.sh node test/agents16-leaves.test.mjs
// 9A2: a pane that closes asks whether it left the app's list of panes (main.js
// `leaves`): gone, the person closed it, and what is kept for its conversation's box
// goes with it; listed, the app quits or the mod is loaded anew, and the files stay. It
// asked by the pane its agent had taken, and that may be another pane of the same
// conversation (two panes of one slot, taken in the order their copies looked: 8A1).
// With that other pane closed a moment before, and the mod loaded anew before the copy
// had let go of it, the pane found "itself" gone: the draft and the pastes of a pane
// that came back were removed. The rule: by its own name where the pane knows it; and a
// pane that knows no name of its own keeps its files while another pane of its
// conversation is still listed. On the real pane and the real kept files.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();
const { turns, world } = await import('./robust5-world.mjs');

const SLOT = 'own-slot';
const PROPS = { slot: SLOT, cwd: '/w' };
const P1 = `p${'1'.repeat(32)}`; // the pane in tab A
const P2 = `p${'2'.repeat(32)}`; // the pane in tab B
const mine = name => name.endsWith(`-${SLOT}`);

// The world of the storage tests (test/kept8-files.test.mjs), with the programs the mod
// runs on this computer for its files answered, two panes of one conversation in two
// tabs, and a stand-in listed for each.
function files() {
  const app = world();
  const far = globalThis.__exec;
  globalThis.__exec = async (cmd, args, options) =>
    ['touch', 'find', 'chmod'].includes(cmd)
      ? { code: 0, stdout: '', stderr: '' }
      : far(cmd, args, options);
  globalThis.__panes = [
    { pane: P1, mod: 'my-claude', tab: 'A' },
    { pane: P2, mod: 'my-claude', tab: 'B' },
  ];
  globalThis.__terminals = [P1, P2].map((pane, i) => ({
    address: `t${i + 1}`,
    state: 'live',
    labels: { 'my-claude.agent': pane, 'my-claude.slot': SLOT },
    created_ms: i,
  }));
  // The pane closes. `person`: the person closed it (it leaves the app's list of panes
  // a moment into the call); else the app quits or loads the mod anew, and its panes
  // stay listed.
  app.closes = async (a, pane, person) => {
    let done = false;
    a.copy.run(() => a.v.close(a.cx)).then(() => (done = true));
    await turns();
    if (person)
      globalThis.__panes = globalThis.__panes.filter(p => p.pane !== pane);
    a.copy.run(() => a.cx.elapse(250));
    await turns();
    await app.settled();
    await turns();
    assert.equal(done, true, 'the close came to its end');
  };
  return app;
}
// The pane that copy's agent took for its own (agent.js `at`).
const took = (a, pane, tab) => {
  a.v.agent.at = { machine: null, space: 'sp', tab, pane };
  assert.equal(a.v.agent.paneId, pane);
};
// Two panes of the conversation, each copy holding the other's pane; a draft in the box.
async function crossed(app) {
  const a = await app.pane(app.copy(PROPS), 'A');
  const b = await app.pane(app.copy(PROPS), 'B');
  await a.types('a draft');
  assert.equal(app.file(`draft-${SLOT}`), 'a draft');
  took(a, P2, 'B');
  took(b, P1, 'A');
  return { a, b };
}

test('9A2: the other pane of the conversation was closed, and the mod is loaded anew before this copy let go of it: the pane that comes back keeps its draft', async () => {
  const app = files();
  try {
    const { a, b } = await crossed(app);
    // The person closes the pane in tab B: its copy holds the pane in tab A, finds
    // that listed, and the files stay (the other pane has the conversation anyway).
    await app.closes(b, P2, true);
    assert.equal(app.file(`draft-${SLOT}`), 'a draft');
    // The mod is loaded anew: the pane in tab A is closed and stays listed. Its copy
    // still holds the pane that is gone.
    assert.equal(a.v.agent.paneId, P2);
    await app.closes(a, P1, false);
    assert.equal(
      app.file(`draft-${SLOT}`),
      'a draft',
      'its own pane is still listed'
    );
    assert.equal(app.names().filter(mine).length, 3);
  } finally {
    app.over();
  }
});

test('9A2: a pane that knows its own name goes by that, not by the pane its agent took', async () => {
  const app = files();
  try {
    const { a, b } = await crossed(app);
    await app.closes(b, P2, true);
    // No stand-in says which panes the conversation has: the name alone answers.
    globalThis.__terminals = [];
    a.v.keyboard.paneId = P1; // (as a press of the mouse in it tells it)
    await app.closes(a, P1, false);
    assert.equal(app.file(`draft-${SLOT}`), 'a draft');
  } finally {
    app.over();
  }
});

test('9A2: by its own name too when the person closes it: the files go, though the pane its agent took is still listed', async () => {
  const app = files();
  try {
    // The pane in tab B has not started in this run of the app (its tab was not
    // shown): nothing holds the conversation but the pane in tab A. And nothing stands
    // for the pane in tab B: no stand-in says it is a pane of this conversation.
    // (Where one does the files stay, whatever the name: 13A1,
    // test/agents24-leaves.test.mjs.)
    globalThis.__terminals = globalThis.__terminals.filter(
      t => t.labels['my-claude.agent'] !== P2
    );
    const a = await app.pane(app.copy(PROPS), 'A');
    await a.types('a draft');
    took(a, P2, 'B');
    a.v.keyboard.paneId = P1;
    await app.closes(a, P1, true);
    assert.deepEqual(app.names().filter(mine), []);
  } finally {
    app.over();
  }
});

test('9A2: the last pane of the conversation, closed by the person, takes its files with it as before (its stand-in is still listed in that moment)', async () => {
  const app = files();
  try {
    const { a, b } = await crossed(app);
    await app.closes(b, P2, true);
    // Within the moment in which this copy still holds the pane that is gone.
    await app.closes(a, P1, true);
    assert.deepEqual(app.names().filter(mine), []);
  } finally {
    app.over();
  }
});

test('9A2: a pane that holds its own, closed by the person, takes its files with it', async () => {
  const app = files();
  try {
    const a = await app.pane(app.copy(PROPS), 'A');
    await a.types('a draft');
    took(a, P1, 'A');
    // The stand-in of a pane that is not listed (closed while its tab was not shown)
    // keeps nothing.
    globalThis.__panes = globalThis.__panes.filter(p => p.pane !== P2);
    await app.closes(a, P1, true);
    assert.deepEqual(app.names().filter(mine), []);
  } finally {
    app.over();
  }
});
