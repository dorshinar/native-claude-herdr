// tools/test.sh node test/scroll26b-keys.test.mjs
// 26T2: the previous- and next-message keys go by where he READS: the message that comes
// to the top edge is the nearest of his above the view's top edge, or below it. (At the
// end, with none of his messages at the top edge, he reads the end: the previous one is
// his last, and there is no next.) The walk asked only that a press changed something;
// asked where the press lands (test/stubs/scroll26-walk.mjs, clause KN), it found three
// ways to land elsewhere:
//   - the keys had put a message at the top edge, he turned the wheel some screens up,
//     and "previous" went to the message before the KEYS' one: down, past what he read;
//   - with the keys on no message "next" went to the conversation's END, past every
//     message of his under the view (after the top key; after the wheel);
//   - on a page with none of his messages and newer rows left out, "next" went to the
//     end too, past the messages of the pages between.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';

const { Scroll, TOP } = await import('../mod/scroll.js');

// px from the view's top edge down to a row; null when it is not drawn.
const yOf = (d, id) => {
  const child = d.v.pos.names.indexOf(id);
  return child < 0 ? null : d.area.topOf(child) - d.area.top;
};
const press = async (d, what) => {
  await d.command(`scroll:${what}`);
  d.run(500);
  d.draw();
  d.run(300);
};
// His messages among the rows drawn, each with where it stands.
const mine = d =>
  d.v.pos.names
    .filter(id => id && id.startsWith('u'))
    .map(id => ({ id, y: yOf(d, id) }));
// A conversation of `n` rows, his messages at the rows named.
const talk = (n, at) =>
  Array.from({ length: n }, (_, i) =>
    at.includes(i)
      ? {
          id: `u${i}`,
          kind: 'user',
          rev: 1,
          uuid: `uuid-${i}`,
          text: `question ${i}`,
        }
      : { id: `a${i}`, kind: 'text', rev: 1, text: `answer ${i}` }
  );

test('26T2: after the keys and a turn of the wheel some screens up, "previous" goes to the nearest message above where he reads, not to the one before the keys’', async () => {
  const d = drive(conversation(200));
  d.run(2000);
  await press(d, 'prev');
  assert.equal(yOf(d, 'u190'), 0, 'the keys: his last message at the top edge');
  d.scroll(2450);
  d.run(500);
  const above = mine(d).filter(m => m.y < -1);
  const want = above.at(-1).id;
  assert.notEqual(
    want,
    'u180',
    'he reads further up than the message before the keys’'
  );
  await press(d, 'prev');
  assert.equal(
    yOf(d, want),
    0,
    `${want}, the nearest above, is at the top edge`
  );
  // And on from there, one message at a time, both ways.
  const before = `u${Number(want.slice(1)) - 10}`;
  await press(d, 'prev');
  assert.equal(yOf(d, before), 0);
  await press(d, 'next');
  assert.equal(yOf(d, want), 0);
  void d.v.close(d.cx);
});

test('26T2: after the top key, "next" goes to his first message under the top edge, and on from there (it went to the end)', async () => {
  const d = drive(conversation(200));
  d.run(2000);
  await press(d, 'top');
  assert.equal(d.area.top, 0);
  const first = mine(d).find(m => m.y > 1).id;
  await press(d, 'next');
  assert.equal(d.atEnd(), false, 'not at the conversation’s end');
  assert.equal(yOf(d, first), 0, `${first} is at the top edge`);
  await press(d, 'next');
  assert.equal(yOf(d, `u${Number(first.slice(1)) + 10}`), 0);
  void d.v.close(d.cx);
});

test('26T2: after the wheel, "next" goes to the nearest message under the top edge (it went to the end)', async () => {
  const d = drive(conversation(200));
  d.run(2000);
  d.scroll(2450);
  d.run(500);
  const want = mine(d).find(m => m.y > 1).id;
  await press(d, 'next');
  assert.equal(d.atEnd(), false, 'not at the conversation’s end');
  assert.equal(
    yOf(d, want),
    0,
    `${want}, the nearest below, is at the top edge`
  );
  void d.v.close(d.cx);
});

test('26T2: "next" from a page that holds none of his messages, newer rows left out: the page turns and his next message comes to the top edge (it went to the end, past it)', async () => {
  const d = drive(talk(300, [0, 150, 270]));
  d.run(2000);
  // Up by the keys, a page at a time, to his message at row 150.
  for (let n = 0; n < 6 && yOf(d, 'u150') !== 0; n += 1) await press(d, 'prev');
  assert.equal(yOf(d, 'u150'), 0);
  // Down again: pages with none of his messages, then the one at row 270.
  let presses = 0;
  while (yOf(d, 'u270') !== 0 && presses < 8) {
    await press(d, 'next');
    presses += 1;
    assert.equal(
      d.atEnd(),
      false,
      `press ${presses}: at the conversation’s end, past his message at row 270`
    );
  }
  assert.equal(yOf(d, 'u270'), 0, 'his next message is at the top edge');
  // Past his last message: the end.
  await press(d, 'next');
  assert.equal(d.atEnd(), true);
  void d.v.close(d.cx);
});

test('26T2: at the end the previous one is his last message, as ever; with one of his at the top edge, the one before that', async () => {
  const d = drive(conversation(200));
  d.run(2000);
  assert.equal(d.atEnd(), true);
  await press(d, 'prev');
  assert.equal(yOf(d, 'u190'), 0);
  // He wheels a message of his to the top edge himself: the key goes on from it.
  d.scroll(1000);
  d.run(500);
  assert.equal(yOf(d, 'u180'), 0);
  await press(d, 'prev');
  assert.equal(yOf(d, 'u170'), 0);
  d.scroll(1000);
  d.run(500);
  assert.equal(yOf(d, 'u160'), 0);
  await press(d, 'next');
  assert.equal(yOf(d, 'u170'), 0);
  // "Next" at the end: nothing more.
  await press(d, 'bottom');
  await press(d, 'next');
  assert.equal(d.atEnd(), true);
  assert.equal(d.seen.latest, false);
  void d.v.close(d.cx);
});

// A full page (all a frame can draw), then a page turned by the keys: the rows at the
// page's other end go behind "Show later" or "Show earlier", and with them the message
// the walk came from. (The walk went on from THAT message, by its name: gone from the
// page, the keys found "no message": "previous" went to the page's top, past his
// nearest message; "next" went to the conversation's end, past it. The walk's KN, seed
// 42 of the first mix.)
test('26T2: "previous" from a full page with none of his messages above the view: the page turns and his nearest message above comes to the top edge, though the one the walk came from left the page', async () => {
  const d = drive(talk(300, [0, 100, 215, 290]));
  d.run(2000);
  d.scroll(100000);
  d.run(500);
  d.click('earlier');
  d.run(500);
  d.scroll(100000);
  d.run(500);
  assert.equal(d.seen.earlier, 220, 'the page: rows 220 to 299, all a frame can draw');
  assert.equal(yOf(d, 'u215'), null);
  assert.ok(yOf(d, 'u290') > 0, 'his only message on the page is under the view');
  await press(d, 'prev');
  assert.equal(yOf(d, 'u215'), 0, 'his nearest message above is at the top edge');
  void d.v.close(d.cx);
});

test('26T2: "next" from a full page with none of his messages under the view, newer rows left out: the page turns and his nearest message below comes to the top edge, not the conversation’s end', async () => {
  const d = drive(talk(300, [0, 100, 215, 290]));
  d.run(2000);
  // Up by the keys to his message at row 215: the page is rows 180 to 259.
  for (let n = 0; n < 6 && yOf(d, 'u215') !== 0; n += 1) await press(d, 'prev');
  assert.equal(yOf(d, 'u215'), 0);
  assert.ok(d.seen.later > 0, 'newer rows are left out');
  // He reads on, past it, to the page's last rows.
  d.scroll(-100000);
  d.run(500);
  assert.ok(yOf(d, 'u215') < -1, 'his message is above the view');
  await press(d, 'next');
  assert.equal(d.atEnd(), false, 'not at the conversation’s end, past his message at row 290');
  assert.equal(yOf(d, 'u290'), 0, 'his nearest message below is at the top edge');
  void d.v.close(d.cx);
});

test('26T2: "next" past the last message drawn, from a page that keeps his earlier ones as it turns: the first one AFTER the rows it held, not one he read past', async () => {
  const d = drive(talk(300, [0, 200, 250, 290]));
  d.run(2000);
  for (let n = 0; n < 6 && yOf(d, 'u200') !== 0; n += 1) await press(d, 'prev');
  assert.equal(yOf(d, 'u200'), 0);
  assert.ok(yOf(d, 'u250') > 0, 'the page holds his next message too');
  assert.ok(d.seen.later > 0, 'newer rows are left out');
  // He reads on past both, to the page's last rows.
  d.scroll(-100000);
  d.run(500);
  assert.ok(yOf(d, 'u250') < -1);
  await press(d, 'next');
  assert.equal(yOf(d, 'u290'), 0, 'his next message is at the top edge');
  void d.v.close(d.cx);
});

test('26T2: the walk waits for a frame its time cut short: the page that came is not drawn yet, and the keys do not take that for "none of his messages here"', () => {
  const ids = (from, to) => Array.from({ length: to - from }, (_, i) => `r${from + i}`);
  const users = (from, to) =>
    ids(from, to).flatMap((id, i) => ((from + i) % 10 === 0 ? [i] : []));
  // Rows 260 to 299 drawn, his first message of them at the top edge: the one before
  // it is a page away.
  const stood = () => {
    const pos = new Scroll();
    pos.window(300);
    pos.keyRow({ users: users(260, 300), ids: ids(260, 300), from: 260 });
    pos.leave();
    pos.children(42, [null, ...ids(260, 300), null]);
    pos.view(500);
    for (let i = 0; i < 42; i += 1) pos.sized(i, i === 0 ? 16 : i === 41 ? 20 : 100);
    pos.laid(0);
    pos.look({ top: 16, total: 4036, viewH: 500 });
    return pos;
  };
  const s = stood();
  assert.equal(s.key('prev'), null);
  assert.equal(s.window(300).floor, 220, 'the page turned');
  // The first frame of it is cut short: its newest rows, none of his messages before
  // the page that was.
  assert.equal(
    s.keyRow({ users: users(280, 300), ids: ids(280, 300), from: 280, cut: true }),
    -1,
    'not the page’s top'
  );
  assert.equal(s.keyId, null);
  // The frame that draws the page: his message before the rows the page held.
  const whole = { users: users(220, 300), ids: ids(220, 300), from: 220 };
  assert.equal(s.keyRow(whole), ids(220, 300).indexOf('r250'));
  assert.equal(s.keyId, 'r250');
  // A frame cut short eight times over is not waited for: the page's top.
  const t = stood();
  t.key('prev');
  const cut = { users: [], ids: ids(290, 300), from: 290, cut: true };
  let last = -1;
  let frames = 0;
  while (last === -1 && frames < 20) {
    t.window(300);
    last = t.keyRow(cut);
    frames += 1;
  }
  assert.equal(last, TOP);
  assert.equal(frames, 9);
});

test('26T6: the top key lets go of the message the keys were on: no room is kept under the end, and at the end the view goes with the rows that come', async () => {
  // (The fault the oracle's strict sentence caught and no walk of the suite finds.)
  const d = drive(conversation(4));
  d.run(2000);
  assert.equal(d.atEnd(), true, 'four rows: all of it is in view');
  await press(d, 'prev');
  assert.equal(d.v.pos.kept, true, 'the keys hold his message');
  await press(d, 'top');
  assert.equal(d.v.pos.kept, false, 'nothing holds the view');
  assert.equal(d.seen.end, 20, 'no room under the end');
  assert.equal(d.atEnd(), true);
  for (let n = 0; n < 8; n += 1) {
    d.news([{ id: `more${n}`, kind: 'text', rev: 1, text: `answer ${n}` }]);
    d.run(500);
    assert.equal(d.atEnd(), true, `after ${n + 1} rows more the end is in view`);
  }
  void d.v.close(d.cx);
});
