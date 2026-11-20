// tools/test.sh node test/rows12-lines.test.mjs
// 7B1: a line of a patch that the log cut as a string holds two line breaks (bridge.py
// `shrink`: "\n… [N characters cut] …\n" where its middle was). The diff's lines were
// coloured joined by "\n" and read back by their place, so every line after such a one
// showed the words of the line two above beside its own number and sign, and the last
// two never showed. A line of a diff is one line whatever it holds.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { describe, diffLines } = await import('../mod/tools.js');
const { diffRuns } = await import('../mod/transcript.js');
const { bodyParts } = await import('../mod/rowparts.js');

const LONG = `+${'a'.repeat(8000)}\n… [4000 characters cut] …\n${'b'.repeat(8000)}`;
const HUNK = {
  oldStart: 1,
  oldLines: 3,
  newStart: 1,
  newLines: 5,
  lines: [' one', LONG, ' two', '+three', ' four'],
};
const edit = (patch, more = {}) => ({
  id: 'tool:e1',
  kind: 'tool',
  toolId: 'e1',
  name: 'Edit',
  rev: 1,
  state: 'done',
  input: { file_path: '/w/src/big.ts', old_string: 'a', new_string: 'b' },
  result: {
    content: 'ok',
    structured: { filePath: '/w/src/big.ts', structuredPatch: patch },
  },
  ...more,
});
const said = runs => runs.map(run => run.map(piece => piece[0]).join(''));

test('7B1 a line of a patch is one line, with the cut said inside it', () => {
  const shown = diffLines(edit([HUNK]));
  assert.deepEqual(
    shown.map(line => [line.type, line.old, line.new]),
    [
      ['ctx', 1, 1],
      ['add', null, 2],
      ['ctx', 2, 3],
      ['add', null, 4],
      ['ctx', 3, 5],
    ]
  );
  assert.deepEqual(
    shown.map(line => line.text.includes('\n')),
    [false, false, false, false, false]
  );
  // Nothing of the line is lost: its two ends, and between them how much went.
  assert.equal(
    shown[1].text,
    `${'a'.repeat(8000)} … [4000 characters cut] … ${'b'.repeat(8000)}`
  );
  assert.deepEqual(
    [shown[0].text, shown[2].text, shown[3].text, shown[4].text],
    ['one', 'two', 'three', 'four']
  );
});

test('7B1 each line is coloured as itself: the words of a line stand beside its own number', () => {
  const shown = diffLines(edit([HUNK]));
  const runs = diffRuns(shown, 'ts');
  assert.equal(runs.length, shown.length);
  assert.deepEqual(
    said(runs),
    shown.map(line => line.text)
  );
});

test('7B1 colouring never shifts, whatever a line holds', () => {
  // (Lines as nothing makes them now: a line break inside one, and one at an end.)
  const shown = [
    { type: 'add', text: 'const a = 1;\nconst b = 2;', old: null, new: 1 },
    { type: 'ctx', text: 'two', old: 1, new: 2 },
    { type: 'gap', text: '' },
    { type: 'del', text: 'three\n', old: 9, new: null },
    { type: 'ctx', text: 'four', old: 10, new: 9 },
  ];
  const runs = diffRuns(shown, 'ts');
  assert.equal(runs.length, 5);
  assert.deepEqual(said(runs).slice(1), ['two', '⋯', 'three ', 'four']);
  assert.ok(
    said(runs)[0].includes('const a = 1;') &&
      said(runs)[0].includes('const b = 2;'),
    said(runs)[0]
  );
});

test('7B1 on screen: number, sign and words of every line, the last two as well', () => {
  const row = edit([HUNK]);
  const d = drive([...conversation(4), row]);
  d.draw();
  const drawn = stateOf(d.v.rows.views.get(row).entity).calls.flatMap(
    ([name, args]) =>
      name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
  const from = drawn.indexOf('1');
  assert.deepEqual(drawn.slice(from, from + 3), ['1', ' ', 'one']);
  const rest = drawn.slice(drawn.indexOf('3', from));
  assert.deepEqual(rest, [
    '3',
    ' ',
    'two',
    '4',
    '+',
    'three',
    '5',
    ' ',
    'four',
  ]);
  // The long line between them, whole: its number, its sign, then its words.
  const long = drawn.slice(from + 3, drawn.indexOf('3', from));
  assert.deepEqual(long.slice(0, 2), ['2', '+']);
  assert.equal(
    long.slice(2).join(''),
    `${'a'.repeat(8000)} … [4000 characters cut] … ${'b'.repeat(8000)}`
  );
});

test('7B1 find counts the lines the row has: a line for each', () => {
  const row = edit([HUNK]);
  const part = bodyParts(row, describe(row, '/w', '/home/x'), 'id').parts[0];
  assert.equal(part.type, 'diff');
  assert.equal(part.texts()[0].text.split('\n').length, 5);
});
