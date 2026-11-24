// tools/test.sh node test/fold24-find.test.mjs
// Folded tool calls and what goes to a row: the find bar opens the run and the call its
// text is in, and closing it leaves both as they were; "Show in conversation" unfolds
// the run its call is in; a run that folds and grows under what the person reads moves
// nothing there; the pager counts and reaches a folded run as any rows.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import {
  call,
  change,
  kids,
  lineSays,
  person,
  said,
  words,
} from './stubs/fold24.mjs';

const calls = (n, from = 1) =>
  Array.from({ length: n }, (_, i) => call(from + i));
const shows = (d, text) => said(d).some(line => line.includes(text));

test('a find inside a folded call of a folded run opens the run and the call; closing the bar folds both again', async () => {
  const d = drive([person(0), ...calls(6), words(99)]);
  const run = 'fold:tool:c1';
  const its = `${d.v.key}-tool-tool:c4`;
  assert.deepEqual(kids(d), ['u0', run, 'a99']);
  await d.command('find:second line of 4');
  d.run(400);
  assert.equal(d.v.find.stops.length, 1, 'found once');
  assert.equal(d.v.open.get(run), true, 'the run is unfolded');
  assert.equal(d.v.open.get(its), true, 'and the call');
  assert.equal(shows(d, 'second line of 4'), true, 'the text is on screen');
  assert.equal(shows(d, 'second line of 3'), false, 'no other call unfolded');
  assert.equal(kids(d).includes('tool:c4'), true);
  await d.command('find:close');
  d.run(400);
  assert.equal(d.v.open.has(run), false, 'the run as it was');
  assert.equal(d.v.open.has(its), false, 'the call as it was');
  assert.deepEqual(kids(d), ['u0', run, 'a99']);
  assert.equal(shows(d, 'second line of 4'), false);
});

test("a find in a call's own line unfolds its run, not the call; the next place folds the one before", async () => {
  const d = drive([
    person(0),
    ...calls(4),
    words(50, 'Between the two.'),
    ...calls(4, 51),
    words(99),
  ]);
  await d.command('find:Say 5');
  d.run(400);
  // "Say 51" to "Say 54": four rows, the search stands on the last.
  assert.equal(d.v.find.stops.length, 4);
  assert.equal(d.v.open.get('fold:tool:c51'), true);
  assert.equal(d.v.open.has('fold:tool:c1'), false);
  assert.equal(
    d.v.open.has(`${d.v.key}-tool-tool:c54`),
    false,
    'its line shows the words'
  );
  assert.equal(shows(d, 'Say 54'), true);
  await d.command('find:Say 2');
  d.run(400);
  assert.equal(
    d.v.open.get('fold:tool:c1'),
    true,
    'the run the text is in now'
  );
  assert.equal(
    d.v.open.has('fold:tool:c51'),
    false,
    'the one before folded again'
  );
  await d.command('find:close');
  d.run(400);
  assert.deepEqual(kids(d), [
    'u0',
    'fold:tool:c1',
    'a50',
    'fold:tool:c51',
    'a99',
  ]);
});

test('a run the person had unfolded is still unfolded when the find closes', async () => {
  const d = drive([person(0), ...calls(5), words(99)]);
  d.click('fold:tool:c1');
  await d.command('find:second line of 2');
  d.run(400);
  assert.equal(shows(d, 'second line of 2'), true);
  await d.command('find:close');
  d.run(400);
  assert.equal(d.v.open.get('fold:tool:c1'), true);
  assert.equal(kids(d).length, 2 + 6);
  assert.equal(shows(d, 'second line of 2'), false, 'the call is folded again');
});

test('"Show in conversation" unfolds the run a call is in and brings the call to the top', () => {
  const run = calls(8);
  const d = drive([...conversation(12), person(20), ...run, words(99)], {
    rowH: 60,
  });
  assert.equal(kids(d).includes('tool:c5'), false);
  d.v.showRow(d.cx, run[4]);
  d.run(2000);
  assert.equal(d.v.open.get('fold:tool:c1'), true);
  assert.equal(d.first(), 'tool:c5');
  assert.equal(
    shows(d, 'printed 5'),
    false,
    'as its one line: it is not unfolded'
  );
});

test('a run that folds and grows under what the person reads moves nothing there; at the end, the end stays in view', () => {
  const last = call(3, 'Bash', {
    state: 'running',
    result: null,
    at: 1_700_000_000_000,
  });
  const d = drive([...conversation(20), person(30), call(1), call(2), last], {
    rowH: 120,
    viewH: 400,
  });
  assert.equal(d.atEnd(), true);
  // He reads further up.
  d.scroll(700);
  const where = d.place();
  assert.equal(d.atEnd(), false);
  assert.notEqual(where, null);
  // The third call ends: three rows become one line. Then the run grows.
  change(d, last, { state: 'done', result: { content: 'printed 3' } });
  d.run(300);
  assert.equal(lineSays(d, 'fold:tool:c1'), '3 tool calls: Bash ×3');
  assert.deepEqual(d.place(), where, 'when the run folded');
  for (let n = 4; n <= 9; n += 1) {
    d.news([call(n)]);
    d.run(300);
    assert.deepEqual(d.place(), where, `at ${n} calls`);
  }
  assert.equal(lineSays(d, 'fold:tool:c1'), '9 tool calls: Bash ×9');
  // The same while the view follows the end.
  const e = drive([...conversation(20), person(30), call(1), call(2)], {
    rowH: 120,
    viewH: 400,
  });
  for (let n = 3; n <= 9; n += 1) {
    e.news([call(n)]);
    e.run(1500);
    assert.equal(e.atEnd(), true, `at ${n} calls`);
  }
  assert.equal(lineSays(e, 'fold:tool:c1'), '9 tool calls: Bash ×9');
});

// (25W3: the pager's count is lines. It was 'the pager counts the rows of a folded
// run': 71 rows before the page, sixty of them behind one line.)
test('the pager counts a folded run as its one line and reaches it; an unfolded run is paged from its line on', () => {
  const rows = [person(0), ...calls(60), ...conversation(50, { tag: 'x' })];
  const d = drive(rows, { rowH: 60 });
  assert.equal(kids(d).includes('fold:tool:c1'), false);
  assert.equal(d.seen.earlier, 12, 'his message, the run’s line, ten rows');
  d.click('earlier');
  // The line stands for sixty rows: with it the first row is in.
  assert.deepEqual(kids(d).slice(0, 2), ['u0', 'fold:tool:c1']);
  assert.equal(d.seen.earlier, 0);
  d.click('fold:tool:c1');
  // (fold25, 25B1: the line he clicked and the row over it stay, the run's first calls
  // come under the line, and the rows a frame has no room for are the newest. It was:
  // `earlier > 0`, the line and the run's first calls behind "Show earlier".)
  assert.equal(d.seen.earlier, 0, 'unfolded, the window begins where it did');
  assert.deepEqual(kids(d).slice(0, 4), [
    'u0',
    'fold:tool:c1',
    'tool:c1',
    'tool:c2',
  ]);
  assert.equal(kids(d).length, 80);
  assert.equal(d.seen.later, 111 - 79, 'the newer rows are a page away, a line each');
});
