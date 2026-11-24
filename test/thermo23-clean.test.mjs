// tools/test.sh node test/thermo23-clean.test.mjs
// 23C7: "a label as written is these words" had two bodies (mermaid-layout.js `clean`,
// mermaid-scenes.js `clean`): "#35;" was "#" in a flowchart and "#35;" in a gantt, a
// journey, a timeline; a pie's slices and a git graph's ids and tags read no entity at
// all. One `clean` now, and one `decoded` under it, for every kind that shows a label.
import assert from 'node:assert/strict';
import test from 'node:test';

import { clean, diagram } from '../mod/mermaid-layout.js';
import { scene } from '../mod/mermaid-scenes.js';

// One source of each kind that is drawn, with LBL at each place a label stands.
const KINDS = {
  flowchart:
    'flowchart TD\n  subgraph S["LBL"]\n    A["LBL"] -->|LBL| B(LBL)\n    A -- LBL --> C{LBL}\n  end',
  state:
    'stateDiagram-v2\n  state "LBL" as s1\n  [*] --> s1: LBL\n  s1 : LBL\n  s1 --> s2: LBL',
  mindmap: 'mindmap\n  root((LBL))\n    LBL\n    A[LBL]',
  sequence:
    'sequenceDiagram\n  participant A as LBL\n  A->>B: LBL\n  Note over A,B: LBL\n  loop LBL\n    B-->>A: LBL\n  end',
  pie: 'pie title LBL\n  "LBL" : 3\n  "other" : 2',
  xychart:
    'xychart-beta\n  title "LBL"\n  x-axis "LBL" ["LBL", b]\n  y-axis "LBL" 0 --> 10\n  bar [1, 2]',
  gantt:
    'gantt\n  title LBL\n  dateFormat YYYY-MM-DD\n  section LBL\n  LBL :a1, 2024-01-01, 3d',
  quadrant:
    'quadrantChart\n  title LBL\n  x-axis LBL --> LBL\n  y-axis LBL --> LBL\n  quadrant-1 LBL\n  LBL: [0.3, 0.6]',
  journey: 'journey\n  title LBL\n  section LBL\n    LBL: 5: Me',
  kanban: "kanban\n  col1[LBL]\n    t1[LBL]@{ assigned: 'LBL' }",
  gitgraph: 'gitGraph\n  commit id: "LBL"\n  branch dev\n  commit tag: "LBL"',
  timeline: 'timeline\n  title LBL\n  section LBL\n  2020 : LBL',
  class: 'classDiagram\n  class A\n  A --> B : LBL',
  er: 'erDiagram\n  A ||--o{ B : "LBL"',
};

// What a label writes, and the character it is read as.
const ENTITIES = [
  ['#35;', '#'],
  ['#9829;', '♥'],
  ['&amp;', '&'],
  ['&quot;', '"'],
];

// Every text of a laid-out diagram.
function strings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (value instanceof Map) strings([...value], out);
  else if (Array.isArray(value)) for (const item of value) strings(item, out);
  else if (value && typeof value === 'object')
    strings(Object.values(value), out);
  return out;
}

const drawn = source => strings(diagram(source) ?? scene(source));

for (const [kind, source] of Object.entries(KINDS))
  test(`23C7: ${kind}: the labels are read as their words: "#35;" is "#", "&amp;" is "&"`, () => {
    // (The source draws, and without a label holds none of the characters asked for.)
    const bare = drawn(source.replaceAll('LBL', 'word'));
    assert.ok(
      bare.some(text => text.includes('word')),
      'not drawn'
    );
    for (const [written, read] of ENTITIES) {
      assert.ok(!bare.some(text => text.includes(read)), `${read} without it`);
      const texts = drawn(source.replaceAll('LBL', `a ${written} b`));
      assert.deepEqual(
        texts.filter(text => text.includes(written)),
        [],
        `${written} as written`
      );
      assert.ok(
        texts.some(text => text.includes(`a ${read} b`)),
        `${written} read: ${JSON.stringify(texts.filter(text => /\ba\b/.test(text)))}`
      );
    }
  });

test('23C7: the quotes around a label are as they were: backticks in a flowchart, single quotes in the other kinds', () => {
  assert.equal(clean(' "`markdown`" '), 'markdown');
  assert.equal(clean("'quoted'"), "'quoted'");
  assert.equal(clean("'quoted'", "'"), 'quoted');
  assert.equal(clean('`ticked`', "'"), '`ticked`');
  // (One mark is no pair, and what is read out of an entity is no quote to take off.)
  for (const one of ['`', "'", '"', "'a", 'a`', '&quot;a&quot;'])
    assert.equal(
      clean(one).length > 0 && clean(one, "'").length > 0,
      true,
      one
    );
  assert.equal(clean('&quot;a&quot;'), '"a"');
  assert.equal(clean(null), '');
  const flow = drawn("flowchart TD\n  A['yes'] --> B[`no`]");
  assert.ok(
    flow.includes("'yes'") && flow.includes('no'),
    JSON.stringify(flow)
  );
  const board = drawn("kanban\n  col[Now]\n    t1[`do`]@{ assigned: 'me' }");
  assert.ok(
    board.some(text => text.includes('`do`')) &&
      board.some(text => text.includes('me')) &&
      !board.some(text => text.includes("'me'")),
    JSON.stringify(board)
  );
  // A class's members and an entity's fields are code, as written.
  const code = drawn(
    'classDiagram\n  class A\n  A : #count;\n  A : +a #35; b()'
  );
  assert.ok(
    code.some(text => text.includes('+a #35; b()')),
    JSON.stringify(code)
  );
});
