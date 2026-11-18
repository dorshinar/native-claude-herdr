// node --test test/
// Scrolling. First the pane as it is wired (mod/main.js and mod/findbar.js run against the
// kit's stand-ins, see drive.mjs): what a person would see, and where the kit was sent.
// Then the decisions alone (mod/scroll.js).
//
// In the made-up conversations every child of the scroll area is 100 px tall, the view
// 500 px; 40 rows are drawn, so there are 3636 px to scroll (41 children and two spacers).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { conversation, drive } from './drive.mjs';

const ROOM = 3636;

test('wired: a pane opens at the end and asks for it again while the rows settle', () => {
  const d = drive(conversation(200));
  assert.equal(d.seen.earlier, 160);
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
  // Long text takes its height after the frame: the end is asked for a few more times.
  d.run(2000);
  const again = d.sent();
  assert.equal(again.length >= 3, true);
  assert.equal(
    again.every(child => child === d.seen.last),
    true
  );
  // And then no more.
  d.run(2000);
  assert.deepEqual(d.sent(), []);
});

test('wired: the wheel leaves the end and comes back to it', () => {
  const d = drive(conversation(200));
  d.run(2000);
  d.sent();
  d.wheel(50);
  assert.equal(d.seen.latest, true);
  d.wheel(-50);
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: wheeling past the top and back down reaches the end', () => {
  const d = drive(conversation(200));
  d.wheel(100000);
  assert.equal(d.seen.latest, true);
  d.wheel(-(ROOM - 10));
  assert.equal(d.seen.latest, true);
  d.wheel(-10);
  assert.equal(d.seen.latest, false);
});

test('wired: new output while scrolled away does not move the view; "Latest" goes to it', () => {
  const d = drive(conversation(100));
  d.run(2000);
  d.wheel(300);
  d.sent();
  d.news(conversation(3, { tag: 'n' }));
  d.run(2000);
  assert.deepEqual(d.sent(), []);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.earlier, 63);
  d.click('latest');
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
  d.news(conversation(3, { tag: 'm' }));
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: the keys walk the messages of the person', async () => {
  const d = drive(conversation(200));
  d.run(2000);
  d.sent();
  // Rows 160 to 199 are drawn; the person's are 160, 170, 180, 190: children 2, 12, 22, 32.
  await d.command('scroll:prev');
  assert.deepEqual(d.sent(), [32]);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.end, d.tall); // room for the last message to reach the top
  d.run(100);
  assert.equal(d.seen.stretched, null); // its own height again
  await d.command('scroll:prev');
  assert.deepEqual(d.sent(), [22]);
  await d.command('scroll:next');
  assert.deepEqual(d.sent(), [32]);
  await d.command('scroll:next');
  assert.equal(d.seen.latest, false);
  assert.equal(d.seen.end, 20);
  assert.deepEqual(d.sent(), [d.seen.last]);
  await d.command('scroll:top');
  assert.deepEqual(d.sent(), [0]);
  assert.equal(d.seen.latest, true);
  await d.command('scroll:prev');
  await d.command('scroll:bottom');
  assert.equal(d.seen.latest, false);
  assert.equal(d.seen.end, 20);
  await d.command('scroll:top');
  await d.command('bottom');
  assert.equal(d.seen.latest, false);
});

test('wired: after a key jump a small wheel movement does not snap to the end', async () => {
  const d = drive(conversation(200));
  d.run(2000);
  await d.command('scroll:prev');
  d.run(100);
  d.sent();
  d.wheel(3);
  d.wheel(-3);
  d.wheel(-3);
  assert.equal(d.seen.latest, true);
  assert.deepEqual(d.sent(), []);
  // Child 32 is at the top: with it, 10 rows and the room at the end, less one view.
  d.wheel(3);
  d.wheel(-(10 * 100 - 10));
  assert.equal(d.seen.latest, true);
  d.wheel(-10);
  assert.equal(d.seen.latest, false);
  assert.equal(d.seen.end, 20);
});

test('wired: "Show earlier" draws more, then pages; "Show later" comes back', () => {
  const d = drive(conversation(300));
  d.run(2000);
  d.wheel(100000);
  d.click('earlier');
  assert.equal(d.seen.earlier, 220); // 80 rows are drawn
  assert.equal(d.seen.later, 0);
  d.click('earlier');
  assert.equal(d.seen.earlier, 180); // never more than 80: the newest 40 are left out
  assert.equal(d.seen.later, 40);
  d.click('earlier');
  assert.equal(d.seen.later, 80);
  // Rows that come meanwhile join the ones left out: what is read stays in place.
  d.sent();
  d.news(conversation(3, { tag: 'n' }));
  assert.equal(d.seen.earlier, 140);
  assert.equal(d.seen.later, 83);
  assert.deepEqual(d.sent(), []);
  // The bottom of these rows is not the conversation's end.
  d.wheel(-100000);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.later, 83);
  d.click('later');
  d.click('later');
  assert.equal(d.seen.later, 3);
  assert.equal(d.seen.latest, true);
  d.click('later');
  assert.equal(d.seen.later, 0);
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: after "Show earlier" a small wheel movement does not snap to the end', () => {
  // The button can be reached without the wheel (the scrollbar, a short window).
  const d = drive(conversation(300));
  d.run(2000);
  d.click('earlier');
  d.sent();
  d.wheel(2);
  d.wheel(-2);
  assert.equal(d.seen.latest, true);
  assert.deepEqual(d.sent(), []);
});

const NEEDLES = {
  25: 'the needle is far back',
  150: 'another needle',
  195: 'a needle near the end',
};

test('wired: a find among the rows drawn brings its row to the top, with room under it', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  d.sent();
  await d.command('find:needle');
  // Row 195 of rows 160 to 199: child 37.
  assert.deepEqual(d.sent(), [37]);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.end, d.tall);
  assert.equal(d.seen.earlier, 160);
  d.run(500);
  assert.deepEqual(d.sent(), []);
});

test('wired: closing the find bar leaves nothing of it behind', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  await d.command('find:close');
  assert.equal(d.seen.end, 20);
  d.sent();
  d.run(2000);
  assert.deepEqual(d.sent(), []);
  assert.equal(d.seen.latest, true);
  // Row 195 was at the top: the wheel has 20 px to go to the end (5 rows and the end's
  // 20 px, in a view of 500), not the room that went as well.
  d.wheel(-10);
  assert.equal(d.seen.latest, true);
  d.wheel(-10);
  assert.equal(d.seen.latest, false);
});

test('wired: closing the find bar on the last row is back at the end', async () => {
  const d = drive(conversation(200, { words: { 199: 'the needle comes last' } }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.end, d.tall);
  d.sent();
  await d.command('find:close');
  assert.equal(d.seen.end, 20);
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: a find outside the rows drawn starts the window at its row', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  d.sent();
  await d.command('find:prev');
  d.run(500);
  // Row 150 is the first one drawn; the view is at the top of what is drawn.
  assert.equal(d.seen.earlier, 150);
  assert.equal(d.seen.later, 34); // 15 rows under it
  assert.equal(d.seen.end, 20);
  assert.equal(d.seen.latest, true);
  const sent = d.sent();
  assert.equal(sent.length > 0, true);
  assert.equal(
    sent.every(child => child === 0),
    true
  );
});

test('wired: a find that paged back, then the wheel to the bottom: the newer rows have a way back', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  await d.command('find:prev');
  await d.command('find:prev');
  d.run(500);
  assert.equal(d.seen.earlier, 25);
  assert.equal(d.seen.later, 159);
  d.sent();
  d.wheel(-100000);
  // Not "at the end": both ways to the newer rows are there.
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.later, 159);
  assert.deepEqual(d.sent(), []);
  d.click('later');
  assert.equal(d.seen.later, 119);
  assert.equal(d.seen.latest, true);
  // With the bar closed too.
  await d.command('find:close');
  d.wheel(-100000);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.later, 119);
  d.click('latest');
  assert.equal(d.seen.latest, false);
  assert.equal(d.seen.later, 0);
  assert.equal(d.seen.earlier, 160);
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: the wheel during a find takes the view back', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  await d.command('find:prev');
  d.sent();
  d.wheel(10);
  d.run(500);
  assert.deepEqual(d.sent(), []);
});

test('wired: "Latest" during a find lets go of its window', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  await d.command('find:prev');
  d.run(500);
  assert.equal(d.seen.earlier, 150);
  d.sent();
  d.click('latest');
  d.run(2000);
  assert.equal(d.seen.earlier, 160);
  assert.equal(d.seen.later, 0);
  assert.equal(d.seen.latest, false);
  assert.equal(
    d.sent().every(child => child === d.seen.last),
    true
  );
});

test('wired: opening the find bar again starts from where the view is', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  await d.command('find:prev');
  d.run(500);
  await d.command('find:close');
  // Not following: from the row it last went to (150), the nearest at or above it.
  await d.command('find:needle');
  d.run(500);
  assert.equal(d.seen.earlier, 150);
  await d.command('find:close');
  // Following: from the end.
  d.click('latest');
  d.sent();
  await d.command('find:needle');
  assert.deepEqual(d.sent(), [37]);
});

// -- the decisions alone (mod/scroll.js) ----------------------------------------------------

const { MAX_ROWS, Scroll, WINDOW } = await import('../mod/scroll.js');

const VIEW = 500;

// A view of `rows` rows of 100 px between the two spacers, laid out and following.
function laid(rows = 40, count = 200) {
  const s = new Scroll();
  s.window(count);
  layout(s, rows);
  s.drew('first');
  return s;
}

function layout(s, rows, tall = null) {
  s.children(rows + 2);
  s.sized(0, 16);
  for (let i = 1; i <= rows; i += 1) s.sized(i, i === tall ? VIEW : 100);
  s.sized(rows + 1, s.endHeight(VIEW));
}

const roomOf = s =>
  Math.max(0, s.heights.reduce((all, h) => all + (h ?? 0), 0) - VIEW);

// What must hold after anything.
function holds(s, why) {
  if (s.following) {
    assert.equal(s.skip, 0, `${why}: following with rows left out`);
    assert.equal(s.floor, 0, `${why}: following with a floor`);
    assert.equal(s.room, false, `${why}: following with room at the end`);
    assert.equal(s.keyAt, null, `${why}: following on a key walk`);
    assert.equal(s.away, 0, `${why}: following at a distance`);
    assert.equal(s.from, null, `${why}: following after a jump`);
    assert.equal(s.endRoom, false, why);
  }
  if (s.wantEnd) assert.equal(s.following, true, `${why}: the end asked for from elsewhere`);
  assert.equal(s.latest, !s.following, why);
  assert.equal(s.skip >= 0 && s.floor >= 0, true, why);
  assert.equal(s.limit >= 16 && s.limit <= MAX_ROWS, true, why);
}

test('scroll: following means nothing left out and no hold', () => {
  const s = laid();
  holds(s, 'new');
  // Each way of leaving the end, then each way back.
  const away = [
    ['wheel', () => s.wheel(300, VIEW)],
    ['key', () => s.key('prev')],
    ['earlier', () => (s.page('earlier'), s.page('earlier'), s.page('earlier'))],
    ['find here', () => (s.goTo(190), s.holdHere())],
    ['find there', () => (s.goTo(20), s.holdAt(20, 5))],
    ['fold', () => s.detach()],
  ];
  const back = [
    ['follow', () => s.follow()],
    ['bottom', () => s.key('bottom')],
    ['later', () => { while (!s.following) s.page('later'); }],
    ['wheel', () => { s.wheel(0, VIEW); s.wheel(-1e6, VIEW); }],
  ];
  for (const [how, leave] of away)
    for (const [way, come] of back) {
      s.keyRow([1, 11, 21, 31]);
      leave();
      assert.equal(s.following, false, how);
      assert.equal(s.latest, true, how);
      holds(s, how);
      if (way === 'wheel' && s.skip) continue; // the wheel alone does not bring rows back
      come();
      assert.equal(s.following, true, `${how}, then ${way}`);
      assert.equal(s.wantEnd, true, `${how}, then ${way}`);
      holds(s, `${how}, then ${way}`);
      s.drew('again');
    }
});

test('scroll: the distance is never more than there is to scroll', () => {
  const s = laid();
  const room = roomOf(s);
  assert.equal(room, 16 + 40 * 100 + 20 - VIEW);
  for (const dy of [1e9, 50, -20, 1e9, 3, -1e9, -5, 7]) {
    s.wheel(dy, VIEW);
    assert.equal(s.away >= 0 && s.away <= room, true, `after ${dy}: ${s.away}`);
  }
  // After a jump it is what lies under the child at the top, less a view.
  s.detach(31);
  s.wheel(0, VIEW);
  assert.equal(s.away, 10 * 100 + 20 - VIEW);
  // Fewer rows than the count was made for: the bound is the new one.
  s.wheel(1e9, VIEW);
  layout(s, 10);
  s.wheel(0, VIEW);
  assert.equal(s.away, roomOf(s));
  // A child's height reported for a frame that is gone is not counted.
  s.sized(30, 5000);
  assert.equal(roomOf(s), 16 + 10 * 100 + 20 - VIEW);
  // Nothing laid out yet: nothing to scroll.
  const blank = new Scroll();
  assert.equal(blank.wheel(500, VIEW), false);
  assert.equal(blank.away, 0);
  assert.equal(blank.following, true);
});

test('scroll: wheeling past the top and back down reaches following', () => {
  const s = laid();
  assert.equal(s.wheel(1e6, VIEW), true);
  assert.equal(s.wheel(1e6, VIEW), false);
  assert.equal(s.following, false);
  assert.equal(s.wheel(-(roomOf(s) - 100), VIEW), false);
  assert.equal(s.following, false);
  assert.equal(s.wheel(-98, VIEW), true); // within a few px of the end is the end
  assert.equal(s.following, true);
  assert.equal(s.wantEnd, true);
});

test('scroll: after a key jump a small wheel movement does not snap to the end', () => {
  const s = laid();
  s.keyRow([1, 11, 21, 31]);
  assert.equal(s.key('prev'), null);
  // The frame after: the last message of the person, child 31, is given the view's height.
  assert.equal(s.keyRow([1, 11, 21, 31]), 31);
  s.atTop(31);
  layout(s, 40, 31);
  assert.equal(s.drew('first').ask, false);
  assert.equal(s.keyRow([1, 11, 21, 31]), -1); // asked for once
  layout(s, 40);
  for (const dy of [2, -2, -3, 1]) {
    assert.equal(s.wheel(dy, VIEW), false);
    assert.equal(s.following, false);
  }
  // 10 rows from child 31 down, the room at the end, less a view; 2 px were wheeled.
  assert.equal(s.away, 10 * 100 + VIEW - VIEW - 2);
  // The same from the top, where no child is stretched.
  assert.equal(s.key('top'), 'top');
  s.wheel(-3, VIEW);
  assert.equal(s.following, false);
  assert.equal(s.away, roomOf(s) - 3);
});

test('scroll: the keys go by the messages drawn, to the top before the first, to the end after the last', () => {
  const s = laid();
  const users = [1, 11, 21, 31];
  s.keyRow(users);
  const step = what => {
    const told = s.key(what);
    return told ?? (s.following ? 'end' : s.keyRow(users));
  };
  assert.equal(step('prev'), 31);
  assert.equal(step('prev'), 21);
  assert.equal(step('next'), 31);
  assert.equal(step('next'), 'end');
  assert.equal(step('next'), 'end');
  assert.equal(step('prev'), 31);
  assert.equal(step('top'), 'top');
  assert.equal(step('next'), 'end'); // "top" is not a place among the messages
  for (const _ of users) step('prev');
  assert.equal(step('prev'), 'top');
  assert.equal(s.keyAt, null);
  assert.equal(step('bottom'), 'end');
  // Fewer messages drawn than the walk stood on: it starts over.
  step('prev');
  step('prev');
  assert.equal(s.keyAt, 2);
  s.keyRow([5]);
  assert.equal(s.keyAt, null);
  // No message of the person among the rows: every key but "bottom" goes to the top.
  s.keyRow([]);
  assert.equal(s.key('prev'), 'top');
  assert.equal(s.key('next'), 'top');
});

test('scroll: "Show earlier" grows the window, then slides it; newer rows join the ones left out', () => {
  const s = laid(40, 300);
  assert.deepEqual(s.window(300), { limit: WINDOW, skip: 0, floor: 0, until: 300 });
  s.page('earlier');
  assert.deepEqual(s.window(300), { limit: MAX_ROWS, skip: 0, floor: 0, until: 300 });
  assert.equal(s.following, false);
  // The rows came above: the view is at their top, as far from the end as it can be.
  layout(s, 80);
  s.wheel(2, VIEW);
  assert.equal(s.following, false);
  assert.equal(s.away, roomOf(s));
  s.page('earlier');
  s.page('earlier');
  assert.deepEqual(s.window(300), { limit: MAX_ROWS, skip: 80, floor: 0, until: 220 });
  assert.deepEqual(s.window(303), { limit: MAX_ROWS, skip: 83, floor: 0, until: 220 });
  // A conversation cut short (a rewind): one row is drawn at least.
  assert.deepEqual(s.window(50), { limit: MAX_ROWS, skip: 49, floor: 0, until: 1 });
  assert.deepEqual(s.window(0), { limit: MAX_ROWS, skip: 0, floor: 0, until: 0 });
  // While following, rows that come are simply the end.
  s.follow();
  assert.deepEqual(s.window(10), { limit: MAX_ROWS, skip: 0, floor: 0, until: 10 });
  // A frame that came close to the app's limit gets fewer rows, never under 16.
  for (let i = 0; i < 20; i += 1) s.tighten();
  assert.equal(s.limit, 16);
  s.rows();
  assert.equal(s.limit, WINDOW);
});

test('scroll: a find that paged back, then the wheel to the bottom, hides no newer rows for good', () => {
  const s = laid();
  const since = s.goTo(20);
  s.holdAt(20, 5);
  assert.deepEqual(s.window(200), { limit: WINDOW, skip: 174, floor: 20, until: 26 });
  layout(s, 6);
  s.wheel(0, VIEW);
  assert.equal(s.moved(since), true);
  s.wheel(-1e6, VIEW);
  // The bottom of these rows is not the end: "Latest" shows, "Show later" has rows.
  assert.equal(s.away, 0);
  assert.equal(s.following, false);
  assert.equal(s.latest, true);
  assert.equal(s.skip, 174);
  holds(s, 'at the bottom of a find');
  // The bar closed: the same.
  s.release(VIEW);
  s.wheel(-1e6, VIEW);
  assert.equal(s.latest, true);
  assert.equal(s.skip, 174);
  // "Show later" until nothing is left out, or "Latest" at once.
  s.page('later');
  assert.equal(s.skip, 134);
  assert.equal(s.following, false);
  s.follow();
  assert.deepEqual(s.window(200), { limit: WINDOW, skip: 0, floor: 0, until: 200 });
  holds(s, 'latest');
});

test('scroll: a find holds the view until the person moves it', () => {
  const s = laid();
  let since = s.goTo(150);
  assert.equal(s.following, false);
  assert.equal(s.moved(since), false);
  // What is not the person's own move leaves the find at work.
  s.window(203);
  s.news();
  s.detach();
  s.drew('x');
  s.settleTick(0);
  s.holdAt(150, 5);
  s.holdAt(150, 15);
  assert.equal(s.moved(since), false);
  assert.deepEqual(s.window(203), { limit: WINDOW, skip: 37, floor: 150, until: 166 });
  for (const move of [
    () => s.wheel(0, VIEW),
    () => s.key('prev'),
    () => s.key('top'),
    () => s.page('earlier'),
    () => s.page('later'),
    () => s.follow(),
  ]) {
    since = s.goTo(150);
    move();
    assert.equal(s.moved(since), true);
  }
  // A find ends a walk by keys.
  s.follow();
  s.keyRow([1, 11]);
  s.key('prev');
  assert.equal(s.keyAt, 1);
  s.goTo(150);
  assert.equal(s.keyAt, null);
  assert.equal(s.keyRow([1, 11]), -1);
});

test('scroll: closing the find bar leaves no stale hold', () => {
  // Its row was among the rows drawn: the room under the end goes with the bar.
  const s = laid();
  s.goTo(190);
  s.holdHere();
  assert.equal(s.endRoom, true);
  assert.equal(s.endHeight(VIEW), VIEW);
  s.release(VIEW);
  assert.equal(s.room, false);
  assert.equal(s.endRoom, false);
  assert.equal(s.endHeight(VIEW), 20);
  // The bottom came nearer by the room that went. Child 36 at the top: 5 rows and 20 px
  // are under it, in a view of 500.
  const near = laid();
  near.goTo(195);
  near.holdHere();
  near.atTop(36);
  layout(near, 40);
  near.release(VIEW);
  assert.equal(near.following, false);
  assert.equal(near.away, 20);
  // The same after the wheel moved: counted to the room's bottom before, to the end now.
  near.goTo(195);
  near.holdHere();
  near.atTop(36);
  layout(near, 40);
  near.wheel(-100, VIEW);
  assert.equal(near.away, 400);
  near.release(VIEW);
  assert.equal(near.following, true);
  // The last row: at the end once the room is gone, so following again.
  const last = laid();
  last.goTo(199);
  last.holdHere();
  last.atTop(40);
  layout(last, 40);
  last.release(VIEW);
  assert.equal(last.following, true);
  assert.equal(last.wantEnd, true);
  holds(last, 'closed at the end');
  // Closed before anything was laid out: nothing is concluded from no heights.
  const early = new Scroll();
  early.window(200);
  early.goTo(199);
  early.holdHere();
  early.release(VIEW);
  assert.equal(early.following, false);
  assert.equal(early.room, false);
  // Not while newer rows are left out, and a walk by keys keeps its room.
  const walk = laid();
  walk.goTo(199);
  walk.holdHere();
  walk.keyRow([1, 11]);
  walk.key('prev');
  walk.release(VIEW);
  assert.equal(walk.endRoom, true);
  assert.equal(walk.following, false);
  // Its row started the window: the window stays (the view would move otherwise), as a
  // window any of the usual ways lets go of.
  for (const leave of [
    () => s.page('earlier'),
    () => s.follow(),
    () => { s.wheel(0, VIEW); s.wheel(-1e6, VIEW); },
  ]) {
    s.goTo(170);
    s.holdAt(170, 100); // every row under it is drawn: its bottom is the end
    s.release(VIEW);
    assert.equal(s.window(200).floor, 170);
    assert.equal(s.window(200).skip, 0);
    leave();
    assert.equal(s.window(200).floor, 0);
    s.follow();
  }
  // A floor at or past the rows drawn holds nothing.
  s.goTo(20);
  s.holdAt(20, 5);
  assert.equal(s.window(10).floor, 0);
  // Where a new search starts: the end while following, else where the last one went.
  const t = laid();
  assert.equal(t.anchor(200), 200);
  t.goTo(150);
  t.release(VIEW);
  assert.equal(t.anchor(200), 150);
  t.follow();
  assert.equal(t.anchor(200), 200);
});

test('scroll: the end is asked for only while following, and again while rows settle', () => {
  const s = new Scroll();
  s.window(200);
  // The first frame, a frame that differs, and one that does not.
  assert.deepEqual(s.drew('a'), { ask: true, settle: true });
  assert.deepEqual(s.drew('a'), { ask: false, settle: false });
  assert.deepEqual(s.drew('b'), { ask: true, settle: true });
  // The settle timer: started once, fires until a second after the rows last changed.
  assert.equal(s.settleSoon(1000), true);
  assert.equal(s.settleSoon(1100), false);
  assert.deepEqual(s.settleTick(1190), { redraw: true, again: true });
  // The frame the timer asked for goes to the end and does not start the timer over.
  assert.deepEqual(s.drew('b'), { ask: true, settle: false });
  assert.deepEqual(s.settleTick(2100), { redraw: true, again: false });
  assert.equal(s.settleSoon(3000), true);
  // News while following asks for the end even if the frame looks the same.
  s.drew('b');
  s.news();
  assert.deepEqual(s.drew('b'), { ask: true, settle: true });
  // Away from the end: nothing asks, whatever came before the person left.
  s.news();
  s.detach();
  assert.deepEqual(s.drew('c'), { ask: false, settle: false });
  s.news();
  assert.deepEqual(s.settleTick(3100), { redraw: false, again: true });
  assert.deepEqual(s.settleTick(4100), { redraw: false, again: false });
  assert.deepEqual(s.drew('d'), { ask: false, settle: false });
  s.follow();
  assert.deepEqual(s.drew('d'), { ask: true, settle: true });
});

test('scroll: whatever is done in whatever order, the same things hold', () => {
  // A walk of 20,000 steps from a seed: no clock, no Math.random.
  let seed = 12345;
  const rnd = n => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const s = laid();
  let count = 200;
  let rows = 40;
  const steps = [
    () => s.follow(),
    () => s.detach(rnd(3) ? null : rnd(rows + 2)),
    () => s.wheel(rnd(2) ? rnd(900) : -rnd(900), VIEW),
    () => s.wheel(rnd(2) ? 1e7 : -1e7, VIEW),
    () => s.key(['prev', 'next', 'top', 'bottom'][rnd(4)]),
    () => s.page(rnd(2) ? 'earlier' : 'later'),
    () => s.goTo(rnd(count)),
    () => s.holdHere(),
    () => s.holdAt(rnd(count), rnd(20)),
    () => s.release(VIEW),
    () => s.news(),
    () => s.atTop(rnd(rows + 2)),
    () => s.tighten(),
    () => s.settleTick(rnd(5000)),
    () => {
      count = Math.max(0, count + rnd(7) - 2);
    },
  ];
  for (let n = 0; n < 20000; n += 1) {
    const step = rnd(steps.length);
    steps[step]();
    holds(s, `step ${n} (${step})`);
    // A frame now and then, as the pane draws one.
    if (rnd(3)) continue;
    const w = s.window(count);
    assert.equal(w.until, count - w.skip);
    assert.equal(w.floor === 0 || w.floor < w.until, true);
    assert.equal(count === 0 || w.until >= 1, true);
    rows = Math.min(w.limit, w.until - w.floor);
    s.keyRow(Array.from({ length: Math.floor(rows / 10) }, (_, i) => 1 + i * 10));
    layout(s, rows);
    const end = s.drew(`${rows}|${count}|${n % 5}`);
    if (end.ask) assert.equal(s.following, true);
    holds(s, `frame at step ${n}`);
    s.wheel(0, VIEW);
    assert.equal(s.away <= roomOf(s), true, `step ${n}: ${s.away} of ${roomOf(s)}`);
    holds(s, `wheel at step ${n}`);
  }
});
