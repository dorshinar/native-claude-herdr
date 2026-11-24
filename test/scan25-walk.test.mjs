// tools/test.sh node test/scan25-walk.test.mjs
// Where each command of Claude Code's own program goes, typed in the pane: the walk of
// pass 25's protocol lens (stubs/scan25-walk.mjs says what is real in it and what its
// oracle knows). For the real 115 names and 26 other names of 2.1.331, in a pane whose
// Claude Code started as the recorded one did, on five logins, by Enter with the "/"
// list closed and on the list's pick:
//   - a name goes to exactly one of: the pane, Claude Code, a terminal, a refusal;
//   - where a person expects it (the pane's own; what the running Claude Code said it
//     has; the program's other commands in a terminal, unless the program offers the
//     command to none of this login's kinds);
//   - the list and Enter never disagree, and no name is lost.
// Every fault planted below is found by the same runs.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ACCOUNTS,
  NAMES,
  OTHER_NAMES,
  PLANTS,
  REAL,
  STARTS,
  TYPED,
  walk,
} from './stubs/scan25-walk.mjs';

const tally = routes => {
  const out = {};
  for (const went of routes.values()) out[went] = (out[went] ?? 0) + 1;
  return out;
};

test('what is walked: the 115 names and 26 other names of 2.1.331, and what its recorded start said', () => {
  assert.equal(REAL.version, '2.1.331');
  assert.equal(NAMES.length, 115);
  assert.equal(OTHER_NAMES.length, 26);
  // ("routines" is a command's name and another name of /schedule.)
  assert.equal(TYPED.length, 140);
  assert.equal(STARTS.init.said.size, 44);
  // (…its list: one more name, a plugin's, and ten other names.)
  assert.equal(STARTS.start.said.size, 55);
  assert.deepEqual(Object.keys(ACCOUNTS), [
    'claude.ai',
    'vertex',
    'key',
    'profile',
    'unsaid',
  ]);
});

// Where the 140 go once Claude Code's list is there, by the login. (The pane's 50 and
// Claude Code's 26 are the same for every login; of the 64 others a login is refused
// what the program offers to none of its kinds.)
const WENT = {
  'claude.ai': { pane: 50, claude: 26, terminal: 64 },
  vertex: { pane: 50, claude: 26, terminal: 50, refused: 14 },
  key: { pane: 50, claude: 26, terminal: 51, refused: 13 },
  profile: { pane: 50, claude: 26, terminal: 55, refused: 9 },
  unsaid: { pane: 50, claude: 26, terminal: 55, refused: 9 },
};
for (const account of Object.keys(ACCOUNTS))
  for (const way of ['closed', 'open'])
    test(`every name, Claude Code's list there, login ${account}, Enter with the list ${way}`, async t => {
      const { flags, routes } = await walk(t, { start: 'start', account, way });
      assert.deepEqual(flags, []);
      assert.deepEqual(tally(routes), WENT[account]);
    });

// Before Claude Code's own list came (its start has named its commands, with no other
// names yet): another name of a command it said by name is still its own.
for (const account of ['vertex', 'claude.ai'])
  test(`every name, before Claude Code's list came, login ${account}, Enter with the list closed`, async t => {
    const { flags } = await walk(t, { start: 'init', account, way: 'closed' });
    assert.deepEqual(flags, []);
  });

// 25Q5, FOUND BY THIS WALK and held here to the letter until it was mended (the ledger:
// "Left by scan25", "Left by term25b2"): in that moment the names of the start are no
// rows of the list yet, and "/doctor" typed whole picked the one row that holds the
// word, the program's /skill-doctor: Enter opened a terminal for it, and Claude Code
// ended here for a name it said it has. The list picks no row for such a word now
// (composer.js `namesOther`), and the walk has nothing to say; the fault is a plant
// below.
for (const account of ['vertex', 'claude.ai'])
  test(`every name, before Claude Code's list came, login ${account}, Enter on the list's pick`, async t => {
    const { flags } = await walk(t, { start: 'init', account, way: 'open' });
    assert.deepEqual(flags, []);
  });

// 25T7: he typed "/" before Claude Code had said a line, and its lines came after.
for (const way of ['closed', 'open'])
  test(`every name, "/" typed before Claude Code's lines came, login vertex, Enter with the list ${way}`, async t => {
    const { flags, routes } = await walk(t, {
      start: 'start',
      account: 'vertex',
      way,
      early: true,
    });
    assert.deepEqual(flags, []);
    assert.deepEqual(tally(routes), WENT.vertex);
  });
test('every name, "/" typed before Claude Code\'s start line came and no list yet, login vertex, Enter with the list closed', async t => {
  const { flags } = await walk(t, {
    start: 'init',
    account: 'vertex',
    way: 'closed',
    early: true,
  });
  assert.deepEqual(flags, []);
});

// -- the walk finds what is planted ----------------------------------------------------------

const planted = (what, run, found) =>
  test(`planted: ${what}: found`, async t => {
    const { flags } = await walk(t, { ...run, plant: PLANTS[what] });
    for (const flag of found)
      assert.ok(
        flags.includes(flag),
        `${flag}\n  not among:\n  ${flags.slice(0, 8).join('\n  ')}`
      );
    return flags;
  });

planted(
  'the reading names no login',
  { start: 'start', account: 'vertex', way: 'closed' },
  [
    'R: /access (closed, start, vertex) went to terminal, a person expects refused',
    'R: /install-slack-app (closed, start, vertex) went to terminal, a person expects refused',
    'R: /use-case (closed, start, vertex) went to terminal, a person expects refused',
    'R: /autofix-pr (closed, start, vertex) went to terminal, a person expects refused',
  ]
);
planted(
  "the pane's name takes the command's other names with it",
  { start: 'start', account: 'vertex', way: 'closed' },
  [
    'T: /update (closed, start, vertex) went to claude, a person expects terminal',
    'LOST: /update (closed, start, vertex): no row of the list has that name',
  ]
);
// (With the list drawn it was worse than a lost name: the pick for "/update" is the
// running Claude Code's /update-config, and Enter sent that.)
planted(
  "the pane's name takes the command's other names with it",
  { start: 'start', account: 'vertex', way: 'open' },
  ['PICK: /update (open, start, vertex): the picked row is /update-config']
);
planted(
  'Enter knows no row of the list',
  { start: 'start', account: 'vertex', way: 'open' },
  [
    'LIST: /theme (open, start, vertex): the picked row /theme (terminal) says terminal, Enter went to claude',
  ]
);
planted(
  'another name of a command Claude Code runs opens a terminal',
  { start: 'init', account: 'vertex', way: 'closed' },
  [
    'L/N: /checkup (closed, init, vertex) went to terminal, a person expects claude',
    'L: /doctor (closed, init, vertex): a name the running Claude Code said it has opened a terminal',
  ]
);
planted(
  'every command is refused for the login',
  { start: 'start', account: 'vertex', way: 'closed' },
  [
    'T: /theme (closed, start, vertex) went to refused, a person expects terminal',
  ]
);

for (const account of ['vertex', 'claude.ai'])
  planted(
    'the list picks its best row for the whole name of another command',
    { start: 'init', account, way: 'open' },
    [
      `PICK: /doctor (open, init, ${account}): the picked row is /skill-doctor`,
      `L: /doctor (open, init, ${account}): a name the running Claude Code said it has opened a terminal`,
    ]
  );
// (Found only by the walk that types "/" first: in the others the rows are first made
// with all of Claude Code's lines there, and the plant changes nothing.)
planted(
  'the rows are made once, never again',
  { start: 'init', account: 'vertex', way: 'closed', early: true },
  [
    'L/N: /doctor (closed, init, vertex) went to terminal, a person expects claude',
    'L: /doctor (closed, init, vertex): a name the running Claude Code said it has opened a terminal',
  ]
);
// (With its list there Enter knows the name is Claude Code's by the list itself: what
// a person sees is the command listed twice, once as the terminal's.)
planted(
  'the rows are made once, never again',
  { start: 'start', account: 'vertex', way: 'open', early: true },
  [
    // ("terminal?": 2.1.331 gates its /doctor by a function, 26Q1.)
    'TWICE: /doctor (open, start, vertex): 2 rows of the list have that name (/doctor, claude; /doctor, terminal?)',
  ]
);
test('…and where no "/" was typed before the lines, that plant changes nothing (why 25T7 walks the other order)', async t => {
  const { flags } = await walk(t, {
    start: 'start',
    account: 'vertex',
    way: 'closed',
    plant: PLANTS['the rows are made once, never again'],
  });
  assert.deepEqual(flags, []);
});

test('every plant has its test', () => {
  assert.deepEqual(Object.keys(PLANTS), [
    'the reading names no login',
    "the pane's name takes the command's other names with it",
    'Enter knows no row of the list',
    'another name of a command Claude Code runs opens a terminal',
    'every command is refused for the login',
    'the list picks its best row for the whole name of another command',
    'the rows are made once, never again',
  ]);
});
