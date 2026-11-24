// tools/test.sh node test/term25b-doors.test.mjs
// 25C2. Two doors take a line out of the box for a terminal: Enter on a command of the
// terminal's ("/ship high"), and /terminal with words behind it ("/terminal /ship
// high": the pane's own hint sends him to this one). Pass 25's one put-back
// (composer.js `lineBack`) covered the first alone. By the second the box was cleared
// as for any command of the pane's and the line handed on with no box: every refusal
// lost the line ("one is being opened", "Claude Code is still running here", a line
// that is not one line), "/terminal /bug " and a pasted log was always refused and the
// paste was gone, the line was not on ↑, and what failed later came back without its
// "/terminal ". Now both doors leave the box by one way (`toTerminal`): the box as he
// pressed Enter on it is kept, and comes back whole.
// (The thermo lens' probe, /tmp/mc-p25-c/src/test/p25c-doors.test.mjs, as tests.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LONG, world } from './stubs/term25.mjs';

const { deadTokens, pasteTokens } = await import('../mod/input.js');
const { NOT_ONE_LINE } = await import('../mod/commands.js');

// The box holds a paste behind its token, as he pasted it.
const folded = w =>
  pasteTokens(w.box()).length === 1 &&
  w.m.c.pastes.size === 1 &&
  deadTokens(w.box(), w.m.c.pastes).length === 0 &&
  [...w.m.c.pastes.values()][0] === LONG;
// (A pane of the slot "t" closes with its test: a hand-over is its slot's.)
async function made(t, how) {
  const w = await world(t, how);
  t.after(() => w.m.v.session.close());
  return w;
}
const up = async w => {
  w.wipe();
  w.m.c.listKey('up', w.m.cx);
  await w.over('↑', true);
  return w.box();
};

for (const [door, name] of [
  ["Enter on a command of the terminal's", '/bug '],
  ['/terminal with words', '/terminal /bug '],
])
  test(`${door}: "${name}" and a pasted log, Enter: refused as more than one line, and the box is as he pressed Enter on it, the paste behind its token`, async t => {
    const w = await made(t);
    w.type(name);
    await w.paste(LONG);
    const before = w.box();
    assert.ok(before.startsWith(name) && folded(w), before);
    await w.enter();
    assert.equal(w.said(), NOT_ONE_LINE);
    assert.equal(w.box(), before);
    assert.ok(folded(w), 'the pasted text is behind its token');
    assert.equal(w.stops, 0);
    assert.equal(w.m.ran('terminal.open').length, 0);
    assert.deepEqual(w.flags, []);
    // …and no "/" list over the sentence.
    assert.equal(w.m.c.menu(), null);
  });

test('"/terminal /ship high" twice at once (Claude Code still ending here): the second is refused, and the line is back in the box as he typed it', async t => {
  const w = await made(t, { stopMs: 2000 });
  await w.line('/terminal /ship high', '/ship high');
  assert.equal(w.box(), '');
  await w.line('/terminal /ship high', '/ship high');
  assert.equal(
    w.said(),
    'Not opened in a terminal: one is being opened for this conversation.'
  );
  assert.equal(w.box(), '/terminal /ship high');
  assert.equal(w.m.c.menu(), null);
  await w.seconds(5);
  assert.equal(w.stops, 1);
  assert.equal(w.m.ran('terminal.open').length, 1);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/ship high']
  );
  assert.deepEqual(w.flags, []);
});

test('"/terminal /ship high" while Claude Code is still running here: the sentence, and the line back with its "/terminal "', async t => {
  const w = await made(t, {
    far: { ops: { stop: { ok: true, gone: false } } },
  });
  await w.line('/terminal /ship high', '/ship high');
  assert.equal(
    w.said(),
    // (25W6: "Try /terminal again": a bare /terminal would type nothing.)
    'Not opened in a terminal: Claude Code is still running here. Press Enter again in a moment.'
  );
  assert.equal(w.box(), '/terminal /ship high');
  assert.equal(w.m.ran('terminal.open').length, 0);
  // The other door, the same state: its own line, the same sentence.
  const other = await made(t, {
    far: { ops: { stop: { ok: true, gone: false } } },
  });
  w.m.v.session.close();
  await other.line('/ship high', '/ship high');
  assert.equal(
    other.said(),
    'Not opened in a terminal: Claude Code is still running here. Press Enter again in a moment.'
  );
  assert.equal(other.box(), '/ship high');
});

// (The wait was five seconds, and the sentence ended "The pane takes the conversation back.": w25, test/w25-late.test.mjs.)
test('"/terminal /ship high" and the app lists no terminal: after twenty seconds the line is his again as he typed it, and the pane takes the conversation back', async t => {
  const w = await made(t, { plan: () => ({ listMs: null }) });
  await w.line('/terminal /ship high', '/ship high');
  assert.equal(w.box(), '');
  await w.seconds(22);
  assert.equal(
    w.said(),
    "Not typed in the terminal: no terminal with this conversation appeared in the app's list within 20 seconds. The pane tries to take the conversation back. Your line: /ship high"
  );
  assert.equal(w.box(), '/terminal /ship high');
  assert.equal(w.m.c.menu(), null);
  assert.deepEqual(w.typed, []);
  assert.deepEqual(await w.ends(), []);
});

test('…never over what he typed meanwhile: the sentence stands, his words stay, and ↑ has the line as he typed it', async t => {
  const w = await made(t, { plan: () => ({ listMs: null }) });
  await w.line('/terminal /ship high', '/ship high');
  w.type('abc');
  await w.seconds(22);
  assert.equal(w.box(), 'abc');
  assert.match(
    w.said(),
    /^Not typed in the terminal: no terminal .* Your line: \/ship high$/
  );
  assert.equal(await up(w), '/terminal /ship high');
});

test('a line that went by /terminal is where ↑ finds it, as any line he entered: and Enter on it is that door again', async t => {
  const w = await made(t, { plan: () => ({ promptMs: 300 }) });
  await w.line('/terminal /ship high', '/ship high');
  await w.seconds(3);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/ship high']
  );
  // (The terminal fills the tab: he quits Claude Code there and is in the pane again.)
  w.end();
  await w.seconds(4);
  assert.equal(await up(w), '/terminal /ship high');
  assert.deepEqual(w.flags, []);
});

test('with a paste folded in it the line is on ↑ written out, as by the other door (↑ keeps no paste)', async t => {
  const w = await made(t);
  w.type('/terminal /bug ');
  await w.paste(LONG);
  await w.enter();
  assert.equal(w.said(), NOT_ONE_LINE);
  const line = await up(w);
  assert.equal(
    pasteTokens(line).length > 0 && w.m.c.pastes.size === 0,
    false,
    line
  );
  assert.ok(line.includes('log line 13'), line);
});

test('blanks around the words: what is typed there is the words, what comes back is the box', async t => {
  const w = await made(t, { stopMs: 2000 });
  await w.line('/terminal /theme', '/theme');
  await w.line('/terminal    /ship  high', '/ship  high');
  assert.equal(w.box(), '/terminal    /ship  high');
  await w.seconds(5);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/theme']
  );
});

test('plain /terminal is a command of the pane as it was: nothing of the box is kept or put back', async t => {
  const w = await made(t, { stopMs: 2000 });
  await w.line('/terminal /theme', '/theme');
  await w.line('/terminal');
  assert.equal(
    w.said(),
    'Not opened in a terminal: one is being opened for this conversation.'
  );
  assert.equal(w.box(), '');
  // (↑: the line that went by the door with words, not the bare command.)
  assert.equal(await up(w), '/terminal /theme');
});

test("/terminal with words is his word to end Claude Code here: not held back under a card or in a turn, as Enter on a command's name is", async t => {
  const w = await made(t);
  w.m.v.session.state.run.state = 'running';
  await w.line('/terminal /ship high', '/ship high');
  assert.equal(w.stops, 1);
  assert.equal(w.said(), null);
});
