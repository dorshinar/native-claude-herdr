// tools/test.sh node test/term24-cut.test.mjs
// 24T23, the pane's half. builtins.py says "reason" where it could not read the program
// or where its time cut the reading short (a loaded machine: the program is 380 MB). The
// pane took such an answer as the program's list, known for the pane's life: no row of
// the third group, or half of them, until Claude Code's next version. An answer with a
// reason is an asking that failed: asked again by the rule that is there (a minute
// later, three times in all); what it did read stands meanwhile.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PROGRAM, scans, terminalPane } from './stubs/term24.mjs';

const { IN_TERMINAL } = await import('../mod/builtins.js');

const third = m =>
  m.c
    .commands()
    .filter(c => c.source === IN_TERMINAL)
    .map(c => c.name);
const CUT = 'the reading took too long: the rest was not read';
const some = (...names) => ({
  version: '2.1.331',
  commands: PROGRAM.commands.filter(c => names.includes(c.name)),
  reason: CUT,
});

async function asked(t, answer) {
  const m = await terminalPane(t, { known: null });
  scans(m, answer);
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(5);
  await m.over();
  return m;
}

test('a reading cut short with no command: asked again a minute later, and that answer is the list', async t => {
  const m = await asked(t, n => (n === 1 ? some() : PROGRAM));
  assert.equal(m.scans.length, 1);
  assert.deepEqual(third(m), []);
  assert.equal(m.line(), null, 'nothing is said of it');
  await m.seconds(50);
  await m.over();
  assert.equal(m.scans.length, 1, 'not before its minute');
  await m.seconds(10);
  await m.over();
  assert.equal(m.scans.length, 2);
  assert.deepEqual(third(m), ['ship', 'doctor', 'theme', 'bug']);
  // (Known now: asked no more.)
  await m.seconds(400);
  await m.over();
  assert.equal(m.scans.length, 2);
});

for (const [what, answer] of [
  ['the reading took too long', some()],
  [
    'the program could not be read',
    { commands: [], reason: '/x/claude could not be read: Permission denied' },
  ],
  ['claude was not found', { commands: [], reason: 'claude was not found' }],
])
  test(`a reason and no command at each asking (${what}): three askings in all, then no more`, async t => {
    const m = await asked(t, answer);
    assert.equal(m.scans.length, 1);
    await m.seconds(60);
    await m.over();
    assert.equal(m.scans.length, 2);
    await m.seconds(60);
    await m.over();
    assert.equal(m.scans.length, 3);
    await m.seconds(3000);
    await m.over();
    assert.equal(m.scans.length, 3);
    assert.deepEqual(third(m), []);
    assert.equal(m.line(), null);
  });

test('a reading cut short that had some commands: they are listed, it is asked again, and the whole list takes their place', async t => {
  const m = await asked(t, n => (n === 1 ? some('ship', 'theme') : PROGRAM));
  assert.deepEqual(third(m), ['ship', 'theme']);
  const drawn = m.cx.notified;
  await m.seconds(60);
  await m.over();
  assert.equal(m.scans.length, 2);
  assert.deepEqual(third(m), ['ship', 'doctor', 'theme', 'bug']);
  assert.ok(m.cx.notified > drawn, 'the pane is drawn again with them');
  await m.seconds(400);
  await m.over();
  assert.equal(m.scans.length, 2);
});

test('a later reading that was cut sooner takes nothing away, one that came further is taken', async t => {
  const m = await asked(t, n =>
    n === 1
      ? some('ship', 'doctor')
      : n === 2
        ? some('ship')
        : some('ship', 'doctor', 'theme')
  );
  assert.deepEqual(third(m), ['ship', 'doctor']);
  await m.seconds(60);
  await m.over();
  assert.equal(m.scans.length, 2);
  assert.deepEqual(third(m), ['ship', 'doctor']);
  await m.seconds(60);
  await m.over();
  assert.equal(m.scans.length, 3);
  assert.deepEqual(third(m), ['ship', 'doctor', 'theme']);
  // (Three askings for a version, as for any asking that fails.)
  await m.seconds(3000);
  await m.over();
  assert.equal(m.scans.length, 3);
});

test('the twin: an answer with commands and no reason is known at once', async t => {
  const m = await asked(t, PROGRAM);
  await m.seconds(3000);
  await m.over();
  assert.equal(m.scans.length, 1);
  assert.deepEqual(third(m), ['ship', 'doctor', 'theme', 'bug']);
});
