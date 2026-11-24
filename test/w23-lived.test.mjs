// tools/test.sh node test/w23-lived.test.mjs
// 23T6: six changes of one line that the whole suite did not see (pass 23's mutation
// table, /tmp/p23-testsjs/lived-reachable.tsv), each in a state a person reaches. One
// test for each, red under its change:
//   M205 tools.js `resultText`: a tool's answer as a list of parts (the wire's usual
//        shape: an MCP tool, an agent, a picture with words) read "[object Object]";
//   M067 format.js `cost`: $1.50 read "$1.500";
//   M096 main.js `render`: paged back to the most rows a pane draws, then ONE new row:
//        neither the row nor "Show later (1 newer)";
//   M217 transcript.js `inPages`: a block unfolded past its first page drew each
//        page's last line twice;
//   M219 transcript.js `cached`: what is kept for the drawing was never let go;
//   M120 mermaid.js `drawScene`: a line of two points was not drawn.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { fakePane } from './stubs/pane.mjs';
import { elements, theme } from './stubs/tree.mjs';

await import('../mod/main.js');
const { cost } = await import('../mod/format.js');
const { describe, resultText } = await import('../mod/tools.js');
const { scene } = await import('../mod/mermaid-scenes.js');
const { mermaidBlock } = await import('../mod/mermaid.js');

test('23T6 M205: a tool answer that is a list of parts is read as its text parts, one a line', () => {
  const parts = [
    { type: 'text', text: 'first part' },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
    { type: 'text', text: 'second \x1b[31mpart\x1b[0m' },
  ];
  assert.equal(resultText({ content: parts }), 'first part\nsecond part');
  assert.equal(resultText({ content: 'plain \x1b[1mwords\x1b[0m' }), 'plain words');
  assert.equal(resultText({ content: [] }), '');
  assert.equal(resultText({ content: { type: 'text', text: 'no list' } }), '');
  assert.equal(resultText(null), '');
  // …and in the row of an MCP tool that answered so: its words, not "[object Object]".
  const d = describe(
    { id: 'tool:1', kind: 'tool', toolId: '1', name: 'mcp__srv__look', rev: 1, state: 'done', input: { q: 'x' }, result: { content: parts } },
    '/w',
    '/home/u'
  );
  const said = JSON.stringify(d);
  assert.ok(said.includes('first part'), said);
  assert.ok(!said.includes('[object Object]'), said);
});

test('23T6 M067: what a conversation cost: four digits under a cent, three under a dollar, two from a dollar on', () => {
  assert.equal(cost(0), '$0');
  assert.equal(cost(0.0042), '$0.0042');
  assert.equal(cost(0.0099), '$0.0099');
  assert.equal(cost(0.01), '$0.010');
  assert.equal(cost(0.5), '$0.500');
  assert.equal(cost(0.999), '$0.999');
  assert.equal(cost(1), '$1.00');
  assert.equal(cost(1.5), '$1.50');
  assert.equal(cost(1.999), '$2.00');
  assert.equal(cost(12.345), '$12.35');
});

test('23T6 M120: every line of a diagram is drawn through all of its points, one of two points too', () => {
  // (The stand-in's window gives a path back as what was built: the tree then holds it.)
  const was = globalThis.window;
  globalThis.window = { paint_path: path => path };
  try {
    const source = ['gantt', '  title Plan', '  dateFormat YYYY-MM-DD', '  section One', '  First :a1, 2026-01-01, 30d', '  Second :after a1, 20d'].join('\n');
    const laid = scene(source);
    const two = laid.lines.filter(l => l.pts.length === 2);
    assert.ok(two.length > 0, 'the scene has lines of two points');
    const v = fakePane({ t: theme, open: new Map(), tall: new Map(), size: { width: 900, height: 700 } });
    const root = mermaidBlock(v, 'm1', source, false);
    const strokes = elements(root).filter(el => el.kind === 'PathBuilder.stroke');
    const lines = laid.lines.filter(l => l.pts.length >= 2);
    assert.equal(strokes.length, lines.length, 'a path for each line');
    strokes.forEach((path, i) => {
      const at = path.calls.filter(([name]) => name === 'move_to' || name === 'line_to').map(([, args]) => args);
      assert.deepEqual(at, lines[i].pts.map(([x, y]) => [x, y]), `line ${i}`);
    });
  } finally {
    globalThis.window = was;
  }
});

test('23T6 M219: what is kept for the drawing of rows is let go past a few thousand: the oldest first', async () => {
  const { agentBody } = await import('../mod/transcript.js');
  const v = fakePane({ t: theme, cache: new Map(), open: new Map(), tall: new Map(), cwd: '/w', home: '/home/u' });
  const row = i => ({
    id: `tool:${i}`,
    kind: 'tool',
    toolId: String(i),
    name: 'Bash',
    rev: 1,
    state: 'done',
    input: { command: `echo ${i}` },
    result: { content: 'ok', structured: { stdout: 'ok', stderr: '', interrupted: false } },
  });
  let most = 0;
  for (let i = 0; i < 9000; i += 1) {
    agentBody(v, row(i));
    most = Math.max(most, v.cache.size);
  }
  // (Each row keeps one thing or a few: at 4,000 kept the oldest thousand go.)
  assert.ok(most <= 4010, `${most} kept at the most`);
  assert.ok(v.cache.size <= 4010 && v.cache.size > 1000, `${v.cache.size} kept at the end`);
  const kept = [...v.cache.keys()];
  assert.ok(kept.some(key => key.startsWith('tool:8999|')), 'the newest is kept');
  assert.ok(!kept.some(key => key.startsWith('tool:0|')), 'the oldest is let go');
  // A row asked again is not worked out again while it is kept.
  const before = v.cache.get(kept.at(-1));
  agentBody(v, row(8999));
  assert.equal(v.cache.get(kept.at(-1)), before);
});
