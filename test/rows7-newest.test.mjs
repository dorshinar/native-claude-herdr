// tools/test.sh node
// What a row draws unasked is a sum (mod/transcript.js `Budget`), and an answer's blocks
// were paid in the order they stand: in an answer of many blocks that is being written,
// the first ones took all of it and the block Claude was writing showed as "Show 30 more
// lines". While an answer is written its newest blocks are paid first, as an agent's
// newest steps are; and it stays so when the answer ends, for nothing to move then.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { answer, callsOf, code, pieces, says } from './stubs/heavy.mjs';

const block = (d, row, i) => `${d.v.key}-md-${row.id}-${2 * i + 1}`;
// Whether block `i` of the answer shows its last line.
const whole = (d, row, i, lines = 30) =>
  pieces(callsOf(d, row)).includes(`"text ${row.id}b${i}n${lines - 1}"`);

function writing(row) {
  const d = drive([...conversation(6), row]);
  d.state.run.state = 'running';
  d.draw();
  d.run(500);
  return d;
}

test('an answer of twelve blocks that is being written shows its newest blocks, and the oldest are the ones behind "Show more"', () => {
  const row = answer('big', 12, 30, { streaming: true });
  const d = writing(row);
  for (const i of [11, 10, 9])
    assert.ok(whole(d, row, i), `block ${i} shows whole`);
  assert.equal(whole(d, row, 0), false, 'the first block does not');
  assert.equal(
    says(callsOf(d, row), `${block(d, row, 0)}:all:more`),
    'Show 30 more lines'
  );
  assert.equal(says(callsOf(d, row), `${block(d, row, 11)}:all:more`), null);

  // A block more is written: it is the one that shows.
  row.text += `\nStep 12 of big:\n\n\`\`\`ts\n${code(30, 'bigb12n').join('\n')}\n`;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(500);
  assert.ok(whole(d, row, 12), 'the block being written shows');
  assert.ok(whole(d, row, 11));
});

test('…and when the answer ends, what shows stays: nothing folds under the eye', () => {
  const row = answer('big', 12, 30, { streaming: true });
  const d = writing(row);
  const before = [...Array(12).keys()].map(i => whole(d, row, i));
  row.streaming = false;
  row.rev += 1;
  d.state.rev += 1;
  d.state.run.state = 'idle';
  d.v.changed();
  d.draw();
  d.run(500);
  assert.deepEqual(
    [...Array(12).keys()].map(i => whole(d, row, i)),
    before
  );
  assert.ok(before[11] && !before[0]);
});

test('an answer read back from the log pays its blocks in the order they stand, as before', () => {
  const row = answer('big', 12, 30);
  const d = drive([...conversation(6), row]);
  d.run(500);
  for (const i of [0, 1, 2])
    assert.ok(whole(d, row, i), `block ${i} shows whole`);
  assert.equal(whole(d, row, 11), false);
  assert.equal(
    says(callsOf(d, row), `${block(d, row, 11)}:all:more`),
    'Show 30 more lines'
  );
});

test('an answer of more blocks than the row pays frames for, being written: the newest have theirs', () => {
  // Sixty blocks: fifty frames are paid before any line (half of what a row draws), the
  // other ten are only the line that shows them. They are the oldest now.
  const row = answer('big', 60, 3, { streaming: true });
  const d = writing(row);
  assert.ok(whole(d, row, 59, 3), 'the newest block shows');
  const first = says(callsOf(d, row), `${block(d, row, 0)}:all:more`);
  assert.equal(first, 'Show 3 more lines');
});
