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

test('20B1, 21B1, 21B3: a source is large by its statements and by what a flowchart\'s parse makes, not by its line breaks alone', () => {
  assert.deepEqual(sourceSize('flowchart TD\nA-->B\nB-->C'), { lines: 3, large: false });
  assert.deepEqual(sourceSize('flowchart TD\nA-->B; B-->C'), { lines: 3, large: false });
  // 3,000 statements on one line, under 6,000 characters.
  assert.equal(sourceSize(`flowchart TD\n${'A;'.repeat(2990)}`).large, true);
  // 21C3: only a flowchart is cut at ";": sixty messages with a ";" behind each are
  // sixty lines of a sequence diagram.
  const messages = Array.from({ length: 60 }, (_, i) => `A->>B: step ${i};x`).join('\n');
  assert.deepEqual(sourceSize(`sequenceDiagram\n${messages}`), { lines: 61, large: false });
  // 120 statements are not, 121 are (a ";" at its line's end ends nothing more).
  assert.deepEqual(sourceSize(`flowchart TD\n${'A;'.repeat(119)}`), { lines: 120, large: false });
  assert.deepEqual(sourceSize(`flowchart TD\n${'A;'.repeat(120)}`), { lines: 121, large: true });
  // 21B3: a ";" that ends an entity, or its line, is no statement's end, in any kind;
  // and a long label is no large source.
  const notes = Array.from({ length: 60 }, (_, i) => `Note over A: a #59; b &amp; c &quot;${i}&quot;;`).join('\n');
  assert.deepEqual(sourceSize(`sequenceDiagram\nA->>B: hi\n${notes}`), { lines: 62, large: false });
  assert.equal(sourceSize(`flowchart TD\nA["${'long label '.repeat(55)}"]-->B\nB-->C`).large, false);
  // 21B1: a chain on one line: by its nodes and edges (240), whatever the line's length.
  const chain = n => `flowchart LR\n${Array.from({ length: n }, (_, i) => `N${i}`).join('-->')}`;
  assert.equal(sourceSize(chain(120)).large, false);
  assert.equal(sourceSize(chain(121)).large, true);
  // …and lists joined by "&": every pair is an edge.
  const list = (name, n) => Array.from({ length: n }, (_, i) => `${name}${i}`).join('&');
  assert.equal(sourceSize(`flowchart TD\n${list('a', 10)}-->${list('d', 10)}`).large, false);
  assert.equal(sourceSize(`flowchart TD\n${list('a', 15)}-->${list('d', 15)}`).large, true);
  assert.equal(sourceSize(`flowchart TD\n${list('a', 80)}-->${list('d', 80)}`).large, true);
  // Thirteen such lines (47,040 edges where they were all made): nothing is laid out,
  // and what is asked for all the same gives up in its parse.
  const many = `flowchart TD\n${Array.from({ length: 13 }, (_, i) => `${list(`a${i}x`, 60)}-->${list(`b${i}x`, 60)}`).join('\n')}`;
  const from = performance.now();
  assert.equal(sourceSize(many).large, true);
  assert.equal(diagram(many), null);
  assert.ok(performance.now() - from < 300);
  // A small one with statements on a line is still laid out.
  assert.ok(diagram('flowchart TD\nA-->B; B-->C; C["x;y"]-->A'));
  assert.ok(diagram(`flowchart TD\n${list('a', 10)}-->${list('d', 10)}`));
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

test('21B2: the message of a first end, read after the task started again, does not end the running task', () => {
  // (Each run named, as Claude Code names it on the lines and on the message: the store
  // tells a message's run by its name alone since 22C3.)
  const FIRST = '0mwkvya00-11111111';
  const SECOND = '0mwkvyb00-22222222';
  const started = { type: 'system', subtype: 'task_started', task_id: 't1', run_id: FIRST, description: 'look', task_type: 'local_agent' };
  const ended = { type: 'system', subtype: 'task_notification', task_id: 't1', run_id: FIRST, status: 'completed', summary: 'the first report', output_file: '/tmp/o1' };
  const message = said(
    '<task-notification>\n<task-id>t1</task-id>\n<status>completed</status>\n<summary>Agent "look" completed</summary>\n<result>the first result</result>\n</task-notification>',
    { origin: { kind: 'task-notification', runId: FIRST } }
  );
  // The message at each place: before the second start, right behind it, behind its progress.
  for (const at of [2, 3, 4]) {
    const events = [started, ended, { ...started, run_id: SECOND }, { type: 'system', subtype: 'task_progress', task_id: 't1', run_id: SECOND, description: 'again' }];
    events.splice(at, 0, message);
    const state = run(events);
    const task = state.tasks.get('t1');
    assert.equal(task.status, 'running', String(at));
    assert.equal(task.endedAt, undefined, String(at));
    assert.equal(task.report ?? null, null, String(at));
    assert.equal(task.told, 1);
  }
  // With no second start it is the end's own message, as before.
  const once = run([started, ended, message]).tasks.get('t1');
  assert.equal(once.status, 'completed');
  assert.ok(once.endedAt);
  // …and read back with no system line at all, the message alone ends the task.
  const alone = run([started, message]).tasks.get('t1');
  assert.equal(alone.status, 'completed');
  assert.equal(alone.report, 'the first result');
});

test('21B4: only Claude Code\'s own message is a skill\'s words: the person\'s own that begins so has its row', () => {
  for (const start of ['This skill is served by MCP server "docs" at skill://docs/x. More.\n\n# What is this?', 'Base directory for this skill: /w/skills/x\n\n# What is this?']) {
    const own = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: start }] } };
    // After a Skill call whose words have not come: not under that call's row.
    const state = run([SKILL('sk1'), DONE('sk1'), own]);
    assert.equal(state.tools.get('sk1').loaded, undefined);
    assert.equal(state.skillCall, 'sk1');
    assert.ok([...state.byId.values()].some(r => String(r.text ?? '').includes('# What is this?')), start.slice(0, 20));
    // Claude Code's, by each of its marks.
    for (const mark of [{ isMeta: true }, { is_meta: true }, { isSynthetic: true }, { sourceToolUseID: 'sk1' }]) {
      const told = run([SKILL('sk1'), DONE('sk1'), { ...own, ...mark }]);
      assert.equal(told.tools.get('sk1').loaded, start, JSON.stringify(mark));
    }
  }
});
