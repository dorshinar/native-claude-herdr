// tools/test.sh node test/fold25b-kinds.test.mjs
// 25T5, the fold's two lines: a run's line says the first twelve kinds of its calls, then
// how many more there are (mod/transcript.js `KINDS`, `byKind`). "Twelve" stood in no
// test: thirteen kinds said lived every one, and so did "… 0 more" at exactly twelve.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import { call, lineSays, person, words } from './stubs/fold24.mjs';

const { foldRuns } = await import('../mod/transcript.js');

// Fourteen tools of Claude Code's that are calls of a run (none an agent's, none a
// question of Claude's).
const NAMES = [
  'Bash',
  'Read',
  'Edit',
  'Write',
  'Grep',
  'Glob',
  'LS',
  'WebFetch',
  'WebSearch',
  'TodoWrite',
  'NotebookEdit',
  'BashOutput',
  'KillShell',
  'ToolSearch',
];
// A run of one call of each of the first `kinds` names, and a second Bash.
const run = kinds => [
  person(0),
  ...NAMES.slice(0, kinds).map((name, i) => call(i + 1, name)),
  call(99),
  words(100),
];
const TWELVE =
  'Bash ×2, Read, Edit, Write, Grep, Glob, LS, WebFetch, WebSearch, TodoWrite, NotebookEdit, BashOutput';

test('25T5: a run of eleven kinds, of twelve, of thirteen, of fourteen: the first twelve are said, then "… N more", and no "… 0 more"', () => {
  const what = kinds => foldRuns(run(kinds), null)[0].what;
  assert.equal(
    what(11),
    'Bash ×2, Read, Edit, Write, Grep, Glob, LS, WebFetch, WebSearch, TodoWrite, NotebookEdit'
  );
  // Exactly twelve: all of them, and nothing after.
  assert.equal(what(12), TWELVE);
  assert.equal(what(12).split(', ').length, 12);
  // Thirteen: twelve, and one more.
  assert.equal(what(13), `${TWELVE}, … 1 more`);
  assert.equal(what(14), `${TWELVE}, … 2 more`);
});

test('25T5: on screen: the line of a run of thirteen kinds', () => {
  const d = drive(run(13));
  assert.equal(
    lineSays(d, 'fold:tool:c1'),
    `14 tool calls: ${TWELVE}, … 1 more`
  );
  const e = drive(run(12));
  assert.equal(lineSays(e, 'fold:tool:c1'), `13 tool calls: ${TWELVE}`);
});
