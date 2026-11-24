// tools/test.sh node test/list26-keys.test.mjs
// Every key on the "/" list, in every state, as a table: 8 keys (Enter, Tab, ↓, ↑, Esc,
// a click, one more letter, Backspace) × 3 states of the highlight (none, the list's
// own, one he moved) × 3 worlds (before Claude Code's list, before the reading of its
// program, after both): 72 cells, each a fresh pane (stubs/list26-table.mjs).
// A cell reads: world | highlight | key | the box after | what ran | the list after,
// as he sees it: the highlighted row with its place and the list's length, and the
// line under the rows in brackets. "closed": no list over the box.
// The rules the cells were read against, one by one, when they were written:
//   Enter      runs the highlighted row, or writes its name where it takes arguments;
//              with no highlight it does what his word says (23T1, 25Q5)
//   Tab        writes the highlighted row's name; with no highlight his word and a
//              blank (26H6)
//   ↓ ↑        one row, round; from no highlight ↓ the first row, ↑ the last
//   Esc        closes the list, the box as it is
//   a click    writes the clicked row's name, whatever is highlighted
//   a letter,  another word: the list's own pick for it, whatever he had moved
//   Backspace
// and the line under the rows says, before the key, what Enter then does (26H8).
// A row there for another name of its command says so: "bug (share)" (26H5).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CELLS,
  PRESS,
  STATES,
  WORLDS,
  cell,
  lineOf,
  looks,
  reached,
} from './stubs/list26-table.mjs';

// world | highlight | what he typed and pressed to get there | the list as he sees it
const REACHED = `
before the list | none | /doctor | no highlight of 1 [↵ runs /doctor as typed · ↓ picks a row · esc closes]
before the list | default | /re | release-notes@0 of 14 [↵ runs · tab completes · esc closes]
before the list | moved | /re up | bug (share)@13 of 14 [↵ or tab completes · esc closes]
before the scan | none | /theme | no highlight of 1 [↵ opens a terminal for /theme · ↓ picks a row · esc closes]
before the scan | default | /re | release-notes@0 of 15 [↵ runs · tab completes · esc closes]
before the scan | moved | /re up | worktree@14 of 15 [↵ runs · tab completes · esc closes]
after both | none | /onf | no highlight of 2 [↵ sends /onf as typed · ↓ picks a row · esc closes]
after both | default | /re | release-notes@0 of 21 [↵ runs · tab completes · esc closes]
after both | moved | /re up | bug (share)@20 of 21 [↵ or tab completes · esc closes]
`;

const TABLE = `
before the list | none | Enter | "" | claude /doctor | closed
before the list | none | Tab | "/doctor " | - | closed
before the list | none | ↓ | "/doctor" | - | skill-doctor@0 of 1 [↵ opens a terminal · tab completes · esc closes]
before the list | none | ↑ | "/doctor" | - | skill-doctor@0 of 1 [↵ opens a terminal · tab completes · esc closes]
before the list | none | Esc | "/doctor" | - | closed
before the list | none | click | "/skill-doctor " | - | closed
before the list | none | letter | "/doctors" | - | closed
before the list | none | Backspace | "/docto" | - | skill-doctor@0 of 1 [↵ opens a terminal · tab completes · esc closes]
before the list | default | Enter | "" | pane /release-notes | closed
before the list | default | Tab | "/release-notes " | - | closed
before the list | default | ↓ | "/re" | - | rename@1 of 14 [↵ runs · tab completes · esc closes]
before the list | default | ↑ | "/re" | - | bug (share)@13 of 14 [↵ or tab completes · esc closes]
before the list | default | Esc | "/re" | - | closed
before the list | default | click | "/rename " | - | closed
before the list | default | letter | "/res" | - | restart@0 of 3 [↵ runs · tab completes · esc closes]
before the list | default | Backspace | "/r" | - | release-notes@0 of 50 [↵ runs · tab completes · esc closes]
before the list | moved | Enter | "/bug " | - | closed
before the list | moved | Tab | "/bug " | - | closed
before the list | moved | ↓ | "/re" | - | release-notes@0 of 14 [↵ runs · tab completes · esc closes]
before the list | moved | ↑ | "/re" | - | usage-credits@12 of 14 [↵ opens a terminal · tab completes · esc closes]
before the list | moved | Esc | "/re" | - | closed
before the list | moved | click | "/review " | - | closed
before the list | moved | letter | "/res" | - | restart@0 of 3 [↵ runs · tab completes · esc closes]
before the list | moved | Backspace | "/r" | - | release-notes@0 of 50 [↵ runs · tab completes · esc closes]
before the scan | none | Enter | "" | terminal /theme | closed
before the scan | none | Tab | "/theme " | - | closed
before the scan | none | ↓ | "/theme" | - | theme-factory@0 of 1 [↵ runs · tab completes · esc closes]
before the scan | none | ↑ | "/theme" | - | theme-factory@0 of 1 [↵ runs · tab completes · esc closes]
before the scan | none | Esc | "/theme" | - | closed
before the scan | none | click | "/theme-factory " | - | closed
before the scan | none | letter | "/themes" | - | closed
before the scan | none | Backspace | "/them" | - | theme-factory@0 of 1 [↵ runs · tab completes · esc closes]
before the scan | default | Enter | "" | pane /release-notes | closed
before the scan | default | Tab | "/release-notes " | - | closed
before the scan | default | ↓ | "/re" | - | rename@1 of 15 [↵ runs · tab completes · esc closes]
before the scan | default | ↑ | "/re" | - | worktree@14 of 15 [↵ runs · tab completes · esc closes]
before the scan | default | Esc | "/re" | - | closed
before the scan | default | click | "/rename " | - | closed
before the scan | default | letter | "/res" | - | restart@0 of 5 [↵ runs · tab completes · esc closes]
before the scan | default | Backspace | "/r" | - | release-notes@0 of 39 [↵ runs · tab completes · esc closes]
before the scan | moved | Enter | "" | pane /worktree | closed
before the scan | moved | Tab | "/worktree " | - | closed
before the scan | moved | ↓ | "/re" | - | release-notes@0 of 15 [↵ runs · tab completes · esc closes]
before the scan | moved | ↑ | "/re" | - | clear (reset)@13 of 15 [↵ runs · tab completes · esc closes]
before the scan | moved | Esc | "/re" | - | closed
before the scan | moved | click | "/reload-skills " | - | closed
before the scan | moved | letter | "/res" | - | restart@0 of 5 [↵ runs · tab completes · esc closes]
before the scan | moved | Backspace | "/r" | - | release-notes@0 of 39 [↵ runs · tab completes · esc closes]
after both | none | Enter | "" | claude /onf | closed
after both | none | Tab | "/onf " | - | closed
after both | none | ↓ | "/onf" | - | config@0 of 2 [↵ runs · tab completes · esc closes]
after both | none | ↑ | "/onf" | - | update-config@1 of 2 [↵ runs · tab completes · esc closes]
after both | none | Esc | "/onf" | - | closed
after both | none | click | "/update-config " | - | closed
after both | none | letter | "/onfs" | - | closed
after both | none | Backspace | "/on" | - | team-onboarding@0 of 12 [↵ runs · tab completes · esc closes]
after both | default | Enter | "" | pane /release-notes | closed
after both | default | Tab | "/release-notes " | - | closed
after both | default | ↓ | "/re" | - | rename@1 of 21 [↵ runs · tab completes · esc closes]
after both | default | ↑ | "/re" | - | bug (share)@20 of 21 [↵ or tab completes · esc closes]
after both | default | Esc | "/re" | - | closed
after both | default | click | "/rename " | - | closed
after both | default | letter | "/res" | - | restart@0 of 5 [↵ runs · tab completes · esc closes]
after both | default | Backspace | "/r" | - | release-notes@0 of 70 [↵ runs · tab completes · esc closes]
after both | moved | Enter | "/bug " | - | closed
after both | moved | Tab | "/bug " | - | closed
after both | moved | ↓ | "/re" | - | release-notes@0 of 21 [↵ runs · tab completes · esc closes]
after both | moved | ↑ | "/re" | - | usage-credits@19 of 21 [↵ opens a terminal · tab completes · esc closes]
after both | moved | Esc | "/re" | - | closed
after both | moved | click | "/security-review " | - | closed
after both | moved | letter | "/res" | - | restart@0 of 5 [↵ runs · tab completes · esc closes]
after both | moved | Backspace | "/r" | - | release-notes@0 of 70 [↵ runs · tab completes · esc closes]
`;

const rows = table =>
  table
    .trim()
    .split('\n')
    .map(line => line.trim());

test('the nine states: what he typed, what is highlighted, what the line under the rows says', async t => {
  const got = [];
  for (const world of Object.keys(WORLDS))
    for (const state of Object.keys(STATES)) {
      const m = await reached(t, world, state);
      got.push(
        `${world} | ${state} | ${STATES[state][world].join(' ')} | ${looks(m)}`
      );
      m.v.session.close();
    }
  assert.deepEqual(got, rows(REACHED));
});

test('the table has a cell for every key in every state in every world', () => {
  const table = rows(TABLE);
  assert.equal(table.length, 72);
  assert.deepEqual(
    table.map(line => line.split(' | ').slice(0, 3).join(' | ')),
    CELLS.map(c => c.join(' | '))
  );
  assert.equal(Object.keys(PRESS).length, 8);
});

for (const world of Object.keys(WORLDS))
  test(`every key in every state, ${world}`, async t => {
    const table = rows(TABLE);
    for (const [index, [w, state, key]] of CELLS.entries()) {
      if (w !== world) continue;
      const got = await cell(t, world, state, key);
      assert.equal(lineOf(world, state, key, got), table[index]);
    }
  });
