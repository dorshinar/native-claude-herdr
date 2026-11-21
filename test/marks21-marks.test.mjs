// tools/test.sh node test/marks21-marks.test.mjs
// mod/boxmarks.js (11H2): the places that ride the box's text, in one coordinate system,
// moved across every edit by one function. Tables: an edit, and where each place is after.
import assert from 'node:assert/strict';
import test from 'node:test';

const { BoxMarks, applied, edit, moved, ownLines, wholeLines } = await import('../mod/boxmarks.js');

// The marks as "uuid:the words they stand on", so that a table reads as text.
const copies = m => m.copies.map(c => `${c.uuid}:${m.text.slice(c.at, c.end)}`);
// Marks with a copy on each line that is named: 'a=first one' is a copy, 'typed' is not.
function box(...lines) {
  const m = new BoxMarks();
  const typed = lines.filter(l => !/^\w=/.test(l)).join('\n');
  m.read(typed, true);
  const named = lines.filter(l => /^\w=/.test(l)).map(l => ({ uuid: l[0], text: l.slice(2) }));
  if (named.length) m.above(named);
  m.taken();
  return m;
}

test('an edit read from two texts is the splice that makes the one of the other', () => {
  for (const [before, now, at, del, ins] of [
    ['', 'abc', 0, 0, 'abc'],
    ['abc', '', 0, 3, ''],
    ['one\ntwo', 'one\nand two', 4, 0, 'and '],
    ['one\ntwo', 'one two', 3, 1, ' '],
    ['aaa', 'aaaa', 3, 0, 'a'],
    ['one\ntwo\nthree', 'one\nthree', 5, 4, ''], // (what both begin with is taken as long as it goes)
  ]) {
    const e = edit(before, now);
    assert.deepEqual([e.at, e.del, e.ins], [at, del, ins], `${JSON.stringify(before)} → ${JSON.stringify(now)}`);
    assert.equal(applied(before, e), now);
  }
});

test('a place across an edit: before it as it was, behind it as much further on, inside what went at its start', () => {
  for (const [e, place, after] of [
    [{ at: 4, del: 0, ins: 'xy' }, 2, 2],
    [{ at: 4, del: 0, ins: 'xy' }, 4, 4], // right at an insertion: before it
    [{ at: 4, del: 0, ins: 'xy', pushes: true }, 4, 6], // …or pushed behind it, where the splice says so
    [{ at: 4, del: 0, ins: 'xy' }, 5, 7],
    [{ at: 4, del: 3, ins: '' }, 4, 4],
    [{ at: 4, del: 3, ins: '' }, 6, 4], // inside what went
    [{ at: 4, del: 3, ins: '' }, 7, 4],
    [{ at: 4, del: 3, ins: '' }, 9, 6],
    [{ at: 4, del: 3, ins: 'abcde' }, 9, 11],
  ])
    assert.equal(moved(e, place), after, JSON.stringify([e, place]));
});

test('lines of their own, and words on lines of their own', () => {
  assert.equal(ownLines('one\ntwo\nthree', 4, 7), true);
  assert.equal(ownLines('one\ntwo\nthree', 4, 6), false);
  assert.equal(ownLines('one\ntwo', 0, 3), true);
  assert.equal(ownLines('one two', 0, 3), false);
  assert.equal(wholeLines('look at the token count', 'ok'), false);
  assert.equal(wholeLines('ok\nlook at the token count', 'ok'), true);
  assert.equal(wholeLines('first\nok', 'ok'), true);
  assert.equal(wholeLines('anything', ''), false);
});

test('lines put above: each is its message\'s copy, the words under them and every place in those move on', () => {
  const m = new BoxMarks('my draft');
  const landing = m.lands({ start: 3, end: 3 });
  const e = m.above([
    { uuid: 'a', text: 'first one' },
    { uuid: null, text: 'no name' },
    { uuid: 'b', text: 'second\nmessage' },
  ]);
  assert.equal(m.text, 'first one\nno name\nsecond\nmessage\nmy draft');
  assert.deepEqual(copies(m), ['a:first one', 'b:second\nmessage']);
  assert.equal(m.text.slice(0, landing.start), 'first one\nno name\nsecond\nmessage\nmy ', 'a paste lands where its key found the cursor');
  assert.equal(moved(e, 0), m.text.indexOf('my draft'), 'the cursor at the start of his words stays there');
  assert.deepEqual(m.taken(), e, 'the splice is known once');
  assert.equal(m.taken(), null);
});

test('lines put above an empty box, and a line without words', () => {
  const m = new BoxMarks('');
  m.above([{ uuid: 'a', text: 'first one' }]);
  assert.equal(m.text, 'first one');
  assert.deepEqual(copies(m), ['a:first one']);
  const e = m.above([{ uuid: 'f', text: '' }]);
  assert.equal(m.text, 'first one', 'a message of files alone puts in no line');
  assert.equal(e.ins, '');
  assert.deepEqual(copies(m), ['a:first one']);
});

test('messages the log gave back go under those that came before them and above the rest', () => {
  const m = new BoxMarks('his draft');
  m.above([{ uuid: 'a', text: 'first one' }], m.came, true);
  assert.equal(m.came, 'first one'.length);
  m.above([{ uuid: 'b', text: 'second one' }], m.came, true);
  assert.equal(m.text, 'first one\nsecond one\nhis draft');
  assert.equal(m.text.slice(0, m.came), 'first one\nsecond one');
  assert.deepEqual(copies(m), ['a:first one', 'b:second one']);
  // …and where they are all there is: behind them, the cursor at their end stays there.
  const only = new BoxMarks('');
  only.above([{ uuid: 'a', text: 'first one' }], 0, true);
  const e = only.above([{ uuid: 'b', text: 'second one' }], only.came, true);
  assert.equal(only.text, 'first one\nsecond one');
  assert.equal(only.came, only.text.length);
  assert.equal(moved(e, 'first one'.length), 'first one'.length);
});

test('a copy of the same message put in again has one mark: the new one', () => {
  const m = box('a=first one', 'typed');
  m.above([{ uuid: 'a', text: 'first one' }]);
  assert.equal(m.text, 'first one\nfirst one\ntyped');
  assert.deepEqual(m.copies, [{ uuid: 'a', at: 0, end: 9 }]);
});

test('a copy cut out: its lines and the line break that set them apart, the rest moves up', () => {
  for (const [lines, uuid, text, left, cursor] of [
    [['a=first one', 'b=second one', 'typed'], 'a', 'second one\ntyped', ['b:second one'], ['first one\nsecond one\nty', 'second one\nty']],
    [['a=first one', 'b=second one', 'typed'], 'b', 'first one\ntyped', ['a:first one'], ['first one\nsecond one\nty', 'first one\nty']],
    [['a=first one', 'b=second one'], 'b', 'first one', ['a:first one'], ['first one\nsec', 'first one']],
    [['a=first one'], 'a', '', [], ['first', '']],
  ]) {
    const m = box(...lines);
    const landing = m.lands({ start: cursor[0].length, end: cursor[0].length });
    const e = m.cut(m.copyOf(uuid));
    assert.equal(m.text, text);
    assert.deepEqual(copies(m), left);
    assert.equal(m.text.slice(0, moved(e, cursor[0].length)), cursor[1], 'the cursor');
    assert.equal(landing.start, moved(e, cursor[0].length), 'a paste under way lands where the cursor is');
  }
});

test('what stands in the text that is no named copy', () => {
  assert.equal(box('a=first one', 'b=second one', 'typed').rest, 'typed');
  assert.equal(box('typed only').rest, 'typed only');
  assert.equal(box('a=first one').rest, '');
  const m = box('a=first one', 'typed');
  m.read('above\nfirst one\ntyped', true);
  assert.equal(m.rest, 'above\ntyped');
  m.read('above\nfirst one', true);
  assert.equal(m.rest, 'above\n');
  // A line that came back under no name is nobody's copy: it is words of the box.
  const came = new BoxMarks('');
  came.above([{ uuid: null, text: 'no name' }], 0, true);
  assert.equal(came.rest, 'no name');
  assert.equal(came.came, 7);
});

test('a token that took another number inside a copy leaves it that copy, and what stands behind moves', () => {
  const m = box('a=[Pasted text #1 +20 lines]', 'b=second one', 'typed');
  m.renumbered(0, '[Pasted text #1 +20 lines]'.length, '[Pasted text #12 +20 lines]');
  assert.equal(m.text, '[Pasted text #12 +20 lines]\nsecond one\ntyped');
  assert.deepEqual(copies(m), ['a:[Pasted text #12 +20 lines]', 'b:second one']);
});

test('the person changed a character inside a copy\'s lines: it is his words; the other copies stay', () => {
  for (const now of [
    'first one\nsecond one!\ntyped',
    'first one\nSecond one\ntyped',
    'first one\nsecond  one\ntyped',
    'first one\nsecond\ntyped',
    'first one\nsecond one typed', // (the line break under it taken out)
  ]) {
    const m = box('a=first one', 'b=second one', 'typed');
    m.read(now, true);
    assert.deepEqual(copies(m), ['a:first one'], JSON.stringify(now));
  }
});

test('11H3: a line typed under or above a copy, or between two, leaves each its copy; written on at either end of its lines, it is his', () => {
  for (const [now, left] of [
    ['first one\nsecond one\ntyped\nand a new last line', ['a:first one', 'b:second one']],
    ['a new first line\nfirst one\nsecond one\ntyped', ['a:first one', 'b:second one']],
    ['first one\nbetween them\nsecond one\ntyped', ['a:first one', 'b:second one']],
    ['first one\n\nsecond one\ntyped', ['a:first one', 'b:second one']],
    ['x first one\nsecond one\ntyped', ['b:second one']],
    ['first one and more\nsecond one\ntyped', ['b:second one']],
    ['first one\nysecond one\ntyped', ['a:first one']],
    ['first onesecond one\ntyped', []],
  ]) {
    const m = box('a=first one', 'b=second one', 'typed');
    m.read(now, true);
    assert.deepEqual(copies(m), left, JSON.stringify(now));
  }
  // …and a lone copy with the line break Enter writes at its end.
  const lone = box('a=first one');
  lone.read('first one\n', true);
  assert.deepEqual(copies(lone), ['a:first one']);
  assert.equal(lone.were, null);
});

test('11H3: what the log gave back, as it came: said by the marks', () => {
  const m = new BoxMarks('his draft');
  m.above([{ uuid: 'a', text: 'first one' }], 0, true);
  m.above([{ uuid: 'b', text: 'second one' }], m.came, true);
  assert.equal(m.came, 20);
  m.read('first one\nsecond one\nhis draft\nand a line', true);
  assert.equal(m.came, 20, 'typed below');
  m.read('first one\nsecond one!\nhis draft\nand a line', true);
  assert.equal(m.came, 9, 'the second is his words: the first still stands as it came');
  m.read('first one\nsecond one\nhis draft\nand a line', true);
  assert.equal(m.came, 20, 'his undo');
  m.read('above\nfirst one\nsecond one\nhis draft\nand a line', true);
  assert.equal(m.came, 0, 'they no longer stand at the start');
  // A copy that came back another way above them: the next go above it.
  const n = new BoxMarks('');
  n.above([{ uuid: 'a', text: 'first one' }], 0, true);
  n.above([{ uuid: 'f', text: 'failed send' }]);
  assert.equal(n.came, 0);
});

test('…and his undo to the very text brings the mark back, once', () => {
  const m = box('a=first one', 'typed');
  const before = m.text;
  assert.deepEqual(m.read('first one, now\ntyped', true), []);
  assert.deepEqual(copies(m), []);
  m.read('first one, now\ntyped more', true);
  const back = m.read(before, true);
  assert.deepEqual(back.map(c => c.uuid), ['a'], 'said to whoever keeps the ledger');
  assert.deepEqual(copies(m), ['a:first one']);
  assert.equal(m.were, null);
  // A text the pane put there since: nothing to go back to.
  m.read('first one, now\ntyped', true);
  m.read('something else', false);
  assert.deepEqual(m.read(before, true), []);
  assert.deepEqual(copies(m), []);
});

test('what he types below the copies moves nothing, and is seen without reading the change', () => {
  const m = box('a=first one', 'b=second one', 'typed');
  const marks = m.copies;
  const landing = m.lands({ start: 10, end: 10 });
  const across = m.across;
  let read = 0;
  m.across = (...args) => ((read += 1), across.apply(m, args));
  m.read('first one\nsecond one\ntyped and more', true);
  m.read('first one\nsecond one\nand more', true);
  m.read('first one\nsecond one\nx', true);
  assert.equal(read, 0, 'no change was read');
  assert.equal(m.copies, marks);
  assert.equal(landing.start, 10);
  assert.equal(m.text, 'first one\nsecond one\nx');
  // …but a change at the last copy's own end is read.
  m.read('first one\nsecond one!\nx', true);
  assert.equal(read, 1);
  assert.deepEqual(copies(m), ['a:first one']);
});

test('a text the pane puts in the box\'s place: a copy it left whole stays, the rest is words', () => {
  const m = box('a=first one', 'typed @fi');
  m.read('first one\ntyped @file.txt ', false);
  assert.deepEqual(copies(m), ['a:first one']);
  m.read('an earlier prompt', false);
  assert.deepEqual(copies(m), []);
  assert.equal(m.idle, true);
});

test('a paste under way rides the text: typed before it it moves on, typed at it or behind it it stays; one keyed at the same place lands behind', () => {
  const m = new BoxMarks('fix this: ');
  const one = m.lands({ start: 10, end: 10 });
  const two = m.lands({ start: 10, end: 10 });
  m.read('fix this: please', true); // typed at the place: the paste goes in before it
  assert.equal(one.start, 10);
  m.read('now fix this: please', true); // typed before it
  assert.deepEqual([one.start, one.end, two.start], [14, 14, 14]);
  // The first lands at 14 and the text grows by 5.
  m.read('now fix this: ERRORplease', true);
  m.behind(one, 14, 5);
  m.landed(one);
  assert.equal(two.start, 19, 'behind the one that landed');
  assert.deepEqual(m.landing, [two]);
});
