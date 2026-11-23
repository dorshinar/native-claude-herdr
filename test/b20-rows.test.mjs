// tools/test.sh node test/b20-rows.test.mjs
// Pass 20's rows lens:
// 20B1: a diagram line's statements were cut by a pattern that read on to the line's
//   end at each ";" (the square of the line), and a source of 3,000 statements on one
//   line was "small": laid out inside the row's drawing.
// 20B2: what a skill an MCP server serves tells Claude begins otherwise than a folder's
//   skill: it was no skill's words to the reducer.
// 20B3: an ended task that starts again kept its first end's report.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { statements, sourceSize, diagram } = await import('../mod/mermaid-layout.js');
const { apply, createState } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');

test('20B1: statements are cut at each ";" outside quotes, as the pattern cut them, in one pass', () => {
  const pattern = line => line.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  for (const line of [
    '',
    ';',
    'A;B',
    'A-->B; B-->C;',
    'A["x;y"]-->B; C',
    'A["x;y]-->B; C',
    '"a;b";"c;d";e',
    'a";"b";"c',
    ';;;"',
  ])
    assert.deepEqual(statements(line), pattern(line), line);
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 5000; i += 1) {
    let line = '';
    for (let j = Math.floor(rand() * 24); j > 0; j -= 1) line += 'a;"; -'[Math.floor(rand() * 6)];
    assert.deepEqual(statements(line), pattern(line), line);
  }
  // A line of 100,000 statements: at once (the pattern took the square of it).
  const from = performance.now();
  assert.equal(statements('A;'.repeat(100000)).length, 100001);
  assert.ok(performance.now() - from < 500);
});

test('20B1: a source is large by its statements and by its longest line, not by its line breaks alone', () => {
  assert.deepEqual(sourceSize('flowchart TD\nA-->B\nB-->C'), { lines: 3, large: false });
  assert.deepEqual(sourceSize('flowchart TD\nA-->B; B-->C'), { lines: 3, large: false });
  // 3,000 statements on one line, under 6,000 characters.
  assert.equal(sourceSize(`flowchart TD\n${'A;'.repeat(2990)}`).large, true);
  assert.equal(sourceSize(`sequenceDiagram\n${'A-->B;'.repeat(150)}`).large, true);
  // 120 statements are not, 121 are.
  assert.deepEqual(sourceSize(`flowchart TD\n${'A;'.repeat(118)}`), { lines: 120, large: false });
  assert.deepEqual(sourceSize(`flowchart TD\n${'A;'.repeat(119)}`), { lines: 121, large: true });
  // One long chain with no ";" at all.
  assert.equal(sourceSize(`flowchart TD\n${'A-->'.repeat(124)}B`).large, false);
  assert.equal(sourceSize(`flowchart TD\n${'A-->'.repeat(125)}B`).large, true);
  // A small one with statements on a line is still laid out.
  assert.ok(diagram('flowchart TD\nA-->B; B-->C; C["x;y"]-->A'));
});

const line = (s, d) => ({ s, t: 1795000000000 + s * 1000, k: 'c', d });
function run(events) {
  const state = createState();
  events.forEach((d, i) => apply(state, line(i + 1, d)));
  return state;
}
const SKILL = id => ({
  type: 'assistant',
  message: { id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Skill', input: { skill: 'docs:invoice' } }] },
});
const DONE = id => ({
  type: 'user',
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Launching skill: docs:invoice' }] },
});
const SERVED =
  'This skill is served by MCP server "docs" at skill://docs/invoice. To read a supporting file this skill references by a relative path, call ReadMcpResource.\n\n# Invoices\n\nWrite the invoice.\n\nARGUMENTS: march';
const said = (text, extra = {}) => ({ type: 'user', isMeta: true, message: { role: 'user', content: [{ type: 'text', text }] }, ...extra });

test('20B2: what a served skill tells Claude is kept with its call\'s row, its first line taken off', () => {
  for (const extra of [{}, { sourceToolUseID: 'sk1' }]) {
    const state = run([SKILL('sk1'), DONE('sk1'), said(SERVED, extra)]);
    const row = state.tools.get('sk1');
    assert.equal(row.loaded, SERVED);
    assert.equal(state.skillCall, null);
    const d = describe(row, '/w', '/home/me');
    assert.equal(d.text, '# Invoices\n\nWrite the invoice.');
    // No row of its own for the message.
    assert.ok(![...state.byId.values()].some(r => String(r.text ?? '').includes('This skill is served by')));
    assert.ok(state.byId.size > 0);
  }
  // The next skill's words go to the next skill's row, not to this one's.
  const state = run([
    SKILL('sk1'),
    DONE('sk1'),
    said(SERVED),
    SKILL('sk2'),
    DONE('sk2'),
    said('Base directory for this skill: /w/.claude/skills/hello\n\n# Hello'),
  ]);
  assert.equal(state.tools.get('sk1').loaded, SERVED);
  assert.ok(state.tools.get('sk2').loaded.includes('# Hello'));
});

test('20B3: an ended task that starts again has nothing of its first end', () => {
  const started = { type: 'system', subtype: 'task_started', task_id: 't1', description: 'look', task_type: 'local_agent' };
  const state = run([
    started,
    { type: 'system', subtype: 'task_progress', task_id: 't1', description: 'reading', usage: { total_tokens: 5 }, summary: 'half' },
    { type: 'system', subtype: 'task_notification', task_id: 't1', status: 'completed', summary: 'the first report', output_file: '/tmp/o1' },
  ]);
  const first = state.tasks.get('t1');
  assert.ok(first.endedAt);
  const told = first.told;
  const noted = first.noted;
  apply(state, line(10, started));
  const again = state.tasks.get('t1');
  assert.equal(again.status, 'running');
  for (const key of ['endedAt', 'report', 'summary', 'output', 'usage']) assert.equal(again[key], undefined, key);
  assert.equal(again.told, told);
  assert.equal(again.noted, noted);
  // A start said again of a task that runs takes nothing off.
  apply(state, line(11, { type: 'system', subtype: 'task_progress', task_id: 't1', description: 'on', usage: { total_tokens: 9 }, summary: 'more' }));
  apply(state, line(12, started));
  assert.equal(state.tasks.get('t1').summary, 'more');
});
