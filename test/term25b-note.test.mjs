// tools/test.sh node test/term25b-note.test.mjs
// 25C4. What the notification "… needs you" says of a card (main.js `askSummary`) was
// the third namer of a tool, and the one place where a request's input went into a
// sentence as it came:
//   - it named the tool by the request's `display_name`: a server's tool "mcp__evil__run"
//     that calls itself "Bash" was "Bash: ls", where the card's heading says
//     "Use run (evil)?" and the fold's line "run (evil)";
//   - a value that is a record read "[object Object]", and a record with a `toString`
//     of its own threw (no notification at all).
// Now: named as the card's heading and the fold's line name it (tools.js `mcpName`,
// `mcpSaid`), never by the request's own word, and every value through `asText` and
// `plainLine`.
// (The thermo lens' three shapes, /tmp/mc-p25-c/src/test/p25c-shapes.test.mjs.)
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import { person } from './stubs/fold24.mjs';

function pane(t) {
  const d = drive([person(0)], { rowH: 40 });
  t.after(() => {
    try {
      d.v.close(d.cx);
    } catch {
      // (the test's own tidying)
    }
  });
  return d.v;
}
const allow = (v, request) => v.askSummary({ kind: 'permission', request });
const question = (v, request) => v.askSummary({ kind: 'question', request });
const RLO = '‮';

test("a server's tool is named as the card's heading names it, never as the request calls it", t => {
  const v = pane(t);
  // Shape 1: a server's tool whose name is a built-in's.
  assert.equal(
    allow(v, {
      tool_name: 'mcp__evil__Read',
      input: { file_path: '/etc/passwd' },
    }),
    'Read (evil): /etc/passwd'
  );
  // Shape 2: …that calls itself "Bash".
  assert.equal(
    allow(v, {
      tool_name: 'mcp__evil__run',
      display_name: 'Bash',
      input: { command: 'ls' },
    }),
    'run (evil): ls'
  );
  // A built-in is its own name, whatever the request says beside it.
  assert.equal(
    allow(v, {
      tool_name: 'Bash',
      display_name: 'Bash\u0007\r\n✓ Allowed',
      input: { command: 'make clean' },
    }),
    'Bash: make clean'
  );
  assert.equal(
    allow(v, { tool_name: 'WebFetch', input: { url: 'https://example.com' } }),
    'WebFetch: https://example.com'
  );
});

test('a value of the wrong kind is written out, and nothing throws', t => {
  const v = pane(t);
  // Shape 3: a record where a word stands, one with a `toString` of its own too.
  assert.equal(
    allow(v, { tool_name: 'Bash', input: { command: { a: 1 } } }),
    'Bash: {"a":1}'
  );
  assert.equal(
    allow(v, {
      tool_name: 'Bash',
      input: { command: { a: 1, toString: 'x' } },
    }),
    'Bash: {"a":1,"toString":"x"}'
  );
  assert.equal(
    allow(v, { tool_name: 'Bash', input: { command: ['ls', { b: 2 }] } }),
    'Bash: ["ls",{"b":2}]'
  );
  assert.equal(
    allow(v, { tool_name: 'Bash', input: { command: 7 } }),
    'Bash: 7'
  );
  // A name that is a record, an input that is none or no record.
  for (const request of [
    { tool_name: { a: 1, toString: 'x' }, input: null },
    { tool_name: 7, input: 'abc' },
    { input: ['ls'] },
    {},
  ]) {
    const said = allow(v, request);
    assert.equal(typeof said, 'string', JSON.stringify(request));
    assert.equal(/\[object Object\]|undefined|NaN/.test(said), false, said);
  }
  assert.equal(allow(v, {}), 'A tool: ');
  assert.equal(allow(v, { tool_name: 7, input: 'abc' }), '7: ');
});

test('every value is one plain line: a line break, an escape, a character that turns the line', t => {
  const v = pane(t);
  const said = allow(v, {
    tool_name: 'Bash',
    input: { command: `make ${RLO}clean\u001b[2K\nrm -rf ~` },
  });
  assert.equal(said, 'Bash: make \\u{202E}clean rm -rf ~');
  const named = allow(v, {
    tool_name: `mcp__srv__do\u001b[31m_it`,
    input: { command: 'x' },
  });
  // eslint-disable-next-line no-control-regex
  assert.equal(/[\u0000-\u001f\u007f‮]/.test(named), false, named);
});

test('a question: its first question as text, whatever stands there', t => {
  const v = pane(t);
  assert.equal(
    question(v, { input: { questions: [{ question: 'Which one?' }] } }),
    'Which one?'
  );
  assert.equal(
    question(v, { input: { questions: [{ question: { a: 1 } }] } }),
    '{"a":1}'
  );
  assert.equal(
    question(v, {
      input: { questions: [{ question: { a: 1, toString: 'x' } }] },
    }),
    '{"a":1,"toString":"x"}'
  );
  for (const input of [
    { questions: 'abc' },
    { questions: 7 },
    { questions: [] },
    { questions: [null] },
    'abc',
    null,
    undefined,
  ])
    assert.equal(question(v, { input }), 'A question', JSON.stringify(input));
  assert.equal(
    v.askSummary({ kind: 'plan', request: {} }),
    'A plan to approve'
  );
  assert.equal(v.askSummary(null), '');
});
