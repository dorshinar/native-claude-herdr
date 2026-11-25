// tools/test.sh node test/w25-page.test.mjs
// Left by fold25b: he reads further up, the window is 40 to 79 children, and Claude works
// through calls of a folded run: each call comes RUNNING (a child under the run's line:
// the window grows by one for it) and ends (behind the line). The window kept the size it
// had grown to, so each call that ended brought one row over the page's first: 30 calls,
// 40 -> 70 children, and the view was sent back to the row he reads 30 times.
// (/tmp/mc-fold25b/probe5.mjs, copied.)
//
// Now a view that does not follow keeps the page's FIRST row from frame to frame
// (mod/scroll.js `window`: where the last frame was whole, the window is as many children
// as the rows from that first row on are): the page he reads does not grow under him.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { call, kids, person, thought, words } from './stubs/fold24.mjs';

const calls = (n, from = 1) =>
  Array.from({ length: n }, (_, i) => call(from + i));

// A pane over `rows`, the view a little up from the end; `paged`: after one "Show
// earlier" (a full frame).
function reading(t, rows, paged = false) {
  const d = drive(rows, { rowH: 60 });
  t.after(() => void d.v.close(d.cx));
  if (paged) {
    d.click('earlier');
    d.run(300);
  }
  d.wheel(400);
  d.run(300);
  d.sent();
  return d;
}

// A call of the run comes running and ends; what the view was sent to meanwhile.
function work(d, n) {
  const row = call(n, 'Bash', { state: 'running', result: null });
  d.news([row]);
  d.run(50);
  const running = kids(d);
  row.state = 'done';
  row.result = { content: `printed ${n}` };
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(50);
  return { running, sent: d.sent().length };
}

test('left by fold25b: thirty calls run and end under a view that reads further up: the page begins where it began, the view is sent nowhere', t => {
  const d = reading(t, [...conversation(100), person(1000), ...calls(20)]);
  const page = kids(d);
  const place = d.place();
  assert.equal(page.length, 40);
  let sent = 0;
  for (let n = 21; n <= 50; n += 1) {
    const did = work(d, n);
    sent += did.sent;
    // While it runs the call has its row under the line, the page's last child.
    assert.equal(did.running.at(-1), `tool:c${n}`, `call ${n}`);
    assert.equal(
      did.running[0],
      page[0],
      `call ${n} running: the page's first row`
    );
    assert.equal(kids(d)[0], page[0], `call ${n} ended: the page's first row`);
    assert.equal(kids(d).length, 40, `call ${n} ended: the page's children`);
    assert.deepEqual(d.place(), place, `call ${n}: where he reads`);
  }
  d.run(300);
  assert.deepEqual(kids(d), page);
  assert.equal(sent, 0, 'the view was sent somewhere');
  assert.equal(d.seen.later, 0);
  assert.equal(d.atEnd(), false);
});

test('left by fold25b: the same with a full frame: nothing comes over the page either', t => {
  const d = reading(
    t,
    [...conversation(100), person(1000), ...calls(20)],
    true
  );
  const page = kids(d);
  assert.equal(page.length, 80);
  let sent = 0;
  for (let n = 21; n <= 40; n += 1) sent += work(d, n).sent;
  d.run(300);
  assert.deepEqual(kids(d), page);
  assert.equal(sent, 0);
});

test('left by fold25b: a run that folds under his eyes (three rows become a line): no row comes over the page', t => {
  // Two calls done, not yet a run that folds; the third ends: one line where two rows
  // and a running call stood.
  const rows = [...conversation(100), person(1000), thought(1), call(1)];
  const d = reading(t, rows);
  const page = kids(d);
  assert.equal(page.length, 40);
  work(d, 2);
  d.run(300);
  const now = kids(d);
  assert.ok(now.includes('fold:tool:c1'), now.slice(-4).join(' '));
  assert.equal(now[0], page[0]);
  // (The page is shorter by what went behind the line: it was not filled from above.)
  assert.equal(now.length, 39);
});

test('left by fold25b: rows that come stay under the page, and "Latest" brings the window of forty back', t => {
  const d = reading(t, [...conversation(100), person(1000), ...calls(20)]);
  const page = kids(d);
  work(d, 21);
  d.news([words(5000), person(5001), words(5002)]);
  d.run(100);
  const now = kids(d);
  assert.equal(now[0], page[0]);
  assert.deepEqual(now.slice(-3), ['a5000', 'u5001', 'a5002']);
  assert.equal(now.length, 43);
  // Following again: the window is forty children from the end.
  d.v.pos.follow();
  d.draw();
  d.run(300);
  assert.equal(kids(d).length, 40);
  assert.equal(kids(d).at(-1), 'a5002');
  assert.equal(d.atEnd(), true);
});

test('left by fold25b: "Show earlier" after calls ran still brings a page (the window was not held to its first row)', t => {
  const d = reading(t, [...conversation(100), person(1000), ...calls(20)]);
  for (let n = 21; n <= 25; n += 1) work(d, n);
  const page = kids(d);
  assert.equal(page.length, 40);
  d.click('earlier');
  d.run(300);
  const now = kids(d);
  assert.equal(now.length, 80);
  assert.deepEqual(now.slice(-40), page);
  // …and stays so while more calls run and end.
  for (let n = 26; n <= 30; n += 1) work(d, n);
  d.run(300);
  assert.deepEqual(kids(d), now);
});

// -- scroll.js alone -------------------------------------------------------------------------
const { MAX_ROWS, Scroll } = await import('../mod/scroll.js');

// A hundred rows, the view at the end, the last frame's children `drew` from row 70 on;
// `kids`: what the rows from there on are as children now. (scroll26: the window is held
// by the row it begins at, `start`, from the moment the view leaves the end. It was held
// by a count of what the last frame drew, `whole`: 26B1, 26B2, 26B4, 26H1, 26P1.)
function stood(cut, drew = 30) {
  const pos = new Scroll();
  const world = { kids: drew };
  const held = (top, most, upTo) => ({ n: Math.min(most, world.kids), until: upTo });
  pos.window(100);
  pos.keyRow({ users: [], ids: Array.from({ length: drew }, (_, i) => `r${i}`), from: 70, held, cut });
  return { pos, world };
}

test('left by fold25b: a frame its time cut short does not hold the window to where it stopped', () => {
  // The frame drew thirty of its forty and was ended; he leaves the end: the window
  // begins where its forty begin, not where the frame stopped.
  const cut = stood(true);
  cut.pos.leave();
  assert.equal(cut.pos.start, 60);
  // (The same frame, whole: it began at row 70, and the window stays there.)
  const whole = stood(false);
  whole.pos.leave();
  assert.equal(whole.pos.start, 70);
  assert.equal(whole.pos.window(100).floor, 70);
});

test('left by fold25b: the window stays where it begins until an act moves it: a page turned, a run clicked, a find, the end followed', () => {
  for (const [what, move, start, limit] of [
    ['turn', pos => pos.turn('earlier'), 30, MAX_ROWS],
    ['put', pos => pos.put(50), 50, MAX_ROWS],
    ['holdAt', pos => pos.holdAt(50, 10), 50, 12],
    ['follow', pos => pos.follow(), null, 40],
    // (26C2: `rows` is none of them: it says the size of the window at the end, and
    // the pane follows the end right after it.)
    ['rows', pos => pos.rows(40), 70, MAX_ROWS],
  ]) {
    const { pos } = stood(false);
    pos.leave();
    move(pos);
    assert.deepEqual([pos.start, pos.limit], [start, limit], what);
  }
  // Following again, the window is forty from the end.
  const { pos } = stood(false);
  pos.leave();
  assert.equal(pos.window(100).limit, MAX_ROWS);
  pos.follow();
  assert.equal(pos.window(100).limit, 40);
});

test('left by fold25b: no window is over what a frame draws, and none is one row', () => {
  // Rows come under a window that stays: it holds what a frame can draw and no more.
  const grown = stood(false);
  grown.pos.leave();
  grown.world.kids = 500;
  const next = grown.pos.window(600);
  assert.deepEqual([next.limit, next.floor], [MAX_ROWS, 70]);
  // Rows taken away (another conversation, a rewind): the window is the last rows of
  // what is left, not one row.
  const less = stood(false);
  less.pos.leave();
  less.world.kids = 0;
  assert.equal(less.pos.window(50).floor, 10);
});
