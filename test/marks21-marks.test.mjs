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

// -- pass 11's tests lens (11T): what could be taken out of boxmarks.js with all green.

test('11T2: a copy put above another: the marks stand in the text\'s order, and a character typed inside the lower one makes that one his', () => {
  const m = new BoxMarks('draft');
  m.above([{ uuid: 'a', text: 'first' }]);
  m.above([{ uuid: 'b', text: 'second' }]);
  assert.equal(m.text, 'second\nfirst\ndraft');
  assert.deepEqual(copies(m), ['b:second', 'a:first'], 'as they stand in the text');
  assert.equal(m.reach, 12, 'the last place anything rides: the lower copy\'s end');
  // (Unsorted, the upper copy's end was the reach, the key below it went the short way
  // and the lower mark stayed over his changed line: `cut` then took his words.)
  m.read('second\nfirsXt\ndraft', true);
  assert.deepEqual(copies(m), ['b:second']);
  assert.equal(m.copyOf('a'), null);
  // …and the same with three, the newest above: a key inside the middle one.
  const three = new BoxMarks('');
  for (const [uuid, text] of [['a', 'one'], ['b', 'two'], ['c', 'three']]) three.above([{ uuid, text }]);
  assert.deepEqual(copies(three), ['c:three', 'b:two', 'a:one']);
  three.read('three\ntw-o\none', true);
  assert.deepEqual(copies(three), ['c:three', 'a:one']);
});

test('11T4: a key typed between the last copy and a paste under way moves the paste on: the reach is the last place of any kind', () => {
  const m = box('a=first one', 'typed here');
  const landing = m.lands({ start: 20, end: 20 }); // first one⏎typed here|
  assert.equal(m.reach, 20);
  m.read('first one\nXtyped here', true);
  assert.deepEqual([landing.start, landing.end], [21, 21], 'it lands where its key found the cursor: at the end of his words');
  assert.deepEqual(copies(m), ['a:first one']);
  // Typed behind the paste's place: nothing moves.
  m.read('first one\nXtyped here, and on', true);
  assert.deepEqual([landing.start, landing.end], [21, 21]);
  // With no copy at all, a paste alone is a place to move.
  const bare = new BoxMarks('fix this');
  const mark = bare.lands({ start: 8, end: 8 });
  bare.read('now fix this', true);
  assert.equal(mark.start, 12);
});

test('11T10: words on lines of their own, where they first stand inside other words', () => {
  assert.equal(wholeLines('token count\nok', 'ok'), true, 'the second place they stand is asked too');
  assert.equal(wholeLines('ok then\nlook\nok\nmore', 'ok'), true);
  assert.equal(wholeLines('ok then\nlook', 'ok'), false);
});

test('11T12: a token renumbered across a copy\'s end is no token inside that copy: the mark goes', () => {
  // (No token of the box stands so; the rule is `carried`'s own: inside, or not kept.)
  const m = box('a=first one', 'b=second one', 'typed');
  m.renumbered(6, 13, 'TOKEN'); // "one⏎sec" → TOKEN: over a's end and b's start
  assert.equal(m.text, 'first TOKENond one\ntyped');
  assert.deepEqual(copies(m), []);
  // From inside a copy of two lines to past its end: its first line alone is not the copy.
  const two = box('a=ab\ncdefgh', 'typed');
  two.renumbered(3, 11, 'T');
  assert.equal(two.text, 'ab\nTyped');
  assert.deepEqual(copies(two), []);
  const n = box('a=first one', 'typed');
  n.renumbered(10, 15, 'other'); // wholly behind the copy: it moves nothing of it
  assert.deepEqual(copies(n), ['a:first one']);
});

test('11T12: words the pane itself puts in that make the text he had before his change bring no mark back', () => {
  const m = box('a=first one', 'typed');
  m.read('typed', true); // he took the copy's line out
  assert.deepEqual(copies(m), []);
  // The same words come back under no name (a card's answer that did not get through).
  m.above([{ uuid: null, text: 'first one' }]);
  assert.equal(m.text, 'first one\ntyped');
  assert.deepEqual(copies(m), [], 'nobody\'s copy: the pane put them there, he did not undo');
  assert.equal(m.were, null);
});

test('11T12: he changed one copy, then another: the text before both has both marks again', () => {
  const m = box('a=first one', 'b=second one', 'typed');
  const before = m.text;
  m.read('first one!\nsecond one\ntyped', true);
  m.read('first one!\nsecond one?\ntyped', true);
  assert.deepEqual(copies(m), []);
  assert.equal(m.were.text, before, 'the text before the first change that took a mark');
  const back = m.read(before, true);
  assert.deepEqual(back.map(c => c.uuid), ['a', 'b']);
  assert.deepEqual(copies(m), ['a:first one', 'b:second one']);
});

test('11T12: a text the pane puts below the copies ends what an undo could bring back', () => {
  const m = box('a=first one', 'b=second one', 'typed @fi');
  const before = m.text;
  m.read('first one\nsecond one!\ntyped @fi', true);
  assert.deepEqual(copies(m), ['a:first one']);
  assert.equal(m.were.text, before);
  // A name completed further down: the pane's change, below every place (the short way).
  m.read('first one\nsecond one!\ntyped @file.txt ', false);
  assert.equal(m.were, null);
  assert.deepEqual(m.read(before, true), [], 'that text again is words he typed, not his undo');
  assert.deepEqual(copies(m), ['a:first one']);
});

test('11T12: a message without words among those put above leaves no line and no mark', () => {
  const m = new BoxMarks('typed');
  const e = m.above([
    { uuid: 'f', text: '' },
    { uuid: 'a', text: 'first one' },
    { uuid: 'g', text: '' },
    { uuid: 'b', text: 'second one' },
  ]);
  assert.equal(m.text, 'first one\nsecond one\ntyped');
  assert.equal(e.ins, 'first one\nsecond one\n');
  assert.deepEqual(copies(m), ['a:first one', 'b:second one']);
});

test('11T12: given back under those that came before, where only a bare line break stands behind them: on that line, with no line break added', () => {
  const m = new BoxMarks('');
  m.above([{ uuid: 'a', text: 'first one' }], 0, true);
  m.read('first one\n', true); // the line break he (or Enter) wrote behind them
  assert.equal(m.came, 9);
  const e = m.above([{ uuid: 'b', text: 'second one' }], m.came, true);
  assert.equal(m.text, 'first one\nsecond one');
  assert.deepEqual(copies(m), ['a:first one', 'b:second one']);
  assert.equal(m.came, 20);
  assert.equal(moved(e, 10), 20, 'the cursor on that empty line is behind what came');
  // …and a message of files alone given back there leaves the line break as it was.
  const n = new BoxMarks('');
  n.above([{ uuid: 'a', text: 'first one' }], 0, true);
  n.read('first one\n', true);
  n.above([{ uuid: 'f', text: '' }], n.came, true);
  assert.equal(n.text, 'first one\n');
  // More than the line break behind them: above the rest, on a line of its own.
  const o = new BoxMarks('');
  o.above([{ uuid: 'a', text: 'first one' }], 0, true);
  o.read('first one\nx', true);
  o.above([{ uuid: 'b', text: 'second one' }], o.came, true);
  assert.equal(o.text, 'first one\nsecond one\nx');
});

test('11T12: a paste that landed pushes only those keyed at its place behind it: itself not, and each of those whole', () => {
  const m = new BoxMarks('fix this: ');
  const one = m.lands({ start: 10, end: 10 });
  const two = m.lands({ start: 10, end: 10 });
  const far = m.lands({ start: 4, end: 4 });
  m.read('fix this: ERROR', true);
  m.behind(one, 10, 5);
  assert.deepEqual([one.start, one.end], [10, 10], 'where it went in');
  assert.deepEqual([two.start, two.end], [15, 15], 'the cursor behind it, nothing selected');
  assert.deepEqual([far.start, far.end], [4, 4]);
});
