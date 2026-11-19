// tools/test.sh node test/tests4-kept.test.mjs
// mod/kept.js against an app that keeps things as the real one does (stubs/keeps.mjs):
// lines that could be broken with every other test still green (the tests4 table, rows
// K..). Each test was seen to fail with its line broken.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { setShared, shared, world } from './stubs/core.mjs';

// (Not among the imports above: register.mjs waits at its top, and what stands beside
// register-core.mjs in that list is run before its `herdr` is in place. kept.js would
// be given herdr.mjs's shared state, and this file reads core.mjs's.)
const { appKeeps } = await import('./stubs/keeps.mjs');
const { keep, kept, keepTabRecord, opened, tabRecord, takeOver } =
  await import('../mod/kept.js');

const TABS = 'my-claude.tabs';
const CHOICES = 'my-claude.kept';
const turn = () => new Promise(resolve => setImmediate(resolve));
// A pane's context, as far as `opened` asks one: its tasks run, and its clock never
// comes by (no read is asked a second time here).
const cx = {
  spawn: work => void work(cx),
  timer: { every: () => ({ cancel() {} }) },
};
const showing = (...tabs) => {
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      tabs: tabs.map((id, n) => ({ id, active: n === 0 })),
    },
  ];
};

let app;
beforeEach(() => {
  world.reset();
  app = appKeeps();
});
afterEach(() => {
  app.end();
  globalThis.__spaces = undefined;
});

// -- what a tab's pane goes by ---------------------------------------------------------------------

test("what a tab's pane goes by is told again when its folder or its machine changed, and not when nothing did", () => {
  keepTabRecord('A', { slot: 's1', cwd: '/a', machine: null });
  const told = shared(TABS);
  keepTabRecord('A', { slot: 's1', cwd: '/a', machine: null });
  assert.equal(
    shared(TABS),
    told,
    'not told twice: a telling draws every mod again'
  );
  keepTabRecord('A', { slot: 's1', cwd: '/b', machine: null });
  assert.equal(tabRecord('A').cwd, '/b');
  keepTabRecord('A', { slot: 's1', cwd: '/b', machine: 'far' });
  assert.equal(tabRecord('A').machine, 'far');
});

test('of the tabs told, the newest three hundred are kept', () => {
  for (let n = 0; n <= 300; n += 1) {
    world.now += 1000;
    keepTabRecord(`tab-${n}`, { slot: `s${n}` });
  }
  const kept = shared(TABS);
  assert.equal(Object.keys(kept).length, 300);
  assert.equal(kept['tab-0'], undefined, 'the oldest went');
  assert.equal(kept['tab-1'].slot, 's1');
  assert.equal(kept['tab-300'].slot, 's300');
});

test("a copy that is made hands on what nobody told yet: what a tab's pane goes by now is not put back to what the old storage has", () => {
  showing('A', 'B');
  const copy = app.copy();
  copy.storage.setItem(
    'tab:A',
    JSON.stringify({ slot: 'of-before', cwd: '/old' })
  );
  copy.storage.setItem('tab:B', JSON.stringify({ slot: 'slot-of-b' }));
  keepTabRecord('A', { slot: 'newer', cwd: '/n', machine: null });
  copy.run(() => takeOver());
  assert.deepEqual(
    [shared(TABS).A.slot, shared(TABS).A.cwd, shared(TABS).B.slot],
    ['newer', '/n', 'slot-of-b']
  );
});

test("a record that names no conversation is none: the old storage's is not told, and one told so does not stand before the old storage", () => {
  const copy = app.copy();
  copy.storage.setItem('tab:A', JSON.stringify({ cwd: '/a' }));
  copy.run(() => assert.equal(tabRecord('A'), null));
  assert.equal(shared(TABS), null, 'nothing was told');
  // (Of another make: this code tells none without a conversation.)
  setShared(TABS, { B: { cwd: '/b', at: 1 } });
  copy.storage.setItem(
    'tab:B',
    JSON.stringify({ slot: 'slot-of-b', cwd: '/b' })
  );
  copy.run(() => assert.equal(tabRecord('B').slot, 'slot-of-b'));
});

// -- the choices -----------------------------------------------------------------------------------

test('a choice that was taken back is told once: taking it back again tells nothing', () => {
  keep.setItem('quote:auto', 'off');
  keep.removeItem('quote:auto');
  const told = shared(CHOICES);
  assert.deepEqual(told, { 'quote:auto': null });
  keep.removeItem('quote:auto');
  assert.equal(shared(CHOICES), told, 'a telling draws every mod again');
  assert.equal(keep.getItem('quote:auto'), null);
});

// -- while the app only checks the mod -------------------------------------------------------------

test('while the app only checks the mod (herdr-app check), nothing is read, written or told', async () => {
  showing('A');
  const copy = app.copy();
  copy.storage.setItem('tab:A', JSON.stringify({ slot: 'slot-of-a' }));
  copy.storage.setItem('quote:auto', 'off');
  copy.storage.setItem('draft:s', 'a draft of before');
  app.storeWrites = 0;
  world.isChecking = true;
  let started = 0;
  copy.run(() => {
    takeOver();
    opened('s', cx, () => (started += 1));
    kept.of('s').draft.set('typed during the check');
    keep.setItem('quote:auto', 'on');
    kept.of('s').pastes.remove();
    keep.removeItem('quote:auto');
    assert.equal(kept.of('s').draft.get(), null);
    assert.equal(keep.getItem('quote:auto'), null);
  });
  assert.equal(started, 1, 'the pane starts at once');
  await app.settled();
  await turn();
  assert.deepEqual([shared(TABS), shared(CHOICES)], [null, null]);
  assert.deepEqual(app.disk.calls, []);
  assert.equal(app.storeWrites, 0);
});

// -- a conversation's files ------------------------------------------------------------------------

const draftFile = () => `${app.root}/data/my-claude/kept/draft-s`;
// Writes of the whole file that are on their way at once, at most.
const writesAtOnce = () => {
  const seen = { now: 0, most: 0 };
  const real = app.disk.writeText.bind(app.disk);
  app.disk.writeText = async (...call) => {
    seen.now += 1;
    seen.most = Math.max(seen.most, seen.now);
    try {
      return await real(...call);
    } finally {
      seen.now -= 1;
    }
  };
  return seen;
};
const calls = async n => {
  for (let i = 0; app.disk.calls.length < n; i += 1) {
    assert.ok(
      i < 100,
      `the app was asked ${app.disk.calls.length} times, not ${n}`
    );
    await turn();
  }
};

test("what is written while the conversation's files are still being read is the newer: the file's text does not come over it", async () => {
  app.disk.makeFolders(`${app.root}/data/my-claude/kept`);
  app.disk.files.set(draftFile(), 'kept at the last run');
  let started = 0;
  opened('s', cx, () => (started += 1));
  kept.of('s').draft.set('written meanwhile');
  await app.settled();
  await turn();
  assert.equal(started, 1);
  assert.equal(kept.of('s').draft.get(), 'written meanwhile');
  assert.equal(app.file('draft-s'), 'written meanwhile');
});

test("a text taken back while the conversation's files are slow to be read still leaves its empty file: the old storage's text is not back at the next start", async () => {
  const copy = app.copy();
  copy.storage.setItem('draft:s', 'a draft sent long ago');
  // The read takes its time (the app is busy): what is written meanwhile is done first.
  const real = app.disk.readText.bind(app.disk);
  app.disk.readText = async (...call) => {
    for (let i = 0; i < 6; i += 1) await turn();
    return real(...call);
  };
  copy.run(() => {
    opened('s', cx, () => {});
    // (Another pane of the conversation sends that draft: nothing is left of it.)
    kept.of('s').draft.set('');
  });
  await app.settled();
  await turn();
  assert.equal(app.file('draft-s'), '', 'an empty file says the old storage was taken over');
  app.restart();
  app.copy().run(() => opened('s', cx, () => {}));
  await app.settled();
  await turn();
  assert.equal(kept.of('s').draft.get(), '');
});

test('a draft that goes on changing for longer than a lost call is given is still written one write at a time', async () => {
  const seen = writesAtOnce();
  kept.of('s').draft.set('one');
  kept.of('s').draft.set('two');
  // The first write is on its way (the file read, then written); the clock goes on.
  world.now += 16000;
  await calls(3);
  assert.deepEqual(
    app.disk.calls.map(([name]) => name),
    ['readTextFile', 'writeTextFile', 'writeTextFile'],
    'the second write has begun'
  );
  // Sixteen seconds after the first write began, and none after this one did.
  kept.of('s').draft.set('three');
  await app.settled();
  assert.equal(app.file('draft-s'), 'three');
  assert.equal(seen.most, 1);
});

test('a file another window changed is read again and written over whole, with what this run last saw there until then', async () => {
  kept.of('s').draft.set('mine');
  await app.settled();
  assert.deepEqual(
    app.disk.calls.map(([name]) => name),
    ['readTextFile', 'writeTextFile']
  );
  // What this run wrote is what it saw there: not read again for the next write.
  app.disk.calls.length = 0;
  kept.of('s').draft.set('mine, newer');
  await app.settled();
  assert.deepEqual(
    app.disk.calls.map(([name]) => name),
    ['writeTextFile']
  );
  app.disk.files.set(draftFile(), "another window's");
  app.disk.calls.length = 0;
  kept.of('s').draft.set('mine, newest');
  await app.settled();
  assert.equal(app.file('draft-s'), 'mine, newest');
  // Refused, read, written: the whole file put in place, never written in place.
  assert.deepEqual(
    app.disk.calls.map(([name]) => name),
    ['writeTextFile', 'readTextFile', 'writeTextFile']
  );
});
