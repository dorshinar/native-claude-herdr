// tools/test.sh node test/term24b-kills.test.mjs
// What the tests lens found alive in the terminal's commands (pass 24, second wave:
// /tmp/mc-p24-t/table.tsv, area term24): one test for each a person could meet. Each
// test's name says the mutant it kills (its id there); the ledger's "Left by term24b"
// has the table.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { PROGRAM, scans, terminalPane } from './stubs/term24.mjs';

const { IN_TERMINAL, keysFor, scanned } = await import('../mod/builtins.js');

const third = m => m.c.commands().filter(c => c.source === IN_TERMINAL);
const woken = m =>
  m.side.asked.filter(a => a.op === 'restart' || a.verb === 'ensure');
const SAID =
  "Nothing started. Claude Code's built-in /later doesn't start in this kind of session. Run claude in a terminal, and type it there.";
// Claude Code's answer to a command it does not start (2.1.331): in Claude's name,
// marked as a command's, with its own word of what the answer is (the recorded line:
// test/golden/ship-2.1.331.jsonl; the pane's hint goes by that word).
const answer = text => ({
  type: 'assistant',
  message: {
    id: 'm1',
    model: '<synthetic>',
    role: 'assistant',
    content: [{ type: 'text', text }],
  },
  local_command_source: `<local-command-stdout>${text}</local-command-stdout>`,
  local_command_outcome: { kind: 'unavailable_headless' },
});

// -- the scan ----------------------------------------------------------------------------

test('B04: a command keeps eight of its other names, and no ninth', () => {
  const aliases = Array.from({ length: 12 }, (_, i) => `alias${i}`);
  const [row] = scanned({ commands: [{ name: 'many', aliases }] });
  assert.deepEqual(row.aliases, aliases.slice(0, 8));
});

test('B10: a reading that failed is no answer, whatever it printed: no rows, and it is asked again', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, n =>
    n === 1
      ? { code: 1, stdout: JSON.stringify(PROGRAM), stderr: 'Traceback' }
      : PROGRAM
  );
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(2);
  await m.over();
  assert.equal(m.scans.length, 1);
  assert.deepEqual(third(m), []);
  await m.seconds(61);
  await m.over();
  assert.equal(m.scans.length, 2);
  assert.equal(third(m).length, 4);
});

test('B11: a capital Z is typed as any capital', () => {
  assert.deepEqual(keysFor('/Zed AZ').keys, [
    '/',
    'shift+z',
    'e',
    'd',
    'space',
    'shift+a',
    'shift+z',
  ]);
});

test('B32: three askings without an answer are three for that version: the next version is asked at once, and has three of its own', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, n => (n <= 4 ? new Error('unreachable') : PROGRAM));
  m.v.session.state.session.version = '2.1.330';
  await m.seconds(500);
  await m.over();
  assert.equal(m.scans.length, 3);
  assert.deepEqual(third(m), []);
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(2);
  await m.over();
  assert.equal(m.scans.length, 4);
  assert.deepEqual(m.scans[3].args, ['--version', '2.1.331']);
  assert.deepEqual(third(m), []);
  // (Its first asking got no answer either: asked again a minute later.)
  await m.seconds(61);
  await m.over();
  assert.equal(m.scans.length, 5);
  assert.equal(third(m).length, 4);
});

test("B33 (24T6): an answer for a version the conversation runs no more does not land; that version's own is asked next", async t => {
  const m = await terminalPane(t, { known: null });
  const out = [];
  scans(m, () => new Promise(resolve => out.push(resolve)));
  m.v.session.state.session.version = '2.1.330';
  await m.seconds(1);
  await m.over();
  assert.equal(m.scans.length, 1);
  // Another Claude Code started meanwhile (an update): the first reading comes now.
  m.v.session.state.session.version = '2.1.331';
  out[0]({
    version: '2.1.330',
    commands: [{ name: 'gone-in-331', aliases: [], description: 'old' }],
  });
  await m.over();
  assert.deepEqual(third(m), [], "the older program's commands are not shown");
  assert.equal(m.of.known, false);
  await m.seconds(1);
  await m.over();
  assert.equal(m.scans.length, 2);
  assert.deepEqual(m.scans[1].args, ['--version', '2.1.331']);
  out[1](PROGRAM);
  await m.over();
  assert.deepEqual(
    third(m).map(c => c.name),
    ['ship', 'doctor', 'theme', 'bug']
  );
});

// -- the hint ----------------------------------------------------------------------------

test("B40: the words in a line that is no command's answer say nothing: the daemon's own error that quotes them", async t => {
  const m = await terminalPane(t);
  m.type('/later');
  await m.enter();
  await m.over();
  logged(m.v, m.cx, 'b', { type: 'error', text: SAID });
  await m.seconds(3);
  assert.ok(!String(m.line() ?? '').includes('/terminal'), String(m.line()));
});

test('B41: his line of two lines cannot be typed into a prompt: no hint that /terminal would', async t => {
  const m = await terminalPane(t);
  m.put('/later one\ntwo');
  await m.c.submit(m.cx, { person: true });
  await m.over();
  assert.deepEqual(m.asked(), ['user /later one\ntwo']);
  logged(m.v, m.cx, 'c', answer(SAID));
  await m.seconds(3);
  assert.equal(m.line(), null);
});

test('24W6: a line with a character the pane cannot type there: the hint says so, and promises no typing', async t => {
  for (const [typed, odd] of [
    ['/later:steward now', ':'],
    ['/a_b', '_'],
    ['/later #12', '#'],
  ]) {
    const m = await terminalPane(t);
    m.type(typed);
    await m.enter();
    await m.over();
    logged(m.v, m.cx, 'c', answer(SAID));
    await m.seconds(1);
    const name = typed.slice(1).split(' ')[0];
    assert.equal(
      m.line(),
      // ("may run", 26Q1: a name the pane has no row of.)
      `/${name} may run in a terminal's Claude Code. /terminal ${typed} opens one on this conversation; the line has a character the pane cannot type there (${odd}): type it there yourself.`
    );
    assert.equal(m.v.failed.news, true);
  }
});

test("P10: a line nobody pressed Enter on is nobody's line: no hint for it", async t => {
  const m = await terminalPane(t);
  m.put('/later');
  await m.c.submit(m.cx, { person: false });
  await m.over();
  assert.deepEqual(m.asked(), ['user /later']);
  logged(m.v, m.cx, 'c', answer(SAID));
  await m.seconds(3);
  assert.equal(m.line(), null);
});

// -- coming back -------------------------------------------------------------------------

async function inTerminal(t, typed = '/terminal') {
  const m = await terminalPane(t);
  m.type(typed);
  await m.enter();
  await m.over();
  assert.equal(m.v.session.handedOff, true);
  return m;
}

test('B44 (24T6): two looks that miss the terminal, not in a row, are no end', async t => {
  const m = await inTerminal(t);
  m.looked();
  await m.seconds(2);
  const kept = m.terminals.splice(0);
  await m.seconds(1);
  m.terminals.push(...kept);
  await m.seconds(1);
  m.terminals.splice(0);
  await m.seconds(1);
  m.terminals.push(...kept);
  await m.seconds(4);
  await m.over();
  assert.deepEqual(woken(m), []);
  // Two in a row are.
  m.terminals.splice(0);
  await m.seconds(3);
  await m.over();
  assert.equal(woken(m).length, 1);
});

test('B43: a pane that shows a recording, and one whose conversation was closed, take nothing back', async t => {
  for (const how of ['recorded', 'closed', 'fixture']) {
    const m = await inTerminal(t);
    m.looked();
    await m.seconds(2);
    if (how === 'recorded') m.v.session.recorded = true;
    if (how === 'closed') m.v.session.closed = true;
    if (how === 'fixture') m.v.p = { ...m.v.p, fixture: 'permission.jsonl' };
    m.ended();
    await m.seconds(5);
    await m.over();
    assert.deepEqual(woken(m), [], how);
  }
});

// -- the hand-over -----------------------------------------------------------------------

test("C15: after the hand-over the pane is at the conversation's end, wherever he had scrolled to", async t => {
  const m = await terminalPane(t);
  m.v.pos.following = false;
  m.type('/terminal');
  await m.enter();
  await m.over();
  assert.equal(m.v.pos.following, true);
  // (Not where nothing ended here: no conversation yet.)
  const none = await terminalPane(t, { id: null });
  none.v.pos.following = false;
  none.type('/terminal');
  await none.enter();
  await none.over();
  assert.equal(none.v.pos.following, false);
});

test('P01: a line Claude Code knows by two words ("/ship high" is its "ship:high") goes to it, not to a terminal', async t => {
  const m = await terminalPane(t);
  m.v.session.state.commands = [
    { name: 'ship:high', description: 'a plugin skill' },
  ];
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['user /ship high']);
  assert.deepEqual(m.app, []);
});

test('P07 (24T6): a refusal that comes late does not put his line over what he typed meanwhile', async t => {
  let stopped = null;
  const m = await terminalPane(t, {
    far: { ops: { stop: () => new Promise(resolve => (stopped = resolve)) } },
  });
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.equal(m.c.text(), '');
  assert.ok(stopped, 'the hand-over is under way');
  m.type('typed meanwhile');
  stopped({ ok: true, gone: false });
  await m.over();
  assert.equal(m.c.text(), 'typed meanwhile');
  assert.equal(
    m.line(),
    // (25W6: his line is not in the box, where he typed since: it is kept for ↑.)
    'Not opened in a terminal: Claude Code is still running here. Your line is kept: ↑ in an empty box brings it back.'
  );
  assert.deepEqual(m.app, []);
});

test('P14: a line the pane said before is not left standing over a terminal that opened', async t => {
  const m = await terminalPane(t);
  m.v.error = 'Something said earlier';
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.equal(m.ran('terminal.open').length, 1);
  assert.equal(m.line(), null);
});
