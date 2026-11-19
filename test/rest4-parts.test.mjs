// node --test test/
// An answer of very many parts (words, a fenced block, words, a fenced block…) is drawn a
// page of its parts at a time. Each part past the row's budget still took its own line
// (the words between blocks, the line that shows a block): 150 blocks were 11,254 calls of
// the kit for one drawing, about 165 were more than a frame takes (12,000), and such a
// row was not drawn at all. Counted as test/tidy3-budget.test.mjs does: every call of the
// kit that the row's own view makes for one drawing.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { CAPS, ids } = await import('../mod/rowparts.js');

const code = (n, tag = '') =>
  Array.from(
    { length: n },
    (_, i) =>
      `  const value${i} = compute(${i}, "text ${tag}${i}"); // line ${i}`
  );
// `blocks` fenced blocks, each under a line of words: twice as many parts. (An answer
// that was written: one that is being written shows its newest parts,
// test/rows5b-tail.test.mjs.)
const answerWith = (blocks, lines = 12, more = {}) => ({
  id: 'a-big',
  kind: 'text',
  rev: 1,
  streaming: false,
  ...more,
  text: Array.from(
    { length: blocks },
    (_, i) =>
      `Step ${i}:\n\n\`\`\`ts\n${code(lines, `b${i}n`).join('\n')}\n\`\`\`\n`
  ).join('\n'),
});

const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
const drawnIds = calls =>
  new Set(calls.flatMap(([name, args]) => (name === 'id' ? [args[0]] : [])));
// What the line named `id` says: the first words put there after it.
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
const pieces = calls =>
  calls
    .flatMap(([name, args]) =>
      name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
    )
    .join('');
const words = calls =>
  calls.flatMap(([name, args]) => (name === 'markdown' ? [args[0]] : []));
// The row as it is drawn while it is being written: once, and again at a piece.
function drawn(row) {
  const d = drive([...conversation(10), row]);
  d.state.run.state = 'running';
  d.draw();
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(500);
  return d;
}
// A row draws about its budget whatever it holds: the frames and lines the budget pays
// for, and each shown part's own line on top.
const WITHIN = CAPS.row * 1.15;
// A page of parts opened by hand shows as it was asked for: still well inside a frame.
const A_FRAME = 12000;

test('an answer of hundreds of fenced blocks draws about its budget, however many there are', () => {
  for (const blocks of [165, 200, 400, 1000]) {
    const row = answerWith(blocks, blocks > 400 ? 3 : 12);
    const d = drawn(row);
    const calls = callsOf(d, row);
    // (They were 11,709, 13,004, 20,404 and 42,196.)
    assert.ok(
      calls.length < WITHIN,
      `${calls.length} calls for one drawing of ${blocks} blocks`
    );
    const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
    const shown = CAPS.parts / 2;
    // Its first parts as any answer's: the words, each block in its frame, the first
    // ones with their lines.
    assert.equal(words(calls).length, shown);
    assert.ok(pieces(calls).includes('"text b0n2"'));
    assert.ok(
      drawnIds(calls).has(`${block(0)}:copy`) &&
        drawnIds(calls).has(`${block(shown - 1)}:copy`)
    );
    assert.equal(drawnIds(calls).has(`${block(shown)}:copy`), false);
    assert.equal(
      says(calls, `${block(shown)}:all:more`),
      null,
      'a block past the page has no line of its own'
    );
    // And one line for all the rest, which says how many there are: nothing is cut without a word.
    const rest = 2 * blocks - CAPS.parts;
    assert.equal(
      says(calls, `${ids.all(ids.parts(d.v.key, row))}:more`),
      `Show ${CAPS.partsPage} more parts (${rest.toLocaleString('en-US')} not shown)`
    );
  }
});

test('the next parts are one click away, a page at a time, and the ones before come back', () => {
  const row = answerWith(200);
  const d = drawn(row);
  const name = ids.all(ids.parts(d.v.key, row));
  const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
  const half = CAPS.partsPage / 2;
  d.clickOn(`${name}:more`);
  let calls = callsOf(d, row);
  assert.ok(calls.length < A_FRAME, `${calls.length} calls with a page more`);
  // The first page stays, the next is under it.
  assert.equal(words(calls).length, CAPS.parts / 2 + half);
  assert.ok(drawnIds(calls).has(`${block(0)}:copy`));
  assert.notEqual(
    says(calls, `${block(CAPS.parts / 2 + half - 1)}:all:more`),
    null,
    'the last block of the page'
  );
  assert.equal(
    says(calls, `${name}:more`),
    `Show ${CAPS.partsPage} more parts (${400 - CAPS.parts - CAPS.partsPage} not shown)`
  );
  assert.equal(says(calls, `${name}:less`), 'Show less');
  // A page further they are all there still: two pages are drawn at once.
  d.clickOn(`${name}:more`);
  calls = callsOf(d, row);
  assert.ok(calls.length < A_FRAME, `${calls.length} calls two pages on`);
  assert.equal(words(calls).length, CAPS.parts / 2 + 2 * half);
  // One more and the first parts fold away, and a line over the rest brings them back.
  d.clickOn(`${name}:more`);
  calls = callsOf(d, row);
  assert.ok(calls.length < WITHIN, `${calls.length} calls three pages on`);
  const from = CAPS.parts + CAPS.partsPage;
  assert.equal(words(calls).length, 2 * half);
  assert.equal(words(calls)[0], `${d.v.key}-md-a-big-${from}`);
  assert.equal(
    says(calls, `${name}:before`),
    `Show ${from} parts before (parts 1–${from} not shown)`
  );
  d.clickOn(`${name}:before`);
  assert.equal(words(callsOf(d, row))[0], `${d.v.key}-md-a-big-0`);
  // "Show less": as it was.
  d.clickOn(`${name}:less`);
  calls = callsOf(d, row);
  assert.equal(words(calls).length, CAPS.parts / 2);
  assert.equal(says(calls, `${name}:less`), null);
});

test('a find that stands in a part far down shows that page of the answer, and the block', async () => {
  const row = answerWith(300);
  const d = drawn(row);
  const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
  assert.equal(pieces(callsOf(d, row)).includes('"text b260n7"'), false);
  await d.command('find:text b260n7"');
  d.run(500);
  const found = callsOf(d, row);
  assert.ok(
    found.length < A_FRAME,
    `${found.length} calls with the find's page open`
  );
  assert.ok(
    pieces(found).includes('"text b260n7"'),
    'the line that was found is drawn'
  );
  assert.ok(drawnIds(found).has(`${block(260)}:copy`), 'in its frame');
  assert.equal(
    drawnIds(found).has(`${block(0)}:copy`),
    false,
    'the parts far above it are not drawn'
  );
  // And words between two blocks down there.
  await d.command('find:Step 287:');
  d.run(500);
  assert.ok(words(callsOf(d, row)).includes(`${d.v.key}-md-a-big-${2 * 287}`));
  await d.command('find:close');
  d.run(500);
  const after = callsOf(d, row);
  assert.equal(
    words(after)[0],
    `${d.v.key}-md-a-big-0`,
    'as it was before the find'
  );
  assert.equal(pieces(after).includes('"text b260n7"'), false);
});

test('an answer of no more parts than a page is drawn as before, whole', () => {
  // Fifty blocks under fifty lines of words: a hundred parts.
  const row = answerWith(CAPS.parts / 2);
  const d = drawn(row);
  const calls = callsOf(d, row);
  assert.equal(words(calls).length, CAPS.parts / 2);
  assert.equal(says(calls, `${ids.all(ids.parts(d.v.key, row))}:more`), null);
  assert.equal(drawnIds(calls).has(ids.all(ids.parts(d.v.key, row))), false);
  // Every block in its frame, the last one too: none is drawn as a line alone.
  const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
  assert.ok(drawnIds(calls).has(`${block(CAPS.parts / 2 - 1)}:copy`));
  // (As it was, 7,454: the budget, and each part's own line on top. One part more and
  // the parts page, their lines paid from the budget.)
  assert.ok(calls.length < CAPS.row * 1.3, `${calls.length} calls`);
  const paged = drawn(answerWith(CAPS.parts / 2 + 1));
  const more = callsOf(paged, paged.state.items.at(-1));
  assert.ok(more.length < WITHIN, `${more.length} calls for one part more`);
  assert.equal(
    says(more, `${ids.all(ids.parts(paged.v.key, paged.state.items.at(-1)))}:more`),
    'Show 2 more parts'
  );
});
