// tools/test.sh node test/w23-faults.test.mjs
// 23C7 (d): the pane's `faults` had two writers that disagreed (a part kept its first
// fault and counted, a row kept its last, "1 time" always, the first forty) and NO
// reader: the line on screen ("… could not be drawn") told a person nothing to do, and
// the map was the only trace of why.
//  - one writer for a part, a row and an agent (store.js `faultNoted`): the first fault
//    of a name, counted, FAULTS_MOST names;
//  - /status lists them, only where there are any: a line he can act on, then each by
//    its name, its count and the first line of its message, as plain text;
//  - a click copies (the sheet's own way with a fact): the trace, for a report;
//  - every line of a part, a row or an agent that could not be drawn ends with where
//    to look (`FAULT_LISTED`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { ANSWERS, BRIDGE, OPS } from './stubs/sheet-data.mjs';
import { click, elements, texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');
const { FAULTS_MOST, FAULT_LISTED, faultNoted } =
  await import('../mod/store.js');
const { agentBody } = await import('../mod/transcript.js');

const HEAD = 'Faults';
// What a fault's message may hold: words of a line of the log, markup, a character
// that turns the ones after it around.
const RAW = "Cannot read properties of null (reading '**secret** `words` ‮<b>')";
const SHOWN =
  "TypeError: Cannot read properties of null (reading '**secret** `words` \\u{202E}<b>')";

const badRow = (id, error = new TypeError(RAW)) => ({
  id,
  kind: 'text',
  rev: 1,
  get text() {
    throw error;
  },
});

async function pane(t) {
  farSide({ control: ANSWERS, bridge: BRIDGE, ops: OPS });
  const made = await realPane({});
  t.after(() => made.v.session.close());
  return made;
}
const status = async (v, cx) => {
  await v.runLocal('status', '', cx);
  await cx.settle();
  return texts(sheetView(v, theme));
};
// The fact under a name of the status sheet.
const after = (lines, name) =>
  lines.includes(name) ? lines[lines.indexOf(name) + 1] : null;

// The id of the status sheet's fact of that name (a click on it copies).
const rowId = (root, name) => {
  for (const el of elements(root)) {
    const id = String(el.calls.find(([call]) => call === 'id')?.[1][0] ?? '');
    if (!/-facts-fact-\d+$/.test(id)) continue;
    const child = el.calls.find(([call]) => call === 'child')?.[1][0];
    if (texts(child)[0] === name) return id;
  }
  throw new Error(`no fact named ${name}`);
};

test('23C7 (d): a pane with no fault: /status has no such section', async t => {
  const { v, cx } = await pane(t);
  cx.frame(v);
  assert.equal(v.faults.size, 0);
  const lines = await status(v, cx);
  assert.ok(lines.includes('Folder'), 'the sheet is drawn');
  assert.ok(!lines.includes(HEAD), lines.join(' | '));
});

test('23C7 (d): a part that throws and a row that throws are both listed in /status: name, count, the first line of the message, a line to act on', async t => {
  const { v, cx } = await pane(t);
  v.todos = () => {
    throw new RangeError('deep\n    at somewhere (file.js:1:1)');
  };
  v.session.state.items.push(badRow('bad'));
  v.changed(cx);
  const drawn = texts(cx.frame(v));
  // The lines on screen say where to look, and never the message.
  assert.ok(
    drawn.includes(
      `The checklist could not be drawn: what it shows is too large or nested too deep. ${FAULT_LISTED}`
    ),
    JSON.stringify(drawn.filter(text => /could not/.test(text)))
  );
  assert.ok(
    drawn.some(
      text =>
        text.startsWith('This row could not be drawn (text): ') &&
        text.endsWith(` ${FAULT_LISTED}`)
    ),
    JSON.stringify(drawn.filter(text => /could not/.test(text)))
  );
  assert.match(FAULT_LISTED, /\/status/);
  assert.ok(!drawn.some(text => text.includes('secret')));
  cx.frame(v);
  const lines = await status(v, cx);
  assert.equal(
    after(lines, HEAD),
    "2 faults of my-claude's own. Copy these lines into a report: a click on one copies it with its trace, a click here all of them."
  );
  const todos = v.faults.get('todos').times;
  assert.ok(todos >= 2, 'the part is counted at each frame');
  assert.equal(after(lines, 'todos'), `×${todos} · RangeError: deep`);
  assert.equal(
    after(lines, 'row bad'),
    `×${v.faults.get('row bad').times} · ${SHOWN}`
  );
  // The section stands behind "Not understood"'s place, before what Claude Code's own
  // /status says.
  assert.ok(lines.indexOf(HEAD) > lines.indexOf('Folder'));
});

test("23C7 (d): a fault's message is content: drawn as plain text, what does not show written out", async t => {
  const { v, cx } = await pane(t);
  v.session.state.items.push(badRow('bad'));
  v.changed(cx);
  cx.frame(v);
  await status(v, cx);
  const root = sheetView(v, theme);
  const value = `×1 · ${SHOWN}`;
  // The very string, as a child of a plain element: no text view, no markdown, nothing
  // that reads "**" or "<b>" as more than characters.
  const holders = elements(root).filter(el =>
    el.calls.some(([call, args]) => call === 'child' && args[0] === value)
  );
  assert.equal(holders.length, 1, texts(root).join(' | '));
  assert.equal(holders[0].kind, 'div');
  for (const text of texts(root))
    assert.ok(!text.includes('‮'), JSON.stringify(text));
});

test('23C7 (d): a click on a fault copies its trace, a click on the heading all of them', async t => {
  const { v, cx } = await pane(t);
  const copied = [];
  cx.write_to_clipboard = text => copied.push(text);
  v.todos = () => {
    throw new RangeError('deep');
  };
  v.session.state.items.push(badRow('bad'));
  v.changed(cx);
  cx.frame(v);
  await status(v, cx);
  const root = sheetView(v, theme);
  await click(root, rowId(root, 'row bad'), cx);
  assert.equal(copied.length, 1);
  assert.match(
    copied[0],
    /^row bad ×1\nTypeError: Cannot read properties of null/
  );
  assert.match(copied[0], /\n\s+at /, 'the trace');
  await click(sheetView(v, theme), rowId(root, HEAD), cx);
  assert.match(copied[1], /(^|\n\n)todos ×\d+\nRangeError: deep/);
  assert.match(copied[1], /(^|\n\n)row bad ×1\nTypeError/);
  // A fact that is no fault copies what it says, as before.
  await click(sheetView(v, theme), rowId(root, 'Folder'), cx);
  assert.equal(copied[2], '/w');
});

test('23C7 (d): one rule for a part, a row and an agent: the first fault is kept, each one is counted, forty names', async t => {
  const faults = new Map();
  faultNoted(faults, 'a', new TypeError('first'));
  faultNoted(faults, 'a', new RangeError('second'));
  assert.equal(faults.get('a').times, 2);
  assert.match(faults.get('a').fault, /^TypeError: first/);
  assert.equal(FAULTS_MOST, 40);
  for (let i = 0; i < 100; i += 1)
    faultNoted(faults, `n${i}`, new Error('x'.repeat(5000)));
  assert.equal(faults.size, FAULTS_MOST);
  assert.ok(faults.has('n38') && !faults.has('n39'));
  // One that is kept goes on counting past the cap; a trace is kept to 2,000 characters.
  faultNoted(faults, 'a', new Error('third'));
  assert.equal(faults.get('a').times, 3);
  assert.equal(faults.get('n0').fault.length, 2000);
  // What was thrown may be anything.
  for (const thrown of [
    null,
    undefined,
    'words',
    7,
    Object.create(null),
    { stack: 12 },
  ])
    assert.doesNotThrow(() => faultNoted(new Map(), 'odd', thrown));
  assert.doesNotThrow(() => faultNoted(undefined, 'no map', new Error('x')));

  // Through the pane: sixty rows that throw and a part that throws.
  const { v, cx } = await pane(t);
  for (let i = 0; i < 60; i += 1) v.session.state.items.push(badRow(`r${i}`));
  v.changed(cx);
  for (let frame = 0; frame < 3; frame += 1) {
    cx.elapse(1000);
    cx.frame(v);
  }
  assert.ok(v.faults.size > 1, 'rows were drawn');
  assert.ok(v.faults.size <= FAULTS_MOST);
  const row = [...v.faults].find(([name]) => name.startsWith('row '));
  assert.ok(row, 'a row is among them');
  const lines = await status(v, cx);
  assert.equal(
    lines.filter(line => /^row r\d+$/.test(line)).length,
    v.faults.size
  );
  // A row drawn again and failing again is counted (it said "1" for ever).
  const kept = new Map();
  const { rowOrError } = await import('../mod/transcript.js');
  const stand = { faults: kept, t: theme };
  rowOrError(stand, badRow('twice'));
  rowOrError(stand, badRow('twice', new RangeError('later')));
  assert.equal(kept.get('row twice').times, 2);
  assert.match(kept.get('row twice').fault, /^TypeError/);
});

test('23C7 (d): an agent that could not be drawn is noted too, and its line says where to look', async t => {
  const { v } = await pane(t);
  const row = {
    id: 'agent-1',
    kind: 'tool',
    name: 'Agent',
    rev: 1,
    get input() {
      throw new TypeError(RAW);
    },
  };
  const said = texts(agentBody(v, row));
  assert.deepEqual(said, [
    `This agent could not be drawn: what it shows has a shape my-claude does not know. ${FAULT_LISTED}`,
  ]);
  assert.match(v.faults.get('agent agent-1').fault, /secret/);
  assert.equal(v.faults.get('agent agent-1').times, 1);
});
