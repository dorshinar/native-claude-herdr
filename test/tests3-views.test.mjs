// tools/test.sh node test/tests3-views.test.mjs
// A row's view whose drawing the kit cut short (rowviews.js `cut`, `draw`; see
// rows3-views.test.mjs for the rest): how often "as it is now" counts, and when a row
// that says it took too long is tried again. And how far back an agent's steps page.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { conversation, drive } from './drive.mjs';

const { CAPS, stepsBack } = await import('../mod/rowparts.js');

const SAID = 'This row took too long to draw.';
// The words the views of a frame put there (plain ones, and markdown's).
const words = seen =>
  seen.calls
    .slice(seen.own)
    .flatMap(([name, args]) =>
      name === 'child' && typeof args[0] === 'string'
        ? [args[0]]
        : name === 'markdown'
          ? [args[1]]
          : []
    );
const view = (d, row) => d.v.rows.views.get(row)?.entity ?? null;

// The kit's part when a view takes longer than it may: the call is ended from outside,
// and nothing more of it runs (as rows3-views.test.mjs has it).
function cutShort(run) {
  try {
    vm.runInContext('run()', vm.createContext({ run }), { timeout: 100 });
  } catch (e) {
    if (e.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
    return true;
  }
  return false;
}

// A pane with one row whose next `slow` drawings never come to their end.
function withSlowRow() {
  const d = drive(conversation(6));
  const row = {
    id: 'a-slow',
    kind: 'text',
    rev: 1,
    streaming: true,
    said: 'One',
    // (Slow where a view's own drawing reads it, not for the pane.)
    get text() {
      for (; d.drawing;) {}
      return this.said;
    },
  };
  d.slow = 0;
  d.cuts = 0;
  d.drawing = false;
  d.news([row]);
  const rows = d.v.rows;
  const draw = rows.draw.bind(rows);
  rows.draw = rec => {
    if (rec.row !== row || !d.slow) return draw(rec);
    let el = null;
    d.drawing = true;
    const cut = cutShort(() => (el = draw(rec)));
    d.drawing = false;
    if (!cut) return el;
    d.slow -= 1;
    d.cuts += 1;
    return null;
  };
  const more = said => {
    row.said = said;
    row.rev += 1;
    d.state.rev += 1;
    d.v.changed();
    return d.draw();
  };
  return { d, row, rows, more };
}

test('a row cut short once as it is now, after a cut of what it said before, is tried again: no "took too long" yet', () => {
  const { d, rows, more } = withSlowRow();
  // Cut short once; and before anyone looked, the row has more to say, cut short too.
  d.slow = 1;
  more('One two');
  d.slow = 1;
  more('One two three');
  assert.equal(d.cuts, 2);
  // Two cuts, but of two different texts: this one was cut once. It is drawn again.
  d.run(300);
  assert.equal(words(d.seen).includes(SAID), false, 'not given up');
  assert.ok(words(d.seen).includes('One two three'), 'drawn, to its end');
  assert.equal(rows.count.cut, 2);
});

test('a row that says it took too long is tried again five seconds after it said so, however often its view is drawn meanwhile', () => {
  const { d, row, more } = withSlowRow();
  d.slow = 9;
  more('One two');
  d.run(2000);
  assert.equal(d.cuts, 2);
  assert.ok(words(d.seen).includes(SAID));
  // The app draws the view again for reasons of its own, each second: the line stays,
  // nothing is tried, and the time of the next try does not move away with it.
  const its = view(d, row);
  for (let n = 0; n < 2; n += 1) {
    d.run(1000);
    d.cx.notify(its);
    d.draw();
    assert.equal(d.cuts, 2, `second ${n + 1}: not tried`);
    assert.ok(words(d.seen).includes(SAID));
  }
  // Five seconds after the line was put there (four are over: a second and a half more),
  // the pane is drawn for something else, and the row is tried.
  d.slow = 0;
  d.run(1500);
  d.draw();
  d.run(500);
  assert.ok(words(d.seen).includes('One two'), 'tried again, and drawn');
  assert.equal(words(d.seen).includes(SAID), false);
});

// -- views left for a later frame --------------------------------------------------------------------

const code = n =>
  Array.from({ length: n }, (_, i) => `  const value${i} = compute(${i}, "text ${i}"); // line ${i}`);
// A file of three hundred lines that was read: folded, one line; unfolded, a frame's work.
const read = i => ({
  id: `tool:r${i}`,
  kind: 'tool',
  toolId: `r${i}`,
  name: 'Read',
  rev: 1,
  state: 'done',
  input: { file_path: `/w/src/big${i}.ts` },
  result: {
    content: 'x',
    structured: { file: { content: code(300).join('\n'), startLine: 1, numLines: 300 } },
  },
});

test('after more than a frame\'s worth of views was behind and all are drawn, nothing is "left": no frame is asked for nothing', () => {
  const user = { id: 'u0', kind: 'user', rev: 1, uuid: 'u0', text: 'go' };
  const d = drive([user, ...Array.from({ length: 39 }, (_, i) => read(i))]);
  d.run(2000);
  // Everything unfolded: forty views behind, a few told at each frame, the rest left.
  d.v.toggleDetails(d.cx);
  d.draw();
  d.run(2000);
  let frames = 0;
  const render = d.v.render.bind(d.v);
  d.v.render = cx => {
    frames += 1;
    return render(cx);
  };
  // The log brings news that changes no row drawn: nothing is behind, no frame.
  d.v.rows.refresh();
  d.move();
  assert.equal(frames, 0, 'a look that found nothing behind');
  // A click's job: the one frame it asks for, and none after it was done.
  d.v.rows.hand(() => {});
  d.move();
  d.run(500);
  assert.equal(frames, 1, 'a job done');
});

// -- an agent's steps in "Background work", page by page -------------------------------------------

test("an agent's steps: the last ones, a page back for each time asked, and no page that would be empty", () => {
  const page = CAPS.steps;
  // [how many steps, how often "earlier" was asked] → { pages, from, to }
  const TABLE = [
    [3, 9, { pages: 0, from: 0, to: 3 }],
    [page, 9, { pages: 0, from: 0, to: page }],
    [page + 1, 0, { pages: 0, from: 1, to: page + 1 }],
    [page + 1, 9, { pages: 1, from: 0, to: page + 1 }],
    // Two pages of steps exactly: one page back shows them all, and there is no second.
    [2 * page, 9, { pages: 1, from: 0, to: 2 * page }],
    [2 * page + 1, 1, { pages: 1, from: 1, to: 2 * page + 1 }],
    // Paged further back, the newest fold away: one step is left on the last page.
    [2 * page + 1, 9, { pages: 2, from: 0, to: 1 }],
    [3 * page, 2, { pages: 2, from: 0, to: page }],
    [3 * page, 9, { pages: 2, from: 0, to: page }],
  ];
  for (const [count, asked, want] of TABLE)
    assert.deepEqual(
      stepsBack(count, asked),
      want,
      `${count} steps, asked ${asked} times`
    );
  // Whatever is asked, something shows.
  for (let count = 1; count <= 4 * page; count += 1)
    for (let asked = 0; asked <= 5; asked += 1) {
      const { from, to } = stepsBack(count, asked);
      assert.ok(
        to > from,
        `${count} steps, asked ${asked} times: ${from}..${to}`
      );
    }
});
