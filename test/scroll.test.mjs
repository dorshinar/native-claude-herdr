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

test('wired: after "Show earlier" a small wheel movement does not snap to the end', { todo: 'with scroll.js' }, () => {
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

test('wired: closing the find bar leaves nothing of it behind', { todo: 'with scroll.js' }, async () => {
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
