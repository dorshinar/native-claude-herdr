// tools/test.sh node test/term24-back.test.mjs
// Coming back, and the hint.
// A conversation that went to a terminal stayed there for the pane until a message or
// "Continue here": the terminal's Claude Code ended, and nothing happened. Now the pane
// takes it back by itself once that Claude Code has ended and the pane is looked at
// (builtins.js `back`), by the app's list of terminals. No terminal is closed from here.
// And where Claude Code answers his "/" line with "doesn't start in this kind of
// session", the pane's line says how to run it (`hint`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { terminalPane } from './stubs/term24.mjs';

const { UNAVAILABLE_HERE } = await import('../mod/builtins.js');

// The pane after "/terminal": its conversation in the terminal t9, which runs.
async function inTerminal(t, typed = '/terminal') {
  const m = await terminalPane(t);
  m.type(typed);
  await m.enter();
  await m.over();
  assert.equal(m.v.session.handedOff, true);
  assert.equal(m.terminals.length, 1);
  return m;
}
const woken = m =>
  m.side.asked.filter(a => a.op === 'restart' || a.verb === 'ensure');
const closed = m => m.app.filter(call => /kill|close|park/.test(call[0]));

test('the terminal\'s Claude Code ended and the pane is looked at: the conversation is taken back, once, as "Continue here" does', async t => {
  const m = await inTerminal(t);
  m.looked();
  await m.seconds(5);
  assert.deepEqual(woken(m), [], 'not while it runs there');
  m.ended();
  await m.seconds(1);
  assert.deepEqual(woken(m), [], 'not at the first look that misses it');
  await m.seconds(1);
  await m.over();
  assert.equal(woken(m).length, 1);
  assert.deepEqual(
    {
      op: woken(m)[0].op,
      resume: woken(m)[0].resume,
      reason: woken(m)[0].reason,
    },
    { op: 'restart', resume: true, reason: 'wake' }
  );
  await m.seconds(30);
  await m.over();
  assert.equal(woken(m).length, 1, 'once');
  assert.deepEqual(closed(m), [], 'no terminal is closed from here');
  assert.equal(m.line(), null);
});

test("the same after Enter on a command of the terminal: the terminal that took the pane's place ends, and the pane has the conversation again", async t => {
  const m = await inTerminal(t, '/theme');
  m.looked();
  m.idle();
  await m.seconds(2);
  m.ended();
  await m.seconds(3);
  await m.over();
  assert.equal(woken(m).length, 1);
});

test('not looked at: it waits, asks to be drawn now and then, and takes the conversation back when it is', async t => {
  const m = await inTerminal(t);
  m.v.looking = () => false;
  await m.seconds(2);
  m.ended();
  const drawn = m.cx.notified;
  await m.seconds(20);
  await m.over();
  assert.deepEqual(woken(m), []);
  const asked = m.cx.notified - drawn;
  assert.ok(
    asked >= 3 && asked <= 10,
    `asked to be drawn ${asked} times in twenty seconds`
  );
  m.looked();
  await m.seconds(1);
  await m.over();
  assert.equal(woken(m).length, 1);
});

test('a list that misses the terminal for one look is no end', async t => {
  const m = await inTerminal(t);
  m.looked();
  await m.seconds(2);
  const kept = m.terminals.splice(0);
  await m.seconds(1);
  m.terminals.push(...kept);
  await m.seconds(5);
  await m.over();
  assert.deepEqual(woken(m), []);
});

test('a terminal that was never seen with the conversation: nothing is started by itself', async t => {
  const m = await terminalPane(t);
  m.looked();
  // (As after the app started again: the log says "terminal", and no terminal has it.)
  logged(m.v, m.cx, 'b', {
    type: 'handed_off',
    to: 'terminal',
    session_id: 'S',
  });
  assert.equal(m.v.session.handedOff, true);
  await m.seconds(10);
  await m.over();
  assert.deepEqual(woken(m), []);
});

test('…and one that another pane or a shell opened on it counts: seen, then gone, taken back', async t => {
  const m = await terminalPane(t);
  m.looked();
  logged(m.v, m.cx, 'b', {
    type: 'handed_off',
    to: 'terminal',
    session_id: 'S',
  });
  m.terminals.push({
    address: 't4',
    state: 'live',
    argv: ['claude', '-r', 'S'],
  });
  await m.seconds(2);
  m.terminals.length = 0;
  await m.seconds(3);
  await m.over();
  assert.equal(woken(m).length, 1);
});

test('a conversation that is here takes nothing back', async t => {
  const m = await terminalPane(t);
  m.looked();
  m.terminals.push({
    address: 't4',
    state: 'live',
    argv: ['claude', '--resume', 'S'],
  });
  await m.seconds(2);
  m.terminals.length = 0;
  await m.seconds(5);
  await m.over();
  assert.deepEqual(woken(m), []);
});

// -- the hint ------------------------------------------------------------------------------

const SAID =
  "Nothing started. Claude Code's built-in /later doesn't start in this kind of session. Run claude in a terminal, and type it there.";
// Claude Code's answer as it comes (2.1.331): in Claude's name, marked as a command's,
// with its own word of what the answer is (the recorded line:
// test/golden/ship-2.1.331.jsonl; the pane's hint goes by that word).
const answer = (text, kind = 'unavailable_headless') => ({
  type: 'assistant',
  message: {
    id: 'm1',
    model: '<synthetic>',
    role: 'assistant',
    content: [{ type: 'text', text }],
  },
  local_command_source: `<local-command-stdout>${text}</local-command-stdout>`,
  local_command_outcome: { kind },
});

test('a name nobody knows goes to Claude Code as before; where it answers "doesn\'t start in this kind of session", the pane says how to run it', async t => {
  const m = await terminalPane(t);
  m.type('/later now please');
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['user /later now please']);
  assert.deepEqual(m.app, []);
  assert.equal(answer(SAID).local_command_outcome.kind, UNAVAILABLE_HERE);
  logged(m.v, m.cx, 'c', answer(SAID));
  assert.equal(m.line(), null);
  await m.seconds(1);
  assert.equal(
    m.line(),
    // ("may run", 26Q1: a name the pane has no row of.)
    "/later may run in a terminal's Claude Code. /terminal /later now please opens one on this conversation with that typed, for you to press Enter there."
  );
  assert.equal(m.v.failed.news, true, 'news, not a failure');
  // Said once.
  m.v.error = null;
  await m.seconds(5);
  assert.equal(m.line(), null);
});

test('any other answer says nothing', async t => {
  const m = await terminalPane(t);
  m.type('/later');
  await m.enter();
  await m.over();
  logged(m.v, m.cx, 'c', answer('Unknown command: /later', 'unknown'));
  await m.seconds(3);
  assert.equal(m.line(), null);
});

test('the same words with no "/" line of his before them say nothing: a log read back, another pane\'s command', async t => {
  const m = await terminalPane(t);
  logged(m.v, m.cx, 'c', answer(SAID));
  await m.seconds(3);
  assert.equal(m.line(), null);
  // …nor for words of his that are no "/" line.
  m.type('what does /later do');
  await m.enter();
  await m.over();
  logged(m.v, m.cx, 'c', answer(SAID));
  await m.seconds(3);
  assert.equal(m.line(), null);
});

test("an answer that comes a minute later is not his line's any more", async t => {
  const m = await terminalPane(t);
  m.type('/later');
  await m.enter();
  await m.over();
  await m.seconds(61);
  logged(m.v, m.cx, 'c', answer(SAID));
  await m.seconds(3);
  assert.equal(m.line(), null);
});
