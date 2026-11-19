// node --test test/
// A frame of the pane itself that the kit cut short (a view has about 50 ms to describe
// itself; under load the first frame after a reload can take longer): nothing of it is
// drawn, and nothing in it asked for another. The pane's clock finds it and draws again.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

// The kit's part: the call is ended from outside, and nothing more of it runs.
function cutShort(run) {
  try {
    vm.runInContext('run()', vm.createContext({ run }), { timeout: 100 });
  } catch (e) {
    if (e.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
    return true;
  }
  return false;
}

// The app's part for `ms`: a frame whenever the pane asked for one. How many it drew.
function framesIn(v, cx, ms) {
  let frames = 0;
  let seen = cx.notified;
  for (let t = 0; t < ms; t += 50) {
    cx.elapse(50);
    for (let n = 0; cx.notified !== seen && n < 20; n += 1) {
      seen = cx.notified;
      v.render(cx);
      frames += 1;
    }
  }
  return frames;
}

// A pane whose rows take for ever to read while `slow.on`.
async function slowPane() {
  farSide();
  const { v, cx } = await realPane();
  const slow = { on: true };
  v.session.state.items.push(
    ...Array.from({ length: 30 }, (_, i) => ({
      id: `r${i}`,
      kind: 'text',
      rev: 1,
      get text() {
        for (; slow.on;) {}
        return `answer ${i}`;
      },
    }))
  );
  return { v, cx, slow };
}

test('a frame of the pane that was cut short is drawn again within a moment, with less to draw of rows that have no view yet', async () => {
  const { v, cx, slow } = await slowPane();
  assert.equal(
    cutShort(() => v.render(cx)),
    true
  );
  // Whatever made it slow is over (what the rows derive is kept, the machine is free).
  slow.on = false;
  const limit = v.pos.limit;
  const asked = cx.notified;
  cx.elapse(300);
  assert.ok(cx.notified > asked, 'the pane asks for another frame');
  // (It took eight rows out of the window too, and nothing gave them back: the window
  // stays, rows7-window.test.mjs.)
  assert.ok(v.lean > 0, 'with less to draw of rows that have no view yet');
  assert.equal(v.pos.limit, limit, 'and as many rows');
  assert.ok(texts(v.render(cx)).includes('answer 29'));
  // Frames that come to their end are not drawn again for that: once the view has
  // settled, an idle minute draws nothing.
  framesIn(v, cx, 5000);
  assert.equal(framesIn(v, cx, 60_000), 0);
  v.session.close();
});

test('a pane whose every frame is cut short is tried three times, not for ever', async () => {
  const { v, cx } = await slowPane();
  let tries = 0;
  for (let round = 0; round < 10; round += 1) {
    const asked = cx.notified;
    assert.equal(
      cutShort(() => v.render(cx)),
      true
    );
    cx.elapse(300);
    if (cx.notified === asked) break;
    tries += 1;
  }
  assert.equal(tries, 3);
  v.session.close();
});
