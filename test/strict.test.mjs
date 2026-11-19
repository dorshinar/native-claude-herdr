// The stand-ins for the app's kit look at what a call is given, as the kit does: a drawing
// that the app would refuse in the middle of a frame fails its test here.
import assert from 'node:assert/strict';
import test from 'node:test';

import { anything, chain } from './stubs/chain.mjs';
import { element, maker } from './stubs/tree.mjs';

// Either stand-in's `div()`.
const BOTH = [
  ['chain', () => chain()()],
  ['tree', () => maker('div')()],
];

test('a child that is nothing is refused; a text, a number, a yes or no are children', () => {
  for (const [what, div] of BOTH) {
    assert.throws(() => div().child(undefined), /\.child\(undefined\)/, what);
    assert.throws(() => div().child(null), /\.child\(null\)/, what);
    assert.throws(() => div().children([div(), undefined]), /\.children\(…\) with nothing/, what);
    assert.throws(() => div().children(null), /\.children\(…\)/, what);
    div().child('').child(0).child(false).child(div()).children([]).children(['a', div()]);
  }
});

test('an id is a name', () => {
  for (const [what, div] of BOTH) {
    for (const id of [undefined, null, '', 7, {}])
      assert.throws(() => div().id(id), /\.id\(.*\): the kit takes a name/, `${what} ${id}`);
    div().id('mc-t-row');
  }
});

test("`when` goes on with what its branch returns: a branch that returns nothing is refused", () => {
  for (const [what, div] of BOTH) {
    assert.throws(() => div().when(true, el => void el.child('x')), /its branch must return the element/, what);
    assert.throws(
      () =>
        div().when(true, el => {
          el.child('x');
        }),
      /its branch must return the element/,
      what
    );
    assert.throws(() => div().when(true, () => div().child('another')), /its branch must return/, what);
    // One that is not run is not looked at, and one that returns its element passes.
    div()
      .when(false, () => undefined)
      .when(1, el => el.child('x').id('a'));
  }
  assert.throws(() => element('div').when(true, () => null), /its branch must return/);
});

test("what stands in for the pane's own parts is not the kit: it takes anything", () => {
  const v = anything();
  v.child(undefined).id(7).when(true, () => undefined);
});
