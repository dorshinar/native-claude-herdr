// 5R4: a pane opened without props asked the app's lists once, at its first frame, and
// kept for good what it made up from them. (a) With no space listed yet its tab was
// "none": a conversation was made up and kept under that, and the pane stayed there.
// (b) With nothing kept for its tab and the app not yet listing the terminals (at its
// start the app lists a machine's panes before its terminals: seen on 0.1.16), the
// stand-in could not say which conversation the pane had: one was made up and kept,
// ahead of the stand-in's word at every later start.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();
const { show, turns, world } = await import('./robust5-world.mjs');
const { keepTabRecord, tabRecord } = await import('../mod/kept.js');

const told = () => Object.keys(globalThis.__shared['my-claude.tabs'] ?? {});
const MADE_UP = /^p[0-9a-f]{12}$/;
// The stand-in of tab B's pane: a terminal that names the pane and its conversation, and
// its block among the tab's panes (the app lists the block with the tab).
const BLOCK = { pane: 'pstandin', tab: 'B', terminal: 't9' };
const STAND_IN = {
  address: 't9',
  state: 'live',
  created_ms: 1,
  labels: { 'my-claude.agent': 'pB', 'my-claude.slot': 'p0123456789ab' },
};

test('5R4a: while the app lists no space the pane does not begin: nothing is made up or kept under "none", it goes on asking for frames, and when its tab is listed it has that tab\'s conversation', async () => {
  const app = world();
  try {
    keepTabRecord('A', { slot: 'p00000000kept', cwd: '/w', machine: null });
    const a = await app.pane(app.copy(), null);
    assert.equal(a.v.ready, false, 'not begun at the first look');
    // For as long as it takes: a minute of frames with no space listed.
    const asked = a.cx.notified;
    for (let frame = 0; frame < 500; frame += 1) await a.frame();
    assert.equal(a.v.ready, false);
    assert.deepEqual(told(), ['A'], 'nothing kept under "none"');
    // (Less and less often: 5X1, test/kept8-look.test.mjs.)
    assert.ok(
      a.cx.notified - asked >= 40,
      'it asks to be drawn again while it waits'
    );

    show('A');
    await a.frame();
    await a.frame();
    await app.settled();
    await turns();
    assert.equal(a.v.ready, true);
    assert.equal(a.v.slot, 'p00000000kept');
    assert.equal(a.v.p.tab, 'A');
    assert.deepEqual(told(), ['A']);
  } finally {
    app.over();
  }
});

test('5R4b: nothing kept for the tab and the app does not list its terminals yet: no conversation is made up, and when the stand-in is listed the pane goes by what it says, at this start and the next', async () => {
  const app = world();
  try {
    globalThis.__panes.push(BLOCK);
    globalThis.__terminals = [];
    const b = await app.pane(app.copy(), 'B');
    assert.equal(
      b.v.ready,
      false,
      'the terminal its tab shows is not listed yet'
    );
    await b.frame();
    assert.equal(b.v.ready, false);
    assert.deepEqual(told(), [], 'nothing made up, nothing kept');

    globalThis.__terminals = [STAND_IN];
    await b.frame();
    await app.settled();
    await turns();
    assert.equal(b.v.slot, 'p0123456789ab');
    assert.equal(tabRecord('B').slot, 'p0123456789ab');

    app.again();
    globalThis.__terminals = [];
    const back = await app.pane(app.copy(), 'B');
    assert.equal(back.v.slot, 'p0123456789ab', 'kept: no wait for the lists');
  } finally {
    app.over();
  }
});

test('5R4b: the same while the app says it still reads the machine ("loading"); once the stand-in is listed there is nothing more to wait for, whatever else is not', async () => {
  const app = world();
  try {
    globalThis.__machines = [{ name: null, layout: 'loading' }];
    const b = await app.pane(app.copy(), 'B');
    await b.frame();
    assert.equal(b.v.ready, false);
    assert.deepEqual(told(), []);
    globalThis.__panes.push(BLOCK, { pane: 'pzsh', tab: 'A', terminal: 't1' });
    globalThis.__terminals = [STAND_IN];
    await b.frame();
    await app.settled();
    await turns();
    assert.equal(b.v.slot, 'p0123456789ab');
  } finally {
    globalThis.__machines = undefined;
    app.over();
  }
});

test("5R4b: not for ever: five seconds into the copy's life a conversation is made up though a terminal of the tab's machine is still not listed (it ended, the machine is away)", async () => {
  const app = world();
  try {
    globalThis.__panes.push(BLOCK);
    globalThis.__terminals = [];
    const b = await app.pane(app.copy(), 'B');
    for (let frame = 0; frame < 38; frame += 1) await b.frame(); // 120 ms + 38 × 120 ms
    assert.equal(b.v.ready, false, 'not yet: 4.7 s');
    for (let frame = 0; frame < 4; frame += 1) await b.frame();
    await app.settled();
    await turns();
    assert.equal(b.v.ready, true);
    assert.match(b.v.slot, MADE_UP);
    assert.equal(tabRecord('B').slot, b.v.slot);
  } finally {
    app.over();
  }
});

test("5R4b: a new tab starts at once: every terminal its machine's panes show is listed, and what another machine has not listed yet does not hold it back; nor does a tab that has a conversation kept wait for any list", async () => {
  const app = world();
  try {
    globalThis.__machines = [
      { name: null, layout: 'ready' },
      { name: 'far', layout: 'loading' },
    ];
    globalThis.__panes.push(
      { pane: 'pzsh', tab: 'A', terminal: 't1' },
      { pane: 'far/pq', tab: 'far/T', terminal: 'far/t3' }
    );
    globalThis.__terminals = [
      { address: 't1', state: 'live', created_ms: 1, labels: {} },
    ];
    const c = await app.pane(app.copy(), 'C');
    assert.equal(c.v.ready, true, 'at its first look');
    assert.match(c.v.slot, MADE_UP);
    assert.equal(tabRecord('C').slot, c.v.slot);

    // Kept: the pane starts whatever the lists say.
    keepTabRecord('B', { slot: 'p00000000kept', cwd: '/w', machine: null });
    globalThis.__machines = [{ name: null, layout: 'loading' }];
    globalThis.__panes.push(BLOCK);
    const b = await app.pane(app.copy(), 'B');
    assert.equal(b.v.slot, 'p00000000kept');
  } finally {
    globalThis.__machines = undefined;
    app.over();
  }
});
