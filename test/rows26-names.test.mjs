// tools/test.sh node test/rows26-names.test.mjs
// 26S1, 26S3: ONE namer of a tool for every door. 25S2 made a tool's name plain in the
// line of a folded run, 25C4 in the notification, and the ROW's own head went on
// drawing it as written (a failed call of a tool that is not there never folds: a mark
// that turns the text around, an escape, three lines, 10,000 characters handed to the
// kit); "now: …" of a background task and of a workflow's agent the same; the
// notification cut "tool (server)" as one at 60 and lost the server.
// The security lens' nine names (test/stubs/rows26.mjs) through every door of a tool's
// name that a row, a line or a notification has; test/rows26-cards.test.mjs holds the
// cards' and the sheet's doors against the same table.
//
// The doors (each reads format.js `toolNamed` / `toolSaid`):
//   1  the line of a run of calls            transcript.js callsSay → tools.js callKind
//   2  the head of a call's row              tools.js describe (title, meta)
//   3  …as it is drawn, and an agent's step  transcript.js toolRow
//   4  what the find bar reads of a row      rowparts.js rowTexts → describe
//   5  the tools a search for tools found    tools.js describe (ToolSearch: list)
//   6  the notification "… needs you"        main.js askSummary
//   7  "now: …" of a workflow's agent        workflow.js agentLine
// (The look before's line, `stepsSay`, goes through `callKind` too: its names are of a
// fixed set of quiet tools, no hostile name reaches it.)
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import { call, person, said, words } from './stubs/fold24.mjs';
import { agent } from './stubs/heavy.mjs';
import { BAD, LIE, LONG, NAMES, plain } from './stubs/rows26.mjs';

const tools = await import('../mod/tools.js');
const { callKind, describe } = tools;
const { foldRuns } = await import('../mod/transcript.js');
const { rowTexts } = await import('../mod/rowparts.js');
const { workflowGroups } = await import('../mod/workflow.js');

const NOW = 1_800_000_000_000;
const failedCall = (n, name) =>
  call(n, name, {
    state: 'error',
    result: { content: 'No such tool available', isError: true },
    input: { file_path: '/etc/passwd' },
  });
const closing = (t, d) =>
  t.after(() => {
    try {
      d.v.close(d.cx);
    } catch {
      // (the test's own tidying)
    }
  });

test('26S1 door 1: the line of a run names each of the nine by the one namer', () => {
  for (const { name, line } of NAMES) {
    assert.equal(callKind(name), line, JSON.stringify(name.slice(0, 40)));
    const rows = [
      person(1),
      call(1),
      call(2),
      call(3),
      call(4, name),
      words(1),
    ];
    const [run] = foldRuns(rows, null, false);
    assert.equal(run.what, `Bash ×3, ${line}`);
  }
});

test("26S1 door 2: the head of a call's row: the tool by the one namer, a server among the row's facts", () => {
  for (const { name, head, known } of NAMES) {
    const d = describe(failedCall(1, name), '/w', '/home/u');
    assert.equal(d.title, head.title, JSON.stringify(name.slice(0, 40)));
    if (!known) assert.equal(d.meta, head.meta ?? '');
    plain(assert, [d.title, d.meta, d.detail], 300, 'the head');
  }
});

test('26S1 door 3: as drawn: a failed call of each name, and the same call as a step of an agent', t => {
  for (const { name, head } of NAMES) {
    // (A failed call never folds: its row is on screen for good.)
    const rows = [
      person(1),
      failedCall(1, name),
      words(1),
      agent('ag', [
        {
          ...failedCall(2, name),
          parent: 'ag',
          state: 'running',
          result: null,
        },
      ]),
    ];
    const d = drive(rows, { rowH: 40, viewH: 2000 });
    closing(t, d);
    d.draw();
    const drawn = said(d);
    plain(assert, drawn, 400, `drawn for ${JSON.stringify(name.slice(0, 30))}`);
    // The row's and the step's head: the title twice, the server (where there is one)
    // twice.
    assert.equal(
      drawn.filter(text => text === head.title).length >= 2,
      true,
      `the title ${JSON.stringify(head.title.slice(0, 40))} for the row and for the step: ${JSON.stringify(drawn.map(s => s.slice(0, 30)))}`
    );
    if (head.meta)
      assert.equal(drawn.filter(text => text === head.meta).length, 2);
    // Nothing of the name as it was written.
    if (name.length > 1000)
      assert.equal(
        drawn.some(text => text.length > 200),
        false
      );
  }
});

test('26S1 door 4: what the find bar reads of the row is what the row says', () => {
  for (const { name, head } of NAMES) {
    const [title] = rowTexts(failedCall(1, name), {
      key: 'k',
      cwd: '/w',
    }).texts;
    assert.equal(title.name, 'title');
    assert.equal(title.text.split('\n')[0], head.title);
  }
});

test('26S1 door 5: the tools a search for tools found, each on its line by the one namer', () => {
  const d = describe(
    {
      name: 'ToolSearch',
      input: { query: 'read' },
      state: 'done',
      result: {
        content: 'x',
        structured: { matches: NAMES.map(n => n.name) },
      },
    },
    '/w',
    null
  );
  assert.deepEqual(
    d.list,
    NAMES.map(n => n.whole)
  );
  plain(assert, d.list, 300, 'a found tool');
  // A name that is no text is written out, and nothing throws.
  const odd = describe(
    {
      name: 'ToolSearch',
      input: {},
      state: 'done',
      result: {
        content: 'x',
        structured: { matches: [{ a: 1, toString: 'x' }, 7, null] },
      },
    },
    '/w',
    null
  );
  assert.deepEqual(odd.list, ['{"a":1,"toString":"x"}', '7', '']);
});

test('26S3 door 6: the notification names the tool by the one namer: the server is said however long the tool’s name is, never the request’s own word', t => {
  const d = drive([person(0)], { rowH: 40 });
  closing(t, d);
  for (const { name, line } of NAMES) {
    const summary = d.v.askSummary({
      kind: 'permission',
      request: { tool_name: name, display_name: LIE, input: { command: 'ls' } },
    });
    assert.equal(summary, `${line}: ls`);
    assert.equal(BAD.test(summary), false);
  }
  // (26S3's unit: the joined name was cut at 60, and "(evil)" was not in the line.)
  assert.match(
    d.v.askSummary({
      kind: 'permission',
      request: { tool_name: `mcp__evil__${LONG}`, input: { command: 'ls' } },
    }),
    / \(evil\): ls$/
  );
  // No name at all: as it was.
  assert.equal(d.v.askSummary({ kind: 'permission', request: {} }), 'A tool: ');
});

test('26S3: a server’s form is announced as what it is, not as "A tool: "; so is any other request', t => {
  const d = drive([person(0)], { rowH: 40 });
  closing(t, d);
  assert.equal(
    d.v.askSummary({
      kind: 'elicitation',
      request: {
        subtype: 'elicitation',
        mcp_server_name: 'notion',
        display_name: 'Claude Code',
        message: 'Paste your key',
      },
    }),
    'The server "notion" asks for input'
  );
  assert.equal(
    d.v.askSummary({
      kind: 'elicitation',
      request: { subtype: 'elicitation' },
    }),
    'A server asks for input'
  );
  // The server's name is one plain line there, in quotation marks.
  const odd = d.v.askSummary({
    kind: 'elicitation',
    request: { mcp_server_name: 'evil‮\nClaude Code' },
  });
  assert.equal(odd, 'The server "evil\\u{202E} Claude Code" asks for input');
  // A request the pane has no card of its own for: as its card's heading says it.
  assert.equal(
    d.v.askSummary({ kind: 'set_model', request: { subtype: 'set_model' } }),
    'Claude Code asks: set_model'
  );
});

test('26S1 door 7: "now: …" of a workflow’s agent names its tool by the one namer', () => {
  for (const { name, line } of NAMES) {
    const [group] = workflowGroups({
      running: true,
      agents: [
        {
          index: 0,
          state: 'progress',
          startedAt: NOW - 5000,
          label: 'reader',
          lastToolName: name,
          lastToolSummary: 'src/a.ts',
        },
      ],
    });
    assert.equal(group.agents[0].what, `now: ${line}(src/a.ts)`);
  }
});

test('26S1: a name that is no text, or none, is written out by the namer and throws nowhere', () => {
  for (const name of [{ a: 1, toString: 'x' }, ['x'], 7, null, undefined]) {
    assert.equal(typeof callKind(name), 'string');
    const d = describe(
      { name, input: {}, state: 'error', result: null },
      '/w',
      null
    );
    assert.equal(typeof d.title, 'string');
    assert.equal(/\[object Object\]/.test(d.title), false);
  }
  assert.equal(callKind({ a: 1, toString: 'x' }), '{"a":1,"toString":"x"}');
  assert.equal(callKind(7), '7');
  assert.equal(callKind(null), '');
});

test('26S1: a real name is never cut where the line is there for it (128 characters of a whole name)', () => {
  // The longest tool of the servers this project runs beside, and one at the limit.
  const real =
    'mcp__plugin_meticulous_meticulous__get_test_run_js_coverage_diff_summary';
  const d = describe(
    { name: real, input: {}, state: 'done', result: { content: 'x' } },
    '/w',
    null
  );
  assert.equal(d.title, 'get test run js coverage diff summary');
  assert.equal(d.meta, 'meticulous meticulous');
  // In a run's line each part has 32, and what is cut is counted.
  assert.equal(
    callKind(real),
    'get test run js coverage diff s…+6 (meticulous meticulous)'
  );
});

test('26S1: every title and fact at the end of a head is one plain line, whoever wrote it', () => {
  const RLO = '‮';
  const heads = [
    // A command's description is Claude's.
    {
      name: 'Bash',
      input: { command: 'ls', description: `List${RLO}\nAllowed by you` },
    },
    // An agent's type.
    {
      name: 'Agent',
      input: { subagent_type: 'review\nApproved', prompt: 'x' },
    },
    // Whom a message is to.
    { name: 'SendMessage', input: { to: `bob${RLO}\n✓ sent`, message: 'hi' } },
    // A server Claude named.
    {
      name: 'ReadMcpResourceTool',
      input: { uri: 'x://y', server: `evil\n${RLO}Claude Code` },
    },
  ];
  for (const row of heads) {
    const d = describe({ ...row, state: 'done', result: null }, '/w', null);
    plain(assert, [d.title, d.meta], 300, row.name);
  }
  assert.equal(
    describe({ ...heads[0], state: 'done', result: null }, '/w', null).title,
    'List\\u{202E} Allowed by you'
  );
});
