// tools/test.sh node test/term26-scan.test.mjs
// 26Q1 and 26H11: what the pane says of a command it does not run is what it knows.
// 26Q1. The scan dropped a command the program switches off for everybody
// (`isEnabled:()=>!1`: 2.1.331's /version, /wellbeing, /pause-memory) and said nothing
// of it; Claude Code answers such a name as "not available here", and the pane said
// "/version runs only in a terminal's Claude Code. /terminal /version opens one…":
// following that ended Claude Code here and opened a terminal that has no such
// command. And "runs only" was a guess for every name the program gates by a function
// (27 of 2.1.331's 45 terminal names; /update is one). Now the helper says the names
// it dropped as off and which commands are gated (test/test_term26_scan.py); the pane
// says nothing of a terminal for an off name, "may run in a terminal's Claude Code"
// for a name it has no row of or a gated one, and marks a gated row "terminal?".
// 26H11. Before the program is read the pane went by 2.1.327's table: "/doctor" and
// Enter ended Claude Code here and opened a terminal, and 2.1.331 runs /doctor
// headless. The table holds only what is a terminal's in every version seen; any
// other name goes to Claude Code as typed.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { PROGRAM, scans, terminalPane } from './stubs/term24.mjs';

const { IN_TERMINAL, MAY_BE_TERMINAL, scanned, switchedOff } =
  await import('../mod/builtins.js');
const { TERMINAL_ONLY } = await import('../mod/commands.js');

const golden = name =>
  readFileSync(new URL(`./golden/${name}`, import.meta.url), 'utf8');
// What builtins.py answers of the real 2.1.331, and what a headless 2.1.331 said at
// its start and to "/ship" (recorded 2026-11-24).
const REAL = JSON.parse(golden('scan-2.1.331.json'));
const RECORDED = golden('ship-2.1.331.jsonl')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const START = RECORDED.filter(
  d => d.subtype === 'init' || d.subtype === 'commands_changed'
);
const REFUSAL = RECORDED.find(d => d.type === 'assistant');

// Claude Code's answer that the command is not available in a headless session, in
// the words 2.1.331 has for every name but four.
function unavailable(name) {
  const text = `/${name} isn't available in this environment.`;
  const line = structuredClone(REFUSAL);
  line.message.content[0].text = text;
  line.local_command_source = `<local-command-stdout>${text}</local-command-stdout>`;
  line.local_command_outcome = { kind: 'unavailable_headless' };
  return line;
}

const command = (name, more = {}) => ({
  name,
  aliases: [],
  kind: 'local-jsx',
  description: `says ${name}`,
  hint: '',
  availability: null,
  ...more,
});
const KNOWN = {
  version: '2.1.331',
  commands: [
    command('theme'),
    command('radio'),
    command('advisor', { gated: true }),
    command('restart', { aliases: ['update'], gated: true }),
  ],
  off: ['version', 'wellbeing', 'breaks', 'pause-memory'],
};
const may = line =>
  `/${line.slice(1).split(' ')[0]} may run in a terminal's Claude Code. /terminal ${line} opens one on this conversation with that typed, for you to press Enter there.`;
const only = line =>
  `/${line.slice(1).split(' ')[0]} runs only in a terminal's Claude Code. /terminal ${line} opens one on this conversation with that typed, for you to press Enter there.`;

// His "/" line by his own Enter in a pane whose Claude Code started as the recorded
// one did; then (after `between`) Claude Code's word that it is not available here.
// What the pane's line says a second later.
async function answered(t, typed, known, between = () => {}) {
  const m = await terminalPane(t, { known });
  for (const d of START) logged(m.v, m.cx, 'c', d);
  m.type(typed);
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), [`user ${typed}`], 'it went to Claude Code');
  assert.deepEqual(m.app, [], 'no terminal');
  between(m);
  logged(m.v, m.cx, 'c', unavailable(typed.slice(1).split(' ')[0]));
  await m.seconds(1);
  return m;
}

// -- 26Q1: a name the program switches off ------------------------------------------------

for (const typed of ['/version', '/wellbeing', '/breaks', '/pause-memory'])
  test(`26Q1: "${typed}", which the program switches off for everybody: Claude Code's own sentence stands, the pane says nothing of a terminal`, async t => {
    const m = await answered(t, typed, KNOWN);
    assert.equal(m.line(), null);
    assert.equal(
      m.v.session.state.items.at(-1).text,
      `${typed} isn't available in this environment.`
    );
    await m.seconds(5);
    assert.equal(m.line(), null, 'nor later');
  });

test('26Q1: the names come with the reading of the program, by the way the pane reads it', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, { ...REAL, binary: '/x/claude', cached: false, ms: 300 });
  for (const d of START) logged(m.v, m.cx, 'c', d);
  await m.seconds(2);
  await m.over();
  assert.equal(m.scans.length, 1);
  assert.deepEqual(
    [...m.of.off].sort(),
    [
      'break-reminder',
      'breaks',
      'downtime',
      'memory-pause',
      'pause-memory',
      'toggle-memory',
      'version',
      'wellbeing',
    ],
    "2.1.331's three, by every name of theirs"
  );
  m.type('/version');
  await m.enter();
  await m.over();
  assert.deepEqual(
    m.asked().filter(a => a.startsWith('user')),
    ['user /version']
  );
  logged(m.v, m.cx, 'c', unavailable('version'));
  await m.seconds(1);
  assert.equal(m.line(), null);
});

test('26Q1: a reading that says no such list (a helper of before, a kept answer) switches nothing off', async t => {
  const m = await answered(t, '/version', { ...KNOWN, off: undefined });
  assert.equal(
    m.line(),
    may('/version'),
    'all the pane knows is Claude Code’s word'
  );
});

test('26Q1: what stands where the list is expected is taken only as names a person can type, sixty-four at most', () => {
  assert.deepEqual(
    switchedOff({ off: ['version', 'version', 'pause-memory'] }),
    ['version', 'pause-memory']
  );
  for (const odd of [
    undefined,
    null,
    {},
    { off: 'version' },
    { off: { 0: 'version' } },
    { off: 7 },
  ])
    assert.deepEqual(switchedOff(odd), [], JSON.stringify(odd));
  assert.deepEqual(
    switchedOff({
      off: [
        'ok',
        7,
        null,
        'Not A Name',
        'a\nb',
        '',
        ['x'],
        { name: 'y' },
        'x'.repeat(200),
        'fine-1',
      ],
    }),
    ['ok', 'fine-1']
  );
  const many = Array.from({ length: 300 }, (_, i) => `off${i}`);
  assert.deepEqual(switchedOff({ off: many }), many.slice(0, 64));
});

// -- 26Q1: "may", where the pane does not know ---------------------------------------------

test('26Q1: a name the program\'s list does not have (a hidden one): "may run", no more', async t => {
  const m = await answered(t, '/heapdump now', KNOWN);
  assert.equal(m.line(), may('/heapdump now'));
  assert.equal(m.v.failed.news, true, 'news, not a failure');
});

test('26Q1: the program is read after his Enter and gives the name as a command nothing gates: "runs only", which the pane now knows', async t => {
  const m = await answered(t, '/radio', null, m => {
    m.of.commands = scanned(KNOWN);
    m.of.known = true;
  });
  assert.equal(m.line(), only('/radio'));
});

test('26Q1: …and gives it as a command a function gates: "may run"', async t => {
  const m = await answered(t, '/advisor', null, m => {
    m.of.commands = scanned(KNOWN);
    m.of.known = true;
  });
  assert.equal(m.line(), may('/advisor'));
});

test('26Q1: the row of a gated command is marked "terminal?", and Enter on it opens the terminal as on any other', async t => {
  const m = await terminalPane(t, { known: KNOWN });
  for (const d of START) logged(m.v, m.cx, 'c', d);
  const marks = Object.fromEntries(
    m.c
      .commands()
      .filter(c => c.order === 9)
      .map(c => [c.name, c.source])
  );
  assert.deepEqual(marks, {
    theme: IN_TERMINAL,
    radio: IN_TERMINAL,
    advisor: MAY_BE_TERMINAL,
    // (The program's `restart` under the name nobody else has: scan25-alias.)
    update: MAY_BE_TERMINAL,
  });
  assert.equal(MAY_BE_TERMINAL, 'terminal?');
  m.type('/advisor');
  await m.enter();
  await m.over();
  assert.equal(m.ran('terminal.open').length, 1);
  assert.deepEqual(
    m.asked().filter(a => a.startsWith('user')),
    []
  );
});

test('26Q1: a row says "gated" only where the helper said so', () => {
  const rows = scanned({
    commands: [
      command('a', { gated: true }),
      command('b', { gated: false }),
      command('c', { gated: 'yes' }),
      command('d', { gated: 1 }),
      command('e'),
    ],
  });
  assert.deepEqual(
    rows.map(row => [row.name, row.gated]),
    [
      ['a', true],
      ['b', undefined],
      ['c', undefined],
      ['d', undefined],
      ['e', undefined],
    ]
  );
  assert.equal('gated' in rows[4], false);
});

test('26Q1: the real 2.1.331: its /update is a gated row, its /version no row at all', async t => {
  const m = await terminalPane(t, { known: REAL });
  for (const d of START) logged(m.v, m.cx, 'c', d);
  const state = m.v.session.state;
  assert.equal(m.of.named('update', state)?.source, MAY_BE_TERMINAL);
  assert.equal(m.of.named('theme', state)?.source, IN_TERMINAL);
  for (const name of ['version', 'wellbeing', 'pause-memory']) {
    assert.equal(m.of.named(name, state), null, name);
    assert.equal(m.of.off.has(name), true, name);
  }
});

// -- 26H11: the table of before the program is read ------------------------------------------

test("26H11: every name of the table is a terminal's in 2.1.331 too: the program has it, and its headless start does not", async t => {
  const m = await terminalPane(t, { known: REAL });
  for (const d of START) logged(m.v, m.cx, 'c', d);
  const state = m.v.session.state;
  const not = [...TERMINAL_ONLY].filter(name => !m.of.named(name, state));
  assert.deepEqual(not, []);
  for (const name of ['doctor', 'checkup', 'vim'])
    assert.equal(TERMINAL_ONLY.has(name), false, name);
});

for (const typed of ['/doctor', '/checkup', '/vim', '/doctor now'])
  test(`26H11: "${typed}" and Enter before the program is read: to Claude Code as typed, and it stays here`, async t => {
    const m = await terminalPane(t, { known: null });
    m.type(typed);
    await m.enter();
    await m.over();
    assert.deepEqual(m.asked(), [`user ${typed}`]);
    assert.deepEqual(m.app, [], 'no terminal was asked for');
    assert.equal(m.v.session.handedOff, false);
    assert.equal(m.line(), null);
  });

test("26H11: …and a name that is a terminal's in every version still opens one there", async t => {
  const m = await terminalPane(t, { known: null });
  m.type('/theme');
  await m.enter();
  await m.over();
  assert.equal(m.ran('terminal.open').length, 1);
  assert.deepEqual(
    m.asked().filter(a => a.startsWith('user')),
    []
  );
});

test("26H11: what Claude Code answers to such a name says where it runs: the pane's line follows its word", async t => {
  // (A version that does not run /vim headless either would say so: then "may run".)
  const m = await answered(t, '/vim', null);
  assert.equal(m.line(), may('/vim'));
  assert.equal(PROGRAM.version, '2.1.331');
});
