// tools/test.sh node test/tests18-cost.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), 18T16 (f05):
// format.js `depthOf` stops one level past the bound it is asked for. The bound's point
// is cost (a value nested 100,000 deep is asked "deeper than 64?" for every card and row
// that writes it out), what it answers is the same to every caller either way, and no
// count held it: with the early return out, test/h17-cards.test.mjs stayed green. Held
// by a count here, as test/c17-perf.test.mjs holds its three: never by a time.
// (The other cost of 18T16, `cardRows` on a line with no blank: test/cardseen.test.mjs
// "18P1", by a count of the characters looked at.)
import assert from 'node:assert/strict';
import test from 'node:test';

const { depthOf } = await import('../mod/format.js');

// A value nested `levels` deep, each level an object whose one member is read through a
// getter that counts: whoever asks a level for what is in it is counted once.
function nested(levels, reads, list = false) {
  let value = list ? [] : {};
  for (let i = 1; i < levels; i += 1) {
    const inner = value;
    value = Object.defineProperty(list ? [] : {}, list ? '0' : 'in', {
      enumerable: true,
      get() {
        reads.n += 1;
        return inner;
      },
    });
    if (list) value.length = 1;
  }
  return value;
}

for (const [what, list] of [
  ['objects', false],
  ['lists', true],
])
  test(`18T16 (f05): depthOf of 100,000 ${what} one in another, asked "deeper than 64?": one past the bound, and no level beyond it is opened`, () => {
    const reads = { n: 0 };
    const deep = nested(100000, reads, list);
    const depth = depthOf(deep, 64);
    assert.equal(reads.n, 64, `${reads.n} levels opened`);
    assert.equal(depth, 65, 'no further than one past the bound');
    // A bound of 0: the first level says it is deeper, and is not opened.
    reads.n = 0;
    assert.equal(depthOf(deep, 0), 1);
    assert.equal(reads.n, 0);
  });

test('18T16: within the bound the whole value is walked, each level once, and the depth is exact', () => {
  const reads = { n: 0 };
  assert.equal(depthOf(nested(64, reads), 64), 64);
  assert.equal(reads.n, 63, 'the innermost has nothing in it to read');
  reads.n = 0;
  assert.equal(depthOf(nested(65, reads), 64), 65);
  assert.equal(reads.n, 64);
  // What is neither an object nor a list is no level.
  assert.deepEqual([depthOf('x', 64), depthOf(null, 64), depthOf(7, 64), depthOf({}, 64), depthOf([[], {}], 64)], [0, 0, 0, 1, 2]);
});

test('18T16: a wide value is not cut short by the bound: the deep member among 10,000 flat ones is found, and what is opened past it is bounded by the bound', () => {
  const reads = { n: 0 };
  const wide = Array.from({ length: 10000 }, () => ({}));
  wide[5000] = nested(100000, reads);
  const depth = depthOf(wide, 64);
  assert.ok(reads.n <= 64, `${reads.n} levels opened`);
  assert.equal(depth, 65);
});
