// What a tool call's row and card say (mod/tools.js, mod/format.js), where one broken line
// used to leave the tests green (tools/reviews/mutations-pass3.tsv).
import assert from 'node:assert/strict';
import test from 'node:test';

import { cut } from '../mod/format.js';
import { ansiRuns, deniedReason, diffLines, diffStats, mcpName } from '../mod/tools.js';

test('a diff reads on past "\\ No newline at end of file"', () => {
  const row = {
    name: 'Edit',
    result: {
      structured: {
        structuredPatch: [
          { oldStart: 7, newStart: 7, lines: [' kept', '-old end', '\\ No newline at end of file', '+new end', '+and one more'] },
        ],
      },
    },
  };
  assert.deepEqual(diffLines(row), [
    { type: 'ctx', text: 'kept', old: 7, new: 7 },
    { type: 'del', text: 'old end', old: 8, new: null },
    { type: 'add', text: 'new end', old: null, new: 8 },
    { type: 'add', text: 'and one more', old: null, new: 9 },
  ]);
});

test('an edit that repeats its own lines shows what it adds: the same lines are not counted at both ends', () => {
  // Before: a b a. After: a b a b a. All of "before" is the start of "after".
  const lines = diffLines({ name: 'Edit', input: { old_string: 'a\nb\na', new_string: 'a\nb\na\nb\na' } });
  assert.deepEqual(diffStats(lines), { added: 2, removed: 0 });
  assert.deepEqual(
    lines.filter(line => line.type === 'add').map(line => line.text),
    ['b', 'a']
  );
  // And one that takes such lines away.
  const less = diffLines({ name: 'Edit', input: { old_string: 'a\nb\na\nb\na', new_string: 'a\nb\na' } });
  assert.deepEqual(diffStats(less), { added: 0, removed: 2 });
});

test("an MCP tool's name is cut at the first pair of underscores after the server's", () => {
  assert.deepEqual(mcpName('mcp__plugin_issue_tracker__create__issue'), { server: 'issue tracker', tool: 'create__issue' });
  assert.deepEqual(mcpName('mcp__slack__send'), { server: 'slack', tool: 'send' });
  assert.equal(mcpName('Bash'), null);
});

test("a call the person refused has no reason of Claude Code's: their own words show instead", () => {
  assert.equal(deniedReason({ state: 'denied', deniedBy: 'user', deniedWhy: 'not this file, the other one' }), '');
  assert.equal(deniedReason({ state: 'denied', deniedBy: 'userAbort', deniedWhy: 'stop' }), '');
  assert.equal(deniedReason({ state: 'denied', deniedBy: 'rule', deniedWhy: '' }), 'Refused by a permission rule');
  assert.equal(deniedReason({ state: 'done', deniedBy: 'rule' }), '');
});

test('"default colour" ends a colour and nothing else', () => {
  const runs = ansiRuns('\x1b[1;31mred and bold\x1b[39mbold only\x1b[0mplain');
  assert.deepEqual(
    runs.map(run => [run.text, run.fg, run.bold]),
    [
      ['red and bold', 'ansi1', true],
      ['bold only', null, true],
      ['plain', null, false],
    ]
  );
});

test('a text of exactly as many characters as fit is left whole', () => {
  assert.equal(cut('12345', 5), '12345');
  assert.equal(cut('123456', 5), '1234…');
  assert.equal(cut('', 5), '');
});
