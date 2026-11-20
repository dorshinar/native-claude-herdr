// tools/test.sh node test/link11-lines.test.mjs
// A line of the log has a bound now (bridge.py `Log.line`): one that is too long is written
// with its long lists cut to their ends, and an item between them says how many went. An
// edit's patch is such a list. What the row shows of it: the lines that are left, a gap
// where the others were, and the line numbers the file has.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { cutOut } from '../mod/store.js';

const { diffLines } = await import('../mod/tools.js');

test("a patch the log cut to its ends shows a gap where its middle was, and the file's own line numbers behind it", () => {
  // 1,000 lines as the file had them: a line taken out, then added lines, then lines that stayed.
  const whole = ['-old first', ...Array.from({ length: 900 }, (_, n) => `+added ${n}`), ...Array.from({ length: 99 }, (_, n) => ` stays ${n}`)];
  const hunk = { oldStart: 10, oldLines: 100, newStart: 10, newLines: 999 };
  const cut = [...whole.slice(0, 3), '… [994 items cut] …', ...whole.slice(-3)];
  const row = lines => ({ name: 'Edit', input: {}, result: { structured: { structuredPatch: [{ ...hunk, lines }] } } });
  const last = diffLines(row(whole)).slice(-3);
  assert.deepEqual(diffLines(row(cut)), [
    { type: 'del', text: 'old first', old: 10, new: null },
    { type: 'add', text: 'added 0', old: null, new: 10 },
    { type: 'add', text: 'added 1', old: null, new: 11 },
    // (What the cut held, by the hunk's own lengths: mention11-diff.test.mjs.)
    { type: 'gap', text: '', added: 898, removed: 0 },
    ...last,
  ]);
  assert.deepEqual(
    last.map(line => [line.old, line.new]),
    [
      [107, 1006],
      [108, 1007],
      [109, 1008],
    ]
  );
  // A line of the file that only looks like the mark is a line of the file.
  assert.deepEqual(diffLines(row([' … [5 items cut] …', '+x'])).map(line => line.type), ['ctx', 'add']);
});

test('the mark of a cut list is not counted as characters missing from a text', () => {
  const text = `${'a'.repeat(20000)}\n… [994 items cut] …\n${'b'.repeat(20000)}`;
  assert.equal(cutOut(text), 0);
  assert.equal(cutOut(`${'a'.repeat(20000)}\n… [994 characters cut] …\n${'b'.repeat(20000)}`), 994);
});
