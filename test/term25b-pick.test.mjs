// tools/test.sh node test/term25b-pick.test.mjs
// 25Q5. Enter on the "/" list runs the row that is picked. The pick was the list's best
// row for the word typed, whatever the word: where he had typed the WHOLE name of a
// command that has no row of its own, the best row was another command, and Enter ran
// that one. Before Claude Code's own list has come (its start has named its commands,
// which are no rows yet) "/doctor" and Enter picked the one row that holds the word,
// the program's /skill-doctor, which runs in a terminal: Claude Code ended here and a
// terminal opened with "/skill-doctor", for a name Claude Code had said it has. And
// while the program's commands are not read, "/theme" beside a skill "theme-factory"
// ran the skill.
// The rule (23T1's, kept: Enter takes a pick only where the list is drawn): the list
// picks no row by itself where the word typed is the whole name of a command that
// Enter carries out as typed and its best row is another command's. No row is
// highlighted, Enter does what the name says (as with the list closed), ↓ moves to
// the first row, and Tab takes no row either: his word stands, with a blank (26H6).
// A pick he moved to himself is his.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { REAL, STARTS } from './stubs/scan25-walk.mjs';
import { terminalPane } from './stubs/term24.mjs';

// A pane whose Claude Code has said its start (`init`: the names of its commands and
// skills) and, with `list`, its list of commands too.
async function pane(t, { list = false, known = REAL } = {}) {
  const m = await terminalPane(t, { known });
  t.after(() => m.v.session.close());
  for (const d of list ? STARTS.start.lines : STARTS.init.lines)
    logged(m.v, m.cx, 'c', d);
  return m;
}
const picked = m => {
  const list = m.c.menu();
  return list?.kind === 'slash' && list.pick >= 0
    ? list.items[list.pick].name
    : null;
};
const went = m => ({
  sent: m.asked().filter(a => a.startsWith('user')),
  stops: m.asked().filter(a => a === 'stop').length,
  opened: m.ran('terminal.open').length,
});

test('before Claude Code\'s list came, "/doctor" typed whole: the list is drawn, no row is picked, and Enter sends /doctor to Claude Code', async t => {
  const m = await pane(t);
  assert.ok(STARTS.init.said.has('doctor'));
  m.type('/doctor');
  const list = m.c.menu();
  assert.equal(list?.kind, 'slash');
  assert.deepEqual(
    list.items.map(row => row.name),
    ['skill-doctor']
  );
  assert.equal(picked(m), null);
  // (Nothing of the other row's name behind his word.)
  assert.equal(m.c.ghost(list), '');
  await m.enter();
  await m.over();
  assert.deepEqual(went(m), { sent: ['user /doctor'], stops: 0, opened: 0 });
});

test('…↓ picks the row, and Enter on it is his own choice: the terminal, for /skill-doctor', async t => {
  const m = await pane(t);
  m.type('/doctor');
  m.c.listKey('down', m.cx);
  assert.equal(picked(m), 'skill-doctor');
  await m.enter();
  await m.over();
  assert.deepEqual(went(m), { sent: [], stops: 1, opened: 1 });
  assert.equal(m.ran('terminal.open')[0].argv.at(-2), '--resume');
});

// (It completed to the first row, "/skill-doctor ": 26H6.)
test('…and Tab takes no row either: his word stands, with a blank; after ↓ it completes the row he moved to', async t => {
  const m = await pane(t);
  m.type('/doctor');
  m.c.listKey('tab', m.cx);
  assert.equal(m.c.text(), '/doctor ');
  assert.deepEqual(went(m), { sent: [], stops: 0, opened: 0 });
  m.put('/doctor');
  m.c.listKey('down', m.cx);
  m.c.listKey('tab', m.cx);
  assert.equal(m.c.text(), '/skill-doctor ');
});

test('a word that is no whole name is the list\'s to complete, as it was: "/doct" and Enter runs the picked row', async t => {
  const m = await pane(t);
  m.type('/doct');
  assert.equal(picked(m), 'skill-doctor');
  await m.enter();
  await m.over();
  assert.deepEqual(went(m), { sent: [], stops: 1, opened: 1 });
});

test('once the list is there the name has its own row, and that is the pick', async t => {
  const m = await pane(t, { list: true });
  m.type('/doctor');
  assert.equal(picked(m), 'doctor');
  await m.enter();
  await m.over();
  assert.deepEqual(went(m), { sent: ['user /doctor'], stops: 0, opened: 0 });
});

test('while the program\'s commands are not read: "/theme" beside a skill "theme-factory" opens the terminal for /theme, not the skill', async t => {
  const m = await terminalPane(t, { known: null });
  t.after(() => m.v.session.close());
  logged(m.v, m.cx, 'c', {
    type: 'system',
    subtype: 'commands_changed',
    commands: [
      { name: 'theme-factory', description: 'A skill', argumentHint: '' },
    ],
  });
  m.type('/theme');
  assert.deepEqual(
    m.c.menu()?.items.map(row => row.name),
    ['theme-factory']
  );
  assert.equal(picked(m), null);
  await m.enter();
  await m.over();
  assert.deepEqual(went(m), { sent: [], stops: 1, opened: 1 });
  assert.deepEqual(
    m.hc().length,
    0,
    'the prompt is not up yet: nothing typed so far'
  );
});

test('…and a name nobody has is the list\'s: "/them" there runs the skill', async t => {
  const m = await terminalPane(t, { known: null });
  t.after(() => m.v.session.close());
  logged(m.v, m.cx, 'c', {
    type: 'system',
    subtype: 'commands_changed',
    commands: [
      { name: 'theme-factory', description: 'A skill', argumentHint: '' },
    ],
  });
  m.type('/them');
  assert.equal(picked(m), 'theme-factory');
  await m.enter();
  await m.over();
  assert.deepEqual(went(m), {
    sent: ['user /theme-factory'],
    stops: 0,
    opened: 0,
  });
});

// (Found by the walk's clause "no name is a row twice", test/stubs/scan25-walk.mjs.)
test("a name that is one command's own and another name of a second is the first one's row alone: 2.1.331's \"routines\"", async t => {
  const m = await pane(t, { list: true });
  const real = REAL.commands;
  assert.ok(real.some(c => c.name === 'routines'));
  assert.ok(real.find(c => c.name === 'schedule').aliases.includes('routines'));
  const rows = m.c
    .commands()
    .filter(
      r => r.name === 'routines' || (r.aliases ?? []).includes('routines')
    );
  assert.deepEqual(
    rows.map(r => r.name),
    ['routines']
  );
  assert.equal(m.of.named('routines', m.v.session.state).name, 'routines');
  assert.equal(m.of.named('schedule', m.v.session.state).name, 'schedule');
});

test("the pane's own names and other names keep their rows first: /new is /clear's row", async t => {
  const m = await pane(t, { list: true });
  for (const [typed, row] of [
    ['/new', 'clear'],
    ['/clear', 'clear'],
    ['/settings', 'config'],
    ['/theme', 'theme'],
    ['/checkup', 'doctor'],
  ]) {
    m.type(typed);
    assert.equal(picked(m), row, typed);
    m.put('');
  }
});
