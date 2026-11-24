// 22S1: numbers at their ends in every kind of diagram. A gantt task of 99,000,000 days,
// a duration or an axis bound of 400 digits, an axis from 1e16 to 1e16 + 4: the tick
// loops had no end of their own, and the row's drawing never came back (the pane stood
// still on text an answer wrote, and again at every start of that conversation).
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { diagram, parseSequence, sourceSize } = await import('../mod/mermaid-layout.js');
const { scene, timeTicks } = await import('../mod/mermaid-scenes.js');

const nines = '9'.repeat(400);
const G = 'gantt\ndateFormat YYYY-MM-DD\n';
const CASES = [
  `${G}t0 :t0, 2026-01-01, ${nines}d`,
  `${G}t0 :t0, 2026-01-01, 99000000d`,
  `${G}t0 :t0, 2026-01-01, 40000000d`,
  `${G}t0 :t0, 2026-01-01, 12000000d`,
  `${G}t0 :t0, 2026-01-01, 9999999w`,
  `${G}t0 :t0, 2026-01-01, 99999999999h`,
  `${G}t0 :t0, 2026-01-01, 999999999999999999ms`,
  `${G}t0 :t0, 2026-01-01, 30d\nt1 :t1, after t0, 99000000d`,
  `${G}t0 :t0, 0001-01-01, 2026-01-01`,
  `${G}t0 :t0, -271000-01-01, 271000-01-01`,
  `${G}t0 :t0, 200000-01-01, 30d`,
  `${G}t0 :t0, 9999-12-31, 99999d`,
  `gantt\nt0 :${nines}d`,
  `gantt\nt0 :99000000d`,
  `gantt\nt0 :3d\nt1 :${nines}w`,
  `gantt\nt0 :0d`,
  `gantt\nt0 :-5d`,
  `gantt\ndateFormat X\nt0 :t0, 0, 8640000000000001`,
  `gantt\ndateFormat x\nt0 :t0, 0, 8640000000000001`,
  `gantt\ndateFormat YYYY\nt0 :t0, 2026, 275759`,
  `gantt\ndateFormat YYYY\nt0 :t0, 2026, 275761`,
  `gantt\ndateFormat YYYY\nt0 :t0, 2026, 250000`,
  `gantt\ndateFormat YYYY-MM-DD\nt0 :milestone, 2026-01-01, 0d\nt1 :crit, 2026-01-01, 99000000d`,
  `xychart-beta\nbar [1e999, 1, 2]`,
  `xychart-beta\nbar [${nines}, 1, 2]`,
  `xychart-beta\nbar [-${nines}, ${nines}]`,
  `xychart-beta\ny-axis "x" 0 --> ${nines}\nbar [1, 2]`,
  `xychart-beta\ny-axis "x" ${nines} --> 0\nbar [1, 2]`,
  `xychart-beta\ny-axis "x" 5 --> 5\nbar [5, 5]`,
  `xychart-beta\ny-axis "x" 0 --> 0.${'0'.repeat(330)}1\nbar [0, 0]`,
  `xychart-beta\nbar [0.${'0'.repeat(330)}1, 0]`,
  `xychart-beta\nbar [1e308, -1e308]`,
  `xychart-beta\nbar [9007199254740993, 9007199254740992]`,
  `xychart-beta\nbar [1e16, 1e16, 10000000000000002]`,
  `xychart-beta\nbar [NaN, Infinity, -Infinity]`,
  `xychart-beta\nline [1.0000000000000002, 1]`,
  `pie\n"a" : ${nines}\n"b" : 1`,
  `pie\n"a" : 0\n"b" : 0`,
  `pie\n"a" : -1\n"b" : 1`,
  `pie\n"a" : 1e999`,
  `quadrantChart\np: [${nines}, -${nines}]`,
  `quadrantChart\np: [1e999, NaN]`,
  `journey\nsection s\nt: ${nines}: a`,
  `journey\nsection s\nt: -${nines}: a`,
  `timeline\n${nines} : e`,
  `gitGraph\ncommit\nbranch b order: ${nines}\ncommit`,
  `gitGraph\ncommit\nbranch b order: -${nines}\ncommit\ncheckout main\nmerge b`,
  `sequenceDiagram\nautonumber ${nines} ${nines}\na->>b: x`,
  `sequenceDiagram\nautonumber 1 0\na->>b: x`,
  `stateDiagram-v2\n[*] --> [*]`,
  `flowchart TD\na ---${'-'.repeat(400)}> b`,
  `flowchart TD\na -${'.'.repeat(400)}-> b`,
  `flowchart TD\na ==${'='.repeat(400)}> b`,
  `mindmap\n${' '.repeat(5000)}deep`,
  `kanban\n${' '.repeat(5000)}t[x]`,
];

test('22S1: no source of a few lines keeps the drawing: each is a diagram or its source, at once', () => {
  let slowest = 0;
  // (Nearly all are short enough to be drawn by themselves: the bounds do not hide them.)
  assert.ok(CASES.filter(source => !sourceSize(source).large).length >= CASES.length - 3);
  for (const source of CASES) {
    const from = performance.now();
    for (const draw of [scene, diagram]) {
      try {
        draw(source);
      } catch {
        // (A source that is no diagram shows as its source.)
      }
    }
    slowest = Math.max(slowest, performance.now() - from);
  }
  assert.ok(slowest < 500, `${Math.round(slowest)} ms`);
});

test('22S1: the ticks of a time span are few, whatever the span', () => {
  const DAY = 86400000;
  for (const [min, max] of [
    [0, 99000000 * DAY],
    [0, 8.64e15],
    [0, 8.7e15],
    [0, Number.MAX_VALUE],
    [0, Infinity],
    [NaN, 5],
    [-8.64e15, 8.64e15],
    [1e16, 1e16 + 4],
    [0, DAY],
    [0, 400 * DAY],
  ])
    for (const absolute of [true, false]) {
      const ticks = timeTicks(min, max, absolute);
      assert.ok(ticks.length <= 64, `${min}..${max}: ${ticks.length}`);
    }
  // A span of a year still has its marks.
  assert.ok(timeTicks(Date.UTC(2026, 0, 1), Date.UTC(2026, 11, 31), true).length >= 4);
  assert.ok(timeTicks(0, 10 * DAY, false).length >= 4);
});

// 22S2: one line of some thousands of characters, in a kind that is not counted by its
// parse, is read by patterns that go over it many times: such a source is large (it is
// not drawn by itself).
test('22S2: a source with one very long line is large, but for a flowchart', () => {
  assert.equal(sourceSize(`sequenceDiagram\na${'->>'.repeat(1966)}`).large, true);
  assert.equal(sourceSize(`erDiagram\nA${' '.repeat(5900)}||--o{ B : x`).large, true);
  assert.equal(sourceSize(`sequenceDiagram\nA->>B: ${'a long label '.repeat(70)}`).large, false);
  assert.equal(sourceSize(`flowchart TD\nA["${'a long label '.repeat(300)}"]-->B`).large, false);
});

// 22P1: an axis that crosses a power of two: the first mark moves and a later one does
// not. 22S1's guard asked the first alone, and the ticks had no end.
test('22P1: an axis across a power of two is a chart or its source, at once', () => {
  const from = performance.now();
  for (const [lo, hi] of [
    ['9007199254740990', '9007199254740994'],
    ['0.9999999999999998', '1.0000000000000002'],
    ['1023.9999999999999', '1024.0000000000002'],
    ['-9007199254740994', '-9007199254740990'],
    ['4503599627370495', '4503599627370497'],
    ['0', '100'],
  ])
    for (const draw of [scene, diagram]) {
      try {
        draw(`xychart-beta\ny-axis "Requests" ${lo} --> ${hi}\nbar [1, 2]`);
      } catch {
        // (No chart: its source is shown.)
      }
    }
  assert.ok(performance.now() - from < 500);
  // A usual axis still has its marks.
  assert.ok(diagram('xychart-beta\ny-axis "n" 0 --> 100\nbar [10, 90]'));
});

// 22P2: a sequence diagram's message with a long run of blanks and no colon: the
// pattern let four of its parts take the same blanks.
test('22P2: a run of blanks in a message line costs no more than its length', () => {
  const from = performance.now();
  for (const blanks of [' '.repeat(900), '\t'.repeat(900), ' '.repeat(100)])
    for (const draw of [scene, diagram]) {
      try {
        draw(`sequenceDiagram\nA->>${blanks}B`);
        draw(`sequenceDiagram\n${Array.from({ length: 40 }, () => `A->>${' '.repeat(100)}B`).join('\n')}`);
      } catch {
        // (No diagram: its source is shown.)
      }
    }
  assert.ok(performance.now() - from < 500, `${Math.round(performance.now() - from)} ms`);
});

test('22P2: the messages of a sequence diagram read as before', () => {
  const { steps, people } = parseSequence(
    ['sequenceDiagram', 'A->>B: one', 'A -->> +B : two words ', 'B--x-A: three: more', 'Alice Long ->  Bob Long: four', 'A-)B:'].join('\n')
  );
  assert.deepEqual(
    steps.map(step => [step.from, step.to, step.text, step.dashed, step.head]),
    [
      ['A', 'B', 'one', false, 'arrow'],
      ['A', 'B', 'two words', true, 'arrow'],
      ['B', 'A', 'three: more', true, 'cross'],
      ['Alice Long', 'Bob Long', 'four', false, 'line'],
      ['A', 'B', '', false, 'open'],
    ]
  );
  assert.deepEqual(people, ['A', 'B', 'Alice Long', 'Bob Long']);
});
