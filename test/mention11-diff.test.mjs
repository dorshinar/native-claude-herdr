// tools/test.sh node test/mention11-diff.test.mjs
// 6P9: the log cuts the middle of a very long patch out (bridge.py `lists_cut`), and an
// edit's row counted only the lines that were left: "+4 −1" for a patch that added 900.
// A hunk says how long it is on each side, so what its cut held is known: the row says
// the true count. Where whole hunks went (a patch of many hunks), it says that there is
// more than it counts.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { describe, diffLines, diffStats } = await import('../mod/tools.js');

const edit = (patch, more = {}) => ({
  id: 'tool:e1',
  kind: 'tool',
  toolId: 'e1',
  name: 'Edit',
  rev: 1,
  state: 'done',
  input: { file_path: '/w/src/big.ts', old_string: 'a', new_string: 'b' },
  result: { content: 'ok', structured: { filePath: '/w/src/big.ts', structuredPatch: patch } },
  ...more,
});
// 1,000 lines as the file had them: a line taken out, 900 added, 99 that stayed.
const WHOLE = [
  '-old first',
  ...Array.from({ length: 900 }, (_, n) => `+added ${n}`),
  ...Array.from({ length: 99 }, (_, n) => ` stays ${n}`),
];
const HUNK = { oldStart: 10, oldLines: 100, newStart: 10, newLines: 999 };
const cut = (lines, keep) => [
  ...lines.slice(0, keep),
  `… [${lines.length - 2 * keep} items cut] …`,
  ...lines.slice(-keep),
];

test('6P9 a patch whose lines the log cut is counted whole: the hunk says how long it is', () => {
  const whole = diffStats(diffLines(edit([{ ...HUNK, lines: WHOLE }])));
  assert.deepEqual(whole, { added: 900, removed: 1 });
  for (const keep of [200, 40, 8, 2])
    assert.deepEqual(diffStats(diffLines(edit([{ ...HUNK, lines: cut(WHOLE, keep) }]))), whole, `${keep} kept`);
  assert.equal(describe(edit([{ ...HUNK, lines: cut(WHOLE, 2) }])).meta, '+900 −1');
  // Lines taken out in the cut, and two hunks, each with its own.
  const less = ['+new first', ...Array.from({ length: 500 }, (_, n) => `-gone ${n}`), ' stays'];
  const second = { oldStart: 2000, oldLines: 501, newStart: 2900, newLines: 2, lines: cut(less, 8) };
  assert.deepEqual(
    diffStats(diffLines(edit([{ ...HUNK, lines: cut(WHOLE, 8) }, second]))),
    { added: 901, removed: 501 }
  );
});

test('6P9 a patch that lost whole hunks, or a hunk that does not say how long it is: the count says that there is more', () => {
  const small = n => ({ oldStart: n * 10, oldLines: 1, newStart: n * 10, newLines: 2, lines: [' same', '+one more'] });
  const hunks = [small(1), small(2), '… [596 items cut] …', small(599), small(600)];
  assert.deepEqual(diffStats(diffLines(edit(hunks))), { added: 4, removed: 0, more: true });
  assert.equal(describe(edit(hunks)).meta, '+4 −0 and more');
  const { oldLines, newLines, ...unsaid } = HUNK;
  assert.deepEqual(
    diffStats(diffLines(edit([{ ...unsaid, lines: cut(WHOLE, 2) }]))),
    { added: 1, removed: 1, more: true }
  );
  // A patch that is whole says nothing of it.
  assert.deepEqual(diffStats(diffLines(edit([small(1), small(2)]))), { added: 2, removed: 0 });
});

test('6P9 the row’s head says it: the true count, and "and more" where hunks went', () => {
  const drawn = row => {
    const d = drive([...conversation(4), row]);
    d.draw();
    return stateOf(d.v.rows.views.get(row).entity)
      .calls.flatMap(([name, args]) => (name === 'child' && typeof args[0] === 'string' ? [args[0]] : []));
  };
  const whole = drawn(edit([{ ...HUNK, lines: cut(WHOLE, 2) }]));
  assert.ok(whole.includes('+900') && whole.includes('−1'), whole.slice(0, 12).join(' | '));
  assert.ok(!whole.includes('and more'));
  const small = n => ({ oldStart: n * 10, oldLines: 1, newStart: n * 10, newLines: 2, lines: [' same', '+one more'] });
  const part = drawn(edit([small(1), '… [596 items cut] …', small(600)]));
  assert.ok(part.includes('+2') && part.includes('and more'), part.slice(0, 12).join(' | '));
});
