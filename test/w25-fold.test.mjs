// tools/test.sh node test/w25-fold.test.mjs
// 25W7: a thought, a call, a thought folded to "1 tool call: Bash": one line where the
// call's own row is one line too, and without its command. The fold's rule was "from
// three rows that are done with, a call among them".
//
// What the fold is for: many calls with little to see become one line. So the rule
// (mod/transcript.js `runsIn`, CALLS_FROM): a run folds once THREE of its rows are done
// with, TWO of them calls (calls that ended well: the ones that go behind the line).
// The line then stands for three rows at the least and says "2 tool calls" at the
// least; one call keeps its row, with its command, however many thoughts stand around
// it; thoughts alone make no line.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  failed,
  kids,
  lineSays,
  person,
  thought,
  words,
} from './stubs/fold24.mjs';

const { foldRuns } = await import('../mod/transcript.js');

const turn = rows => [person(0), ...rows, words(99)];
const lines = rows =>
  foldRuns(turn(rows), null, false).map(run => `${run.count} ${run.what}`);

test('25W7: a run with one call is not folded, whatever thoughts stand around it', () => {
  for (const [what, rows] of [
    ['thought, call, thought', [thought(1), call(2), thought(3)]],
    ['call, thought, thought', [call(1), thought(2), thought(3)]],
    ['thought, thought, call', [thought(1), thought(2), call(3)]],
    [
      'five thoughts and a call',
      [thought(1), thought(2), call(3), thought(4), thought(5), thought(6)],
    ],
  ]) {
    assert.deepEqual(lines(rows), [], what);
    const d = drive(turn(rows));
    assert.deepEqual(
      kids(d),
      turn(rows).map(row => row.id),
      `${what}: every row is the row it is`
    );
    void d.v.close(d.cx);
  }
});

test('25W7: the lens’ case on screen: the call’s own row, with its command', () => {
  const d = drive(turn([thought(1), call(2), thought(3)]));
  const said = d.seen.calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
  assert.ok(
    !said.some(text => /tool call/.test(text)),
    said.filter(text => /tool call/.test(text)).join(' | ')
  );
  assert.ok(
    said.some(text => text.includes('Say 2') || text.includes('echo 2')),
    'the call says what it ran'
  );
  void d.v.close(d.cx);
});

test('25W7: thoughts alone make no line; two calls alone are two rows', () => {
  assert.deepEqual(lines([thought(1), thought(2), thought(3), thought(4)]), []);
  assert.deepEqual(lines([call(1), call(2)]), []);
});

test('25W7: three rows done with, two of them calls: one line, which says two calls at the least', () => {
  for (const [what, rows, line] of [
    [
      'thought, call, call',
      [thought(1), call(2), call(3)],
      '2 tool calls: Bash ×2',
    ],
    [
      'call, thought, call',
      [call(1), thought(2), call(3)],
      '2 tool calls: Bash ×2',
    ],
    [
      'thought, read, thought, read',
      [thought(1), call(2, 'Read'), thought(3), call(4, 'Read')],
      '2 tool calls: Read ×2',
    ],
    ['three calls', [call(1), call(2), call(3)], '3 tool calls: Bash ×3'],
  ]) {
    assert.deepEqual(lines(rows), [line], what);
    const d = drive(turn(rows));
    const first = rows.find(row => row.kind === 'tool').id;
    assert.deepEqual(kids(d), ['u0', `fold:${first}`, 'a99'], what);
    assert.equal(lineSays(d, `fold:${first}`), line, what);
    void d.v.close(d.cx);
  }
});

test('25W7: the two calls are calls that ended well: one that failed stays under no line of one call', () => {
  // One call went well, one failed (it would stand under the line anyway): the line
  // would hide one call.
  assert.deepEqual(lines([call(1), failed(2), thought(3), thought(4)]), []);
  // Two went well beside it: the line, the failed one under it.
  assert.deepEqual(lines([call(1), failed(2), call(3), thought(4)]), [
    '3 tool calls, 1 failed: Bash ×3',
  ]);
  // A call that still runs is no call done with.
  assert.deepEqual(
    lines([
      call(1),
      thought(2),
      call(3, 'Bash', { state: 'running', result: null }),
    ]),
    []
  );
});

test('25W7: the run folds at the moment its second call ends, under the name it has from its first', () => {
  const second = call(3, 'Bash', { state: 'running', result: null });
  const rows = turn([thought(1), call(2), second]);
  const d = drive(rows);
  assert.deepEqual(kids(d), ['u0', 'think:1', 'tool:c2', 'tool:c3', 'a99']);
  second.state = 'done';
  second.result = { content: 'printed' };
  second.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c2', 'a99']);
  void d.v.close(d.cx);
});
