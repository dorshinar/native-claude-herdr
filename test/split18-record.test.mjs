// tools/test.sh node test/split18-record.test.mjs
// 18H1: which panes made with `new` stay as they are is kept in their tab's record
// (mod/kept.js `stays`, `keepStays`), beside what the tab's pane goes by: neither
// writer takes out what the other told, a tab no pane goes by has a record for this
// alone, and that record goes when it says nothing any more.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const { keepStays, keepTabRecord, keptAnew, stays, tabRecord, takeOver } =
  await import('../mod/kept.js');

const TABS = 'my-claude.tabs';
const list = () => globalThis.__shared[TABS] ?? null;
const fresh = (tabs = undefined) => {
  globalThis.__shared = tabs ? { [TABS]: tabs } : {};
};
const conv = { slot: 'p0123456789ab', cwd: '/w', machine: null };

test('a tab no pane goes by: its record says which panes stay, and nothing else; no pane takes that record for a conversation', () => {
  fresh();
  keepStays({ A: { stay: { p1: 'tab' } } });
  assert.deepEqual(list(), { A: { stay: { p1: 'tab' }, at: clock.now } });
  assert.equal(tabRecord('A'), null);
  assert.deepEqual(stays(), { A: { stay: { p1: 'tab' }, unknown: 0 } });
});

test('the tab’s pane tells what it goes by afterwards: what stays is in the record still; and the other way round', () => {
  fresh();
  keepStays({ A: { stay: { p1: 'tab' }, unknown: 2 } });
  keepTabRecord('A', conv);
  assert.deepEqual(list().A, {
    stay: { p1: 'tab' },
    unknown: 2,
    ...conv,
    at: clock.now,
  });
  assert.equal(tabRecord('A').slot, conv.slot);
  // (Another folder: told anew, with what stays.)
  keepTabRecord('A', { ...conv, cwd: '/other' });
  assert.deepEqual(list().A.stay, { p1: 'tab' });
  fresh();
  keepTabRecord('B', conv);
  keepStays({ B: { stay: { p2: 'left' } } });
  assert.deepEqual(list().B, { ...conv, stay: { p2: 'left' }, at: clock.now });
  assert.deepEqual(stays(), { B: { stay: { p2: 'left' }, unknown: 0 } });
});

test('told as it is from now on: a pane that is gone is out of it, nothing is waited for any more; a record that says nothing more goes, one that has the tab’s conversation keeps that', () => {
  fresh();
  keepTabRecord('A', conv);
  keepStays({
    A: { stay: { p1: 'tab', p2: 'left' }, unknown: 2 },
    B: { stay: { p3: 'left' } },
  });
  keepStays({ A: { stay: { p2: 'left' } }, B: { stay: {} } });
  assert.deepEqual(list(), {
    A: { ...conv, stay: { p2: 'left' }, at: clock.now },
  });
  keepStays({ A: { stay: {} } });
  assert.deepEqual(list(), { A: { ...conv, at: clock.now } });
  assert.deepEqual(stays(), {});
});

test('telling what stays leaves the other tabs’ records as they are, and is one telling', () => {
  fresh({ A: { ...conv, at: 5 }, B: { slot: 'p00000000000b', at: 7 } });
  let tellings = 0;
  let tabs = list();
  Object.defineProperty(globalThis.__shared, TABS, {
    configurable: true,
    enumerable: true,
    get: () => tabs,
    set: value => {
      tellings += 1;
      tabs = value;
    },
  });
  keepStays({ A: { stay: { p1: 'tab' } }, C: { stay: { p9: 'left' } } });
  assert.equal(tellings, 1);
  assert.deepEqual(list(), {
    A: { ...conv, stay: { p1: 'tab' }, at: clock.now },
    B: { slot: 'p00000000000b', at: 7 },
    C: { stay: { p9: 'left' }, at: clock.now },
  });
});

test('a tab whose conversation is taken over from the old storage: what stays is in the record still', () => {
  const before = globalThis.localStorage;
  const old = { 'tab:A': JSON.stringify(conv), 'tab:B': JSON.stringify(conv) };
  globalThis.localStorage = { getItem: key => old[key] };
  globalThis.__spaces = [{ id: 'sp', active: true, tabs: [{ id: 'B' }] }];
  keptAnew(true);
  try {
    fresh();
    keepStays({ A: { stay: { p1: 'tab' } }, B: { stay: { p2: 'left' } } });
    // (By the pane that looks its tab up, and by any copy as it is made.)
    assert.equal(tabRecord('A').slot, conv.slot);
    assert.deepEqual(list().A, { stay: { p1: 'tab' }, ...conv, at: clock.now });
    takeOver();
    assert.deepEqual(list().B, {
      stay: { p2: 'left' },
      ...conv,
      at: clock.now,
    });
  } finally {
    keptAnew(false);
    globalThis.localStorage = before;
    globalThis.__spaces = undefined;
    globalThis.__shared = undefined;
  }
});
