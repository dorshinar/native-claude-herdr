// A tab's record (which conversation the tab's pane has: kept.js `tabRecord`) has one
// writer, the pane as it begins (main.js `identity`). It had two: `identity`, and the
// pane's Agent once the pane had started, which told the record again as the pane then
// had it: with the folder and machine of the pane's props before the record's, the
// folder the pane started in where the record named none, and the slot's name as the
// daemon takes it. `identity` knows all of that as the pane begins, and tells it then.
// (5H6b. What the Agent no longer does: test/agents5-reload.test.mjs.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const { turns, world } = await import('./robust5-world.mjs');
const { keepTabRecord, tabRecord } = await import('../mod/kept.js');

const DAY = 24 * 3600 * 1000;
const KEPT = 'p00000000kept';
const MADE_UP = /^p[0-9a-f]{12}$/;
// Every telling of the records makes the list anew: the same list is "nothing was told".
const list = () => globalThis.__shared['my-claude.tabs'] ?? null;
const record = tab => {
  const { at, ...rest } = tabRecord(tab);
  return [rest, at];
};

// A pane in `tab`, at two moments: begun (`identity` ran; the read of its kept files is
// not answered yet, so it has not started and its Agent is not made), and started.
// `begun`: the list of records at the first; `start()` answers the read.
async function begins(app, tab, props = null) {
  const held = [];
  const read = app.disk.readText.bind(app.disk);
  app.disk.readText = path =>
    new Promise(resolve => held.push(() => resolve(read(path))));
  const pane = await app.pane(app.copy(props), tab, { settle: false });
  assert.equal(pane.v.began, true);
  assert.equal(pane.v.ready, false, 'begun, and its Agent is not made yet');
  const begun = list();
  const start = async () => {
    app.disk.readText = read;
    for (const answer of held.splice(0)) answer();
    await app.settled();
    await turns();
    assert.equal(pane.v.ready, true, 'started: its Agent is made');
    assert.ok(pane.v.agent);
  };
  return { ...pane, begun, start };
}

// One more pane of that tab, later in the same run of the app (the kept files are read by
// then: it begins and starts in one go). `started`: the list of records once it has.
async function again(app, tab, props = null) {
  const pane = await app.pane(app.copy(props), tab);
  await turns();
  assert.equal(pane.v.ready, true);
  return { ...pane, started: list() };
}

test('a tab nothing is kept of: the pane tells what it goes by as it begins, and its start tells nothing more', async () => {
  const app = world();
  try {
    const a = await begins(app, 'A');
    const [told, at] = record('A');
    assert.match(told.slot, MADE_UP);
    assert.deepEqual(told, { slot: told.slot, cwd: '/w', machine: null });
    assert.equal(at, clock.now);
    await a.start();
    assert.equal(a.v.slot, told.slot);
    assert.equal(a.v.p.tab, 'A');
    assert.equal(list(), a.begun, 'its Agent told nothing');
  } finally {
    app.over();
  }
});

test('a record that names no folder gets the one the pane starts in, as the pane begins: one telling, not a second by its Agent', async () => {
  const app = world();
  try {
    keepTabRecord('B', { slot: KEPT, cwd: null, machine: null });
    clock.now += 1000;
    const b = await begins(app, 'B');
    assert.deepEqual(record('B'), [
      { slot: KEPT, cwd: '/w', machine: null },
      clock.now,
    ]);
    await b.start();
    assert.deepEqual([b.v.slot, b.v.cwd], [KEPT, '/w']);
    assert.equal(list(), b.begun, 'its Agent told nothing');
    // The next start is in that folder, wherever the space is by then.
    globalThis.__spaces[0].folder = '/elsewhere';
    const later = await again(app, 'B');
    assert.equal(later.v.cwd, '/w');
    assert.equal(list(), b.begun);
  } finally {
    app.over();
  }
});

test("the folder and machine of the pane's own props come before the record's, and the record is told so as the pane begins", async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: KEPT, cwd: '/a', machine: null });
    clock.now += 1000;
    // (Opened without a slot, so known by its tab; with a folder and a machine.)
    const a = await begins(app, 'A', { cwd: '/x', machine: 'far' });
    assert.deepEqual(record('A'), [
      { slot: KEPT, cwd: '/x', machine: 'far' },
      clock.now,
    ]);
    await a.start();
    assert.deepEqual([a.v.slot, a.v.cwd, a.v.p.machine], [KEPT, '/x', 'far']);
    assert.equal(list(), a.begun, 'its Agent told nothing');
  } finally {
    app.over();
  }
});

test('a record whose name is not one the daemon takes is told by the name the pane asks the daemon by', async () => {
  const app = world();
  try {
    keepTabRecord('C', { slot: 'An Old Name', cwd: '/w', machine: null });
    const c = await begins(app, 'C');
    assert.equal(tabRecord('C').slot, 'an-old-name');
    await c.start();
    assert.equal(c.v.slot, 'an-old-name');
    assert.equal(list(), c.begun, 'its Agent told nothing');
  } finally {
    app.over();
  }
});

test('a record the pane begins by unchanged is told nothing within the day, and as used now after it', async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: KEPT, cwd: '/w', machine: null });
    const before = list();
    const [, first] = record('A');
    clock.now += DAY / 2;
    const a = await begins(app, 'A');
    assert.equal(
      a.begun,
      before,
      'nothing told: telling draws every mod again'
    );
    await a.start();
    assert.equal(list(), before);
    clock.now += DAY;
    const later = await again(app, 'A');
    assert.deepEqual(record('A'), [
      { slot: KEPT, cwd: '/w', machine: null },
      clock.now,
    ]);
    assert.ok(record('A')[1] > first);
    assert.equal(list(), later.started);
  } finally {
    app.over();
  }
});

test('a pane opened with a slot of its own tells nothing of its tab, begun, started or drawn there', async () => {
  const app = world();
  try {
    const own = await app.pane(app.copy({ slot: 'mine', cwd: '/w' }), 'A');
    await turns();
    assert.equal(own.v.ready, true);
    assert.equal(own.v.slot, 'mine');
    assert.equal(list(), null);
    // Drawn in its tab, it learns the tab: still nothing of it is told.
    for (let n = 0; n < 6; n += 1) await own.frame(1000);
    assert.equal(own.v.p.tab, 'A');
    assert.equal(list(), null);
    assert.equal(tabRecord('A'), null);
  } finally {
    app.over();
  }
});
