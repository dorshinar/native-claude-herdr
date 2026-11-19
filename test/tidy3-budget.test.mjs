// node --test test/
// What a row draws without being asked is its budget (rowparts.js CAPS.row), with all of
// it counted: not only the lines of its blocks but each block's frame and each step's
// own line. Counted as test/rows3-budget.test.mjs does: every call of the kit that the
// row's own view makes for one drawing.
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
// A command that printed thirty lines: ten show folded (CAPS.output).
const bash = (name, more = {}) => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'Bash',
  rev: 1,
  state: 'done',
  ...more,
  input: { command: `ls -la /w/src/${name}` },
  result: { content: code(30, `${name}-`).join('\n') },
});
const agent = (name, children, more = {}) => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'Agent',
  rev: 1,
  state: 'running',
  at: 1_700_000_000_000,
  input: {
    description: `Refactor ${name}`,
    prompt: 'Do it',
    subagent_type: 'general-purpose',
  },
  children,
  ...more,
});
// (`written`: not being written any more. An answer of more than a hundred parts that is
// shows its newest ones: test/rows5b-tail.test.mjs.)
const answerWith = (blocks, lines = 30, written = false) => ({
  id: 'a-big',
  kind: 'text',
  rev: 1,
  streaming: !written,
  text: Array.from(
    { length: blocks },
    (_, i) =>
      `Step ${i}:\n\n\`\`\`ts\n${code(lines, `b${i}n`).join('\n')}\n\`\`\`\n`
  ).join('\n'),
});

// The calls of the kit that the row's own view made for its last drawing.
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
// The row as it is drawn while it is being written: once, and again at a piece.
function drawn(row, prepare) {
  const d = drive([...conversation(10), row]);
  d.state.run.state = 'running';
  prepare?.(d);
  d.draw();
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(500);
  return d;
}
// A row past its budget still draws what must show of every block and step (each one's
// own line): so much over is what that takes, and no more.
const WITHIN = CAPS.row * 1.15;

test("an agent whose last fifteen steps are edits draws about its budget, the steps' own lines and the diffs' frames counted in", () => {
  const steps = Array.from({ length: 15 }, (_, i) => edit(i, { parent: 'ag' }));
  const row = agent('ag', steps);
  const d = drawn(row);
  const calls = callsOf(d, row);
  // (It was 8,233: the budget's 6,000 in lines, and the frames and heads on top.)
  assert.ok(
    calls.length < WITHIN,
    `${calls.length} calls for one drawing of the agent's row`
  );
  const more = i => says(calls, `${d.v.key}-tool-tool:e${i}:all:more`);
  // The newest two show as each would alone, 28 of 60 lines; the third what is left.
  for (const i of [14, 13])
    assert.equal(more(i), 'Show 32 more lines', `step ${i}`);
  assert.match(more(12), /^Show \d+ more lines/);
  assert.ok(
    pieces(calls).includes('"text e12-0"'),
    'the third newest shows some of its diff'
  );
  // The older ones: their own line, and how to see the diff. Nothing is cut without a word.
  for (const i of [0, 5, 10])
    assert.equal(more(i), 'Show 60 more lines', `step ${i}`);
  for (let i = 0; i < 15; i += 1)
    assert.ok(pieces(calls).includes(`file${i}.ts`), `step ${i}`);
  // A diff paged by hand shows what was asked for, and no other step moves by a line.
  const before = more(12);
  d.clickOn(`${d.v.key}-tool-tool:e0:all:more`);
  const after = callsOf(d, row);
  assert.ok(pieces(after).includes('"text e0-59"'));
  assert.equal(says(after, `${d.v.key}-tool-tool:e12:all:more`), before);
  assert.equal(
    says(after, `${d.v.key}-tool-tool:e14:all:more`),
    'Show 32 more lines'
  );
});

test("an answer with twenty-three fenced blocks draws about its budget, the blocks' frames counted in", () => {
  // (Written to its end: one that is being written pays its newest blocks first,
  // test/rows7-newest.test.mjs.)
  const row = answerWith(23, 30, true);
  const d = drawn(row);
  const calls = callsOf(d, row);
  // (It was 8,055.)
  assert.ok(
    calls.length < WITHIN,
    `${calls.length} calls for one drawing of the answer`
  );
  const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
  const more = (from, i) => says(from, `${block(i)}:all:more`);
  // The frames of all twenty-three first, then lines with what is left: three blocks of
  // thirty, and some of the fourth.
  const lines = Math.floor((CAPS.row - 23 * CAPS.frame) / CAPS.codeLine);
  assert.ok(lines >= 91 && lines < 120, `${lines} lines`);
  for (const i of [0, 1, 2])
    assert.equal(more(calls, i), null, `block ${i} shows whole`);
  assert.equal(more(calls, 3), `Show ${120 - lines} more lines`);
  for (const i of [4, 12, 22])
    assert.equal(more(calls, i), 'Show 30 more lines', `block ${i}`);
  // Every block keeps its frame: what it is written in, and the button that copies it.
  for (let i = 0; i < 23; i += 1)
    assert.ok(drawnIds(calls).has(`${block(i)}:copy`), `block ${i}`);
  // A block paged by hand: that block shows, and no other moves.
  d.clickOn(`${block(22)}:all:more`);
  const after = callsOf(d, row);
  assert.ok(pieces(after).includes('"text b22n29"'));
  assert.equal(more(after, 3), `Show ${120 - lines} more lines`);
  assert.equal(more(after, 21), 'Show 30 more lines');
});

test('an agent whose steps are agents: the newest show their steps, the older ones their own line, and a click opens one', () => {
  const inner = k =>
    agent(
      `in${k}`,
      Array.from({ length: 15 }, (_, i) =>
        bash(`s${k}-${i}`, { parent: `in${k}` })
      ),
      { parent: 'ag' }
    );
  const row = agent(
    'ag',
    Array.from({ length: 15 }, (_, k) => inner(k))
  );
  const d = drawn(row);
  const calls = callsOf(d, row);
  // (It was 32,750: 225 steps, each with its own line and its output's frame.)
  assert.ok(
    calls.length < CAPS.row * 1.3,
    `${calls.length} calls for one drawing`
  );
  const step = (k, i) => `${d.v.key}-tool-tool:s${k}-${i}`;
  const ids = drawnIds(calls);
  // The newest agent's steps all have their line, and its last output shows.
  for (let i = 0; i < 15; i += 1)
    assert.ok(ids.has(step(14, i)), `step ${i} of the newest agent`);
  assert.ok(pieces(calls).includes('"text s14-14-0"'));
  // Every agent has its own line; the oldest ones show no step.
  for (let k = 0; k < 15; k += 1)
    assert.ok(ids.has(`${d.v.key}-tool-tool:in${k}`), `agent ${k}`);
  for (const k of [0, 1, 5])
    assert.equal(ids.has(step(k, 14)), false, `agent ${k} shows no step`);
  // One click on its line opens it (not two: it was closed for want of budget, not by hand).
  d.clickOn(`${d.v.key}-tool-tool:in0`);
  const opened = drawnIds(callsOf(d, row));
  for (let i = 0; i < 15; i += 1)
    assert.ok(opened.has(step(0, i)), `step ${i} of the agent that was opened`);
  // And one more closes it again.
  d.clickOn(`${d.v.key}-tool-tool:in0`);
  assert.equal(drawnIds(callsOf(d, row)).has(step(0, 14)), false);
});

test('"everything open" (Ctrl+O) opens no more agents among the steps than the row can pay for', () => {
  const inner = k =>
    agent(
      `in${k}`,
      Array.from({ length: 15 }, (_, i) =>
        bash(`s${k}-${i}`, { parent: `in${k}` })
      ),
      { parent: 'ag' }
    );
  const row = agent(
    'ag',
    Array.from({ length: 15 }, (_, k) => inner(k))
  );
  const d = drawn(row, d => d.v.toggleDetails(d.cx));
  const calls = callsOf(d, row);
  assert.ok(
    calls.length < CAPS.row * 1.3,
    `${calls.length} calls for one drawing`
  );
  assert.ok(
    drawnIds(calls).has(`${d.v.key}-tool-tool:s14-14`),
    'the newest agent is open'
  );
});

test('an answer with a hundred and fifty fenced blocks is drawn within its budget: the first ones in their frames, the rest a page of parts away', () => {
  const row = answerWith(150, 12, true);
  const d = drawn(row);
  const calls = callsOf(d, row);
  // (It was 20,055, then 11,254: a frame can take about 12,000, and a row past it is not
  // drawn at all. An answer of so many parts now shows a page of them: rowparts.js
  // CAPS.parts, and test/rest4-parts.test.mjs.)
  assert.ok(
    calls.length < WITHIN,
    `${calls.length} calls for one drawing of the answer`
  );
  const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
  const parts = `${d.v.key}-parts-a-big:all`;
  const ids = drawnIds(calls);
  // The frames may take half the budget: as many blocks as that are a page of parts.
  const framed = Math.floor(CAPS.row / 2 / CAPS.frame);
  assert.equal(framed, CAPS.parts / 2);
  assert.ok(ids.has(`${block(0)}:copy`));
  assert.ok(ids.has(`${block(framed - 1)}:copy`));
  assert.equal(ids.has(`${block(framed)}:copy`), false);
  // The first blocks show their lines; every other block of the page says how many it
  // has, and one line says how many parts there are besides: nothing is cut without a word.
  assert.ok(pieces(calls).includes('"text b0n11"'));
  let whole = 0;
  for (let i = 0; i < framed; i += 1) {
    const line = says(calls, `${block(i)}:all:more`);
    if (line === null) whole += 1;
    else assert.match(line, /^Show \d+ more lines?$/, `block ${i}`);
  }
  assert.ok(whole > 0 && whole < framed, `${whole} blocks show whole`);
  assert.equal(says(calls, `${parts}:more`), `Show ${CAPS.partsPage} more parts (200 not shown)`);
  // The words between the blocks of the page are all there.
  const words = from => from.flatMap(([name, args]) => (name === 'markdown' ? [args[0]] : []));
  assert.equal(words(calls).length, framed);
  assert.equal(words(calls).at(-1), `${d.v.key}-md-a-big-${2 * (framed - 1)}`, 'the words over the last block of the page');
  // A page more by hand: its blocks are past what the frames may take, and each is the
  // line that shows it.
  d.clickOn(`${parts}:more`);
  const more = callsOf(d, row);
  assert.ok(more.length < 12000, `${more.length} calls with a page more`);
  const last = framed + CAPS.partsPage / 2 - 1;
  assert.equal(words(more).at(-1), `${d.v.key}-md-a-big-${2 * last}`);
  assert.equal(drawnIds(more).has(`${block(framed)}:copy`), false);
  assert.equal(says(more, `${block(framed)}:all:more`), 'Show 12 more lines');
  assert.equal(says(more, `${block(last)}:all:more`), 'Show 12 more lines');
  // One click on such a line shows the block, in its frame, and the one before stays a line.
  d.clickOn(`${block(last)}:all:more`);
  const after = callsOf(d, row);
  assert.ok(pieces(after).includes(`"text b${last}n11"`));
  assert.ok(drawnIds(after).has(`${block(last)}:copy`));
  assert.equal(drawnIds(after).has(`${block(last - 1)}:copy`), false);
  assert.equal(says(after, `${block(last - 1)}:all:more`), 'Show 12 more lines');
});

test('a find that stands in a block drawn as one line shows the block', async () => {
  const row = answerWith(150, 12, true);
  const d = drawn(row);
  const block = i => `${d.v.key}-md-a-big-${2 * i + 1}`;
  // (A page of parts more by hand: its blocks are drawn as the line that shows each.)
  d.clickOn(`${d.v.key}-parts-a-big:all:more`);
  assert.equal(drawnIds(callsOf(d, row)).has(`${block(70)}:all:more`), true);
  assert.equal(pieces(callsOf(d, row)).includes('"text b70n7"'), false);
  await d.command('find:text b70n7"');
  d.run(500);
  const found = callsOf(d, row);
  assert.ok(
    pieces(found).includes('"text b70n7"'),
    'the line that was found is drawn'
  );
  assert.ok(drawnIds(found).has(`${block(70)}:copy`), 'in its frame');
  assert.equal(
    drawnIds(found).has(`${block(71)}:copy`),
    false,
    'the block after it stays a line'
  );
  await d.command('find:close');
  d.run(500);
  assert.equal(pieces(callsOf(d, row)).includes('"text b70n7"'), false);
});

test('a row within its budget is drawn as before', () => {
  const row = answerWith(5, 10);
  const d = drawn(row);
  const calls = callsOf(d, row);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(
      says(calls, `${d.v.key}-md-a-big-${2 * i + 1}:all:more`),
      null
    );
    assert.ok(pieces(calls).includes(`"text b${i}n9"`));
  }
  // One edit, one command: as each shows alone.
  const one = agent('ag', [
    edit(0, { parent: 'ag' }),
    bash('one', { parent: 'ag' }),
  ]);
  const single = drawn(one);
  const drawnOne = callsOf(single, one);
  assert.equal(
    says(drawnOne, `${single.v.key}-tool-tool:e0:all:more`),
    'Show 32 more lines'
  );
  assert.ok(pieces(drawnOne).includes('"text one-9"'));
});
