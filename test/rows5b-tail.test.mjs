// tools/test.sh node
// An answer of more parts than show at once pages them (test/rest4-parts.test.mjs): the
// first hundred, and "Show 50 more parts". While such an answer was being written, its
// newest parts sat behind that line: the words Claude was writing were not on screen.
// They are now, while the view follows the conversation's end: the parts are paged as
// they come, as the line would page them.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { CAPS, ids } = await import('../mod/rowparts.js');

const code = (n, tag) =>
  Array.from({ length: n }, (_, i) => `  const value${i} = compute(${i}, "text ${tag}${i}");`);
// `blocks` fenced blocks, each under a line of words: twice as many parts.
const textOf = (blocks, lines = 3) =>
  Array.from(
    { length: blocks },
    (_, i) => `Step ${i}:\n\n\`\`\`ts\n${code(lines, `b${i}n`).join('\n')}\n\`\`\`\n`
  ).join('\n');
const answer = (blocks, more = {}) => ({
  id: 'a-big',
  kind: 'text',
  rev: 1,
  streaming: true,
  ...more,
  text: textOf(blocks),
});

const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
// The parts that are words, by their number among the answer's parts.
const wordsAt = calls =>
  calls.flatMap(([name, args]) =>
    name === 'markdown' ? [Number(String(args[0]).split('-').pop())] : []
  );
function says(calls, id) {
  const at = calls.findIndex(([name, args]) => name === 'id' && args[0] === id);
  if (at < 0) return null;
  for (let i = at + 1; i < calls.length; i += 1) {
    const [name, args] = calls[i];
    if (name === 'id') return null;
    if (name === 'child' && typeof args[0] === 'string') return args[0];
  }
  return null;
}
// A pane on a conversation whose last row is the answer, being written.
function writing(row) {
  const d = drive([...conversation(10), row]);
  d.state.run.state = 'running';
  d.draw();
  d.run(500);
  return d;
}
// A piece more of the answer: it has `blocks` blocks now.
function piece(d, row, blocks) {
  row.text = textOf(blocks);
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(100);
}
const nameOf = (d, row) => ids.all(ids.parts(d.v.key, row));

test('while an answer of more than a hundred parts is being written, its newest part is drawn', () => {
  const row = answer(40);
  const d = writing(row);
  assert.equal(Math.max(...wordsAt(callsOf(d, row))), 78, 'eighty parts: all of them');
  // It grows past a hundred parts, and on: the newest is there at every piece.
  for (const blocks of [55, 70, 76, 101, 130]) {
    piece(d, row, blocks);
    const calls = callsOf(d, row);
    const at = wordsAt(calls);
    assert.equal(Math.max(...at), 2 * blocks - 2, `${2 * blocks} parts: the newest words`);
    assert.equal(says(calls, `${nameOf(d, row)}:more`), null, 'no line to page under them');
    // What is drawn at once stays what a row may cost: the parts before fold away, a
    // page at a time, and never so that fewer than a page of parts show.
    const shown = 2 * blocks - Math.min(...at);
    assert.ok(
      shown > CAPS.partsPage && shown <= CAPS.parts + 2 * CAPS.partsPage,
      `${shown} parts show`
    );
    assert.ok(calls.length < CAPS.row * 1.5, `${calls.length} calls a drawing`);
  }
  // Paged so far, the first parts are behind a line of their own.
  assert.equal(
    says(callsOf(d, row), `${nameOf(d, row)}:before`),
    'Show 50 parts before (parts 1–200 not shown)'
  );
});

test('an answer of hundreds of blocks that is being written draws about what a row may, however many there are', () => {
  for (const blocks of [51, 76, 165, 400, 1000]) {
    const row = answer(blocks);
    row.text = textOf(blocks, blocks > 400 ? 3 : 12);
    const d = writing(row);
    const calls = callsOf(d, row);
    assert.equal(Math.max(...wordsAt(calls)), 2 * blocks - 2, 'the newest words');
    // (The row's sum, and each shown part's own line on top: two pages of them at most
    // besides the first hundred.)
    assert.ok(calls.length < CAPS.row * 1.5, `${calls.length} calls for ${blocks} blocks`);
  }
});

test('the parts that fold away as the answer goes on leave their height as room: what is on screen stays where it is', () => {
  const row = answer(40);
  const d = writing(row);
  const name = nameOf(d, row);
  piece(d, row, 100);
  assert.equal(Math.min(...wordsAt(callsOf(d, row))), 0, 'two hundred parts: all drawn');
  assert.equal(d.v.open.has(`${name}:room`), false);
  // The layout said how tall the first hundred parts are, and the page after them.
  d.v.tall.set(`${name}:page:0`, 900);
  d.v.tall.set(`${name}:page:1`, 400);
  d.v.tall.set(`${name}:page:2`, 300);
  piece(d, row, 101);
  assert.equal(Math.min(...wordsAt(callsOf(d, row))), 150, 'they fold away');
  assert.deepEqual(d.v.open.get(`${name}:room`), [3, 1300]);
  // A piece that pages nothing further changes nothing of it.
  d.v.tall.set(`${name}:page:2`, 350);
  piece(d, row, 102);
  assert.deepEqual(d.v.open.get(`${name}:room`), [3, 1300]);
});

test('the one part past a page shows as it comes', () => {
  // A hundred parts, and words under the last block: the hundred and first.
  const row = answer(50);
  const d = writing(row);
  assert.equal(Math.max(...wordsAt(callsOf(d, row))), 98);
  row.text = `${textOf(50)}\nAnd one thing more.`;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  // (A heavy answer's view waits a tenth of a second for more: test/rows7-gather.test.mjs.)
  d.run(100);
  const calls = callsOf(d, row);
  assert.equal(Math.max(...wordsAt(calls)), 100);
  assert.equal(says(calls, `${nameOf(d, row)}:more`), null);
});

test('the answer ends: what was on screen stays', () => {
  const row = answer(40);
  const d = writing(row);
  piece(d, row, 70);
  const before = wordsAt(callsOf(d, row));
  row.streaming = false;
  row.rev += 1;
  d.state.rev += 1;
  d.state.run.state = 'idle';
  d.v.changed();
  d.draw();
  d.run(500);
  assert.deepEqual(wordsAt(callsOf(d, row)), before);
});

test('an answer the person paged themselves stays as they left it', () => {
  const row = answer(40);
  const d = writing(row);
  piece(d, row, 70);
  const name = nameOf(d, row);
  // "Show less": the first hundred parts, and the line for the rest.
  d.clickOn(`${name}:less`);
  assert.equal(Math.max(...wordsAt(callsOf(d, row))), CAPS.parts - 2);
  piece(d, row, 90);
  const calls = callsOf(d, row);
  assert.equal(Math.max(...wordsAt(calls)), CAPS.parts - 2, 'a piece more opens nothing');
  assert.equal(says(calls, `${name}:more`), `Show ${CAPS.partsPage} more parts (80 not shown)`);
});

test('while the person reads elsewhere, nothing is paged under them', () => {
  const row = answer(40);
  const d = writing(row);
  d.heights.set(row.id, 3000);
  d.draw();
  d.wheel(600);
  d.run(500);
  assert.equal(d.v.pos.following, false);
  piece(d, row, 70);
  const calls = callsOf(d, row);
  assert.equal(Math.min(...wordsAt(calls)), 0, 'the first parts stay');
  assert.equal(Math.max(...wordsAt(calls)), CAPS.parts - 2);
  assert.equal(says(calls, `${nameOf(d, row)}:more`), 'Show 40 more parts');
});

test('an answer read back from the log shows its first hundred parts, as before', () => {
  const row = answer(70, { streaming: false });
  const d = drive([...conversation(10), row]);
  d.run(500);
  const calls = callsOf(d, row);
  assert.equal(Math.max(...wordsAt(calls)), CAPS.parts - 2);
  assert.equal(says(calls, `${nameOf(d, row)}:more`), 'Show 40 more parts');
});
