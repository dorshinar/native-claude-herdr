// tools/test.sh node test/tests3-show.test.mjs
// "Show in conversation" for a call that stands inside a folded run of quiet steps (reads
// and searches in a row, drawn as one line until it is clicked): the run is unfolded, so
// the call is a row of the conversation, and it comes to the top of the view.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';

// A file read: a quiet step.
const read = i => ({
  id: `tool:q${i}`,
  kind: 'tool',
  toolId: `q${i}`,
  name: 'Read',
  rev: 1,
  state: 'done',
  input: { file_path: `/w/q${i}.ts` },
  result: { content: 'x' },
});

// A conversation with six reads in a row after row `at`.
function withRun(rows, at) {
  const all = conversation(rows);
  const reads = Array.from({ length: 6 }, (_, i) => read(i));
  all.splice(at, 0, ...reads);
  const d = drive(all, { rowH: 40 });
  for (const row of reads) d.state.tools.set(row.toolId, row);
  d.draw();
  return { d, reads };
}
const drawn = d => d.seen.names.filter(name => /^tool:q/.test(String(name)));

test('show: a call inside a folded run of quiet steps: the run unfolds, and the call comes to the top', () => {
  // The run among the rows drawn.
  const { d, reads } = withRun(16, 6);
  assert.deepEqual(drawn(d), [], 'the run is one line');
  d.v.showRow(d.cx, reads[3]);
  d.run(2000);
  assert.equal(d.first(), 'tool:q3');
  // Every step of the run is a row now, the ones before the call too.
  assert.deepEqual(
    drawn(d),
    reads.map(row => row.id)
  );
  assert.equal(d.v.goal?.want ?? null, null, 'done with it');
});

test('show: the same from far up a long conversation: the rows before the call are the run unfolded', () => {
  const { d, reads } = withRun(160, 12);
  assert.deepEqual(drawn(d), []);
  d.v.showRow(d.cx, reads[3]);
  d.run(2000);
  assert.equal(d.first(), 'tool:q3');
  // What is drawn begins at the call. The page before it: the run's first steps as rows,
  // not the run's one line with the call folded into it again.
  assert.deepEqual(drawn(d), ['tool:q3', 'tool:q4', 'tool:q5']);
  assert.ok(d.seen.earlier > 0);
  d.click('earlier');
  d.run(2000);
  assert.deepEqual(
    drawn(d),
    reads.map(row => row.id)
  );
});
