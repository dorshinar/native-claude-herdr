// tools/test.sh node test/scan25-alias.test.mjs
// 25Q3. The program has a command `restart` (another name: `update`) that runs only in
// its terminal; the pane has a /restart of its own (it starts the pane's Claude Code
// again). A command of the program whose NAME the pane has was dropped from the list
// whole, its other names with it: "/update" had no row, went to the headless Claude
// Code as typed, and came back as an unknown command. Now such a command keeps the
// names nobody else has as a row: it says whose command it is, and Enter opens the
// terminal with that name typed.
// Not for a command whose name the RUNNING Claude Code said: that one runs it under
// its other names too (they stay Claude Code's, as before).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { terminalPane } from './stubs/term24.mjs';

const { commandNamed } = await import('../mod/commands.js');
const { IN_TERMINAL, MAY_BE_TERMINAL } = await import('../mod/builtins.js');

const golden = name =>
  readFileSync(new URL(`./golden/${name}`, import.meta.url), 'utf8');
// What builtins.py answers of the real 2.1.331, and what a headless 2.1.331 said at its
// start (recorded): its names, its skills, its list with their other names.
const REAL = JSON.parse(golden('scan-2.1.331.json'));
const START = golden('ship-2.1.331.jsonl')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line))
  .filter(d => d.subtype === 'init' || d.subtype === 'commands_changed');
const VERTEX = { apiProvider: 'vertex' };

const command = (name, aliases, more = {}) => ({
  name,
  aliases,
  kind: 'local-jsx',
  description: '',
  hint: '',
  availability: null,
  ...more,
});
const program = (...commands) => ({ version: '2.1.331', commands });
// (Both marks of the third group: 26Q1, a gated command's row says "terminal?".)
const third = m =>
  m.c
    .commands()
    .filter(c => c.source === IN_TERMINAL || c.source === MAY_BE_TERMINAL);
const rowOf = (m, name) => third(m).find(c => c.name === name) ?? null;

async function real(t) {
  const m = await terminalPane(t, { known: REAL });
  for (const d of START) logged(m.v, m.cx, 'c', d);
  return m;
}

test("the program's `restart` beside the pane's /restart: its other name /update is a row that says whose it is", async t => {
  const m = await real(t);
  assert.ok(commandNamed('restart'), 'the pane has a /restart of its own');
  assert.equal(commandNamed('update'), undefined);
  const its = REAL.commands.find(c => c.name === 'restart');
  assert.deepEqual(its.aliases, ['update']);
  assert.deepEqual(rowOf(m, 'update'), {
    name: 'update',
    aliases: [],
    description: "Claude Code's own /restart",
    hint: '',
    availability: null,
    // (26Q1: 2.1.331 gates its `restart` by a function: the row's mark promises no
    // more than "terminal?".)
    gated: true,
    source: MAY_BE_TERMINAL,
    order: 9,
  });
  // No second row of /restart: that name is the pane's.
  assert.equal(rowOf(m, 'restart'), null);
  assert.deepEqual(
    m.c
      .commands()
      .filter(c => c.name === 'restart')
      .map(c => c.source),
    ['pane']
  );
  assert.equal(m.of.named('update', m.v.session.state)?.name, 'update');
  assert.equal(m.of.named('restart', m.v.session.state), null);
});

test('"/update" and Enter: the terminal opens with /update typed, not sent', async t => {
  const m = await real(t);
  m.type('/update');
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['status', 'stop']);
  assert.equal(m.ran('terminal.open').length, 1);
  assert.equal(m.line(), null);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc(), [['keys', 't9', '/', 'u', 'p', 'd', 'a', 't', 'e']]);
});

test("the row says the command's own words where the program has some, and takes what the command takes", async t => {
  const m = await terminalPane(t, {
    known: program(
      command('config', ['settings', 'prefs', 'knobs'], {
        description: 'Open the settings panel',
        hint: '[key]',
        availability: ['claude-ai'],
      })
    ),
  });
  assert.ok(commandNamed('config') && commandNamed('settings'));
  // (The first name nobody has is the row's; the others are its other names.)
  assert.deepEqual(third(m), [
    {
      name: 'prefs',
      aliases: ['knobs'],
      description: "Claude Code's own /config: Open the settings panel",
      hint: '[key]',
      availability: ['claude-ai'],
      source: IN_TERMINAL,
      order: 9,
    },
  ]);
  for (const name of ['prefs', 'knobs'])
    assert.equal(m.of.named(name, m.v.session.state)?.name, 'prefs', name);
  for (const name of ['config', 'settings'])
    assert.equal(m.of.named(name, m.v.session.state), null, name);
  // The login the command needs is the row's: refused on Vertex, nothing ends.
  m.v.session.state.session.account = VERTEX;
  m.type('/knobs');
  m.c.escape(m.cx);
  await m.enter();
  await m.over();
  assert.equal(
    m.line(),
    '/knobs needs a claude.ai login; this conversation has none.'
  );
  assert.deepEqual(m.app, []);
});

test('a long description keeps the row one capped line', async t => {
  const m = await terminalPane(t, {
    known: program(
      command('config', ['prefs'], { description: 'x'.repeat(400) })
    ),
  });
  const [its] = third(m);
  assert.ok(its.description.startsWith("Claude Code's own /config: xxx"));
  assert.ok(its.description.length <= 200, String(its.description.length));
});

test("a command with no name left over has no row: every other name of it is the pane's too", async t => {
  const m = await terminalPane(t, {
    known: program(
      command('config', ['settings']),
      command('exit', ['quit']),
      command('hooks', [])
    ),
  });
  assert.deepEqual(third(m), []);
});

test('a command whose name the running Claude Code said keeps no row: it runs its other names itself, and they go to it', async t => {
  const m = await terminalPane(t, {
    known: program(command('doctor', ['checkup']), command('later', ['soon'])),
  });
  // By its list, by a skill's name, by a name of the start: each is Claude Code's word.
  for (const said of [
    { commands: [{ name: 'doctor', description: 'live' }] },
    { session: { skills: ['doctor'] } },
    { session: { slashNames: ['doctor'] } },
  ]) {
    const state = m.v.session.state;
    state.commands = said.commands ?? [];
    state.session.skills = said.session?.skills ?? [];
    state.session.slashNames = said.session?.slashNames ?? [];
    assert.deepEqual(
      third(m).map(c => c.name),
      ['later'],
      JSON.stringify(said)
    );
    assert.equal(m.of.named('checkup', state), null, JSON.stringify(said));
  }
  m.type('/checkup');
  m.c.escape(m.cx);
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['user /checkup']);
  assert.deepEqual(m.app, []);
  // …also where the pane has that name as well (/config: the pane's sheet, and a
  // command the headless Claude Code names in its start).
  const both = await terminalPane(t, {
    known: program(command('config', ['prefs'])),
  });
  both.v.session.state.session.slashNames = ['config'];
  assert.deepEqual(third(both), []);
});

test("another name that is another command's own name is that command's row, not a second one", async t => {
  const m = await terminalPane(t, {
    known: program(
      command('config', ['later', 'prefs']),
      command('later', [], { description: 'The real /later' })
    ),
  });
  assert.deepEqual(
    third(m).map(c => [c.name, c.description]),
    [
      ['prefs', "Claude Code's own /config"],
      ['later', 'The real /later'],
    ]
  );
  assert.equal(
    m.of.named('later', m.v.session.state).description,
    'The real /later'
  );
});
