// tools/test.sh node
// transcript.js `pagedBlock` and `sliceOf`: the one place a block that pages is put
// together, and the one way it keeps what it worked out for the lines that show. Read
// from what is built, on a stand-in pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { fakePane } from './stubs/pane.mjs';
import { elements, ids, texts, theme } from './stubs/tree.mjs';

const { div } = await import('gpui-kit');
const { pagedBlock, rowBudget, sliceOf } = await import('../mod/transcript.js');
const { CAPS } = await import('../mod/rowparts.js');

const pane = (over = {}) => fakePane({ t: theme, ...over });
const line = text => div().child(text);
// A block of `total` lines drawn with `pagedBlock`; what its body was given is kept.
function block(v, total, opts = {}) {
  const got = { bodies: 0, order: [] };
  const el = pagedBlock(
    v,
    'k-b',
    total,
    10,
    {
      ...opts,
      head: opts.head && (() => (got.order.push('head'), line('the head'))),
      foot: opts.foot && (() => (got.order.push('foot'), opts.foot())),
    },
    (page, group) => {
      got.bodies += 1;
      got.order.push('body');
      got.page = page;
      return div()
        .id('the-body')
        .children(
          group(
            Array.from({ length: page.shown - page.start }, (_, i) =>
              line(`line ${page.start + i}`)
            )
          )
        );
    }
  );
  return { el, got };
}
// The ids of what a block holds, in the order it holds them: its own children's.
const parts = el => {
  const [root] = elements(el);
  return root.calls
    .filter(([name]) => name === 'child')
    .map(([, args]) => ids(args[0])[0] ?? texts(args[0])[0]);
};

test('block: closed, a block is its head, its first lines and the line that shows more', () => {
  const { el, got } = block(pane(), 1000, { head: true });
  assert.deepEqual(parts(el), ['the head', 'the-body', 'k-b:all:more']);
  assert.deepEqual([got.page.start, got.page.shown], [0, 10]);
  assert.equal(texts(el).includes('line 9'), true);
  assert.equal(texts(el).includes('line 10'), false);
  // Lines that never fold away above are put in no boxes.
  const short = block(pane(), 12);
  assert.deepEqual(parts(short.el), ['the-body', 'k-b:all:more']);
  assert.equal(
    ids(short.el).some(id => id.includes(':page:')),
    false
  );
});

test('block: paged past what is drawn at once, the line over the lines brings the page before back, and the lines stand a page to a box', () => {
  const v = pane();
  v.open.set('k-b:all', 12);
  const { el, got } = block(v, 5000, { head: true });
  assert.deepEqual(parts(el), [
    'the head',
    'k-b:all:before',
    'the-body',
    'k-b:all:more',
    'k-b:all:less',
  ]);
  assert.ok(got.page.start > 0, 'its first lines folded away');
  assert.equal(got.page.shown - got.page.start <= CAPS.window, true);
  const boxes = ids(el).filter(id => id.startsWith('k-b:all:page:'));
  assert.deepEqual(boxes, ['k-b:all:page:12'], 'a page to a box');
  // (A block whose window is more than a page: each page drawn in a box of its own.)
  assert.deepEqual(
    ids(block(v, 5000, { window: 2 * CAPS.page }).el).filter(id => id.startsWith('k-b:all:page:')),
    ['k-b:all:page:11', 'k-b:all:page:12']
  );
  // Each box says how tall the layout made it: kept for when it folds away.
  const [first] = elements(el).filter(e =>
    e.calls.some(([n, a]) => n === 'id' && a[0] === boxes[0])
  );
  first.calls.find(([n]) => n === 'on_size_change')[1][0]({ height: 321 });
  assert.equal(v.tall.get(boxes[0]), 321);
  // The room kept over the first line drawn stands over the line that brings them back.
  v.open.set('k-b:all:room', [12, 500]);
  assert.deepEqual(parts(block(v, 5000).el).slice(0, 2), [
    'k-b:all:room',
    'k-b:all:before',
  ]);
});

test('block: what stands under the lines is asked after they are drawn, and stands over the paging line', () => {
  const v = pane();
  let drawn = false;
  const { el, got } = block(v, 1000, {
    head: true,
    foot: () => (drawn ? line('scrolls') : null),
  });
  assert.deepEqual(got.order, ['head', 'body', 'foot']);
  assert.deepEqual(
    parts(el),
    ['the head', 'the-body', 'k-b:all:more'],
    'nothing to say: no foot'
  );
  drawn = true;
  assert.deepEqual(parts(block(v, 1000, { foot: () => line('scrolls') }).el), [
    'the-body',
    'scrolls',
    'k-b:all:more',
  ]);
});

test('block: its own box, and the paging lines in the warning colour, where it is given them', () => {
  const v = pane();
  v.open.set('k-b:all', 3);
  const own = block(v, 5000, {
    box: () => div().id('own-box'),
    warn: true,
    page: 50,
    window: 50,
  });
  assert.equal(ids(own.el)[0], 'own-box');
  const tone = (el, id) =>
    elements(el)
      .find(e => e.calls.some(([n, a]) => n === 'id' && a[0] === id))
      .calls.filter(([n]) => n === 'text_color')
      .pop()[1][0];
  assert.equal(tone(own.el, 'k-b:all:more'), 'warn');
  assert.equal(tone(own.el, 'k-b:all:before'), 'warn');
  // Without: a tool's box, and the lines' own colour.
  const plain = block(v, 5000, { page: 50, window: 50 });
  const [root] = elements(plain.el);
  assert.deepEqual(
    root.calls
      .filter(([n]) => n === 'rounded' || n === 'bg')
      .map(([n, a]) => [n, a[0]]),
    [
      ['rounded', 6],
      ['bg', 'codeBg'],
    ]
  );
  assert.equal(tone(plain.el, 'k-b:all:more'), 'muted');
});

test('block: one the row could not pay for is only the line that shows it', () => {
  const budget = rowBudget();
  budget.pay(CAPS.row);
  const v = pane({ budget });
  const { el, got } = block(v, 1000, { head: true, bare: true });
  assert.equal(got.bodies, 0, 'nothing of it is drawn');
  assert.deepEqual(got.order, []);
  assert.deepEqual(ids(el), ['k-b:all:more']);
  // Paged by the person, it shows.
  v.open.set('k-b:all', 1);
  assert.equal(block(v, 1000, { head: true, bare: true }).got.bodies, 1);
});

test('block: a block apart from the conversation (a card) keeps no room and leaves the view following', () => {
  const stays = [];
  const v = pane({ userScrolled: () => stays.push(1) });
  const click = (el, id) =>
    elements(el)
      .find(e => e.calls.some(([n, a]) => n === 'id' && a[0] === id))
      .calls.find(([n]) => n === 'on_click')[1][0]({}, { notify() {} });
  const apart = { page: 50, window: 50, room: false };
  click(block(v, 5000, apart).el, 'k-b:all:more');
  click(block(v, 5000, apart).el, 'k-b:all:more');
  assert.equal(v.open.get('k-b:all'), 2);
  assert.deepEqual(stays, [], 'the conversation was not touched');
  assert.equal(v.open.has('k-b:all:room'), false);
  assert.equal(
    ids(block(v, 5000, apart).el).some(id => id.includes(':page:')),
    false
  );
  // The same clicks on a block of the conversation say so each time.
  v.open.clear();
  click(block(v, 5000, { page: 50, window: 50 }).el, 'k-b:all:more');
  assert.deepEqual(stays, [1]);
});

test('sliceOf: what a block works out for the lines that show is worked out once, and again when other lines show', () => {
  const kept = {};
  const made = [];
  const compute = (from, to) => {
    made.push([from, to]);
    return { from, to };
  };
  const first = sliceOf(kept, { start: 0, shown: 10 }, compute);
  assert.deepEqual(first, { from: 0, to: 10 });
  assert.equal(
    sliceOf(kept, { start: 0, shown: 10 }, compute),
    first,
    'the same lines: the same thing'
  );
  assert.deepEqual(made, [[0, 10]]);
  assert.deepEqual(sliceOf(kept, { start: 0, shown: 110 }, compute), {
    from: 0,
    to: 110,
  });
  assert.deepEqual(sliceOf(kept, { start: 100, shown: 400 }, compute), {
    from: 100,
    to: 400,
  });
  sliceOf(kept, { start: 100, shown: 400 }, compute);
  assert.deepEqual(made, [
    [0, 10],
    [0, 110],
    [100, 400],
  ]);
  // One that could not be worked out is tried again at the next frame.
  const broken = {};
  assert.throws(() =>
    sliceOf(broken, { start: 0, shown: 5 }, () => {
      throw new Error('cut short');
    })
  );
  assert.deepEqual(sliceOf(broken, { start: 0, shown: 5 }, compute), {
    from: 0,
    to: 5,
  });
});
