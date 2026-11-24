// tools/test.sh node
// What a frame of the pane costs where no row has a view of its own yet (the app started,
// the mod was loaded again, a tab is shown for the first time, the log started over): the
// pane draws those rows itself, and a view has about 12,000 calls of the kit to describe
// itself. It drew six rows whatever they cost, each up to a row's 6,000: with six heavy
// answers at its end, a frame of 37,000 calls, which the kit cut short, and so the next
// one, and the pane stayed under "could not be re-rendered". Counted in calls of the kit
// (the stand-in notes each): the clock says nothing on a loaded machine.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { agent, answer, countFrames, editor, pieces } from './stubs/heavy.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { CAPS } = await import('../mod/rowparts.js');
const { frameCalls } = await import('../mod/transcript.js');
const frames = countFrames(MyClaude);

// What a frame of the pane may take: the rows it draws itself share what one row has, and
// the pane's own parts (its head, the box, the rows' boxes) are about 900 calls.
const FRAME = CAPS.row + 2000;
const drawnBy = d => pieces(d.seen.calls);

for (const [what, make, mark] of [
  [
    'six answers of eight fenced blocks',
    i => answer(`big${i}`),
    i => `Step 0 of big${i}:`,
  ],
  [
    'six running agents whose steps are edits',
    i => editor(`ag${i}`),
    i => `Refactor ag${i}`,
  ],
]) {
  test(`a pane opened on ${what}: no frame is more than a frame can take, and all six rows are there a moment later`, () => {
    frames.clear();
    const d = drive([
      ...conversation(10),
      ...Array.from({ length: 6 }, (_, i) => make(i)),
    ]);
    d.run(1000);
    const most = Math.max(...frames.calls);
    // (The first frame was 37,672 and 38,272 calls.)
    assert.ok(
      most < FRAME,
      `${most} calls for the costliest frame: ${frames.calls.join(' ')}`
    );
    // The newest row is in the very first frame: the pane is never blank.
    assert.ok(
      frames.calls[0] > 2000,
      `the first frame draws the newest row: ${frames.calls[0]} calls`
    );
    // Each frame gets somewhere, and they come one after the other without anything
    // else happening: a moment later every row is drawn, by a view of its own.
    const words = d.seen.calls.flatMap(([n, a]) =>
      n === 'child' || n === 'markdown' ? a : []
    );
    const all = `${drawnBy(d)} ${words.filter(w => typeof w === 'string').join(' ')}`;
    for (let i = 0; i < 6; i += 1)
      assert.ok(all.includes(mark(i)), `row ${i} is drawn`);
    assert.equal(d.v.rows.views.size, 16);
    assert.equal(d.seen.earlier, 0, 'no row is left out');
    // And then the pane is at rest: a frame costs its own parts, no row.
    frames.clear();
    d.draw();
    assert.ok(
      frames.calls.every(n => n < 1200),
      `frames at rest: ${frames.calls.join(' ')}`
    );
  });
}

test('rows that cost little all come in the first frame, as before', () => {
  frames.clear();
  const d = drive(conversation(40));
  assert.equal(d.seen.earlier, 0);
  assert.equal(d.seen.names.filter(Boolean).length, 40);
  // (One frame draws them, the next holds their views.)
  assert.ok(
    frames.calls[0] > 1500 && frames.calls[0] < 3000,
    `the first frame: ${frames.calls[0]}`
  );
  assert.ok(frames.calls.length <= 4, `${frames.calls.length} frames`);
});

test('a row the frame could only draw short is not shown so: it is whole in the next frame, never half for one', () => {
  // The newest row takes most of what a frame's own rows may; the one before it would
  // get the rest, less than it shows by itself.
  const rows = [...conversation(4), answer('second', 6), answer('newest', 3)];
  frames.clear();
  const seen = [];
  const render = MyClaude.prototype.render;
  // Of each frame of the pane: the rows it holds, and the words it drew itself.
  MyClaude.prototype.render = function (cx) {
    const from = globalThis.__kit.calls.length;
    const out = render.call(this, cx);
    seen.push({
      rows: this.pos.names.filter(Boolean),
      words: pieces(globalThis.__kit.calls.slice(from)),
    });
    return out;
  };
  try {
    const d = drive(rows);
    d.run(1000);
    // The first frame holds the newest row, and not the one before: what was left would
    // have paid for its first block and a few lines of the second.
    assert.deepEqual(seen[0].rows, ['newest']);
    assert.ok(seen[0].words.includes('"text newestb2n29"'), 'the newest row whole');
    // The frame that holds the second row draws all a row shows by itself: its first four
    // blocks whole and the fifth as far as a row pays.
    const frame = seen.find(f => f.rows.includes('second'));
    assert.ok(frame, 'a later frame holds it');
    assert.ok(frame.words.includes('"text secondb3n29"'), 'four blocks whole');
    assert.ok(frame.words.includes('"text secondb4n0"'), 'and the fifth begun');
    assert.ok(Math.max(...frames.calls) < FRAME, `${frames.calls.join(' ')}`);
    assert.equal(d.seen.earlier, 0);
  } finally {
    MyClaude.prototype.render = render;
  }
});

const grep = i => ({
  id: `tool:g${i}`,
  kind: 'tool',
  toolId: `g${i}`,
  name: 'Grep',
  rev: 1,
  state: 'done',
  input: { pattern: `x${i}` },
  result: { content: 'a\nb' },
});

test('rows of little cost behind a heavy one are counted too: each has its own line, whatever it shows', () => {
  // The newest row takes two thirds of what a frame's own rows may; the 39 before it
  // show a line each, which no row's count names (it counts what a row may leave out).
  // (fold24: thirty-nine calls in a row are one line now. In the look before, "/tools
  // open", each has its own line, which is what this counts: the rows come to a pane
  // that has that look.)
  const d = drive([]);
  d.v.toolsOpen = true;
  frames.clear();
  d.news([...Array.from({ length: 39 }, (_, i) => grep(i)), answer('big', 4)]);
  d.run(500);
  // (Uncounted, all forty came in the first frame: 8,446 calls.)
  assert.ok(frames.calls[0] < FRAME - 1000, `${frames.calls[0]} calls for the first frame`);
  assert.equal(d.seen.earlier, 0, 'and all of them a frame later');
  assert.equal(frames.calls.filter(n => n > 1500).length, 2, `two frames draw rows: ${frames.calls.join(' ')}`);
});

test('a heavy row that stays the pane\'s to draw does not keep the rows before it from coming', () => {
  // A row whose view could not be told is drawn by the pane at every frame (rowviews.js
  // `lost`; a row with pictures is the pane's too): it takes all a frame has for its own
  // rows, every time. Each frame still draws one row anew.
  const d = drive(conversation(2));
  const heavy = editor('stuck');
  d.v.rows.lost.add(heavy);
  frames.clear();
  const seen = [];
  const render = MyClaude.prototype.render;
  MyClaude.prototype.render = function (cx) {
    const from = globalThis.__kit.calls.length;
    const out = render.call(this, cx);
    seen.push({
      rows: this.pos.names.filter(Boolean),
      words: pieces(globalThis.__kit.calls.slice(from)),
    });
    return out;
  };
  try {
    d.news([answer('one', 2), answer('two', 2), answer('three', 2), heavy]);
    d.run(1000);
  } finally {
    MyClaude.prototype.render = render;
  }
  assert.equal(d.seen.earlier, 0, 'every row is drawn');
  assert.deepEqual(d.seen.names.filter(Boolean), ['u0', 'a1', 'one', 'two', 'three', 'tool:stuck']);
  assert.equal(d.v.rows.views.size, 5, 'each but the heavy one by a view of its own');
  // The frame that first holds a row draws something of it, with the least a row has:
  // its first block's first lines.
  const first = seen.find(f => f.rows.includes('three'));
  assert.ok(first.words.includes('"text threeb0n0"'), 'something of the row shows at once');
  assert.equal(first.rows.includes('two'), false, 'one row anew a frame');
  // No frame is more than the heavy row and that least.
  assert.ok(Math.max(...frames.calls) < FRAME + CAPS.row / 8, `${frames.calls.join(' ')}`);
});

test('a row that the frame\'s sum would draw with fewer of its agents open is not shown so either', () => {
  // An agent whose steps are fifteen running agents, each of fifteen files read: nothing
  // of it is lines. Alone, it opens as many of them as a row pays for; behind a row that
  // took half of the frame's sum, fewer.
  const inner = (name, parent) =>
    agent(
      name,
      Array.from({ length: 15 }, (_, k) => ({
        id: `tool:${name}r${k}`,
        kind: 'tool',
        toolId: `${name}r${k}`,
        name: 'Read',
        rev: 1,
        state: 'done',
        parent: name,
        input: { file_path: `/w/src/${name}-${k}.ts` },
        result: { content: 'x' },
      })),
      { parent }
    );
  const outer = agent(
    'out',
    Array.from({ length: 15 }, (_, i) => inner(`in${i}`, 'out'))
  );
  const opened = words => [14, 13, 12, 11].filter(i => words.includes(`in${i}-14.ts`));
  // Alone: the newest three open.
  const alone = drive([...conversation(2), outer]);
  alone.run(500);
  assert.deepEqual(opened(drawnBy(alone)), [14, 13, 12]);
  // Behind a row that took half of what the frame has: the frame that holds it shows it
  // as it is alone.
  const seen = [];
  const render = MyClaude.prototype.render;
  MyClaude.prototype.render = function (cx) {
    const from = globalThis.__kit.calls.length;
    const out = render.call(this, cx);
    seen.push({
      rows: this.pos.names.filter(Boolean),
      words: pieces(globalThis.__kit.calls.slice(from)),
    });
    return out;
  };
  try {
    const d = drive([...conversation(2), outer, answer('newest', 2)]);
    d.run(500);
  } finally {
    MyClaude.prototype.render = render;
  }
  assert.deepEqual(seen[0].rows, ['newest']);
  const first = seen.find(f => f.rows.includes('tool:out'));
  assert.deepEqual(opened(first.words), [14, 13, 12]);
});

test('the tries after a cut frame never have less than an eighth of a frame', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 9, 40].map(cut => frameCalls(cut)),
    [1, 2, 4, 8, 8, 8, 8].map(part => CAPS.row / part)
  );
});

test('what the person paged in a row counts against the frame that draws the row itself', () => {
  // A block of 300 lines, paged once; then every view is gone (the pane's rows are
  // drawn anew, as after a reload) while what was unfolded is kept.
  const rows = [...conversation(4), answer('paged', 1, 300), answer('newest', 2)];
  const d = drive(rows);
  d.clickOn(`${d.v.key}-md-paged-1:all:more`);
  d.run(500);
  d.v.rows.drop();
  frames.clear();
  const seen = [];
  const render = MyClaude.prototype.render;
  MyClaude.prototype.render = function (cx) {
    const out = render.call(this, cx);
    seen.push(this.pos.names.filter(Boolean));
    return out;
  };
  try {
    d.draw();
    d.run(500);
  } finally {
    MyClaude.prototype.render = render;
  }
  // The newest row; then the paged one, which takes all a frame has (what shows folded
  // and the page); then the rows before it.
  assert.deepEqual(seen[0], ['newest']);
  assert.deepEqual(seen[1], ['paged', 'newest']);
  assert.equal(seen.at(-1).length, 6);
  assert.ok(Math.max(...frames.calls) < FRAME, `${frames.calls.join(' ')}`);
});
