// tools/test.sh node test/fold24-counts.test.mjs
// 24W5: the line of a run of calls said "5000 tool calls: Bash ×5000", where every other
// count on screen is grouped (23W7's rule). Its numbers are grouped now: the calls, each
// kind's, the ones that failed, and the steps of the look before. One is still "1 tool
// call:".
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  failed,
  lineSays,
  person,
  thought,
  words,
} from './stubs/fold24.mjs';

const { foldRuns } = await import('../mod/transcript.js');

const says = (rows, open = false) =>
  foldRuns(rows, null, open).map(run => `${run.count} ${run.what}`);

test('five thousand calls: "5,000 tool calls: Bash ×5,000", on the line as it is drawn', () => {
  const rows = [person(0)];
  for (let n = 1; n <= 5000; n += 1) rows.push(call(n));
  rows.push(words(9999));
  assert.deepEqual(says(rows), ['5,000 tool calls: Bash ×5,000']);
  const d = drive(rows);
  assert.equal(lineSays(d, 'fold:tool:c1'), '5,000 tool calls: Bash ×5,000');
});

// (25W7: it was 'one call is "1 tool call:"': a thought, a call, a thought were a
// line. A run with one call is not folded now: test/w25-fold.test.mjs.)
test('one call among thoughts is no line; a kind that came once has no number', () => {
  const one = [person(0), thought(1), call(2, 'Read'), thought(3), words(9)];
  assert.deepEqual(says(one), []);
  const rows = [person(0), thought(1), call(2, 'Read'), call(3), thought(4), words(9)];
  assert.deepEqual(says(rows), ['2 tool calls: Read, Bash']);
  const d = drive(rows);
  assert.equal(lineSays(d, 'fold:tool:c2'), '2 tool calls: Read, Bash');
  // Under a thousand, as it was.
  const some = [person(0)];
  for (let n = 1; n <= 999; n += 1) some.push(call(n, n % 2 ? 'Bash' : 'Read'));
  assert.deepEqual(says(some), ['999 tool calls: Bash ×500, Read ×499']);
});

test('the ones that failed, each kind, and the steps of the look before are grouped too', () => {
  const rows = [person(0)];
  for (let n = 1; n <= 3600; n += 1)
    rows.push(
      n % 3 === 0 ? failed(n, 'Read') : call(n, n % 3 === 1 ? 'Bash' : 'Read')
    );
  assert.deepEqual(says(rows), [
    '3,600 tool calls, 1,200 failed: Bash ×1,200, Read ×2,400',
  ]);
  const quiet = [person(0)];
  for (let n = 1; n <= 1500; n += 1) quiet.push(call(n, 'Read'));
  quiet.push(words(8000), person(9000));
  assert.deepEqual(says(quiet, true), ['1,500 steps Read ×1,500']);
});
