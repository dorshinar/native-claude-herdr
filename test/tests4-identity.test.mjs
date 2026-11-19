// tools/test.sh node test/tests4-identity.test.mjs
// Who a pane opened without props is (mod/main.js `identity`, `standsFor`, `tabNow`), on
// real panes over an app that keeps things as the real one does (as
// test/store5-kept.test.mjs makes them): lines that could be broken with every other
// test still green (the tests4 table, rows I.. and F..). Each test was seen to fail with
// its line broken.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { tabRecord } = await import('../mod/kept.js');
const { forgetAll } = await import('../mod/agent.js');

const MADE_UP = /^p[0-9a-f]{12}$/;
const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
// A stand-in as the app lists it: a terminal that carries its pane's id and the name of
// the pane's conversation.
const standIn = (address, pane, slot, created) => ({
  address,
  state: 'live',
  created_ms: created,
  labels: { 'my-claude.agent': pane, 'my-claude.slot': slot },
});

// An app that keeps things, with one space of two tabs ("A", "B", each with a native
// pane "pA", "pB"; on `machine` the app names them with the machine in front) and
// nobody on the far side. `over()` after.
function world({ machine = null, folder = '/w' } = {}) {
  farSide();
  const app = appKeeps();
  const made = [];
  const named = id => (machine ? `${machine}/${id}` : id);
  const show = tab => {
    globalThis.__spaces = [
      {
        id: 'sp',
        active: true,
        folder,
        ...(machine ? { machine } : {}),
        tabs: ['A', 'B'].map(id => ({ id: named(id), active: id === tab })),
      },
    ];
  };
  globalThis.__panes = ['A', 'B'].map(id => ({
    pane: named(`p${id}`),
    mod: 'my-claude',
    tab: named(id),
  }));
  globalThis.__shared = {};
  globalThis.__terminals = [];
  show('A');
  app.named = named;
  app.show = show;
  // A pane as the app makes it in a copy of the mod, drawn in the tab being shown, and
  // started as far as it gets by itself (`settle: false`: as far as it gets at once).
  app.pane = async ({ props = null, settle = true } = {}) => {
    const copy = app.copy(props);
    const cx = context();
    cx.started = true;
    const v = new MyClaude();
    made.push(v);
    globalThis.__props = copy.props ?? undefined;
    copy.run(() => {
      v.init({}, cx);
      v.render(cx);
      cx.elapse(120);
    });
    if (settle) {
      await app.settled();
      await turns();
    }
    return v;
  };
  app.over = () => {
    for (const v of made.splice(0)) v.session?.close();
    forgetAll();
    app.restart();
    app.end();
    for (const name of ['__panes', '__spaces', '__shared', '__props', '__terminals', '__checking'])
      globalThis[name] = undefined;
  };
  return app;
}

// -- what the tab's stand-in says (standsFor) ------------------------------------------------------

test("a tab nothing is kept of: of the stand-ins the app lists, the oldest one of the tab's own native pane on the tab's machine says the conversation, if its name is of the pane's own make", async () => {
  const app = world();
  try {
    globalThis.__panes.push({ pane: 'pX', terminal: 't7', tab: 'B' });
    globalThis.__terminals = [
      // Two for the tab's pane (two screens made one each): the newer is listed first.
      standIn('t9', 'pB', 'p0000000000b2', 9),
      standIn('t3', 'pB', 'p0000000000a1', 3),
      // A pane with a slot of its own goes by its own: its name is not taken.
      standIn('t2', 'pB', 'named-by-props', 1),
      // Another machine's, though the pane's id reads the same there.
      standIn('far/t1', 'pB', 'p0000000000c3', 0),
      // One that names a pane of the tab that is no native pane.
      standIn('t0', 'pX', 'p0000000000d4', 0),
      // And another tab's.
      standIn('t4', 'pA', 'p0000000000e5', 0),
    ];
    app.show('B');
    const b = await app.pane();
    assert.equal(b.slot, 'p0000000000a1');
  } finally {
    app.over();
  }
});

test("the conversation a stand-in says is in the folder the stand-in was started in, on the machine of the tab's space", async () => {
  const app = world({ machine: 'far' });
  try {
    globalThis.__terminals = [standIn('far/t3', 'pB', 'p0000000000a1', 3)];
    // (A shell beside it in the tab, listed first, is somewhere else.)
    globalThis.__panes.push(
      { pane: 'far/pT', terminal: 'far/t8', tab: 'far/B', cwd: '/a/shell/beside' },
      {
        pane: 'far/pS',
        terminal: 'far/t3',
        tab: 'far/B',
        cwd: '/where/claude/works',
      }
    );
    app.show('B');
    const b = await app.pane();
    assert.deepEqual(
      [b.slot, b.p.cwd, b.p.machine],
      ['p0000000000a1', '/where/claude/works', 'far']
    );
    assert.deepEqual(
      { ...tabRecord('far/B'), at: 0 },
      { slot: 'p0000000000a1', cwd: '/where/claude/works', machine: 'far', at: 0 }
    );
  } finally {
    app.over();
  }
});

test('a pane opened with a folder and no slot is still known by its tab: what the stand-in says is kept at once, with that folder', async () => {
  const app = world();
  try {
    globalThis.__terminals = [standIn('t3', 'pB', 'p0000000000a1', 3)];
    // (Before the pane starts: from then on it tells what it goes by itself.)
    app.disk.lost.add('readTextFile');
    app.show('B');
    const b = await app.pane({
      props: { cwd: '/given/with/the/pane' },
      settle: false,
    });
    await turns();
    assert.equal(b.ready, false);
    assert.deepEqual(
      { ...tabRecord('B'), at: 0 },
      { slot: 'p0000000000a1', cwd: '/given/with/the/pane', machine: null, at: 0 }
    );
  } finally {
    app.over();
  }
});

// -- a conversation that is made up (identity) -----------------------------------------------------

test("a conversation made up in a space of another machine is that machine's", async () => {
  const app = world({ machine: 'far', folder: '/far/work' });
  try {
    app.show('B');
    const b = await app.pane();
    assert.match(b.slot, MADE_UP);
    assert.deepEqual([b.p.cwd, b.p.machine], ['/far/work', 'far']);
    assert.equal(tabRecord('far/B').machine, 'far');
  } finally {
    app.over();
  }
});

test('a conversation that is made up is kept at once: also when the pane never gets to start', async () => {
  const app = world();
  try {
    // What is kept for the conversation is read before the pane starts, and the app
    // ends before that read comes back.
    app.disk.lost.add('readTextFile');
    app.show('B');
    const b = await app.pane({ settle: false });
    await turns();
    assert.equal(b.ready, false);
    assert.match(tabRecord('B')?.slot ?? '', MADE_UP);
  } finally {
    app.over();
  }
});

test('the pane that was just made has the keyboard: its tab is the one that pane is in, whatever the app still says of the tab being shown', async () => {
  const app = world();
  try {
    // (tab.new: for a moment the app's own facts name the tab before it.)
    app.show('A');
    globalThis.__panes.find(x => x.pane === 'pB').focused = true;
    const b = await app.pane();
    assert.equal(b.p.tab, 'B');
    assert.equal(tabRecord('B').slot, b.slot);
    assert.equal(tabRecord('A'), null, "the other tab's conversation is left alone");
  } finally {
    app.over();
  }
});

test('while the app only checks the mod, a pane without props is the check\'s own and nothing is told of a tab', async () => {
  const app = world();
  try {
    globalThis.__checking = true;
    app.show('B');
    const b = await app.pane();
    assert.equal(b.slot, 'check');
    assert.deepEqual(globalThis.__shared, {});
  } finally {
    app.over();
  }
});
