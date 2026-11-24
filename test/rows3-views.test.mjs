// node --test test/
// The rows' own views (mod/rowviews.js) in the real pane, driven as the app would
// (drive.mjs): a row that stops showing, a drawing the kit cut short, a click's job that
// fails, and how many views are told at a frame when everything is unfolded. Each also in
// a pane opened fresh (`strict`: the kit takes "draw again" for a view only from a timer).
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { CAPS } = await import('../mod/rowparts.js');

// The words the views of a frame put there (plain ones, and markdown's).
const words = seen =>
  seen.calls
    .slice(seen.own)
    .flatMap(([name, args]) =>
      name === 'child' && typeof args[0] === 'string'
        ? [args[0]]
        : name === 'markdown'
          ? [args[1]]
          : []
    );
const view = (d, row) => d.v.rows.views.get(row)?.entity ?? null;
const draws = (d, row) => (view(d, row) ? stateOf(view(d, row)).draws : null);
const FRESH = [false, true];
const where = strict => (strict ? ' (a pane opened fresh)' : '');

const code = (n, tag = '') =>
  Array.from(
    { length: n },
    (_, i) =>
      `  const value${i} = compute(${i}, "text ${tag}${i}"); // line ${i}`
  );
const read = (i, lines = 300) => ({
  id: `tool:r${i}`,
  kind: 'tool',
  toolId: `r${i}`,
  name: 'Read',
  rev: 1,
  state: 'done',
  input: { file_path: `/w/src/big${i}.ts` },
  result: {
    content: 'x',
    structured: {
      file: {
        content: code(lines, `r${i}-`).join('\n'),
        startLine: 1,
        numLines: lines,
      },
    },
  },
});

// -- 3B5: a row that stops showing ----------------------------------------------------------------

for (const strict of FRESH)
  test(`a thought that ends without a word leaves no box and no gap, as in a pane that opens on it later${where(strict)}`, () => {
    const d = drive(conversation(6), { strict });
    const thought = {
      id: 'th',
      kind: 'thinking',
      rev: 1,
      text: '',
      streaming: true,
    };
    d.news([thought]);
    assert.ok(view(d, thought), 'while it thinks, the row has its view');
    assert.ok(d.seen.names.includes('th'));
    const kids = d.seen.kids;
    // It ends: nothing was thought aloud.
    thought.streaming = false;
    thought.rev += 1;
    d.state.rev += 1;
    d.v.changed();
    d.draw();
    assert.equal(d.seen.names.includes('th'), false, 'the row has no box');
    assert.equal(d.seen.kids, kids - 1);
    assert.equal(view(d, thought), null, 'its view is gone');
    assert.equal(d.views().length, d.v.rows.views.size);
    // The same rows in a pane that opens now.
    const later = drive([...conversation(6), thought], { strict });
    assert.deepEqual(d.seen.names, later.seen.names);
    // What follows stands as far from the row before as it would there.
    const answer = { id: 'a-after', kind: 'text', rev: 1, text: 'Done.' };
    d.news([answer]);
    later.news([{ ...answer }]);
    assert.deepEqual(d.seen.names, later.seen.names);
    // It shows again when it has something to show: with a view of its own, as before.
    thought.text = 'On second thought';
    thought.rev += 1;
    d.state.rev += 1;
    d.v.changed();
    d.draw();
    assert.ok(d.seen.names.includes('th'));
    assert.ok(view(d, thought));
    assert.ok(words(d.seen).some(w => /^Thought/.test(w)));
  });

// -- 3B6: "Output" on a background call -------------------------------------------------------------

test('"Output" on a background call is done by the pane, not by the row\'s own view', () => {
  const call = {
    id: 'tool:bg',
    kind: 'tool',
    toolId: 'bg',
    name: 'Bash',
    rev: 1,
    state: 'done',
    input: { command: 'sleep 100', run_in_background: true },
    result: {
      content: 'started',
      structured: { stdout: '', backgroundTaskId: 'task-1' },
    },
  };
  const d = drive([...conversation(4), call]);
  const id = `${d.v.key}-tool-${call.id}`;
  d.v.open.set(id, true);
  d.v.userScrolled();
  d.draw();
  assert.ok(view(d, call), 'the call is drawn by its own view');
  const opened = [];
  d.v.openTasks = (_cx, task) => opened.push([task, d.kit.running]);
  d.clickOn(`${id}-bg-out`);
  // (`running`: the view whose own call runs; null is the pane's.)
  assert.deepEqual(opened, [['task-1', null]]);
});

// -- 3B7, 3V1: a drawing the kit cut short ----------------------------------------------------------

// The kit's part when a view takes longer than it may: the call is ended from outside,
// and nothing more of it runs, no `finally` either. (The engine here does the same to a
// script that runs past its time.)
function cutShort(run) {
  try {
    vm.runInContext('run()', vm.createContext({ run }), { timeout: 100 });
  } catch (e) {
    if (e.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
    return true;
  }
  return false;
}

// A pane with one row whose next `slow` drawings never come to their end.
function withSlowRow(strict) {
  const d = drive(conversation(6), { strict });
  const row = {
    id: 'a-slow',
    kind: 'text',
    rev: 1,
    streaming: true,
    said: 'One',
    // (Slow where a view's own drawing reads it, not for the pane.)
    get text() {
      for (; d.drawing;) {}
      return this.said;
    },
  };
  d.slow = 0;
  d.cuts = 0;
  d.drawing = false;
  d.news([row]);
  const rows = d.v.rows;
  const draw = rows.draw.bind(rows);
  rows.draw = rec => {
    if (rec.row !== row || !d.slow) return draw(rec);
    let el = null;
    d.drawing = true;
    const cut = cutShort(() => (el = draw(rec)));
    d.drawing = false;
    // (One that did not read the row came to its end.)
    if (!cut) return el;
    d.slow -= 1;
    d.cuts += 1;
    // (What the view showed stays; the stand-in keeps no picture, so: nothing new.)
    return null;
  };
  const more = said => {
    row.said = said;
    row.rev += 1;
    d.state.rev += 1;
    d.v.changed();
    return d.draw();
  };
  return { d, row, rows, more };
}

for (const strict of FRESH)
  test(`a view whose drawing was cut short is told again a moment later, though nothing else draws the pane${where(strict)}`, () => {
    const { d, row, rows, more } = withSlowRow(strict);
    assert.ok(words(d.seen).includes('One'));
    // (Nothing else draws the pane: not the frames that settle where the view is.)
    d.v.settleSoon = () => {};
    d.v.restSoon = () => {};
    d.run(3000);
    d.slow = 1;
    more('One two');
    assert.equal(d.cuts, 1, 'its drawing was cut short');
    assert.equal(words(d.seen).includes('One two'), false);
    // What the drawing had set for its own time is still set: no `finally` ran.
    assert.equal(rows.inView, true);
    assert.notEqual(d.v.budget, null);
    // Nothing arrives, nobody touches the pane: it is found all the same.
    d.run(300);
    assert.ok(words(d.seen).includes('One two'), 'drawn again, to its end');
    assert.equal(rows.count.cut, 1);
    assert.equal(rows.inView, false);
    assert.equal(d.v.budget, null);
    assert.equal(d.v.open.watch, null);
    assert.equal(rows.count.lost, 0);
    // And then nothing asks for frames.
    const before = rows.count.draws;
    d.run(5000);
    assert.equal(rows.count.draws, before);
    assert.ok(view(d, row));
  });

test("a pane's frame after a cut drawing starts clean: pictures are read and clicks are the pane's own again", () => {
  const { d, rows, more } = withSlowRow(false);
  d.slow = 1;
  more('One two');
  assert.equal(rows.inView, true);
  // Any frame of the pane, before the look a moment later: no row's view is drawing
  // while the pane describes its rows.
  const during = [];
  const mount = rows.mount.bind(rows);
  rows.mount = row => {
    during.push(rows.inView, d.v.budget);
    return mount(row);
  };
  d.draw();
  assert.ok(during.length > 0);
  assert.deepEqual([...new Set(during)], [false, null]);
  assert.equal(rows.inView, false);
  assert.equal(d.v.budget, null);
  assert.ok(
    words(d.seen).includes('One two'),
    'and the frame found the view behind'
  );
});

for (const strict of FRESH)
  test(`a row cut short twice as it is says so in a line; it is tried again a while later, and at once when it changes${where(strict)}`, () => {
    const SAID = 'This row took too long to draw.';
    const { d, rows, more } = withSlowRow(strict);
    d.slow = 9;
    more('One two');
    // (Throws "the pane never stops asking for frames" if the tries went on.)
    d.run(2000);
    assert.equal(d.cuts, 2, 'tried twice, not for ever');
    assert.ok(words(d.seen).includes(SAID));
    // Nothing draws the pane: nothing is tried.
    const before = rows.count.draws;
    d.run(4000);
    assert.equal(rows.count.draws, before);
    // Five seconds after the line was put there the pane is drawn for something else:
    // the row is tried once more. Still too slow: the line stays.
    d.draw();
    d.run(500);
    assert.equal(d.cuts, 3);
    assert.ok(words(d.seen).includes(SAID));
    // The next try waits longer: not after six seconds more.
    d.run(6000);
    d.draw();
    d.run(500);
    assert.equal(d.cuts, 3);
    // The machine is free again: the try after that draws the row, which did not change.
    d.slow = 0;
    d.run(6000);
    d.draw();
    d.run(500);
    assert.ok(words(d.seen).includes('One two'));
    assert.equal(words(d.seen).includes(SAID), false);
    // A row that changes is not kept waiting.
    d.slow = 2;
    more('One two three');
    d.run(2000);
    assert.ok(words(d.seen).includes(SAID));
    more('One two three four');
    d.run(300);
    assert.ok(words(d.seen).includes('One two three four'));
    assert.equal(words(d.seen).includes(SAID), false);
  });

// -- 3V2: a click's job that fails ------------------------------------------------------------------

for (const strict of FRESH)
  test(`what a click in a row asked of the pane fails: the pane says so, the next click's job is done, and rows still get their views${where(strict)}`, () => {
    const rows = conversation(8);
    const d = drive(rows, { strict });
    const done = [];
    // Two clicks before the pane's next frame: the first one's job throws.
    d.v.rows.hand(() => {
      throw new Error('the clipboard is gone');
    });
    d.v.rows.hand(() => done.push('second'));
    d.draw();
    assert.deepEqual(done, ['second']);
    assert.equal(d.v.error, 'That did not work: the clipboard is gone');
    // The timer that does these also gives rows their views: it went on.
    const row = { id: 'a-new', kind: 'text', rev: 1, text: 'After' };
    d.news([row]);
    assert.ok(view(d, row));
    assert.ok(words(d.seen).includes('After'));
  });

// -- 3F4: everything unfolded -----------------------------------------------------------------------

for (const strict of FRESH)
  test(`everything unfolded over 39 folded Reads: three views at a frame, the newest first, not all forty at once${where(strict)}`, () => {
    const user = { id: 'u0', kind: 'user', rev: 1, uuid: 'u0', text: 'go' };
    const reads = Array.from({ length: 39 }, (_, i) => read(i));
    const d = drive([user, ...reads], { strict });
    // (fold24: thirty-nine calls in a row are one line. Unfolded by that line, each has
    // its row and its view again: what this is about. The line is one more child of the
    // window: one of forty-one holds the forty rows.)
    d.v.pos.rows(41);
    d.clickOn(`${d.v.key}-fold:${reads[0].id}`);
    d.run(2000);
    assert.equal(d.views().length, 40);
    const rows = d.v.rows;
    const passes = [];
    const tell = rows.tell.bind(rows);
    rows.tell = own => {
      const told = tell(own);
      if (told) passes.push(told);
      return told;
    };
    // What the views of one frame draw, in calls of the kit: the most of any frame.
    let most = 0;
    let frame = 0;
    const draw = rows.draw.bind(rows);
    rows.draw = rec => {
      const el = draw(rec);
      frame += globalThis.__kit.calls.length;
      return el;
    };
    const paint = d.kit.paint;
    d.kit.paint = held => {
      frame = 0;
      paint(held);
      most = Math.max(most, frame);
    };
    d.v.toggleDetails(d.cx);
    d.draw();
    d.run(2000);
    assert.equal(
      passes.reduce((all, n) => all + n, 0),
      40,
      'every view was told once'
    );
    assert.ok(Math.max(...passes) <= 3, `views told at a time: ${passes}`);
    assert.deepEqual(
      reads.map(row => draws(d, row)),
      reads.map(() => 2)
    );
    // (It was 89,380 calls in one frame: seven frames' worth.)
    assert.ok(
      most <= 3 * (CAPS.code * CAPS.numberedLine + 400),
      `${most} calls in one frame`
    );
    // The newest first: the first three told are the last three rows.
    const order = [...rows.held].map(rec => rec.row.id);
    assert.deepEqual(order.slice(0, 3), ['tool:r38', 'tool:r37', 'tool:r36']);
  });
