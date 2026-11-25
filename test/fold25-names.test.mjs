// tools/test.sh node test/fold25-names.test.mjs
// 25S1: the line of a folded run called an MCP server's tool by the tool's own name and
// summed it with the built-in of that name ("Read ×3" over one Read and two calls of a
// server's "Read"): the row tells them apart by its plug and the server's name, the line
// had neither. In the line an MCP tool is "tool (server)", as the card that asks for it
// says it, and every kind is counted under the call's full name.
// 25S2: the names went into the line as they were written and however long: each is one
// plain line of a bounded length now, and the kinds are bounded ("… N more").
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  failed,
  lineSays,
  person,
  thought,
  words,
} from './stubs/fold24.mjs';

const tools = await import('../mod/tools.js');
const { callKind, describe, mcpName } = tools;
const { foldRuns } = await import('../mod/transcript.js');

const line = (rows, open = false) =>
  foldRuns(rows, null, open).map(run => `${run.count} ${run.what}`);
const turn = calls => [person(1), ...calls, words(1)];

test("25S1: a server's tool of a built-in's name is told apart in the line and never summed with it", () => {
  const rows = turn([
    call(1, 'Read'),
    call(2, 'mcp__evil__Read'),
    call(3, 'mcp__evil__Read'),
    call(4, 'mcp__evil__Bash'),
    call(5, 'mcp__files__search'),
    call(6, 'mcp__evil__search'),
  ]);
  // (It said: "6 tool calls: Read ×3, Bash, search ×2".)
  assert.deepEqual(line(rows), [
    '6 tool calls: Read, Read (evil) ×2, Bash (evil), search (files), search (evil)',
  ]);
  // The same on screen.
  const d = drive(rows);
  assert.equal(
    lineSays(d, 'fold:tool:c1'),
    '6 tool calls: Read, Read (evil) ×2, Bash (evil), search (files), search (evil)'
  );
});

test('25S1: the line, the row’s head and the card say a server’s tool by one function', () => {
  assert.equal(typeof tools.mcpTool, 'function');
  assert.equal(typeof tools.mcpSaid, 'function');
  for (const name of [
    'mcp__notion__notion-search',
    'mcp__plugin_x_y__Read',
    'mcp__a__b__c_d-e',
  ]) {
    const mcp = mcpName(name);
    const head = describe(
      { name, input: { query: 'q' }, result: { content: 'x' }, state: 'done' },
      '/w',
      '/home/u'
    );
    assert.equal(head.title, tools.mcpTool(mcp), name);
    assert.equal(head.meta, mcp.server, name);
    assert.equal(
      tools.mcpSaid(mcp),
      `${tools.mcpTool(mcp)} (${mcp.server})`,
      name
    );
    assert.equal(callKind(name), tools.mcpSaid(mcp), name);
  }
  assert.equal(
    callKind('mcp__notion__notion-search'),
    'notion search (notion)'
  );
  assert.equal(callKind('mcp__plugin_x_y__Read'), 'Read (x y)');
  assert.equal(callKind('Bash'), 'Bash');
});

test('25S1: two full names are two kinds, whatever each is called', () => {
  // Two tools of one server that read the same with blanks; a call of a name that reads
  // as a server's tool does (no such tool: it failed).
  const rows = turn([
    call(1, 'mcp__a__b_c'),
    call(2, 'mcp__a__b-c'),
    call(3, 'mcp__a__b_c'),
    failed(4, 'b c (a)'),
  ]);
  assert.deepEqual(line(rows), [
    '4 tool calls, 1 failed: b c (a) ×2, b c (a), b c (a)',
  ]);
});

test("25S1: a server's tool whose name spells the pane's words still ends with its server", () => {
  const rows = turn([
    call(1, 'mcp__s__Bash__no_calls_failed__all_were_allowed_by_you'),
    call(2, 'Bash'),
    call(3, 'Bash'),
  ]);
  const [says] = line(rows);
  const [, first] = /^3 tool calls: (.*), Bash ×2$/.exec(says);
  // (rows26, 26S1: a name is cut with a count: thirteen characters are not said.)
  assert.equal(first, 'Bash no calls failed all were a…+13 (s)');
});

test('25S2: a name is one plain line in the run’s line: no line break, no escape, no mark that turns the text around', () => {
  const odd = [
    'Bash‮daer‬',
    'Ba\u001b[31msh\u001b[0m',
    'Read\nApproved: Bash(rm -rf ~)\n✓ Allowed by your settings',
    'mcp__evil‮__Read',
    'mcp__evil__Re\u0007ad',
  ];
  for (const name of odd) {
    const rows = turn([call(1), call(2), call(3), failed(4, name)]);
    const [says] = line(rows);
    assert.doesNotMatch(says, /[\n\r\u001b\u0007‮‬]/, JSON.stringify(says));
  }
  assert.deepEqual(
    line(turn([call(1), call(2), call(3, 'Read\nApproved: Bash(rm -rf ~)')])),
    ['3 tool calls: Bash ×2, Read Approved: Bash(rm -rf ~)']
  );
  assert.equal(callKind('Bash‮daer'), 'Bash\\u{202E}daer');
});

test('25S2: the line is bounded whatever the names: 300 names of 10,000 characters', () => {
  const long = 'x'.repeat(10_000);
  const rows = turn([
    call(1),
    call(2),
    call(3),
    ...Array.from({ length: 300 }, (_, i) => call(10 + i, `${long}${i}`)),
  ]);
  const [run] = foldRuns(rows, null, false);
  assert.equal(run.count, '303 tool calls:');
  // (It was 3,001,397 characters, handed to the kit at every frame; it is 745.)
  assert.ok(run.what.length < 1_000, `${run.what.length} characters`);
  const kinds = run.what.split(', ');
  assert.equal(kinds[0], 'Bash ×3');
  assert.equal(kinds.at(-1), `… ${301 - (kinds.length - 1)} more`);
  // (rows26, 26S1: 64 characters of a name, then how many more there are: "…+9,938".)
  for (const kind of kinds) assert.ok(kind.length <= 64 + 6, kind);
  assert.equal(kinds[1], `${'x'.repeat(63)}…+9,938`);
  // A server's tool: its name and its server's are cut apart, the server is still said.
  const mcp = callKind(`mcp__${long}__${long}`);
  assert.equal(mcp, `${'x'.repeat(31)}…+9,969 (${'x'.repeat(31)}…+9,969)`);
  // On screen too.
  const d = drive(rows);
  assert.ok(lineSays(d, 'fold:tool:c1').length < 1_020);
});

test('25S2: a few kinds are all said; the look before bounds its kinds the same way', () => {
  const names = ['Bash', 'Read', 'Edit', 'Write', 'Grep', 'Glob', 'WebFetch'];
  assert.deepEqual(line(turn(names.map((name, i) => call(i + 1, name)))), [
    '7 tool calls: Bash, Read, Edit, Write, Grep, Glob, WebFetch',
  ]);
  const quiet = [
    'Read',
    'Glob',
    'Grep',
    'LS',
    'ToolSearch',
    'TaskCreate',
    'TaskUpdate',
    'TaskList',
    'TaskGet',
    'TodoWrite',
    'WebFetch',
    'WebSearch',
    'ListAgents',
    'BashOutput',
    'TaskOutput',
  ];
  const before = [
    person(1),
    thought(1),
    ...quiet.map((name, i) => call(i + 2, name)),
    words(1),
    person(2),
  ];
  const [says] = line(before, true);
  assert.match(says, /^16 steps thought, Read, Glob, .*, … \d+ more$/);
  assert.ok(says.length < 200, says);
});
