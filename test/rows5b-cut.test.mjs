// tools/test.sh node
// A frame of the pane that the kit cut short (a view has about 50 ms; under load the
// first frame of heavy rows can take longer) is drawn again by the pane's clock
// (test/rows3-frames.test.mjs). Each try had fewer rows, but the same six "whatever they
// cost": a try cost what the one before did, and none ended. Each try now has half of
// what the one before had for the rows it draws itself. Counted in calls of the kit.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { agent, answer, editor, pieces, read } from './stubs/heavy.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { CAPS } = await import('../mod/rowparts.js');

holdClock();
const kit = (globalThis.__kit = { calls: [] });

// A pane on a conversation that ends with six answers of eight fenced blocks.
async function heavyPane() {
  farSide();
  const { v, cx } = await realPane();
  v.session.state.items.push(
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `a${i}`,
      kind: 'text',
      rev: 1,
      text: `answer ${i}`,
    })),
    ...Array.from({ length: 6 }, (_, i) => answer(`big${i}`))
  );
  return { v, cx };
}

// A frame of the app: the calls of the kit the pane itself made for it.
function frame(v, cx) {
  const from = kit.calls.length;
  cx.frame(v);
  return kit.calls.slice(from);
}

// The kit's part when a frame takes too long: the call is ended from outside, and nothing
// after that point runs. Here it is ended when the rows are described, before the pane
// has said which of them get a view. The calls of the kit it made until then.
function cutShort(v, cx) {
  const from = kit.calls.length;
  v.rows.end = () => {
    throw new Error('ended from outside');
  };
  assert.throws(() => cx.frame(v), /ended from outside/);
  delete v.rows.end;
  return kit.calls.slice(from);
}

// The app's part until the pane is at rest: a frame whenever it asked for one. The calls
// of the costliest.
function settle(v, cx) {
  let most = 0;
  let seen = -1;
  for (let n = 0; n < 200; n += 1) {
    if (cx.notified !== seen) {
      seen = cx.notified;
      most = Math.max(most, frame(v, cx).length);
    }
    cx.elapse(20);
  }
  return most;
}

const OWN = 1300; // what a frame of the pane costs besides its rows, and to spare

test('each try after a frame the kit cut short draws half of what the one before did of rows that have no view yet', async () => {
  const { v, cx } = await heavyPane();
  // The first frame, with all a frame has, is cut short; and so is each of the pane's
  // next two tries. What each cost until it was ended:
  const tries = [];
  for (let n = 0; n <= 2; n += 1) {
    const calls = cutShort(v, cx);
    tries.push(calls.length);
    assert.ok(
      calls.length < (CAPS.row >> n) * 1.15 + OWN,
      `try ${n}: ${calls.length} calls, with ${CAPS.row >> n} for its rows`
    );
    // The newest row is in it, as far as that pays: the pane would not be blank.
    assert.ok(pieces(calls).includes('"text big5b0n0"'), `try ${n} draws the newest row`);
    const asked = cx.notified;
    cx.elapse(300);
    assert.ok(cx.notified > asked, `after try ${n} the pane asks for another frame`);
  }
  assert.ok(tries[0] > tries[1] && tries[1] > tries[2], `each less than the one before: ${tries}`);
  // The third try has an eighth, and ends.
  const third = frame(v, cx);
  assert.ok(third.length < (CAPS.row >> 3) * 1.15 + OWN, `${third.length} calls for the third try`);
  assert.ok(pieces(third).includes('"text big5b0n0"'));
  // While rows are still to be drawn anew, a frame has what the last try had: the machine
  // is no faster for one frame that ended.
  assert.equal(v.lean, 3);
  cx.elapse(20);
  const next = frame(v, cx);
  assert.ok(next.length < (CAPS.row >> 3) * 1.15 + OWN, `${next.length} calls for the frame after`);
  // Frames go on from there, none over what a frame can take, until every row is drawn,
  // each by a view of its own with all a row has.
  const most = settle(v, cx);
  assert.ok(most < CAPS.row + 2000, `${most} calls for the costliest frame after`);
  assert.equal(v.rows.views.size, 12);
  assert.equal(v.lean, 0, 'and a row that comes later is drawn with all a frame has');
  v.session.close();
});

test('a pane that was never cut short draws with all a frame has', async () => {
  const { v, cx } = await heavyPane();
  const first = frame(v, cx).length;
  assert.ok(
    first > CAPS.row && first < CAPS.row + 2000,
    `${first} calls for the first frame`
  );
  const most = settle(v, cx);
  assert.ok(most < CAPS.row + 2000);
  assert.equal(v.rows.views.size, 12);
  v.session.close();
});

// What the rows of a frame cost with so many frames cut short before it: the calls of the
// kit up to where the rows are described.
async function rowsPart(make, lean) {
  farSide();
  const { v, cx } = await realPane();
  v.session.state.items.push(...Array.from({ length: 6 }, (_, i) => make(i)));
  v.lean = lean;
  const calls = cutShort(v, cx);
  v.session.close();
  return calls.length;
}

test("a try's share holds what a row pays before any line: its steps' own lines, the agents it would open", async () => {
  // Agents whose fifteen steps are edits: the steps' own lines are paid first, and they
  // alone are more than an eighth of a frame. No line of a diff on top of them.
  const edits = await rowsPart(i => editor(`ag${i}`), 3);
  assert.ok(edits < 2400, `${edits} calls for the rows of the third try`);
  // Agents whose steps are agents: none of them opens once the share is spent, whatever
  // the row itself would still pay for.
  const inner = (name, parent) =>
    agent(
      name,
      Array.from({ length: 15 }, (_, k) => read(`${name}r${k}`, { parent: name })),
      { parent }
    );
  const nested = await rowsPart(
    i => agent(`out${i}`, Array.from({ length: 15 }, (_, k) => inner(`out${i}in${k}`, `out${i}`))),
    3
  );
  assert.ok(nested < 1200, `${nested} calls for the rows of the third try`);
});

test('a frame that came close to the limit drawing rows anew gives the next ones half; the window of rows stays', async () => {
  const { v, cx } = await heavyPane();
  // The newest row takes 40 ms of the clock to read, once: the first frame ends, late.
  const slow = { ms: 40 };
  const newest = v.session.state.items.at(-1);
  const text = newest.text;
  Object.defineProperty(newest, 'text', {
    get() {
      globalThis.__held.now += slow.ms;
      slow.ms = 0;
      return text;
    },
  });
  const limit = v.pos.limit;
  const first = frame(v, cx);
  assert.ok(first.length > CAPS.row, `${first.length} calls: all a frame has`);
  assert.ok(v.perf.render > 36, `${v.perf.render} ms for it`);
  assert.equal(v.lean, 1);
  // (It used to take rows out of the window instead, for good: a conversation of 25 rows
  // showed 16 after a slow start, with "Show earlier" over them.)
  assert.equal(v.pos.limit, limit, 'no row is taken out of the window for it');
  cx.elapse(20);
  const second = cutShort(v, cx);
  assert.ok(second.length < (CAPS.row >> 1) * 1.15 + OWN, `${second.length} calls for the rows of the next`);
  v.framing = false;
  // A frame that is slow with no row to draw anew keeps the window as well: its rows are
  // their views', and fewer of them make no frame faster (rows7-window.test.mjs). (It
  // took eight rows out, and nothing gave them back.)
  settle(v, cx);
  assert.equal(v.lean, 0);
  assert.equal(v.pos.limit, limit);
  v.perf.render = 0;
  const one = v.session.state.items[0];
  Object.defineProperty(one, 'rev', {
    get() {
      globalThis.__held.now += 40;
      return 1;
    },
  });
  frame(v, cx);
  assert.ok(v.perf.render > 36, `${v.perf.render} ms for a frame of views alone`);
  assert.equal(v.pos.limit, limit, 'as many rows next time');
  v.session.close();
});

test('a slow frame that drew the last row there was to draw leaves the next one all a frame has', async () => {
  farSide();
  const { v, cx } = await realPane();
  const row = answer('only');
  const text = row.text;
  let ms = 40;
  Object.defineProperty(row, 'text', {
    get() {
      globalThis.__held.now += ms;
      ms = 0;
      return text;
    },
  });
  v.session.state.items.push(row);
  frame(v, cx);
  assert.ok(v.perf.render > 36);
  assert.equal(v.lean ?? 0, 0);
  v.session.close();
});
