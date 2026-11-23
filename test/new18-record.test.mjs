// tools/test.sh node test/new18-record.test.mjs
// Nothing is kept of a pane made with `new` (mod/newpane.js): a tab's record says what
// the tab's pane goes by, and no more (mod/kept.js). A record that an earlier build
// wrote with `stay` or `unknown` in it is read without them, and whoever next tells the
// record leaves them out.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const kept = await import('../mod/kept.js');
const { keepTabRecord, keptAnew, tabRecord, takeOver } = kept;

const TABS = 'my-claude.tabs';
const DAY_MS = 24 * 3600 * 1000;
const list = () => globalThis.__shared[TABS] ?? null;
const conv = { slot: 'p0123456789ab', cwd: '/w', machine: null };

test('kept.js tells nothing of panes made with `new`', () => {
  for (const name of ['stays', 'staysAs', 'keepStays'])
    assert.equal(kept[name], undefined, name);
});

test('a record with `stay` and `unknown` in it: read as what the tab’s pane goes by; told again, it is without them; a record that has nothing else is no conversation', () => {
  const at = clock.now - 2 * DAY_MS;
  globalThis.__shared = {
    [TABS]: {
      A: { ...conv, stay: { p1: 'tab' }, unknown: 1, at },
      B: { stay: { p2: 'left' }, at },
      C: { ...conv, slot: 'p00000000000c', unknown: 2, at: clock.now },
    },
  };
  try {
    assert.equal(tabRecord('A').slot, conv.slot);
    assert.equal(tabRecord('B'), null);
    // The pane of tab A begins by its record (older than a day: told anew), the pane of
    // tab B makes a conversation up, the pane of tab C goes on in another folder.
    keepTabRecord('A', conv);
    keepTabRecord('B', { ...conv, slot: 'p00000000000b' });
    keepTabRecord('C', { ...conv, slot: 'p00000000000c', cwd: '/other' });
    assert.deepEqual(list(), {
      A: { ...conv, at: clock.now },
      B: { ...conv, slot: 'p00000000000b', at: clock.now },
      C: { ...conv, slot: 'p00000000000c', cwd: '/other', at: clock.now },
    });
  } finally {
    globalThis.__shared = undefined;
  }
});

test('a tab whose conversation is taken over from the old storage, its record so far only `stay`: the record is the conversation alone', () => {
  const before = globalThis.localStorage;
  const old = { 'tab:A': JSON.stringify(conv), 'tab:B': JSON.stringify(conv) };
  globalThis.localStorage = { getItem: key => old[key] };
  globalThis.__spaces = [{ id: 'sp', active: true, tabs: [{ id: 'B' }] }];
  globalThis.__shared = {
    [TABS]: { A: { stay: { p1: 'tab' }, at: 5 }, B: { unknown: 1, at: 5 } },
  };
  keptAnew(true);
  try {
    // (By the pane that looks its tab up, and by any copy as it is made.)
    assert.equal(tabRecord('A').slot, conv.slot);
    assert.deepEqual(list().A, { ...conv, at: clock.now });
    takeOver();
    assert.deepEqual(list().B, { ...conv, at: clock.now });
  } finally {
    keptAnew(false);
    globalThis.localStorage = before;
    globalThis.__spaces = undefined;
    globalThis.__shared = undefined;
  }
});
