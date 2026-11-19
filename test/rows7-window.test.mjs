// tools/test.sh node
// How many rows the pane draws (scroll.js `limit`, forty by default) was cut by eight at
// every frame the kit cut short and at every frame over 36 ms that drew no row anew, and
// nothing gave the rows back: three such frames on a loaded machine and a conversation
// showed sixteen rows until "Show earlier". Since each row has a view of its own a frame
// of the pane costs the same with sixteen rows as with forty (a box a row), so fewer rows
// made no frame faster: what a slow frame is given less of is what it draws of rows that
// have no view yet (main.js `lean`), which comes back by itself. The window stays.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { WINDOW } = await import('../mod/scroll.js');
const clock = holdClock();

const rows = n =>
  Array.from({ length: n }, (_, i) =>
    i % 10
      ? { id: `a${i}`, kind: 'text', rev: 1, text: `answer ${i}` }
      : {
          id: `u${i}`,
          kind: 'user',
          rev: 1,
          uuid: `uuid-${i}`,
          text: `question ${i}`,
        }
  );
// The app's part for `ms`: a frame of the pane whenever it asked for one.
function run(v, cx, ms) {
  for (let t = 0; t <= ms; t += 50) {
    for (let n = 0; n < 20 && cx.notified !== cx.drawnAt; n += 1) {
      cx.drawnAt = cx.notified;
      cx.root = cx.frame(v);
    }
    cx.elapse(50);
  }
  return cx.root;
}
// How many rows the last frame left out above the ones it drew.
const earlier = root => {
  const said = texts(root).find(w => w.startsWith('Show earlier'));
  return said ? Number(/\((\d+)/.exec(said)[1]) : 0;
};
// A pane on a conversation of sixty rows, drawn and at rest: forty rows show.
async function pane() {
  farSide();
  const { v, cx } = await realPane();
  v.session.state.items.push(...rows(60));
  const root = run(v, cx, 3000);
  assert.equal(earlier(root), 60 - WINDOW);
  assert.equal(v.rows.views.size, WINDOW, 'each row has its view');
  return { v, cx };
}

test('three frames that took long with no row to draw anew, then fast ones: the pane still draws its forty rows', async () => {
  const { v, cx } = await pane();
  // The machine is busy: three frames take 40 ms each where the pane draws what is its
  // own (the rows are their views' by now, and cost the frame a box each).
  const todos = v.todos.bind(v);
  let slow = false;
  let slowed = 0;
  v.todos = t => {
    if (slow) {
      clock.now += 40;
      slowed += 1;
    }
    slow = false;
    return todos(t);
  };
  for (let n = 0; n < 3; n += 1) {
    slow = true;
    cx.notify();
    const root = run(v, cx, 200);
    // (Eight rows fewer at each: 28, 36, 44 left out.)
    assert.equal(earlier(root), 60 - WINDOW, `after slow frame ${n + 1}`);
  }
  assert.equal(slowed, 3);
  assert.ok(v.perf.worst >= 40, 'the frames were slow ones');
  // Fast frames again.
  for (let n = 0; n < 5; n += 1) {
    cx.notify();
    assert.equal(earlier(run(v, cx, 200)), 60 - WINDOW);
  }
  assert.equal(v.pos.limit, WINDOW);
  v.session.close();
});

test('three frames the kit cut short, then whole ones: the pane draws its forty rows, and what it draws of rows without a view is whole again', async () => {
  const { v, cx } = await pane();
  for (let n = 0; n < 3; n += 1) {
    // A frame that began and did not come to its end (the kit ended it: nothing of its
    // last lines ran). The pane's clock sees it and asks for the frame again.
    v.framing = true;
    const asked = cx.notified;
    cx.elapse(250);
    assert.ok(cx.notified > asked, 'the frame is asked for again');
    assert.ok(v.lean > 0, 'with less to draw of rows that have no view yet');
    v.framing = true;
  }
  // The next frames come to their end.
  v.framing = false;
  const root = run(v, cx, 1000);
  assert.equal(earlier(root), 60 - WINDOW, 'forty rows, as before');
  assert.equal(v.pos.limit, WINDOW);
  assert.equal(v.lean, 0, 'and a frame draws all it may again');
  v.session.close();
});
