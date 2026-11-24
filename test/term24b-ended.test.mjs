// tools/test.sh node test/term24b-ended.test.mjs
// 24C1 = 24T1, 24W1: Enter on a command of the terminal, and the terminal's Claude Code
// ends before its prompt came up (he answered No at its trust question, or closed the
// terminal). The app takes an ended terminal off its list. `back` knew that by the list
// and took the conversation back within seconds; `typeInto` knew an end only by a listed
// terminal's state, waited out its two minutes, and then wrote his line over his
// clipboard under "Type it there yourself", with no terminal there.
// One rule for both now (builtins.js `endedBy`): listed once, and not for so many looks
// in a row. Where it ended: the pane says so within seconds, in words that point
// nowhere, writes no clipboard, and puts his line back into an empty box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { terminalPane } from './stubs/term24.mjs';

const ENDED =
  'Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /ship high';
const woken = m =>
  m.side.asked.filter(a => a.op === 'restart' || a.verb === 'ensure');

// Enter on "/ship high": the terminal is open, its Claude Code not yet at its prompt.
async function entered(t, how = {}) {
  const m = await terminalPane(t, how);
  m.type('/ship high');
  await m.enter();
  await m.over();
  m.looked();
  assert.equal(m.v.session.handedOff, true);
  // He copies something of his own meanwhile.
  m.cx.clipboard = 'MINE';
  return m;
}
// Second by second, until the pane's line is there or `most` seconds are over.
async function untilLine(m, most) {
  for (let s = 1; s <= most; s += 1) {
    await m.seconds(1);
    await m.over();
    if (m.line()) return s;
  }
  return null;
}

for (const [name, app] of [
  ["the terminal found in the app's list", null],
  ['the terminal the app answered', { pane: 'p9', terminal: 't9' }],
])
  test(`gone from the list before its prompt (${name}): said within seconds, no clipboard, the line back in the box`, async t => {
    const m = await entered(t, { app });
    await m.seconds(3);
    assert.equal(m.line(), null);
    m.ended();
    const at = await untilLine(m, 125);
    assert.ok(at !== null && at <= 4, `said after ${at} s`);
    assert.equal(m.line(), ENDED);
    assert.equal(m.cx.clipboard, 'MINE');
    assert.equal(m.c.text(), '/ship high');
    assert.deepEqual(m.hc(), []);
    // The pane has the conversation again (by the same rule), and nothing follows at
    // two minutes: no other line, no clipboard, no key.
    await m.seconds(130);
    await m.over();
    assert.equal(woken(m).length, 1);
    assert.equal(m.cx.clipboard, 'MINE');
    assert.equal(m.line(), ENDED);
    assert.deepEqual(m.hc(), []);
    // (Only the first zoom: the app closed that pane.)
    assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
    // The line is about the words in the box: gone with them.
    m.type('x');
    assert.equal(m.line(), null);
  });

test('what he typed meanwhile stays: the line is said, and not put over his words', async t => {
  const m = await entered(t);
  await m.seconds(2);
  m.type('mine, typed here');
  m.ended();
  const at = await untilLine(m, 10);
  assert.ok(at !== null && at <= 4, `said after ${at} s`);
  assert.equal(m.line(), ENDED);
  assert.equal(m.c.text(), 'mine, typed here');
  assert.equal(m.cx.clipboard, 'MINE');
});

test('a list that misses the terminal for a moment is no end: the line is typed when the prompt is up', async t => {
  const m = await entered(t);
  await m.seconds(2);
  const kept = m.terminals.splice(0);
  await m.seconds(1);
  m.terminals.push(...kept);
  await m.seconds(5);
  assert.equal(m.line(), null);
  // Twice, not in a row: each miss is counted from the last time it was there.
  m.terminals.splice(0);
  await m.seconds(1);
  m.terminals.push(...kept);
  await m.seconds(1);
  m.terminals.splice(0);
  await m.seconds(1);
  m.terminals.push(...kept);
  await m.seconds(3);
  assert.equal(m.line(), null);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.equal(m.hc().length, 1);
  assert.equal(m.line(), null);
  assert.equal(m.cx.clipboard, 'MINE');
});

test('a terminal the app answered and lists late: not ended before it was ever listed, and typed', async t => {
  const m = await terminalPane(t, { app: { pane: 'p9', terminal: 't9' } });
  // (The stand-in lists a terminal the moment it is asked for: this app answers the
  // address and lists the terminal eight seconds later.)
  const opens = globalThis.__runs;
  let held = [];
  globalThis.__runs = (name, args) => {
    const answered = opens(name, args);
    if (name === 'terminal.open') held = m.terminals.splice(0);
    return answered;
  };
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.equal(held.length, 1);
  await m.seconds(8);
  assert.equal(m.line(), null);
  m.terminals.push(...held);
  await m.seconds(30);
  m.idle();
  await m.seconds(2);
  await m.over();
  assert.equal(m.hc().length, 1);
  assert.equal(m.line(), null);
});

test('listed as anything but live: no terminal to type into, by the same count', async t => {
  const m = await entered(t);
  await m.seconds(2);
  m.terminals[0].state = 'parked';
  m.terminals[0].status = 'idle';
  const at = await untilLine(m, 10);
  assert.ok(at !== null && at <= 4, `said after ${at} s`);
  assert.equal(m.line(), ENDED);
  assert.deepEqual(m.hc(), []);
});

// (25C2: the box was "/doctor now": what comes back is the box as he pressed Enter on it.)
test('"/terminal /doctor now": the line that comes back is the one he typed, and the sentence names the words that were to be typed', async t => {
  const m = await terminalPane(t);
  m.type('/terminal /doctor now');
  await m.enter();
  await m.over();
  m.looked();
  await m.seconds(2);
  m.ended();
  await untilLine(m, 10);
  assert.equal(
    m.line(),
    'Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /doctor now'
  );
  assert.equal(m.c.text(), '/terminal /doctor now');
});

test('the prompt that never comes is still said at two minutes, with the line on the clipboard: that terminal is there', async t => {
  const m = await entered(t);
  assert.equal(await untilLine(m, 118), null);
  await m.seconds(4);
  await m.over();
  assert.equal(
    m.line(),
    "Not typed in the terminal: Claude Code's prompt did not come up there within 2 minutes. Type it there yourself (it is on the clipboard): /ship high"
  );
  assert.equal(m.cx.clipboard, '/ship high');
  assert.equal(m.c.text(), '');
});
