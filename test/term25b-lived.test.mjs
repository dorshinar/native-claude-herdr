// tools/test.sh node test/term25b-lived.test.mjs
// 25T5: the mutants of builtins.js, commands.js and composer.js that lived pass 25's
// tests lens (/tmp/mc-p25-t/table-final.tsv), each as the state a person meets. The
// two of them that 25C2's tests hold (the box's own text, ↑ written out) are in
// test/term25b-doors.test.mjs. And 25T8: what `pane.zoom` does to the keyboard.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { PROGRAM, terminalPane } from './stubs/term24.mjs';
import { world } from './stubs/term25.mjs';

const { HandOver, handOverBegins, handOverOf, heldThere } =
  await import('../mod/builtins.js');

const RECORDED = readFileSync(
  new URL('./golden/ship-2.1.331.jsonl', import.meta.url),
  'utf8'
)
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const START = RECORDED.filter(
  d => d.subtype === 'init' || d.subtype === 'commands_changed'
);
const REFUSAL = RECORDED.find(d => d.type === 'assistant');
const woken = m =>
  m.side.asked.filter(a => a.op === 'restart' || a.verb === 'ensure');
const ALREADY =
  'Not opened in a terminal: this conversation is in one already, and Claude Code still runs there. Go on there, or quit Claude Code there first.';

// s18, builtins.js `hint`: "by an older note".
test('an older "Nothing started" note is not the answer to his next "/" line: the pane says nothing of it', async t => {
  const m = await terminalPane(t, { known: null });
  t.after(() => m.v.session.close());
  for (const d of START) logged(m.v, m.cx, 'c', d);
  // "/ship high": Claude Code says it does not start here, and the pane says how to run it.
  m.type('/ship high');
  await m.enter();
  await m.over();
  logged(m.v, m.cx, 'c', REFUSAL);
  await m.seconds(1);
  // ("may run", 26Q1: the program's commands are not read in this pane.)
  assert.match(m.line(), /^\/ship may run in a terminal's Claude Code\./);
  // His next "/" line, one that Claude Code runs: nothing has answered it yet.
  m.v.error = null;
  m.type('/insights');
  m.c.escape(m.cx);
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked().slice(-1), ['user /insights']);
  await m.seconds(3);
  assert.equal(
    m.line(),
    null,
    'no "/insights may run in a terminal\'s Claude Code"'
  );
});

// o08, commands.js `openInTerminal`: "the door's second look after the stop".
test('a terminal took the conversation while Claude Code was ending here: nothing is opened beside it, and the line is his again', async t => {
  const w = await world(t, { stopMs: 2000 });
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  await w.line('/ship high', '/ship high');
  assert.equal(w.stops, 1);
  // (He started `claude --resume S` in a terminal of his own meanwhile.)
  w.others.push({
    address: 'o9',
    pane: 'po9',
    argv: ['claude', '--resume', 'S'],
    status: 'idle',
    listAt: Date.now() + 500,
    old: false,
    openedAt: Date.now() + 500,
    endAt: Infinity,
    ended: null,
  });
  await w.seconds(4);
  assert.equal(w.m.ran('terminal.open').length, 0);
  assert.equal(w.said(), ALREADY);
  assert.equal(w.box(), '/ship high');
  // (Two had the conversation for a moment by his own doing: his terminal's, and the
  // one that was still ending here. The pane added none.)
  assert.deepEqual(
    w.flags.map(f => f.name),
    ['two']
  );
  assert.equal(w.lives().length, 0);
});

// b11, builtins.js `back`: "another conversation keeps the watch".
test("the watch of a terminal is its conversation's: after /clear the new conversation is in no terminal, at once", async t => {
  const m = await terminalPane(t);
  t.after(() => m.v.session.close());
  m.looked();
  // The conversation S is in a terminal that the clock's looks have seen.
  m.terminals.push({
    address: 't5',
    state: 'live',
    argv: ['claude', '--resume', 'S'],
    status: 'idle',
  });
  logged(m.v, m.cx, 'b', {
    type: 'handed_off',
    to: 'terminal',
    session_id: 'S',
  });
  await m.seconds(2);
  assert.equal(heldThere(m.v), true);
  // Another conversation in this pane (/clear, /resume): nothing was seen of it.
  logged(m.v, m.cx, 'b', { type: 'taken_back' });
  m.v.session.state.session.id = 'B';
  assert.equal(heldThere(m.v), false);
  await m.seconds(1);
  assert.equal(heldThere(m.v), false, 'one look later');
  m.type('/theme');
  m.c.escape(m.cx);
  await m.enter();
  await m.over();
  assert.notEqual(m.line(), ALREADY);
  assert.equal(m.ran('terminal.open').length, 1);
});

// b02, builtins.js `back`: "here, the watch never forgets".
test('a terminal that had the conversation and ended while it was here is forgotten: one the pane never saw later does not end by one look', async t => {
  const m = await terminalPane(t);
  t.after(() => m.v.session.close());
  m.looked();
  // Here, and a terminal of his own has the conversation for a while (a copy he
  // started himself): seen, then gone.
  m.terminals.push({
    address: 't5',
    state: 'live',
    argv: ['claude', '--resume', 'S'],
    status: 'idle',
  });
  await m.seconds(2);
  assert.equal(heldThere(m.v), true);
  m.terminals.length = 0;
  await m.seconds(4);
  assert.equal(heldThere(m.v), false);
  // Later the log says the conversation is in a terminal, and none is in the list
  // (as after the app started again): nothing was seen of that one.
  logged(m.v, m.cx, 'b', {
    type: 'handed_off',
    to: 'terminal',
    session_id: 'S',
  });
  await m.seconds(6);
  await m.over();
  assert.deepEqual(woken(m), [], 'nothing is started by itself');
});

// s13, builtins.js `named`: "no table where the reading found none".
test('a reading that found no command (a wrapper as the program) leaves the table of before: "/theme" and Enter opens the terminal', async t => {
  const m = await terminalPane(t, {
    known: { version: PROGRAM.version, commands: [] },
  });
  t.after(() => m.v.session.close());
  assert.equal(m.of.known, true);
  assert.deepEqual(m.of.commands, []);
  m.type('/theme');
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['status', 'stop']);
  assert.equal(m.ran('terminal.open').length, 1);
  // …and a name the table lacks goes to Claude Code as typed.
  const other = await terminalPane(t, {
    known: { version: PROGRAM.version, commands: [] },
  });
  m.v.session.close();
  t.after(() => other.v.session.close());
  other.type('/ship high');
  await other.enter();
  await other.over();
  assert.deepEqual(other.asked(), ['user /ship high']);
});

// h14, builtins.js `slotKey`: "without the machine".
test("a hand-over is of a slot on its machine: the same slot's name on another machine is another conversation's", () => {
  const here = {
    machine: null,
    slot: 'lived-x',
    handedOff: false,
    closed: false,
  };
  const far = {
    machine: 'mac',
    slot: 'lived-x',
    handedOff: false,
    closed: false,
  };
  const record = handOverBegins(here, {
    id: 'S',
    line: '/x',
    box: null,
    from: null,
  });
  assert.equal(handOverOf(here), record);
  assert.equal(handOverOf(far), null);
  assert.ok(record instanceof HandOver);
  record.end();
  assert.equal(handOverOf(here), null);
});

// 25T8. ref/AGENTS.md: "pane.zoom also makes the pane its tab's focused one (the tab
// isn't selected); on the zoomed pane it unzooms and focus stays."
test('25T8: the app gives the pane it shows alone the keyboard: the next terminal still opens beside this pane', async t => {
  const w = await world(t, {
    plan: n => (n === 1 ? { paneMs: 1200, promptMs: 2500 } : { promptMs: 300 }),
  });
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  await w.line('/ship high', '/ship high');
  // He clicks into the pane again before the terminal's pane is listed.
  assert.equal(w.home(), true);
  assert.equal(w.focus.pane, 'p0');
  await w.seconds(2);
  // Shown alone, the terminal has the keyboard (the stand-in left it in the pane).
  assert.deepEqual(w.m.ran('pane.zoom'), [{ pane: 'p1' }]);
  assert.equal(w.focus.pane, 'p1');
  await w.seconds(2);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/ship high']
  );
  // Its Claude Code ends: the pane is named again, and his next line opens beside it.
  w.end();
  await w.seconds(4);
  assert.equal(w.focus.pane, 'p0');
  await w.line('/theme', '/theme');
  await w.seconds(2);
  assert.equal(w.terms[1].beside, 'p0');
  assert.deepEqual(w.flags, []);
});

test('25T8: …shown with the others again, the keyboard stays where it is: he clicks into the pane to go on', async t => {
  const w = await world(t, { plan: () => ({ promptMs: null }) });
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  await w.line('/ship +bot', '/ship +bot');
  await w.seconds(2);
  assert.deepEqual(w.m.ran('pane.zoom'), [{ pane: 'p1' }, { pane: 'p1' }]);
  assert.equal(
    w.focus.pane,
    'p1',
    'the keyboard is in the terminal, where he types the line himself'
  );
  assert.equal(w.covered(), false);
  assert.match(
    w.said(),
    /Type it there yourself \(it is on the clipboard\): \/ship \+bot$/
  );
  assert.deepEqual(w.flags, []);
});
