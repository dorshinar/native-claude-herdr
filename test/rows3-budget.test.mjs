// node --test test/
// What one row draws without being asked, all its blocks together (mod/transcript.js
// `afforded`, CAPS.row): a running agent whose last steps are edits, an answer with many
// fenced blocks. Counted as test/frames.test.mjs's neighbours do: every call of the kit
// that the row's own view makes for one drawing.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { CAPS } = await import('../mod/rowparts.js');

const code = (n, tag = '') =>
  Array.from(
    { length: n },
    (_, i) =>
      `  const value${i} = compute(${i}, "text ${tag}${i}"); // line ${i}`
  );
// An edit of sixty lines: its diff shows 28 folded (CAPS.diff).
const edit = (i, more = {}) => ({
  id: `tool:e${i}`,
  kind: 'tool',
  toolId: `e${i}`,
  name: 'Edit',
  rev: 1,
  state: 'done',
  ...more,
  input: { file_path: `/w/src/file${i}.ts`, old_string: 'a', new_string: 'b' },
  result: {
    content: 'ok',
    structured: {
      filePath: `/w/src/file${i}.ts`,
      structuredPatch: [
        {
          oldStart: 10,
          newStart: 10,
          oldLines: 30,
          newLines: 30,
          lines: code(60, `e${i}-`).map((l, k) =>
            k % 3 === 0 ? `-${l}` : k % 3 === 1 ? `+${l}` : ` ${l}`
          ),
        },
      ],
    },
  },
});
const agentWith = children => ({
  id: 'tool:ag',
  kind: 'tool',
  toolId: 'ag',
  name: 'Agent',
  rev: 1,
  state: 'running',
  at: 1_700_000_000_000,
  input: {
    description: 'Refactor things',
    prompt: 'Do it',
    subagent_type: 'general-purpose',
  },
  children,
});
const answerWith = (blocks, lines = 30) => ({
  id: 'a-big',
  kind: 'text',
  rev: 1,
  streaming: true,
  text: Array.from(
    { length: blocks },
    (_, i) =>
      `Step ${i}:\n\n\`\`\`ts\n${code(lines, `b${i}n`).join('\n')}\n\`\`\`\n`
  ).join('\n'),
});

// The calls of the kit that the row's own view made for its last drawing.
const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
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
// One more piece of the row arrives: it is drawn again.
function touch(d, row) {
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
}

test('a running agent whose last fifteen steps are edits: the newest show their diffs, the others say how many lines there are to show', async () => {
  const steps = Array.from({ length: 15 }, (_, i) => edit(i, { parent: 'ag' }));
  const agent = agentWith(steps);
  const d = drive([...conversation(10), agent]);
  d.state.run.state = 'running';
  d.draw();
  touch(d, agent);
  const calls = callsOf(d, agent);
  // (It was 27,631 calls at every piece of the agent's stream: a frame can take 12,000.)
  assert.ok(
    calls.length < 9500,
    `${calls.length} calls for one drawing of the agent's row`
  );
  const more = i => says(calls, `${d.v.key}-tool-tool:e${i}:all:more`);
  // Every step's own line and frame are paid first (CAPS.head, CAPS.frame). Then the
  // newest two: 28 of their 60 lines, as each would show alone; the third, what is left.
  for (const i of [14, 13])
    assert.equal(more(i), 'Show 32 more lines', `step ${i}`);
  const left = CAPS.row - 15 * (CAPS.head + CAPS.frame) - 2 * 28 * CAPS.diffLine;
  assert.equal(more(12), `Show ${60 - Math.floor(left / CAPS.diffLine)} more lines`);
  assert.equal(more(12), 'Show 48 more lines');
  // The oldest ones: their line of the list, and how to see the diff. Nothing is cut
  // without a word.
  for (const i of [0, 5, 10])
    assert.equal(more(i), 'Show 60 more lines', `step ${i}`);
  const drawn = pieces(calls);
  assert.ok(drawn.includes('"text e14-0"'), 'the newest diff is drawn');
  assert.equal(drawn.includes('"text e0-0"'), false);
  // Every step still has its own line, with the file it edited.
  for (let i = 0; i < 15; i += 1)
    assert.ok(drawn.includes(`file${i}.ts`), `step ${i}`);

  // One click on that line shows the diff, and the newest ones stay as they are.
  d.clickOn(`${d.v.key}-tool-tool:e0:all:more`);
  const after = callsOf(d, agent);
  assert.ok(
    pieces(after).includes('"text e0-59"'),
    'all sixty lines of the step that was asked for'
  );
  assert.equal(says(after, `${d.v.key}-tool-tool:e0:all:more`), null);
  assert.equal(
    says(after, `${d.v.key}-tool-tool:e14:all:more`),
    'Show 32 more lines'
  );
  // A step unfolded by hand (or by a find) shows as it would alone.
  await d.command(`open:${d.v.key}-tool-tool:e5`);
  d.run(100);
  const opened = callsOf(d, agent);
  assert.equal(
    says(opened, `${d.v.key}-tool-tool:e5:all:more`),
    'Show 32 more lines'
  );
  assert.ok(pieces(opened).includes('"text e5-0"'));
});

test("everything unfolded (Ctrl+O) does not lift the budget of an agent's row", () => {
  const steps = Array.from({ length: 15 }, (_, i) =>
    edit(i, { parent: 'ag', state: 'done' })
  );
  const agent = {
    ...agentWith(steps),
    state: 'done',
    result: { content: 'done' },
  };
  const d = drive([...conversation(10), agent]);
  d.v.toggleDetails(d.cx);
  d.draw();
  d.run(500);
  const calls = callsOf(d, agent);
  assert.ok(pieces(calls).includes('"text e14-0"'), 'the agent is unfolded');
  assert.ok(calls.length < 9500, `${calls.length} calls`);
});

test('an answer with twenty-three fenced blocks: the first ones whole, the later ones one click away, each saying how many lines', async () => {
  // (One that is not being written: while it is, its newest blocks are the ones paid
  // first, test/rows7-newest.test.mjs.)
  const row = { ...answerWith(23), streaming: false };
  const d = drive([...conversation(10), row]);
  d.draw();
  touch(d, row);
  const calls = callsOf(d, row);
  // (It was 32,674 calls at every piece that arrived.)
  assert.ok(
    calls.length < 9500,
    `${calls.length} calls for one drawing of the answer`
  );
  const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
  const more = (from, i) => says(from, `${block(i)}:all:more`);
  // What the budget pays for: the frames of the twenty-three blocks, then 102 lines at
  // 45 calls each. Three blocks of thirty, …
  for (const i of [0, 1, 2])
    assert.equal(more(calls, i), null, `block ${i} shows whole`);
  // … twelve lines of the fourth, and of every later one its head and this line.
  assert.equal(more(calls, 3), 'Show 18 more lines');
  for (const i of [4, 12, 22])
    assert.equal(more(calls, i), 'Show 30 more lines', `block ${i}`);
  assert.equal(Math.floor((CAPS.row - 23 * CAPS.frame) / CAPS.codeLine), 3 * 30 + 12);
  const drawn = pieces(calls);
  assert.ok(drawn.includes('"text b0n29"'));
  assert.ok(drawn.includes('"text b3n11"'));
  assert.equal(drawn.includes('"text b3n12"'), false);
  assert.equal(drawn.includes('"text b22n0"'), false);

  // The click shows that block, and no other block moves.
  d.clickOn(`${block(22)}:all:more`);
  const after = callsOf(d, row);
  assert.ok(pieces(after).includes('"text b22n29"'));
  assert.equal(more(after, 22), null);
  assert.equal(more(after, 3), 'Show 18 more lines');
  assert.equal(more(after, 21), 'Show 30 more lines');

  // A find that stands in a block the budget left folded shows what it found.
  assert.equal(pieces(after).includes('"text b15n7"'), false);
  await d.command('find:text b15n7"');
  d.run(500);
  const found = callsOf(d, row);
  assert.ok(
    pieces(found).includes('"text b15n7"'),
    'the line that was found is drawn'
  );
  assert.equal(
    more(found, 16),
    'Show 30 more lines',
    'the blocks around it stay folded'
  );
  // The find closes: the block is as it was.
  await d.command('find:close');
  d.run(500);
  assert.equal(pieces(callsOf(d, row)).includes('"text b15n7"'), false);
});

test('a row within its budget is drawn as before: eight short blocks all show whole', () => {
  const row = answerWith(8, 10);
  const d = drive([...conversation(4), row]);
  const calls = callsOf(d, row);
  for (let i = 0; i < 8; i += 1) {
    assert.equal(
      says(calls, `${d.v.key}-md-a-big-${2 * i + 1}:all:more`),
      null
    );
    assert.ok(pieces(calls).includes(`"text b${i}n9"`));
  }
});
