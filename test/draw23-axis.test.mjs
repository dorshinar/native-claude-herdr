// tools/test.sh node test/draw23-axis.test.mjs
// 23P2: the axis lines of an xy chart were read by patterns that try every place of a
// line for a number before an arrow, and from every place every length of that number:
// five lines of `y-axis ` and 983 dots, within every bound of a source, were 50 ms inside
// a frame. They are read in one pass now (mod/mermaid-layout.js `axisRange`,
// `axisLabel`), and answer what the patterns answered: held here against the patterns
// themselves, the test's own copy, over random lines from the patterns' own alphabet.
// DRAW23_SAY=1 prints the time of the worst lines.
import assert from 'node:assert/strict';
import test from 'node:test';

const { parseXY, sourceSize } = await import('../mod/mermaid-layout.js');

const say = line => process.env.DRAW23_SAY && console.log(line);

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

const clean = text =>
  String(text ?? '')
    .trim()
    .replace(/^"([\s\S]*)"$/, '$1')
    .replace(/^`([\s\S]*)`$/, '$1')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

// An axis line as it was read: the patterns, as they stood.
function patterns(line) {
  const chart = {
    categories: null,
    xLabel: '',
    yLabel: '',
    yMin: null,
    yMax: null,
  };
  const s = line.replace(/%%.*$/, '').trimEnd().trim(); // (as a source's lines are read)
  let m = /^x-axis\s+(.*)$/i.exec(s);
  if (m) {
    const list = /\[(.*)\]/.exec(m[1]);
    if (list) chart.categories = list[1].split(',').map(x => clean(x));
    const label = /^("[^"]*"|[^[\d-][^[]*?)\s*(\[|$|[\d.-]+\s*-->)/.exec(
      m[1].trim()
    );
    if (label) chart.xLabel = clean(label[1]);
    return chart;
  }
  m = /^y-axis\s+(.*)$/i.exec(s);
  if (m) {
    const range = /([\d.-]+)\s*-->\s*([\d.-]+)/.exec(m[1]);
    if (range) {
      chart.yMin = Number(range[1]);
      chart.yMax = Number(range[2]);
    }
    const label = /^("[^"]*"|[^\d-][^\d]*?)\s*(?:[\d.-]+\s*-->|$)/.exec(
      m[1].trim()
    );
    if (label) chart.yLabel = clean(label[1]);
  }
  return chart;
}
const read = line => {
  const c = parseXY(`xychart-beta\n${line}`);
  return {
    categories: c.categories,
    xLabel: c.xLabel,
    yLabel: c.yLabel,
    yMin: c.yMin,
    yMax: c.yMax,
  };
};

test('23P2: an axis line read in one pass says what the patterns said: 60,000 random lines, and the lines a chart has', () => {
  for (const line of [
    'x-axis [jan, feb, mar]',
    'x-axis "Month" [jan, feb]',
    'x-axis Month [jan, "feb 1"]',
    'x-axis Time 1 --> 5',
    'x-axis "Time (s)" 0 --> 10',
    'y-axis "Revenue" 0 --> 100',
    'y-axis Revenue (in $) 4000 --> 11000',
    'y-axis Revenue 5-->9',
    'y-axis 1 --> 5',
    'y-axis -5 --> -1.5',
    'y-axis Load',
    'y-axis "Load" ',
    'y-axis 5--->9',
    'y-axis --->9',
    'y-axis a 1 2 --> 3',
    'x-axis a [b] c ] d',
    'x-axis ]a[',
  ])
    assert.deepEqual(read(line), patterns(line), line);
  assert.deepEqual(read('y-axis "Revenue" 0 --> 100'), {
    categories: null,
    xLabel: '',
    yLabel: 'Revenue',
    yMin: 0,
    yMax: 100,
  });
  assert.deepEqual(read('x-axis "Month" [jan, feb]').categories, [
    'jan',
    'feb',
  ]);
  // Half of the lines from everything a pattern names, half from what a range and a list
  // are made of.
  const wide = [
    '"',
    '"',
    '[',
    ']',
    '[',
    '0',
    '1',
    '5',
    '10',
    '.',
    '-',
    '-',
    '--',
    '-->',
    '-->',
    '->',
  ];
  wide.push(
    '>',
    ' ',
    ' ',
    '  ',
    '\t',
    ' ',
    'a',
    'x',
    'Revenue',
    'in $',
    ',',
    '1.5',
    '-2',
    ' --> '
  );
  wide.push('"a b"', '`', '&amp;', '#35;', '\r', '%', ' ', '٣');
  const tight = [
    'a',
    '"',
    '1',
    '5',
    '.',
    '-',
    '-',
    '-->',
    '-->',
    '>',
    ' ',
    ' ',
    '[',
    ']',
    ',',
    'b c',
  ];
  const rnd = random(23);
  const seen = { labels: 0, ranges: 0, lists: 0 };
  for (let i = 0; i < 60000; i += 1) {
    const from = i % 4 < 2 ? wide : tight;
    let s = '';
    for (let k = rnd(12); k > 0; k -= 1) s += from[rnd(from.length)];
    const line = `${i % 2 ? 'x' : 'y'}-axis ${s}`;
    const was = patterns(line);
    if (was.xLabel || was.yLabel) seen.labels += 1;
    if (was.yMin !== null) seen.ranges += 1;
    if (was.categories) seen.lists += 1;
    assert.deepEqual(read(line), was, JSON.stringify(line));
  }
  // (The lines are not all of one kind: a generator that says the same thing each time
  // would hold nothing against anything.)
  assert.ok(
    seen.labels > 10000 && seen.ranges > 1000 && seen.lists > 500,
    JSON.stringify(seen)
  );
});

test('23P2: the worst axis lines a source may hold, 1,000 characters each, are read at once', () => {
  const fill = (unit, n) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
  // The lines the patterns were slowest on (10 to 18 ms a line), and their kin.
  const sources = [];
  for (const axis of ['y-axis ', 'y-axis a', 'y-axis "a" ', 'y-axis a ', 'x-axis a', 'x-axis "a" '])
    for (const unit of ['.', '-', '0.-', '1', '. ', '--x'])
      for (const tail of ['', 'x --> 5', ']']) {
        const line = fill(axis + fill(unit, 2000), 990 - tail.length) + tail;
        const source = `xychart-beta\n${Array.from({ length: 5 }, () => line).join('\n')}\nbar [1, 2]`;
        // (Such a source is under every bound of a diagram's source: it is laid out.)
        assert.equal(sourceSize(source).large, false);
        sources.push(source);
      }
  assert.equal(sources.length, 108);
  const began = performance.now();
  for (let n = 0; n < 5; n += 1) for (const source of sources) parseXY(source);
  const took = performance.now() - began;
  say(`2,700 axis lines of 1,000 characters: ${Math.round(took)} ms`);
  // (The patterns: 9 s for these. One pass: 0.2 s.)
  assert.ok(took < 2000, `${Math.round(took)} ms for 2,700 such lines`);
});
