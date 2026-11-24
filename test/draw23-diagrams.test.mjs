// tools/test.sh node test/draw23-diagrams.test.mjs
// 23P3: a layout that holds a number that is none (a quadrant's point "[.., .]", a pie's
// value of 400 digits, a bar "[5, 1.79e308]" over an axis to 1) was drawn, with NaN and
// infinities given to the kit as widths and places. Such a layout is none: the diagram
// shows as its source, and a find reads the source (mod/mermaid-layout.js `sound`).
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf } from './stubs/heavy.mjs';

await import('../mod/main.js');
const { diagram, sound } = await import('../mod/mermaid-layout.js');
const { scene } = await import('../mod/mermaid-scenes.js');
const { rowTexts } = await import('../mod/rowparts.js');

// Whole-number steps (mulberry32). (`seed * 1103515245` is past what a double holds
// exactly: its low bits are then always the same, and `seed % 4` is 0 every time.)
function random(seed) {
  let a = seed | 0;
  return n => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

// Numbers as a hostile source writes them (the performance lens' own list, pass 23).
const D400 = `1${'0'.repeat(399)}`;
const NUMS = [
  '0',
  '-0',
  'NaN',
  'Infinity',
  '-Infinity',
  '1e308',
  '-1e308',
  '5e-324',
];
NUMS.push(
  '1.7976931348623157e308',
  '1.79e308',
  '9007199254740993',
  D400,
  '9'.repeat(400),
  `-${D400}`
);
NUMS.push(
  `0.${'0'.repeat(380)}1`,
  '-5',
  '',
  '0.1',
  '1e-7',
  '0x10',
  '1_000',
  '1.5.5',
  '..',
  '-',
  '.'
);
NUMS.push(
  '1',
  '2',
  '3',
  '7',
  '42',
  '100',
  '0.5',
  '0.9',
  '1e21',
  '00000',
  '٣',
  '--1',
  '1-',
  '.5',
  '5.'
);
const NAMES = ['A', 'B', 'a1', 'X.y', 'n-3', 'É', 'prototype', '..'];

// Sources of the three kinds whose numbers come from that list.
function sources(kind, count, seed) {
  const rnd = random(seed);
  const pick = list => list[rnd(list.length)];
  const blank = () => pick(['', ' ', '  ', '\t']);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const lines = [];
    const n = 1 + rnd(6);
    if (kind === 'quadrant') {
      lines.push('quadrantChart');
      if (rnd(2)) lines.push('title Reach');
      if (rnd(2)) lines.push('x-axis Low --> High');
      for (let k = 0; k < n; k += 1)
        lines.push(
          `${pick(NAMES)}${blank()}:${blank()}[${blank()}${pick(NUMS)}${blank()},${blank()}${pick(NUMS)}${blank()}]` +
            (rnd(3) ? '' : ` radius: ${pick(NUMS)}`)
        );
    } else if (kind === 'pie') {
      lines.push(pick(['pie', 'pie showData', 'pie title Pets']));
      for (let k = 0; k < n; k += 1)
        lines.push(`"${pick(NAMES)}"${blank()}:${blank()}${pick(NUMS)}`);
    } else {
      lines.push(pick(['xychart-beta', 'xychart-beta horizontal']));
      if (rnd(2))
        lines.push(
          `x-axis [${Array.from({ length: n }, () => pick(NAMES)).join(', ')}]`
        );
      if (rnd(4)) lines.push(`y-axis "Load" ${pick(NUMS)} --> ${pick(NUMS)}`);
      for (let k = 0; k < 1 + rnd(3); k += 1)
        lines.push(
          `${pick(['bar', 'line'])} [${Array.from({ length: n }, () => pick(NUMS)).join(', ')}]`
        );
    }
    out.push(lines.join('\n'));
  }
  return out;
}

// The lens' own walk: how many numbers of a layout are none.
function odd(layout) {
  let n = 0;
  const seen = new Set();
  const walk = v => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) n += 1;
    } else if (v && typeof v === 'object' && !seen.has(v)) {
      seen.add(v);
      for (const x of v instanceof Map ? v.values() : Object.values(v)) walk(x);
    }
  };
  walk(layout);
  return n;
}

const SHOWN = [
  ['a quadrant point "[.., .]"', 'quadrantChart\nA: [0.3, 0.6]\nB: [.., .]'],
  ['a quadrant point "[1.5.5, 0.1]"', 'quadrantChart\nA: [1.5.5, 0.1]'],
  ['a pie value of 400 digits', `pie\n"A" : ${D400}\n"B" : 3`],
  [
    'a bar "[5, 1.79e308]" over an axis to 1',
    'xychart-beta\ny-axis 0 --> 1\nbar [5, 1.79e308]',
  ],
];

// A diagram as an answer's row draws it: the calls of the kit, and what a find reads.
function drawn(source, asked = false) {
  const row = {
    id: 'mm',
    kind: 'text',
    rev: 1,
    text: `\`\`\`mermaid\n${source}\n\`\`\`\n`,
  };
  const d = drive([...conversation(3), row]);
  const id = `${d.v.key}-md-mm-0`;
  if (asked) d.v.open.set(`${id}:source`, false);
  d.draw();
  d.run(500);
  const calls = callsOf(d, row);
  const words = calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );
  return {
    none: calls.filter(([, args]) =>
      args.some(a => typeof a === 'number' && !Number.isFinite(a))
    ).length,
    picture: calls.some(
      ([name, args]) => name === 'id' && args[0] === `${id}-diagram`
    ),
    asSource: words.includes('mermaid (shown as source)'),
    read: rowTexts(row, { key: d.v.key }).texts.map(text => text.name),
  };
}

test('23P3: a layout that holds a number that is none is no layout: the diagram shows as its source, and a find reads the source', () => {
  for (const [name, source] of SHOWN) {
    const layout = diagram(source) ?? scene(source);
    assert.ok(
      layout && odd(layout) > 0,
      `${name}: the layout holds such a number`
    );
    assert.equal(sound(layout), false, name);
    for (const asked of [false, true]) {
      const got = drawn(source, asked);
      assert.equal(
        got.none,
        0,
        `${name}: ${got.none} calls of the kit were given a number that is none`
      );
      assert.equal(got.picture, false, `${name}: no picture`);
      assert.ok(got.asSource, `${name}: shown as its source`);
      assert.deepEqual(got.read, ['block'], `${name}: a find reads the source`);
    }
  }
  // Their sound neighbours are pictures as ever.
  for (const source of [
    'quadrantChart\nA: [0.3, 0.6]\nB: [0.9, 0.1]',
    'pie\n"A" : 40\n"B" : 3',
    'xychart-beta\nx-axis [a, b]\nbar [5, 9]',
  ]) {
    const got = drawn(source);
    assert.deepEqual(
      [got.none, got.picture, got.asSource],
      [0, true, false],
      source
    );
    assert.deepEqual(got.read, ['diagram']);
  }
});

test('23P3: 600 quadrants, pies and xy charts of hostile numbers: no call of the kit is given a number that is none', () => {
  const count = { laid: 0, unsound: 0, pictures: 0 };
  for (const kind of ['quadrant', 'pie', 'xychart']) {
    for (const source of sources(kind, 200, 23)) {
      const layout = diagram(source) ?? scene(source);
      if (!layout) continue;
      count.laid += 1;
      const bad = odd(layout) > 0;
      assert.equal(sound(layout), !bad, source);
      if (bad) count.unsound += 1;
      for (const asked of [false, true]) {
        const got = drawn(source, asked);
        assert.equal(
          got.none,
          0,
          `${JSON.stringify(source)}: a number that is none went to the kit`
        );
        assert.equal(
          got.picture && bad,
          false,
          `${JSON.stringify(source)}: drawn all the same`
        );
        if (got.picture) count.pictures += 1;
      }
    }
  }
  // (Of each sort there are many: the list is hostile, and not only hostile.)
  assert.ok(
    count.laid > 300 && count.unsound > 60 && count.pictures > 100,
    JSON.stringify(count)
  );
});

test('23P3: the walk reads a layout once, each thing in it once: a layout that holds itself ends, and one of 240 nodes takes no time', () => {
  const ring = { x: 1, inner: { y: 2 } };
  ring.inner.back = ring;
  assert.equal(sound(ring), true);
  ring.inner.list = [1, 2, [3, NaN]];
  assert.equal(sound(ring), false);
  assert.equal(sound({ a: new Map([['k', { w: Infinity }]]) }), false);
  assert.equal(
    sound({ a: 'NaN', b: null, c: undefined, d: [0, -0, 1e308] }),
    true
  );
  // A flowchart of 240 nodes and edges, the most a row lays out by itself.
  const chain = `flowchart TD\n${Array.from({ length: 119 }, (_, i) => `n${i} --> n${i + 1}`).join('\n')}`;
  const layout = diagram(chain);
  assert.ok(layout);
  let things = 0;
  const all = new Set();
  const walk = v => {
    things += 1;
    if (v && typeof v === 'object' && !all.has(v)) {
      all.add(v);
      for (const x of v instanceof Map ? v.values() : Object.values(v)) walk(x);
    }
  };
  walk(layout);
  const began = performance.now();
  for (let i = 0; i < 100; i += 1) assert.equal(sound(layout), true);
  const each = (performance.now() - began) / 100;
  assert.ok(each < 5, `${each.toFixed(2)} ms for a layout of ${things} things`);
});

test('23P3: the layout is walked when it is made, once for a source: a second drawing of the row walks nothing', () => {
  const source = 'pie\n"A" : 40\n"B" : 3';
  const row = {
    id: 'mm',
    kind: 'text',
    rev: 1,
    text: `\`\`\`mermaid\n${source}\n\`\`\`\n`,
  };
  const d = drive([...conversation(3), row]);
  d.draw();
  d.run(500);
  // What is known of the diagram is kept with the pane, its layout in it: the same
  // object at the next drawing, which a walk would have had to read again.
  const kept = d.v.cache.get(`${d.v.key}-md-mm-0:diagram`);
  assert.ok(kept?.value, 'the layout is kept');
  const layout = kept.value;
  let reads = 0;
  kept.value = new Proxy(layout, {
    ownKeys(target) {
      reads += 1;
      return Reflect.ownKeys(target);
    },
  });
  d.v.open.set(`${d.v.key}-md-mm-0:source`, true);
  d.draw();
  d.run(500);
  d.v.open.delete(`${d.v.key}-md-mm-0:source`);
  d.draw();
  d.run(500);
  assert.equal(reads, 0, 'no walk of the kept layout');
});
