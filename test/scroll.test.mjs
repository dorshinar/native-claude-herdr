// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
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
  d.scroll(50);
  assert.equal(d.seen.latest, true);
  d.scroll(-50);
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: wheeling past the top and back down reaches the end', () => {
  const d = drive(conversation(200));
  d.scroll(100000);
  assert.equal(d.seen.latest, true);
  d.scroll(-(ROOM - 10));
  assert.equal(d.seen.latest, true);
  d.scroll(-10);
  assert.equal(d.seen.latest, false);
});

test('wired: new output while scrolled away does not move the view; "Latest" goes to it', () => {
  const d = drive(conversation(100));
  d.run(2000);
  d.scroll(300);
  d.sent();
  const read = d.first();
  d.news(conversation(3, { tag: 'n' }));
  d.run(2000);
  assert.deepEqual(d.sent(), []);
  assert.equal(d.seen.latest, true);
  // No row left the top of what is drawn: what is read is where it was.
  assert.equal(d.seen.earlier, 60);
  assert.equal(d.first(), read);
  d.click('latest');
  assert.equal(d.seen.latest, false);
  assert.equal(d.seen.earlier, 63); // the window is the last 40 rows again
  assert.deepEqual(d.sent(), [d.seen.last]);
  d.news(conversation(3, { tag: 'm' }));
  assert.equal(d.seen.earlier, 66);
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: rows that come past what a frame can draw are left out, with a way to them', () => {
  const d = drive(conversation(100));
  d.run(2000);
  d.scroll(300);
  const read = d.first();
  for (let n = 0; n < 5; n += 1) d.news(conversation(10, { tag: `n${n}` }));
  assert.equal(d.seen.earlier, 60);
  assert.equal(d.seen.later, 10); // 80 rows are drawn
  assert.equal(d.first(), read);
  assert.equal(d.seen.latest, true);
  d.click('latest');
  assert.equal(d.seen.later, 0);
  assert.equal(d.seen.earlier, 110);
  assert.equal(d.atEnd(), true);
});

test('wired: the keys walk the messages of the person', async () => {
  const d = drive(conversation(200));
  d.run(2000);
  d.sent();
  // Rows 160 to 199 are drawn; the person's are 160, 170, 180, 190: children 2, 12, 22, 32.
  await d.command('scroll:prev');
  assert.deepEqual(d.sent(), [32]);
  assert.equal(d.seen.end, d.tall); // room for the last message to reach the top
  d.run(100);
  assert.equal(d.seen.stretched, null); // its own height again
  d.run(300);
  assert.equal(d.seen.latest, true); // ten rows under it: the end is out of view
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
  d.scroll(3);
  d.scroll(-3);
  d.scroll(-3);
  assert.equal(d.seen.latest, true);
  assert.deepEqual(d.sent(), []);
  // Child 32 is at the top: with it, 10 rows and the end's 20 px, less one view. The
  // room kept under the end for the keys is not on the way.
  d.scroll(3);
  d.scroll(-(10 * 100 + 20 - 500 - 10));
  assert.equal(d.seen.latest, true);
  d.scroll(-10);
  assert.equal(d.seen.latest, false);
  assert.equal(d.seen.end, 20);
  assert.equal(d.atEnd(), true);
});

test('wired: "Show earlier" draws more, then pages; "Show later" comes back', () => {
  const d = drive(conversation(300));
  d.run(2000);
  d.scroll(100000);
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
  d.scroll(-100000);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.later, 83);
  d.click('later');
  d.click('later');
  d.run(500);
  assert.equal(d.seen.later, 3);
  assert.equal(d.seen.latest, true);
  // The last three: what was read stays, they come under it, and that is the end.
  d.scroll(-100000);
  const read = d.first();
  d.click('later');
  d.run(500);
  assert.equal(d.seen.later, 0);
  assert.equal(d.first(), read);
  assert.equal(d.seen.latest, true);
  d.scroll(-300);
  assert.equal(d.seen.latest, false);
  assert.equal(d.atEnd(), true);
});

test('wired: "Show earlier" reached with the end in view leaves the view at the end', () => {
  // The button can be reached without leaving the end (a short window, a tall pane).
  const d = drive(conversation(300));
  d.run(2000);
  const read = d.place();
  d.click('earlier');
  d.run(500);
  assert.equal(d.seen.earlier, 220);
  assert.deepEqual(d.place(), read);
  assert.equal(d.atEnd(), true);
  assert.equal(d.seen.latest, false);
  // And it goes on following.
  d.sent();
  d.news(conversation(1, { tag: 'n' }));
  assert.deepEqual(d.sent(), [d.seen.last]);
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
  assert.equal(d.seen.end, d.tall);
  assert.equal(d.seen.earlier, 160);
  d.run(500);
  assert.deepEqual(d.sent(), []);
  assert.equal(d.first(), 'a195');
  assert.equal(d.seen.latest, true); // the end is 20 px under the view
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
  d.scroll(-10);
  assert.equal(d.seen.latest, true);
  d.scroll(-10);
  assert.equal(d.seen.latest, false);
});

test('wired: closing the find bar on the last row is back at the end', async () => {
  const d = drive(conversation(200, { words: { 199: 'the needle comes last' } }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  assert.equal(d.seen.latest, false); // the last row at the top edge: the end is in view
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
  // (16 rows under it: the window has a child for the line of a run the row may stand
  // in, which is drawn over it: 26H1, 26H9.)
  assert.equal(d.seen.later, 33);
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
  assert.equal(d.seen.later, 158);
  d.sent();
  d.scroll(-100000);
  // Not "at the end": both ways to the newer rows are there.
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.later, 158);
  assert.deepEqual(d.sent(), []);
  d.click('later');
  assert.equal(d.seen.later, 118);
  assert.equal(d.seen.latest, true);
  // With the bar closed too.
  await d.command('find:close');
  d.scroll(-100000);
  assert.equal(d.seen.latest, true);
  assert.equal(d.seen.later, 118);
  d.click('latest');
  assert.equal(d.seen.latest, false);
  assert.equal(d.seen.later, 0);
  assert.equal(d.seen.earlier, 160);
  // ("Show later" kept the row he read on the page and where it stood, 26B3: the kit
  // was sent there first.)
  assert.equal(d.sent().at(-1), d.seen.last);
});

test('wired: the wheel during a find takes the view back', async () => {
  const d = drive(conversation(200, { words: NEEDLES }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  await d.command('find:prev');
  d.sent();
  d.scroll(10);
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

// -- where the view is, as the kit tells it ------------------------------------------------------
//
// These go by what the scroll area does (drive.mjs's Area): a wheel notch names 63 px and
// scrolls 78, `d.scroll(px)` turns the wheel for that many px.

const NOTCH = 63;
const more = (n, tag) =>
  Array.from({ length: n }, (_, i) => ({
    id: `x${tag}${i}`,
    kind: 'text',
    rev: 1,
    text: `more ${tag}${i}`,
  }));

test('wired: a fold opened at the end stays where it is, and a small move down follows again', () => {
  const d = drive(conversation(30));
  d.run(2000);
  assert.equal(d.atEnd(), true);
  const top = d.area.top;
  d.fold('a29', 400); // the last row unfolds: 300 px more
  d.run(300);
  assert.equal(d.area.top, top); // the view stays with the fold
  assert.equal(d.seen.latest, true); // and the end is out of view
  // Rows that come now do not pull it away.
  d.sent();
  d.news(more(1, 'a'));
  assert.deepEqual(d.sent(), []);
  assert.equal(d.area.top, top);
  for (let n = 0; n < 5; n += 1) d.wheel(-NOTCH); // 390 of the 400 px
  assert.equal(d.seen.latest, true);
  d.wheel(-NOTCH);
  assert.equal(d.seen.latest, false);
  d.run(300);
  assert.equal(d.atEnd(), true);
  // Folded again at the end, the view is at the end: no button.
  d.fold('a29', 100);
  d.run(300);
  assert.equal(d.seen.latest, false);
  assert.equal(d.atEnd(), true);
  d.news(more(1, 'b'));
  assert.equal(d.atEnd(), true);
});

test('wired: a fold closed above the end, and the view is at the end again: no "Latest"', () => {
  const d = drive(conversation(30));
  d.run(2000);
  d.fold('a29', 400);
  d.run(300);
  assert.equal(d.seen.latest, true);
  d.fold('a29', 100);
  d.run(300);
  assert.equal(d.atEnd(), true);
  assert.equal(d.seen.latest, false);
});

// px from the view's top edge down to a row.
const yOf = (d, id) => d.area.topOf(d.v.pos.names.indexOf(id)) - d.area.top;

test('wired: "Show earlier" and "Show later" keep the row that was first on screen first on screen', () => {
  const d = drive(conversation(300));
  d.run(2000);
  d.drag(0); // to the top of what is drawn, where the button is
  assert.equal(d.first(), 'u260');
  const stood = yOf(d, 'u260');
  d.click('earlier');
  d.run(500);
  assert.equal(d.seen.earlier, 220);
  // (To the px: u260 stood 46 px under the edge, under the pad and the button, and
  // stands there still: the two rows that came are over it. It went up to the edge:
  // 26H9.)
  assert.equal(d.first(), 'a258');
  assert.equal(yOf(d, 'u260'), stood);
  assert.equal(d.seen.stretched, null);
  assert.equal(d.seen.latest, true);
  // The window slides: the newest rows go, the row read stays.
  d.drag(0);
  assert.equal(d.first(), 'u220');
  d.click('earlier');
  d.run(500);
  assert.equal(d.seen.earlier, 180);
  assert.equal(d.seen.later, 40);
  assert.equal(d.first(), 'a218');
  assert.equal(yOf(d, 'u220'), stood);
  // And forward again, from the bottom of what is drawn.
  d.drag(100000);
  const read = d.first();
  d.click('later');
  d.run(500);
  assert.equal(d.seen.later, 0);
  assert.equal(d.first(), read);
  assert.equal(d.seen.latest, true); // 40 rows are under it
});

test('wired: after a key jump "Latest" shows only while the end is out of view', async () => {
  // Rows 0 to 22: the person's are 0, 10, 20; two answers under the last of them.
  const d = drive(conversation(23));
  d.run(2000);
  await d.command('scroll:prev');
  d.run(300);
  assert.equal(d.first(), 'u20');
  assert.equal(d.atEnd(), true); // the message at the top edge, the end 320 px under it
  assert.equal(d.seen.latest, false);
  await d.command('scroll:prev');
  d.run(300);
  assert.equal(d.first(), 'u10');
  assert.equal(d.seen.latest, true);
  await d.command('scroll:next');
  d.run(300);
  assert.equal(d.first(), 'u20');
  assert.equal(d.seen.latest, false);
  // What comes now is read from where the keys put the view: nothing pulls it to the end,
  // and the button is back when the end has left the view.
  d.sent();
  d.news(more(1, 'a'));
  d.run(300);
  assert.deepEqual(d.sent(), []);
  assert.equal(d.first(), 'u20');
  assert.equal(d.seen.latest, false);
  d.news(more(2, 'b'));
  d.run(300);
  assert.equal(d.first(), 'u20');
  assert.equal(d.atEnd(), false);
  assert.equal(d.seen.latest, true);
});

test('wired: a find that stops with the end in view shows no "Latest"', async () => {
  const d = drive(conversation(60, { words: { 57: 'the needle', 31: 'a needle' } }));
  d.run(2000);
  await d.command('find:needle');
  d.run(500);
  assert.equal(d.first(), 'a57');
  assert.equal(d.atEnd(), true);
  assert.equal(d.seen.latest, false);
  await d.command('find:prev');
  d.run(500);
  assert.equal(d.first(), 'a31');
  assert.equal(d.seen.latest, true);
  await d.command('find:next');
  d.run(500);
  assert.equal(d.seen.latest, false);
  d.sent();
  await d.command('find:close');
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
});

test('wired: rows that come while scrolled away add to the distance', () => {
  const d = drive(conversation(100));
  d.run(2000);
  for (let n = 0; n < 3; n += 1) d.wheel(NOTCH);
  const top = d.area.top;
  d.news(more(3, 'a')); // 300 px under what was the end
  d.run(2000);
  assert.equal(d.area.top, top);
  d.sent();
  for (let n = 0; n < 3; n += 1) d.wheel(-NOTCH);
  assert.equal(d.seen.latest, true); // back where the end was: 300 px short of it now
  assert.deepEqual(d.sent(), []);
  for (let n = 0; n < 3; n += 1) d.wheel(-NOTCH);
  assert.equal(d.seen.latest, true);
  d.wheel(-NOTCH);
  assert.equal(d.seen.latest, false);
  assert.equal(d.atEnd(), true);
});

// Long text is laid out a few px tall for one pass when the rows around it change: the
// kit pulls the view back inside the short content, and leaves it there.
function long(d, ...ids) {
  for (const id of ids) d.heights.set(id, 2000);
  d.draw();
  d.run(600);
  return d;
}

test('wired: a view that is away stays on what is read while long text is laid out short', () => {
  const d = long(drive(conversation(100), { collapse: true }), 'a75', 'a88');
  d.run(2000);
  assert.equal(d.atEnd(), true);
  d.scroll(700); // into the long row
  const read = d.place();
  assert.equal(read.id, 'a88');
  d.sent();
  // Rows come: the long rows are 10 px for a pass, and the kit pulls the view back.
  d.news(more(2, 'a'));
  assert.notDeepEqual(d.place(), read);
  d.run(600);
  assert.deepEqual(d.place(), read);
  assert.equal(d.seen.latest, true);
  assert.equal(d.sent().includes(d.seen.last), false);
  // The same while the view is kept by the keys, and after a fold.
  d.news(more(1, 'b'));
  d.run(600);
  assert.deepEqual(d.place(), read);
  d.fold('a95', 300);
  d.run(600);
  assert.deepEqual(d.place(), read);
  assert.equal(d.v.pos.following, false);
});

test('wired: a fold at the end stays put where long text is laid out short', () => {
  const d = long(drive(conversation(100), { collapse: true }), 'a91');
  d.run(2000);
  assert.equal(d.atEnd(), true);
  const read = d.place();
  d.fold('a99', 400);
  d.run(600);
  assert.deepEqual(d.place(), read);
  assert.equal(d.seen.latest, true);
  d.scroll(-300);
  assert.equal(d.seen.latest, false);
  d.run(600);
  assert.equal(d.atEnd(), true);
});

test('wired: "Show earlier" keeps the place to the px, long text or not', () => {
  const d = long(drive(conversation(300), { collapse: true }), 'a262', 'a255', 'a231');
  d.run(2000);
  d.drag(40); // the button half out of view
  const read = d.place();
  const stood = yOf(d, read.id);
  d.click('earlier');
  d.run(800);
  assert.equal(d.seen.earlier, 220);
  // (The row stands where it stood, some px under the edge: one of the rows that
  // came is at the edge over it. It went up to the edge: 26H9.)
  assert.equal(yOf(d, read.id), stood);
  assert.equal(d.seen.stretched, null);
  d.drag(1900); // in the middle of a long row
  const deep = d.place();
  assert.equal(deep.into > 200, true);
  d.news(more(3, 'c'));
  d.run(800);
  assert.deepEqual(d.place(), deep);
});

test('wired: the keys go on into the rows before the ones drawn, and back', async () => {
  const d = drive(conversation(300));
  d.run(2000);
  // Rows 260 to 299 are drawn.
  for (const id of ['u290', 'u280', 'u270', 'u260']) {
    await d.command('scroll:prev');
    d.run(300);
    assert.equal(d.first(), id);
  }
  assert.equal(d.seen.earlier, 260);
  await d.command('scroll:prev');
  d.run(500);
  assert.equal(d.seen.earlier, 220);
  assert.equal(d.first(), 'u250');
  await d.command('scroll:next');
  d.run(300);
  assert.equal(d.first(), 'u260');
  // On, past where the window can grow: it slides.
  for (const id of ['u250', 'u240', 'u230', 'u220', 'u210']) {
    await d.command('scroll:prev');
    d.run(500);
    assert.equal(d.first(), id);
  }
  assert.equal(d.seen.earlier, 180);
  assert.equal(d.seen.later, 40);
  // And forward into the rows left out, to the end.
  for (const id of ['u220', 'u230', 'u240', 'u250', 'u260', 'u270']) {
    await d.command('scroll:next');
    d.run(500);
    assert.equal(d.first(), id);
  }
  assert.equal(d.seen.later, 0);
  await d.command('scroll:next');
  await d.command('scroll:next');
  await d.command('scroll:next');
  d.run(500);
  assert.equal(d.seen.latest, false);
  assert.equal(d.atEnd(), true);
});

test('wired: the first rows of the conversation are the top for the keys', async () => {
  const d = drive(conversation(45));
  d.run(2000);
  for (let n = 0; n < 4; n += 1) await d.command('scroll:prev');
  d.run(500);
  assert.equal(d.first(), 'u10');
  assert.equal(d.seen.earlier, 5);
  await d.command('scroll:prev');
  d.run(500);
  assert.equal(d.seen.earlier, 0);
  assert.equal(d.first(), 'u0');
  d.sent();
  await d.command('scroll:prev');
  assert.deepEqual(d.sent(), [0]);
});

test('wired: a drag of the scrollbar moves the view as the wheel does', () => {
  const d = drive(conversation(100));
  d.run(2000);
  d.sent();
  d.grab();
  // The thumb is held: rows that come do not pull the view out of the hand.
  d.news(more(3, 'a'));
  d.run(2000);
  assert.deepEqual(d.sent(), []);
  d.drop(1000);
  assert.equal(d.seen.latest, true);
  d.news(more(1, 'b'));
  assert.deepEqual(d.sent(), []);
  d.drag(100000);
  assert.equal(d.seen.latest, false);
  assert.deepEqual(d.sent(), [d.seen.last]);
  // A drag the pane saw nothing of but its end.
  d.drop(500);
  assert.equal(d.seen.latest, true);
  // The button let go under the scroll area, with the view at the end: the pane hears
  // nothing, until the mouse comes over the rows again, or the next press anywhere.
  for (const next of [() => d.move(), () => d.press()]) {
    d.drag(700);
    d.grab();
    d.drop(100000, true);
    assert.equal(d.seen.latest, true);
    next();
    assert.equal(d.seen.latest, false);
    assert.equal(d.v.pos.following, true);
    d.run(300);
  }
  // And any press says where the view is.
  d.wheel(NOTCH);
  d.v.pos.top += 300; // taken for elsewhere
  d.press();
  assert.equal(Math.round(d.v.pos.away), 78);
});

test('wired: wheel notches that come before the app has painted all count', () => {
  const d = drive(conversation(100));
  d.run(2000);
  d.burst([NOTCH, NOTCH, NOTCH]);
  assert.equal(Math.round(d.away()), 3 * 78);
  assert.equal(Math.round(d.v.pos.away), 3 * 78);
  // The mouse moves as the wheel leaves the end: the event shows the end still, the view
  // is not there any more.
  d.scroll(-1e6);
  assert.equal(d.seen.latest, false);
  d.sent();
  d.burst([NOTCH, 'move']);
  assert.equal(d.seen.latest, true);
  assert.deepEqual(d.sent(), []);
  assert.equal(Math.round(d.away()), 78);
});

test('wired: the pane learns how far a wheel notch goes', () => {
  // A wheel that scrolls exactly what it names (a touchpad).
  const d = drive(conversation(100), { scale: 1 });
  d.run(2000);
  d.wheel(100);
  d.wheel(100);
  d.wheel(-100);
  d.wheel(-90);
  assert.equal(d.seen.latest, true); // 10 px short
  d.wheel(-10);
  assert.equal(d.seen.latest, false);
});

test('wired: a mouse move over the rows tells the pane where the view is', () => {
  const d = drive(conversation(100), { scale: 2 });
  d.run(2000);
  d.wheel(10); // 20 px up; the pane takes it for less
  d.wheel(-8); // 16 px down: 4 px short, and the pane takes it for the end
  d.move();
  assert.equal(d.atEnd(), d.seen.latest === false);
});

test('wired: whatever is done, "Latest" shows exactly while the end is out of view', async () => {
  let seed = 20261118;
  const rnd = n => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const words = {};
  for (let i = 3; i < 260; i += 17) words[i] = `needle ${i}`;
  // Some rows are long text, laid out short for a pass whenever the rows drawn change.
  const d = drive(conversation(260, { words }), { collapse: true });
  for (let i = 5; i < 260; i += 9) d.heights.set(`a${i}`, 700 + 100 * (i % 7));
  d.draw();
  d.run(2000);
  let n = 0;
  const done = [];
  for (let step = 0; step < 700; step += 1) {
    const what = rnd(16);
    let did = `step ${step}: `;
    if (what < 3) {
      const dy = (rnd(2) ? 1 : -1) * (1 + rnd(6)) * NOTCH;
      did += `wheel ${dy}`;
      d.wheel(dy);
    } else if (what === 3) {
      const events = Array.from({ length: 1 + rnd(4) }, () =>
        rnd(3) ? rnd(160) - 80 : 'move'
      );
      did += `burst ${events}`;
      d.burst(events);
    } else if (what === 4) {
      const top = rnd(3) ? rnd(9000) : 100000;
      did += `drag ${top}`;
      d.drag(top);
    } else if (what === 5) {
      n += 1;
      did += 'news';
      d.run(600);
      const read = d.v.pos.following ? null : d.place();
      d.news(more(1 + rnd(3), `r${n}`));
      d.run(600);
      // Rows that come under a view that is elsewhere leave it on what is read.
      if (read) assert.deepEqual(d.place(), read, `${done.slice(-6).join('; ')}; ${did}`);
    } else if (what < 10) {
      const key = ['prev', 'prev', 'next', 'top', 'bottom'][rnd(5)];
      did += `key ${key}`;
      await d.command(`scroll:${key}`);
    } else if (what === 10) {
      const button = ['earlier', 'later', 'latest'][rnd(3)];
      if (!d.seen[button]) continue;
      did += `click ${button}`;
      d.click(button);
    } else if (what === 11) {
      const names = d.seen.names.filter(Boolean);
      const id = names[rnd(names.length)];
      const height = [40, 100, 300, 900][rnd(4)];
      did += `fold ${id} ${height}`;
      d.fold(id, height);
    } else if (what === 12) {
      did += 'find';
      await d.command('find:needle');
    } else if (what === 13) {
      did += 'find next/prev';
      await d.command(rnd(2) ? 'find:next' : 'find:prev');
    } else if (what === 14) {
      did += 'find close';
      await d.command('find:close');
    } else {
      did += 'wait';
    }
    done.push(did);
    d.run(600);
    d.move();
    const why = () => `${done.slice(-6).join('; ')} (away ${d.away()}, later ${d.seen.later})`;
    assert.equal(d.seen.latest, !d.v.pos.following, why());
    assert.equal(d.seen.latest, !d.atEnd(), why());
  }
});

// -- the decisions alone (mod/scroll.js) ----------------------------------------------------
//
// The pane's part is played here without the pane: frames that ask scroll.js what to draw
// and tell it what they drew, on a scroll area that does what the kit's does (Area).

const { MAX_ROWS, Scroll, TOP, WINDOW } = await import('../mod/scroll.js');
const { Area, LONG, SHORT } = await import('./drive.mjs');

const VIEW = 500;

// A conversation of `count` rows of 100 px (row i is `r<i>`, every tenth the person's),
// drawn and following. `w.heights` names the rows that are taller or shorter. `collapse`:
// long rows are laid out short for one pass when the rows drawn change (see Area).
function world(count = 200, scale, collapse = false) {
  const s = new Scroll();
  const area = new Area(VIEW, scale);
  const heights = new Map();
  let now = 0;
  let rev = 0;
  let drawnRows = '';
  const sizeWas = new Map();
  let whole = null; // the layout pass that follows a short one
  const say = laid => {
    // A child says its height when that changed, wherever in the list it is (see Area).
    let said = false;
    laid.forEach((h, n) => {
      if (h === sizeWas.get(w.keys[n])) return;
      sizeWas.set(w.keys[n], h);
      if (!said) s.view(VIEW);
      said = true;
      s.sized(n, h);
    });
    return said && s.laid(now).redraw;
  };
  const w = {
    s,
    area,
    heights,
    count,
    asked: [], // every child the kit was sent to, in order
    sending: [], // where the next frame sends it before anything else
    asks: 0, // how often it was sent to the end
    names: [],
    // One frame, as mod/main.js draws it, and the layout after it.
    frame() {
      const { limit, skip, floor, until } = s.window(w.count);
      assert.equal(until, w.count - skip);
      assert.equal(floor === 0 || floor < until, true);
      const from = Math.max(floor, until - limit, 0);
      const ids = [];
      const users = [];
      for (let i = from; i < until; i += 1) {
        if (i % 10 === 0) users.push(ids.length);
        ids.push(`r${i}`);
      }
      const sent = w.sending.splice(0);
      const row = s.keyRow({ users, ids, from });
      if (row === TOP) sent.push(0);
      const names = [null];
      const keys = ['top'];
      if (from > 0) {
        names.push(null); // "Show earlier"
        keys.push('earlier');
      }
      let stretched = -1;
      ids.forEach((id, index) => {
        if (index === row) {
          stretched = names.length;
          s.atTop(stretched, true);
          sent.push(stretched);
        }
        names.push(id);
        keys.push(id);
      });
      if (skip > 0) {
        names.push(null); // "Show later"
        keys.push('later');
      }
      const end = s.endHeight(VIEW);
      names.push(null);
      keys.push('end');
      w.keys = keys;
      s.children(names.length, names, keys);
      const drew = s.drew(`${names.length}|${from}|${w.count}|${rev}`);
      if (drew.ask) {
        assert.equal(s.following, true, 'the end asked for from elsewhere');
        assert.equal(s.kept, false, 'the end asked for from a view that is kept');
        sent.push(names.length - 1);
        w.asks += 1;
      }
      w.asked.push(...sent);
      w.names = names;
      w.from = from;
      w.skip = skip;
      const tallOf = (id, n, short) => {
        // (`into` px of the row above the edge: the child before it is so much taller.
        // Less than nothing: the row stands that far under the edge, in a box that
        // much less tall than the view: mod/main.js.)
        const more = n === stretched - 1 ? Math.max(0, s.into) : 0;
        if (n === 0) return 16 + more;
        if (n === names.length - 1) return end;
        if (n === stretched) return VIEW + Math.min(0, s.into);
        const own = heights.get(id) ?? 100;
        return (short && id != null && own >= LONG ? SHORT : own) + more;
      };
      const rowsNow = names.join(',');
      const short = collapse && rowsNow !== drawnRows;
      drawnRows = rowsNow;
      area.layout(names.map((id, n) => tallOf(id, n, short)), sent);
      let again = say(area.heights) || stretched >= 0;
      // The pass that lays long rows out whole comes by itself, a moment later.
      whole = short ? names.map((id, n) => tallOf(id, n, false)) : null;
      if (whole) {
        now += 70;
        area.layout(whole, []);
        again = say(whole) || again;
      }
      return again;
    },
    // Frames until the pane would ask for no more, the clock moving as its timers would;
    // then the app has painted.
    draw() {
      for (let n = 0; n < 60; n += 1) {
        const again = w.frame();
        now += 100;
        if (again) continue;
        // The pane's timer for `rest` runs while scroll.js waits for it.
        if (s.resting) {
          const rest = s.rest(now);
          if (rest.redraw || rest.again) continue;
        }
        area.paint();
        return w;
      }
      throw new Error('frames without end');
    },
    // What a pointer event says: the view as it was last painted.
    at() {
      return { top: area.shown, total: area.total, viewH: VIEW };
    },
    wheel(dy) {
      s.wheel(dy, w.at());
      area.wheel(dy);
      return w.draw();
    },
    // Events that come before the app paints once: a number is a turn of the wheel,
    // 'move' a move of the mouse.
    burst(events) {
      for (const e of events) {
        if (e === 'move') s.saw(w.at());
        else {
          s.wheel(e, w.at());
          area.wheel(e);
        }
      }
      return w.draw();
    },
    // The wheel, for so many px of the area's way.
    scroll(px) {
      return w.wheel(px / area.scale);
    },
    move() {
      s.saw(w.at());
      return w.draw();
    },
    drag(top) {
      s.saw(w.at());
      s.grab();
      w.draw();
      area.top = top;
      area.clamp();
      area.paint();
      s.dropped(w.at());
      return w.draw();
    },
    key(what) {
      if (s.key(what) === 'top') area.layout(area.heights, [0]);
      return w.draw();
    },
    page(where) {
      s.page(where);
      return w.draw();
    },
    // A find, as mod/findbar.js goes about it: among the rows drawn, the row comes to the
    // top edge with room under the end; otherwise the window starts at the row (and ends
    // `below` rows under it), and the view goes to its top.
    find(row, below = 15) {
      s.goTo(row);
      if (w.names.includes(`r${row}`) && s.floor === null) {
        s.holdHere();
        s.bring = { id: `r${row}`, into: 0 }; // findProbe names the row itself
        return w.draw();
      }
      s.holdAt(row, below);
      s.atTop(0);
      w.sending.push(0);
      return w.draw();
    },
    // Rows arrive.
    news(n = 1) {
      w.count += n;
      rev += 1;
      s.news();
      return w.draw();
    },
    // A fold of row `id` is clicked: `height` px from then on.
    fold(id, height) {
      heights.set(id, height);
      s.reshaped();
      return w.draw();
    },
    // The row that is first on screen, and how many px of it are above the edge.
    first() {
      return w.place()?.id ?? null;
    },
    place() {
      let y = 0;
      for (let n = 0; n < area.heights.length; n += 1) {
        const top = y;
        y += area.heights[n];
        if (w.names[n] != null && y > area.top + 1)
          return { id: w.names[n], into: Math.max(0, Math.round(area.top - top)) };
      }
      return null;
    },
    // px from the view down to where following would put it, and whether that is the end.
    away() {
      return area.total - s.extra - VIEW - area.top;
    },
    atEnd() {
      return !w.skip && w.away() < 4;
    },
  };
  return w.draw();
}

// What must hold after anything, once the frames are drawn.
function holds(w, why) {
  const { s, area } = w;
  s.land(); // as anything that asks where the view is does first
  assert.equal(s.latest, !s.following, why);
  if (s.following) assert.equal(s.skip, 0, `${why}: following with rows left out`);
  // Where the view is believed to be is where it is.
  assert.equal(Math.abs(s.top - area.top) < 0.01, true, `${why}: at ${area.top}, believed ${s.top}`);
  assert.equal(s.top >= 0 && s.top <= Math.max(0, area.total - VIEW) + 0.01, true, why);
  // Following exactly while the end is in view.
  assert.equal(
    s.following,
    w.atEnd(),
    `${why}: ${w.away()} px from the end, ${s.skip} left out`
  );
  assert.equal(s.skip >= 0 && (s.floor === null || s.floor >= 0), true, why);
  // (A find's window is as small as the rows asked for under its row: `holdAt`.)
  assert.equal(s.limit >= 1 && s.limit <= MAX_ROWS, true, why);
  assert.equal(s.pinned, false, `${why}: still waiting for a layout`);
}

test('scroll: following means the end in view and nothing left out', () => {
  const w = world();
  const { s } = w;
  holds(w, 'new');
  // Each way of leaving the end, then each way back.
  const away = [
    ['wheel', () => w.scroll(300)],
    ['scrollbar', () => w.drag(700)],
    ['key', () => w.key('prev')],
    ['top', () => w.key('top')],
    ['earlier', () => (w.drag(0), w.page('earlier'), w.drag(0), w.page('earlier'))],
    ['find here', () => w.find(170)],
    ['find there', () => w.find(20, 5)],
    ['fold', () => w.fold('r199', 900)],
  ];
  const back = [
    ['follow', () => (s.follow(), w.draw())],
    ['bottom', () => w.key('bottom')],
    ['wheel', () => w.scroll(-1e6)],
    ['scrollbar', () => w.drag(1e6)],
  ];
  for (const [how, leave] of away)
    for (const [way, come] of back) {
      w.heights.clear();
      w.draw();
      leave();
      assert.equal(s.following, false, how);
      holds(w, how);
      // Where newer rows are left out, the bottom of what is drawn is not the end: the
      // wheel and the scrollbar do not bring them back.
      const stays = s.skip > 0 && (way === 'wheel' || way === 'scrollbar');
      come();
      holds(w, `${how}, then ${way}`);
      assert.equal(s.following, !stays, `${how}, then ${way}`);
      if (stays) {
        s.follow();
        w.draw();
      }
      assert.deepEqual([s.skip, s.floor, s.room, s.keyId, s.limit], [0, null, false, null, WINDOW]);
    }
});

test('scroll: the view is never taken for further than there is to scroll', () => {
  const w = world();
  const { s, area } = w;
  assert.equal(area.most, 16 + 100 + 40 * 100 + 20 - VIEW);
  for (const dy of [1e9, 50, -20, 1e9, 3, -1e9, -5, 7]) {
    w.wheel(dy);
    holds(w, `after ${dy}`);
  }
  // Without what an event says (a kit that says less): by the heights alone.
  s.wheel(1e9);
  assert.equal(s.top, 0);
  s.wheel(-1e9);
  assert.equal(s.top, area.most);
  assert.equal(s.following, true);
  // A child's height reported for a frame that is gone is not counted.
  s.sized(300, 5000);
  s.laid();
  s.rest(1e9);
  assert.equal(s.total, area.total);
  // Nothing laid out yet: nothing to scroll, and the pane follows.
  const blank = new Scroll();
  assert.equal(blank.wheel(500), false);
  assert.equal(blank.top, 0);
  assert.equal(blank.following, true);
});

test('scroll: within a few px of the end is the end', () => {
  const w = world();
  w.scroll(1e6);
  w.scroll(-(w.area.most - 100));
  assert.equal(w.s.following, false);
  w.scroll(-98);
  assert.equal(w.s.following, true);
  assert.equal(w.asked.at(-1), w.names.length - 1);
  holds(w, 'at the end');
  // Not left by less than that either: the next row takes the view along.
  w.scroll(3);
  assert.equal(w.s.following, true);
  const asks = w.asks;
  w.news();
  assert.equal(w.asks, asks + 1);
  holds(w, 'a row came');
});

test('scroll: how far a wheel event goes is learnt from the next look', () => {
  for (const scale of [1, 2.5, 0.5]) {
    const w = world(200, scale);
    w.wheel(100);
    w.wheel(100); // the second event says how far the first went
    assert.equal(w.s.scale, scale);
    for (const dy of [-60, 31, -170, 400, -333]) {
      w.wheel(dy);
      holds(w, `scale ${scale}, wheel ${dy}`);
    }
    // Not from a turn that the content's edge cut short.
    w.wheel(1e7);
    w.wheel(-10);
    w.wheel(-1e7);
    w.wheel(10);
    assert.equal(w.s.scale, scale);
  }
  // Wrong at first, right after a look.
  const w = world(200, 2);
  w.wheel(10);
  assert.equal(Math.abs(w.s.top - w.area.top) > 1, true);
  w.move();
  holds(w, 'looked');
});

test('scroll: events that come before the app has painted show the view where it was', () => {
  const w = world();
  const { s } = w;
  // Three turns of the wheel at once: three turns, not one.
  w.burst([63, 63, 63]);
  assert.equal(w.away(), 3 * 78);
  holds(w, 'three turns at once');
  // The mouse moves as the wheel turns: what it shows is the end still, and the view has
  // left it.
  w.scroll(-1e6);
  w.burst([63, 'move']);
  assert.equal(s.following, false);
  holds(w, 'a turn and a move');
  w.burst([-63, 'move', 63, 'move', 'move', 63]);
  holds(w, 'turns and moves');
  assert.equal(w.away(), 2 * 78);
  // The same with a wheel whose turns go another way than was taken: wrong until the
  // next paint, and never taken for the end.
  const other = world(200, 2);
  other.burst([10, 'move', 10, 'move']);
  assert.equal(other.s.following, false);
  other.move();
  holds(other, 'another wheel');
  other.burst([-5, -5, 'move']);
  other.move();
  holds(other, 'another wheel, down');
});

test('scroll: long text laid out short for a pass moves nothing for good', () => {
  const w = world(100, undefined, true);
  const { s, area } = w;
  w.heights.set('r75', 2000).set('r88', 2000);
  w.draw();
  w.scroll(700);
  const read = w.place();
  assert.equal(read.id, 'r88');
  // The short pass, by hand: the kit pulls the view back, and nothing is concluded from
  // it, neither that the end is in view nor where the row read has gone.
  const whole = area.heights.slice();
  const short = whole.map((h, n) => (w.names[n] && h >= LONG ? SHORT : h));
  area.layout(short, []);
  short.forEach((h, n) => s.sized(n, h));
  assert.deepEqual(s.laid(1000), { redraw: false, check: true });
  assert.equal(s.top, area.top);
  assert.equal(s.following, false);
  assert.equal(s.bring, null);
  assert.deepEqual(s.rest(1050), { redraw: false, again: true });
  // The whole pass: the view is not where it was read, the next frame puts it back.
  area.layout(whole, []);
  whole.forEach((h, n) => s.sized(n, h));
  assert.deepEqual(s.laid(1070), { redraw: true, check: false });
  assert.deepEqual(s.bring, s.spot);
  w.draw();
  assert.deepEqual(w.place(), read);
  holds(w, 'put back');
  // Rows come, a fold opens, the window turns a page: the same.
  w.news(3);
  assert.deepEqual(w.place(), read);
  w.fold('r99', 300);
  assert.deepEqual(w.place(), read);
  holds(w, 'rows and a fold');
  // A row that really became short (a thought folded) is taken for what it is when no
  // other pass follows.
  w.fold('r88', 30);
  // (Its last px stay at the edge, where he read it, and the rows under it follow.
  // The view went to the end past them: the row was brought with 1920 px of its 30
  // above the edge.)
  assert.equal(s.following, false);
  assert.deepEqual(w.place(), { id: 'r89', into: 0 });
  holds(w, 'folded for good');
});

test('scroll: a fold stays where it was clicked, whatever it does to the end', () => {
  const w = world();
  const { s, area } = w;
  const top = area.top;
  const asks = w.asks;
  w.fold('r199', 500);
  assert.equal(area.top, top);
  assert.equal(s.following, false);
  holds(w, 'opened at the end');
  w.news(2);
  assert.equal(area.top, top);
  assert.equal(w.asks, asks);
  w.scroll(-(400 + 200 - 10));
  assert.equal(s.following, false);
  w.scroll(-10);
  holds(w, 'the wheel reached the end');
  assert.equal(s.following, true);
  // Closed at the end: the kit pulls the view in, and it is the end still.
  w.fold('r199', 100);
  holds(w, 'closed at the end');
  assert.equal(s.following, true);
  // Opened and closed above a view that is away: away as before, by as much.
  w.scroll(1000);
  const away = w.away();
  w.fold(w.first(), 700);
  assert.equal(w.away(), away + 600);
  holds(w, 'opened above the end');
  // A click that changes nothing says nothing: the pane looks all the same, a moment on.
  s.reshaped();
  assert.equal(s.drew(s.drawn).check, true);
  assert.equal(s.drew(s.drawn).check, false); // one timer
  assert.deepEqual(s.rest(1e9), { redraw: false, again: false });
  holds(w, 'a fold with nothing in it');
  // A layout that takes two passes: the fold's row grows after the first sizes are in.
  // Nothing goes after the end between them.
  w.scroll(-1e6);
  const before = area.top;
  s.reshaped();
  assert.equal(s.drew(s.drawn).check, true);
  s.sized(0, 16);
  assert.equal(s.laid(5000).redraw, false); // the first pass says what was there before
  assert.equal(s.following, true);
  const grown = area.heights.map((h, n) => (n === w.names.length - 2 ? 900 : h));
  area.layout(grown, []);
  grown.forEach((h, n) => s.sized(n, h));
  assert.equal(s.laid(5050).redraw, false); // the second: the row has grown
  assert.equal(s.drew(s.drawn).ask, false);
  assert.deepEqual(s.rest(5100), { redraw: false, again: true }); // sizes came just now
  // No more of them: the end is out of view, "Latest" shows.
  assert.deepEqual(s.rest(5200), { redraw: true, again: false });
  assert.equal(area.top, before);
  assert.equal(s.following, false);
  assert.equal(s.pinned, false);
});

test('scroll: rows that come while the view is elsewhere push nothing off the top', () => {
  const w = world(100);
  const { s } = w;
  w.scroll(234);
  const read = w.first();
  const asks = w.asks;
  w.news(3);
  assert.equal(w.first(), read);
  assert.equal(w.from, 60);
  assert.equal(w.away(), 534);
  assert.equal(w.asks, asks);
  holds(w, 'three rows came');
  // Past what a frame can draw they are left out, and stay out until the person goes.
  w.news(50);
  assert.deepEqual([s.limit, s.skip, w.from], [MAX_ROWS, 13, 60]);
  assert.equal(w.first(), read);
  w.news(4);
  assert.deepEqual([s.limit, s.skip, w.from], [MAX_ROWS, 17, 60]);
  w.scroll(-1e6);
  assert.equal(s.following, false);
  holds(w, 'at the bottom of rows that are not the last');
  s.follow();
  w.draw();
  assert.deepEqual([s.limit, s.skip, w.from], [WINDOW, 0, 117]);
  holds(w, 'latest');
  // Following, the window moves on with the end.
  w.news(5);
  assert.equal(w.from, 122);
  holds(w, 'following');
});

test('scroll: the keys go by the messages drawn, and on into the rows before and after', () => {
  const w = world(300);
  const { s } = w;
  const step = what => {
    w.key(what);
    holds(w, what);
    return s.following ? 'end' : w.first();
  };
  assert.equal(step('prev'), 'r290');
  assert.equal(s.endRoom, true); // room under the end for the last message to reach the top
  assert.equal(step('prev'), 'r280');
  assert.equal(step('next'), 'r290');
  assert.equal(step('next'), 'end');
  assert.equal(s.endRoom, false);
  assert.equal(step('next'), 'end');
  assert.equal(step('prev'), 'r290');
  assert.equal(step('top'), 'r260');
  assert.equal(w.area.top, 0);
  // (26T2: the next message from the top is his first one under the top edge. It was
  // the conversation's end: "top" was no place among the messages.)
  assert.equal(step('next'), 'r260');
  assert.equal(w.area.top > 0, true);
  assert.equal(step('next'), 'r270');
  assert.equal(step('bottom'), 'end');
  for (const id of ['r290', 'r280', 'r270', 'r260']) assert.equal(step('prev'), id);
  // Before the first message drawn: a page of earlier rows, and on.
  assert.equal(step('prev'), 'r250');
  assert.deepEqual([s.limit, s.skip, w.from], [MAX_ROWS, 0, 220]);
  for (const id of ['r240', 'r230', 'r220']) assert.equal(step('prev'), id);
  assert.equal(step('prev'), 'r210');
  assert.deepEqual([s.limit, s.skip, w.from], [MAX_ROWS, 40, 180]);
  // And forward into the rows left out.
  for (const id of ['r220', 'r230', 'r240', 'r250']) assert.equal(step('next'), id);
  assert.equal(s.skip, 40);
  assert.equal(step('next'), 'r260');
  assert.equal(s.skip, 0);
  for (const id of ['r270', 'r280', 'r290']) assert.equal(step('next'), id);
  assert.equal(step('next'), 'end');
  // The message the keys stood on is not drawn any more: the walk starts over.
  step('prev');
  assert.equal(s.keyId, 'r290');
  s.holdAt(100, 5);
  w.draw();
  assert.equal(s.keyId, null);
  s.follow();
  w.draw();
  // The start of the conversation: the top is the top.
  const short = world(45);
  for (let n = 0; n < 4; n += 1) short.key('prev');
  assert.equal(short.first(), 'r10');
  short.key('prev');
  assert.equal(short.first(), 'r0');
  assert.equal(short.from, 0);
  short.key('prev');
  assert.equal(short.area.top, 0);
  assert.equal(short.s.keyId, null);
  holds(short, 'the top of the conversation');
  // No message of the person in the page that came: the top of what is drawn, and on
  // from there with the next key.
  const none = world(300);
  none.frame = (frame =>
    function quiet() {
      return frame();
    })(none.frame);
  assert.equal(none.s.key('next'), null); // past the last message: the end
  assert.equal(none.s.following, true);
});

test('scroll: "Show earlier" and "Show later" turn the page under a view that stays', () => {
  const w = world(300);
  const { s } = w;
  assert.deepEqual(s.window(300), { limit: WINDOW, skip: 0, floor: 0, until: 300 });
  w.drag(0);
  assert.equal(w.first(), 'r260');
  w.page('earlier');
  assert.deepEqual([s.limit, s.skip, w.from], [MAX_ROWS, 0, 220]);
  // (r260 stays where it stood, under the pad and the button: the rows that came
  // are over it. It went up to the edge: 26H9.)
  assert.equal(w.first(), 'r258');
  holds(w, 'earlier');
  w.drag(60); // the button half out of view
  const read = w.first();
  assert.equal(read, 'r220');
  w.page('earlier');
  assert.deepEqual([s.limit, s.skip, w.from], [MAX_ROWS, 40, 180]);
  // (r220 stays 56 px under the edge, where it stood: r219 is at the edge over it.)
  assert.equal(w.first(), 'r219');
  holds(w, 'earlier, the window slides');
  w.drag(0);
  w.page('earlier');
  assert.equal(s.skip, 80);
  assert.equal(w.first(), 'r178'); // r180 where it stood, 116 px under the edge
  // Rows that come join the ones left out.
  w.news(3);
  assert.deepEqual([s.skip, w.from], [83, 140]);
  assert.equal(w.first(), 'r178'); // r180 where it stood, 116 px under the edge
  // Forward again, each time from the bottom of what is drawn, where the button is.
  for (const left of [43, 3, 0]) {
    w.drag(1e6);
    const last = w.first();
    w.page('later');
    assert.equal(s.skip, left);
    assert.equal(w.first(), last);
    assert.equal(s.following, false);
    holds(w, 'later');
  }
  w.scroll(-1e6);
  assert.equal(s.following, true);
  // A conversation cut short (a rewind) before the row the window began at: the last
  // rows of what is left. (`skip` is worked out, never kept: it was 80 here, of 50
  // rows, and one row was drawn.)
  s.leave();
  s.start = 280;
  assert.deepEqual(s.window(50), { limit: MAX_ROWS, skip: 0, floor: 10, until: 50 });
  s.follow();
  assert.deepEqual(s.window(0), { limit: WINDOW, skip: 0, floor: 0, until: 0 });
  // Another conversation in the pane: the window's size starts over. (A slow frame no
  // longer makes it smaller: test/rows7-window.test.mjs.)
  // (26C2: `rows` says that size, `tail`; `limit` is said by the pane following the
  // end right after, main.js `sticky`, and by the frame.)
  s.limit = 16;
  s.rows();
  s.follow();
  assert.equal(s.limit, WINDOW);
  assert.equal(s.window(300).limit, WINDOW);
  // Clicked with the end in view (a pane that draws three rows): the rows come above, the
  // end stays.
  const end = world(300);
  end.s.rows(3);
  end.draw();
  assert.equal(end.from, 297);
  end.page('earlier');
  assert.equal(end.from, 257);
  assert.equal(end.s.following, true);
  holds(end, 'earlier at the end');
});

test('scroll: a find holds the view until the person moves it', () => {
  const w = world();
  const { s } = w;
  let since = s.goTo(150);
  assert.equal(s.moved(since), false);
  // What is not the person's own move leaves the find at work.
  w.news(3);
  s.reshaped();
  s.settleTick(0);
  s.holdAt(150, 5);
  s.holdAt(150, 15);
  s.saw(w.at());
  w.draw();
  assert.equal(s.moved(since), false);
  // (Its row, the 15 under it, and a child for the line of a run it may stand in.)
  assert.deepEqual(s.window(203), { limit: 17, skip: 36, floor: 150, until: 167 });
  assert.equal(s.following, false);
  for (const move of [
    () => w.wheel(10),
    () => w.drag(300),
    () => w.key('prev'),
    () => w.key('top'),
    () => w.page('earlier'),
    () => w.page('later'),
    () => s.follow(),
  ]) {
    since = s.goTo(150);
    move();
    assert.equal(s.moved(since), true);
  }
  // A find ends a walk by keys, and the keys a find's row on its way.
  s.follow();
  w.draw();
  w.key('prev');
  assert.equal(s.keyId, 'r200');
  s.goTo(150);
  assert.equal(s.keyId, null);
  assert.equal(s.bring, null);
  // Where a new search starts: the end while following, else where the last one went.
  s.follow();
  w.draw();
  assert.equal(s.anchor(203), 203);
  w.find(150, 5);
  assert.equal(s.anchor(203), 150);
});

test('scroll: a find with the end in view, and the bar closed', () => {
  // The row is among the rows drawn: it comes to the top edge, with room under the end.
  const find = (w, row) => w.find(row);
  const near = find(world(), 195);
  assert.equal(near.first(), 'r195');
  assert.equal(near.s.endHeight(VIEW), VIEW);
  assert.equal(near.away(), 20); // five rows and the end's 20 px, in a view of 500
  assert.equal(near.s.following, false);
  holds(near, 'a find near the end');
  near.s.release();
  near.draw();
  assert.equal(near.s.endHeight(VIEW), 20);
  assert.equal(near.away(), 20);
  holds(near, 'closed near the end');
  // The last row: the end is in view under it, so no "Latest"; nothing is gone after.
  const last = find(world(), 199);
  assert.equal(last.first(), 'r199');
  assert.equal(last.s.following, true);
  holds(last, 'a find on the last row');
  const asks = last.asks;
  last.news(1);
  assert.equal(last.first(), 'r199');
  assert.equal(last.asks, asks);
  last.news(4); // now the end is out of view
  assert.equal(last.s.following, false);
  holds(last, 'rows came under a find');
  // Closed with the end in view: following again, the room gone.
  const closed = find(world(), 199);
  closed.s.release();
  closed.draw();
  assert.equal(closed.s.room, false);
  assert.equal(closed.asked.at(-1), closed.names.length - 1);
  holds(closed, 'closed at the end');
  // A walk by keys keeps its room.
  const walk = find(world(), 199);
  walk.key('prev');
  walk.s.release();
  assert.equal(walk.s.endRoom, true);
  // Its row started the window: the window stays when the bar closes away from the end
  // (the view would move otherwise), and any of the usual ways lets go of it.
  const w = world();
  const { s } = w;
  for (const leave of [() => w.page('earlier'), () => (s.follow(), w.draw()), () => w.scroll(-1e6)]) {
    w.heights.clear();
    w.find(150, 100); // every row under it is drawn: its bottom is the end
    assert.equal(s.following, false);
    s.release();
    w.draw();
    // (It is the find's no longer, `floor`, and begins where it did, `start`.)
    assert.deepEqual([s.start, s.floor, s.skip], [150, null, 0]);
    leave();
    assert.equal(s.floor, null);
    s.follow();
    w.draw();
  }
  // A floor at or past the rows drawn holds nothing.
  s.goTo(20);
  s.holdAt(20, 5);
  assert.equal(s.window(10).floor, 0);
});

test('scroll: the end is asked for only while following, and again while rows settle', () => {
  const s = new Scroll();
  s.window(200);
  // The first frame, a frame that differs, and one that does not.
  assert.deepEqual(s.drew('a'), { ask: true, settle: true, check: false, redraw: false });
  assert.deepEqual(s.drew('a'), { ask: false, settle: false, check: false, redraw: false });
  assert.deepEqual(s.drew('b'), { ask: true, settle: true, check: false, redraw: false });
  // The settle timer: started once, fires until a second after the rows last changed.
  assert.equal(s.settleSoon(1000), true);
  assert.equal(s.settleSoon(1100), false);
  assert.deepEqual(s.settleTick(1190), { redraw: true, again: true });
  // The frame the timer asked for goes to the end and does not start the timer over.
  assert.deepEqual(s.drew('b'), { ask: true, settle: false, check: false, redraw: false });
  assert.deepEqual(s.settleTick(2100), { redraw: true, again: false });
  assert.equal(s.settleSoon(3000), true);
  // News while following asks for the end even if the frame looks the same.
  s.drew('b');
  s.news();
  assert.deepEqual(s.drew('b'), { ask: true, settle: true, check: false, redraw: false });
  // A fold was clicked: nothing is asked until the layout has said where that leaves the
  // view, whatever came before.
  s.news();
  s.reshaped();
  assert.deepEqual(s.drew('c'), { ask: false, settle: false, check: true, redraw: false });
  // Away from the end: nothing asks.
  s.rest(1e9);
  s.leave();
  s.news();
  assert.deepEqual(s.settleTick(3100), { redraw: false, again: true });
  assert.deepEqual(s.settleTick(4100), { redraw: false, again: false });
  // (A frame that differs asks for a look at where it leaves the view.)
  assert.deepEqual(s.drew('d'), { ask: false, settle: false, check: true, redraw: false });
  assert.deepEqual(s.drew('d'), { ask: false, settle: false, check: false, redraw: false });
  s.follow();
  assert.deepEqual(s.drew('d'), { ask: true, settle: true, check: false, redraw: false });
  // Text that grew after its frame: the layout says so, and the end is gone after.
  const w = world();
  const asks = w.asks;
  w.heights.set('r199', 400);
  w.s.view(VIEW);
  w.area.layout(
    w.area.heights.map((h, n) => (n === w.names.length - 2 ? 400 : h)),
    []
  );
  w.area.heights.forEach((h, n) => w.s.sized(n, h));
  assert.deepEqual(w.s.laid(), { redraw: true, check: false });
  w.draw();
  assert.equal(w.asks, asks + 1);
  holds(w, 'text grew');
});

// (`shown`: the window a pane was told to draw, as its props may say: a small one too.)
for (const shown of [WINDOW, 16]) test(`scroll: whatever is done in whatever order, the same things hold (a window of ${shown} rows)`, () => {
  // A walk of 20,000 steps from a seed: no clock, no Math.random.
  let seed = 12345;
  const rnd = n => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  // Some rows are long text, laid out short for a pass whenever the rows drawn change.
  const w = world(200, undefined, true);
  for (let i = 3; i < 400; i += 11) w.heights.set(`r${i}`, 700 + 100 * (i % 6));
  w.s.rows(shown);
  w.draw();
  const { s } = w;
  const find = () => w.find(rnd(w.count), rnd(20));
  const steps = [
    ['follow', () => (s.follow(), w.draw())],
    ['wheel', () => w.wheel((rnd(2) ? 1 : -1) * rnd(900))],
    ['wheel', () => w.wheel((rnd(2) ? 1 : -1) * rnd(40))],
    ['wheel far', () => w.wheel(rnd(2) ? 1e7 : -1e7)],
    ['drag', () => w.drag(rnd(3) ? rnd(9000) : 1e7)],
    ['key', () => w.key(['prev', 'prev', 'next', 'top', 'bottom'][rnd(5)])],
    ['key', () => w.key(['prev', 'prev', 'next'][rnd(3)])],
    ['page', () => w.page(rnd(2) ? 'earlier' : 'later')],
    ['find', find],
    ['close', () => (s.release(), w.draw())],
    ['news', () => {
      // Rows that come under a view that is elsewhere leave it on what is read.
      const read = s.following ? null : w.place();
      w.news(1 + rnd(6));
      if (read) assert.deepEqual(w.place(), read, 'rows came');
    }],
    ['fold', () => {
      const rows = w.names.filter(Boolean);
      w.fold(rows[rnd(rows.length)], [30, 100, 250, 1200][rnd(4)]);
    }],
    // (A frame nobody asked for: the app draws for reasons of its own. Nothing makes
    // the window smaller in the middle of things any more; a step that did stood here,
    // and with a plain frame in its place the walk came to a view the pane believed to
    // be elsewhere, at step 9237: see the test under this one.)
    ['draw', () => w.draw()],
    ['settle', () => (s.settleTick(rnd(5000)).redraw ? w.draw() : w)],
    ['move', () => w.move()],
    ['burst', () =>
      w.burst(Array.from({ length: 1 + rnd(5) }, () => (rnd(3) ? (rnd(2) ? 1 : -1) * rnd(300) : 'move')))],
    ['rewind', () => {
      if (rnd(40)) return;
      w.count = Math.max(1, w.count - rnd(30));
      s.follow();
      w.draw();
    }],
  ];
  const done = [];
  for (let n = 0; n < 20000; n += 1) {
    const [name, step] = steps[rnd(steps.length)];
    done.push(name);
    step();
    holds(w, `step ${n}: ${done.slice(-8).join(', ')}`);
  }
});

// 5F1. One turn of the wheel leaves a trail: where the view was and where the turn was
// taken to lead, for the next pointer event to say how far a turn goes here. A layout
// that pulls the view back in between, with no pointer event and nothing sent (a page
// turned by the keys under long text: the row that was read is no longer drawn, and the
// text's short pass leaves the view where the shorter content ended), made that event
// show the view at a place the turn never led to. Where that place looked like a turn
// of another length, the pane took it for the wheel: every turn after that was believed
// to go another way than it did, until two events in a row put it right.
test('scroll: a view the layout pulled back after one turn of the wheel does not teach the pane a wrong wheel', () => {
  const w = world(200, undefined, true);
  for (let i = 3; i < 200; i += 11) w.heights.set(`r${i}`, 700 + 100 * (i % 6));
  w.draw();
  const { s, area } = w;
  // A find far back: rows 60 to 99 are drawn, and a hundred newer ones are left out.
  w.find(60, 39);
  assert.deepEqual([w.from, w.skip], [60, 99]);
  // The scrollbar, then one turn of the wheel down.
  w.drag(3226);
  holds(w, 'dragged');
  const scale = s.scale;
  w.wheel(-200);
  holds(w, 'one turn');
  assert.deepEqual(
    s.trail.map(t => Math.round(t.top)),
    [3226, 3474],
    'the turn is remembered until the next look'
  );
  // The keys turn the page: rows 100 to 139, none of them the row that was read. Their
  // long texts are laid out short for a pass, and the kit pulls the view back inside
  // that: 150 px under where the turn began, as a turn of 0.75 px for each px named
  // would have left it.
  // ("Show later" turned it: it keeps the rows that were read now, 26B3. The page
  // that is replaced whole is a find's.)
  s.holdAt(100, 38);
  w.draw();
  assert.deepEqual([w.from, w.skip], [100, 60]);
  assert.equal(area.top, 3376, 'pulled back, and left there');
  holds(w, 'the page turned');
  // The next turn goes as far as every turn here does.
  w.wheel(-40);
  assert.equal(s.scale, scale, 'the wheel is taken to go as far as before');
  holds(w, 'the next turn');
  w.wheel(25);
  holds(w, 'and the one after');
});

// "Latest" floats over the rows. A click goes to everything under the pointer, front
// first, until one of them stops it: here a "Show later" line is under the button.
test('wired: a click on "Latest" is not heard by the line under it', async () => {
  const d = drive(conversation(123, { words: { 10: 'needle one', 72: 'needle two' } }));
  await d.command('find:needle');
  d.run(1500);
  await d.command('find:next');
  d.run(1500);
  await d.command('find:close');
  d.run(500);
  assert.equal(d.seen.latest, true);
  assert.ok(d.seen.later > 0, 'newer rows are left out');
  const key = d.v.key;
  let stopped = false;
  const cx = Object.create(d.cx);
  cx.stop_propagation = () => {
    stopped = true;
  };
  // The click goes to the button first, and on to the line under it unless the button
  // stopped it.
  const later = d.seen.after(`${key}-later`, 'on_click')[0];
  d.seen.after(`${key}-latest`, 'on_click')[0]({}, cx);
  if (!stopped) later({}, cx);
  d.draw();
  d.run(1500);
  assert.equal(d.atEnd(), true, 'the line under the button turned the page');
  assert.equal(d.seen.latest, false);
  // The press is the button's alone too (a row under it would start a selection).
  d.wheel(200);
  stopped = false;
  const [button, press] = d.seen.after(`${key}-latest`, 'on_mouse_down') ?? [];
  press?.({}, cx);
  assert.deepEqual([button, stopped], ['left', true]);
});

// -- what one broken line left green (tools/reviews/mutations-pass3.tsv) --------------------

test('scroll: "Show earlier" has the row that was read at the top edge in the very next frame', () => {
  const w = world(300);
  const { s } = w;
  w.scroll(337);
  const read = w.place();
  assert.deepEqual(read, { id: 'r291', into: 83 });
  s.page('earlier');
  // One frame and its layout: forty rows came above, and the view is not left on the
  // row that now lies where the one read was.
  w.frame();
  assert.equal(w.first(), read.id);
  assert.equal(w.from, 220);
  w.draw();
  assert.deepEqual(w.place(), read);
  holds(w, 'earlier, read in the middle of a row');
});

test('scroll: rows that come while a find keeps the view are drawn under the others, and past a frame they are left out', () => {
  const s = new Scroll();
  s.window(200);
  s.holdHere(); // a find's row among the rows drawn: the end in view still, and kept
  assert.deepEqual([s.following, s.kept], [true, true]);
  // No row leaves the top of what is drawn, though the view follows.
  // (The window begins where it began, row 160, and holds what a frame can draw.)
  assert.deepEqual(s.window(203), { limit: MAX_ROWS, skip: 0, floor: 160, until: 203 });
  // More than a frame can draw: the newest are left out, and that is not following.
  assert.deepEqual(s.window(250), { limit: MAX_ROWS, skip: 10, floor: 160, until: 240 });
  assert.deepEqual([s.following, s.latest], [false, true]);
  // Following with nothing in the way, the window moves on with the end.
  const free = new Scroll();
  free.window(200);
  assert.deepEqual(free.window(203), { limit: WINDOW, skip: 0, floor: 0, until: 203 });
  assert.equal(free.following, true);
});

test('scroll: a page turned back past what a frame draws leaves the newest rows out, and the end with them', () => {
  const s = new Scroll();
  s.rows(MAX_ROWS);
  s.window(300);
  assert.equal(s.following, true);
  s.turn('earlier');
  assert.deepEqual([s.skip, s.following, s.latest], [WINDOW, false, true]);
});

// A view at the end of 5000 px of rows, as a pointer event says it; `room`: with a view's
// height of room under the end (a find's row, the keys), which is not counted.
const atTheEnd = (room = 0) => ({ top: 4500, total: 5000 + room, viewH: VIEW });

test('scroll: at the end, the wheel turned down lets go of what a find kept; turned up it does not', () => {
  const kept = () => {
    const s = new Scroll();
    s.window(100);
    s.holdHere();
    s.endHeight(VIEW);
    return s;
  };
  const down = kept();
  down.wheel(-10, atTheEnd(down.extra));
  assert.deepEqual([down.room, down.following, down.kept], [false, true, false]);
  // Up by less than counts as leaving the end: the room stays, the view is the find's.
  const up = kept();
  up.wheel(1, atTheEnd(up.extra));
  assert.deepEqual([up.room, up.following, up.kept], [true, true, true]);
});

test('scroll: a view that will not stay where the person reads is put back four times, then left', () => {
  const s = new Scroll();
  s.window(100);
  s.leave();
  // Four rows of 100 px in a view of 100: the person reads the third, the view is at the first.
  s.names = ['a', 'b', 'c', 'd'];
  s.marks = s.names; // where a place is read
  s.heights = [100, 100, 100, 100];
  s.total = 400;
  s.viewH = 100;
  s.spot = { id: 'c', into: 0 };
  let put = 0;
  while (s.keep() && put < 20) {
    assert.deepEqual(s.bring, { id: 'c', into: 0 });
    s.bring = null; // the frame took it there, and the layout pulled the view back
    put += 1;
  }
  assert.equal(put, 4);
  // Where the view is now is the place.
  assert.deepEqual(s.spot, { id: 'a', into: 0 });
  assert.equal(s.keep(), false);
});

test('scroll: the find bar closed during a walk by keys leaves the walk its message and its room', () => {
  // The last row is the person's: at the top edge it has the end right under it.
  const w = world(191);
  const { s } = w;
  w.key('prev');
  assert.deepEqual([s.keyId, w.first()], ['r190', 'r190']);
  s.release();
  w.draw();
  assert.deepEqual([s.keyId, s.endRoom, w.first()], ['r190', true, 'r190']);
});

test('scroll: a move of the mouse at the end follows again only once the layout is done', () => {
  const s = new Scroll();
  s.window(100);
  s.leave();
  s.reshaped(); // a fold was clicked: where that leaves the view is not known yet
  assert.equal(s.saw(atTheEnd()), false);
  assert.equal(s.following, false);
  s.rest(1e9);
  // (`rest` saw the end itself; away again, a move says it.)
  s.leave();
  assert.equal(s.saw(atTheEnd()), true);
  assert.equal(s.following, true);
});

test('scroll: a button let go over the rows says where the view is, as a move does', () => {
  const s = new Scroll();
  s.window(100);
  s.leave();
  s.look(atTheEnd());
  assert.equal(s.dropped(atTheEnd()), true);
  assert.equal(s.following, true);
});

test('scroll: a press on the scrollbar says that "Latest" came only when it did', () => {
  const s = new Scroll();
  s.window(100);
  assert.equal(s.grab(atTheEnd()), true);
  assert.deepEqual([s.following, s.grabbed], [false, true]);
  s.dropped(null);
  assert.equal(s.grab(atTheEnd()), false); // it was there already
});
