// tools/test.sh node
// A diagram is drawn as elements of the kit: a box and its words for each node, a path
// for each line. It was drawn outside the row's budget: twenty flowcharts of 13 nodes in
// one answer were 14,600 calls for one drawing, and one of 300 nodes 15,600, more than a
// view has time for. A diagram is counted now by what its layout holds
// (mermaid-layout.js `diagramCost`) and paid from the row's budget (mod/transcript.js
// `paysFor`): one the row cannot pay for, or a large one, shows as its source, with a
// line that says so and draws it all the same.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { countFrames } from './stubs/heavy.mjs';
import { fakePane } from './stubs/pane.mjs';
import { stateOf } from './stubs/views.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const frames = countFrames(MyClaude);
const { CAPS, ids, rowTexts } = await import('../mod/rowparts.js');
const { diagram, diagramCost } = await import('../mod/mermaid-layout.js');
const { scene } = await import('../mod/mermaid-scenes.js');
const { mermaidBlock } = await import('../mod/mermaid.js');
const { segments } = await import('../mod/markdown.js');
const { applyLines, createState } = await import('../mod/store.js');

const flow = (nodes, tag = '') =>
  [
    'flowchart TD',
    ...Array.from(
      { length: nodes },
      (_, i) => `  N${tag}${i}[Node ${tag}${i} of the chart]`
    ),
    ...Array.from(
      { length: nodes - 1 },
      (_, i) => `  N${tag}${Math.floor(i / 2)} -->|go ${i + 1}| N${tag}${i + 1}`
    ),
  ].join('\n');
const answer = (count, nodes, more = {}) => ({
  id: 'mm',
  kind: 'text',
  rev: 1,
  text: Array.from(
    { length: count },
    (_, i) => `Chart ${i}:\n\n\`\`\`mermaid\n${flow(nodes, `c${i}x`)}\n\`\`\`\n`
  ).join('\n'),
  ...more,
});
const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
const wordsOf = calls =>
  calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
// The diagrams a drawing shows as pictures, by their number in the answer: a node's words
// are one piece there (in its source they are coloured word by word).
const pictures = calls =>
  wordsOf(calls).flatMap(w => {
    const m = /^Node c(\d+)x0 of the chart$/.exec(w);
    return m ? [Number(m[1])] : [];
  });
function shown(row) {
  const d = drive([...conversation(6), row]);
  d.run(500);
  // (Each chart is the part after its line of words: parts 1, 3, 5, …)
  const block = i => ids.md(d.v.key, row, 2 * i + 1);
  return { d, block };
}
const NOT_DRAWN = 'Not drawn: this answer shows a lot already.';
const LARGE = 'A large diagram: shown as its source.';

test('twenty diagrams in one answer: the row draws the ones it can pay for, the others show as their source and say so', () => {
  const row = answer(20, 13);
  const { d, block } = shown(row);
  const calls = callsOf(d, row);
  // (All twenty as pictures: 14,624 calls.)
  assert.ok(calls.length < 9000, `${calls.length} calls for the answer`);
  const drawn = pictures(calls);
  assert.ok(
    drawn.length >= 5 && drawn.length < 12,
    `${drawn.length} are pictures`
  );
  assert.deepEqual(
    drawn,
    Array.from({ length: drawn.length }, (_, i) => i),
    'the first ones'
  );
  const words = wordsOf(calls);
  assert.equal(
    words.filter(w => w === NOT_DRAWN).length,
    20 - drawn.length,
    'each of the others says that it is not drawn'
  );
  assert.equal(words.filter(w => w === 'Draw it').length, 20 - drawn.length);

  // "Draw it" on the last one: a picture now, paid from what the person asked for; the
  // ones that were pictures still are.
  d.clickOn(`${block(19)}:source`);
  d.run(300);
  const after = pictures(callsOf(d, row));
  assert.deepEqual(after, [...drawn, 19]);
  // Its "Source" takes it back to its source, for good: no line offers to draw it.
  d.clickOn(`${block(19)}:source`);
  d.run(300);
  assert.deepEqual(pictures(callsOf(d, row)), drawn);
  assert.equal(d.v.open.get(`${block(19)}:source`), true);
});

test('…every one of them asked for: as many as what the person asked for pays, and the rest say where the room is', () => {
  const row = answer(20, 13);
  const { d, block } = shown(row);
  const before = pictures(callsOf(d, row)).length;
  for (let i = before; i < 20; i += 1)
    d.v.open.set(`${block(i)}:source`, false);
  d.v.userScrolled();
  d.draw();
  d.run(300);
  const calls = callsOf(d, row);
  // (What a row's view has time for, with room to spare: test/rows5b-budget.test.mjs.)
  assert.ok(
    calls.length < 13000,
    `${calls.length} calls with all of them asked for`
  );
  const drawn = pictures(calls).length;
  assert.ok(drawn > before, 'more of them are pictures');
  const held = wordsOf(calls).filter(
    w => w === 'Not drawn: fold another block first'
  ).length;
  assert.equal(drawn + held, 20, `${drawn} drawn, ${held} held back`);
});

test('a diagram of 300 nodes shows as its source, with a line that says so; "Draw it anyway" draws it, "Source" takes it back', () => {
  const row = answer(1, 300);
  const { d, block } = shown(row);
  const calls = callsOf(d, row);
  // (As a picture: 15,659 calls. Its source: forty coloured lines.)
  assert.ok(calls.length < 3500, `${calls.length} calls for the answer`);
  assert.deepEqual(pictures(calls), []);
  const words = wordsOf(calls);
  assert.ok(words.includes(LARGE), `${words.filter(w => /diagram/i.test(w))}`);
  assert.ok(words.includes('Draw it anyway'));
  assert.ok(words.includes('mermaid'), 'under the name of what it is');
  assert.ok(
    words.includes('Show 100 more lines (560 not shown)'),
    'its source pages as any block'
  );

  d.clickOn(`${block(0)}:source`);
  d.run(300);
  const asked = callsOf(d, row);
  assert.deepEqual(pictures(asked), [0], 'asked for: drawn whatever it costs');
  assert.ok(asked.length > 10000);
  assert.ok(
    wordsOf(asked).includes('Source'),
    'with the way back to its source'
  );
  d.clickOn(`${block(0)}:source`);
  d.run(300);
  const back = callsOf(d, row);
  assert.deepEqual(pictures(back), []);
  assert.ok(back.length < 3500);
  assert.ok(wordsOf(back).includes('Show diagram'));
});

test("a large diagram asked for all the same is never the pane's own to draw: a frame that draws the row itself leaves the picture to the row's view", () => {
  const row = answer(1, 300);
  const { d, block } = shown(row);
  d.clickOn(`${block(0)}:source`);
  d.run(300);
  assert.deepEqual(pictures(callsOf(d, row)), [0]);
  // The rows' views go, and the pane draws its rows itself for a frame (as it does when
  // a row comes back into the window): all its rows in the one frame the kit gives it.
  d.v.rows.drop();
  frames.clear();
  d.draw();
  d.run(500);
  // (It drew the diagram too: 16,000 calls and more in the pane's own frame.)
  assert.ok(Math.max(...frames.calls) < 8000, `${Math.max(...frames.calls)} calls for a frame of the pane`);
  assert.deepEqual(pictures(callsOf(d, row)), [0], "the row's own view has drawn it again");
});

test('three large diagrams: none is drawn by itself, however much the row has left', () => {
  const row = answer(3, 100);
  const { d } = shown(row);
  const calls = callsOf(d, row);
  // (Three pictures: 15,769 calls.)
  assert.ok(calls.length < 7500, `${calls.length} calls`);
  assert.deepEqual(pictures(calls), []);
  assert.equal(wordsOf(calls).filter(w => w === LARGE).length, 3);
});

test('a diagram of ordinary size is the picture it was, with nothing said under it', () => {
  const row = answer(1, 13);
  const { d } = shown(row);
  const words = wordsOf(callsOf(d, row));
  assert.deepEqual(pictures(callsOf(d, row)), [0]);
  assert.ok(words.includes('Source'));
  assert.equal(words.includes(NOT_DRAWN) || words.includes(LARGE), false);
});

test('a diagram that is being written shows as the block it is, and is drawn when it is whole', () => {
  const whole = answer(1, 13).text;
  const row = {
    id: 'mm',
    kind: 'text',
    rev: 1,
    streaming: true,
    text: whole.slice(0, -5),
  };
  const d = drive([...conversation(6), row]);
  d.state.run.state = 'running';
  d.draw();
  d.run(500);
  assert.deepEqual(pictures(callsOf(d, row)), []);
  assert.ok(wordsOf(callsOf(d, row)).includes('writing…'));
  row.text = whole;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(500);
  assert.deepEqual(pictures(callsOf(d, row)), [0]);
});

// Every diagram of the recordings, and long ones of each kind that has a list.
function samples() {
  const out = [];
  for (const name of ['diagrams', 'scenes']) {
    const s = createState();
    applyLines(
      s,
      fs.readFileSync(
        new URL(`../fixtures/${name}.jsonl`, import.meta.url),
        'utf8'
      )
    );
    for (const row of s.items)
      if (row.kind === 'text')
        for (const part of segments(row.text))
          if (part.type === 'mermaid') out.push(part.text);
  }
  const seq = n =>
    [
      'sequenceDiagram',
      ...['A', 'B', 'C'].map(p => `  participant ${p}`),
      ...Array.from(
        { length: n },
        (_, i) => `  ${'ABC'[i % 3]}->>${'BCA'[i % 3]}: message ${i}`
      ),
    ].join('\n');
  const pie = n =>
    [
      'pie title Things',
      ...Array.from({ length: n }, (_, i) => `  "Slice ${i}" : ${i + 1}`),
    ].join('\n');
  out.push(flow(13), flow(100), flow(300), seq(10), seq(200), pie(5), pie(40));
  return out;
}

test('what a diagram is counted as is close to what drawing it takes, for every kind', () => {
  const kit = (globalThis.__kit ??= { calls: [] });
  const was = kit.calls;
  const kinds = new Set();
  try {
    for (const [i, text] of samples().entries()) {
      const d = diagram(text) ?? scene(text);
      if (!d) continue;
      kinds.add(d.kind);
      kit.calls = [];
      // (Asked for: drawn whatever it costs.)
      const v = fakePane({
        t: new Proxy({}, { get: () => '#102030' }),
        open: new Map([[`d${i}:source`, false]]),
      });
      mermaidBlock(v, `d${i}`, text, false);
      const took = kit.calls.length;
      const counted = diagramCost(d);
      assert.ok(
        counted > took * 0.7 && counted < took * 1.45,
        `${text.split('\n')[0]}: counted ${counted}, took ${took}`
      );
    }
  } finally {
    kit.calls = was;
  }
  assert.deepEqual([...kinds].sort(), [
    'graph',
    'pie',
    'scene',
    'sequence',
    'xychart',
  ]);
});

test('what a find reads of a large diagram is the source it shows as, by its pages', () => {
  const row = answer(1, 300);
  const [, text] = rowTexts(row, { key: 'k' }).texts;
  assert.equal(text.name, 'block');
  assert.ok(text.text.startsWith('flowchart TD'));
  assert.deepEqual(text.more, {
    id: ids.all(ids.md('k', row, 1)),
    after: CAPS.code,
    page: CAPS.page,
    window: CAPS.window,
  });
  // One of ordinary size is read as the words on its picture.
  const [, small] = rowTexts(answer(1, 13), { key: 'k' }).texts;
  assert.equal(small.name, 'diagram');
  assert.equal(small.more, null);
});
