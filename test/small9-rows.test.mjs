// tools/test.sh node test/small9-rows.test.mjs
// 5C2: a row whose view was lost (rowviews.js `lost`: the kit would not take the word that
// tells it to draw again) is drawn by the pane itself at every frame, with the frame's sum
// (`recentRows`). Two of them shared that sum newest first: the newer took what it
// liked, and the older was drawn with what was left, down to an eighth of what a row has,
// and stayed so: it was no row drawn anew, so the frame did not come back for it. Each
// now has its share of the sum, and what a newer one leaves is the older ones'.
// Counted in calls of the kit and in the lines a frame shows (as the rows5b tests count).
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { answer, countFrames, pieces } from './stubs/heavy.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { CAPS } = await import('../mod/rowparts.js');
const { frameCalls } = await import('../mod/transcript.js');
const frames = countFrames(MyClaude);

// What a frame of the pane may take: its own rows share what one row has, and the pane's
// own parts are under two thousand calls.
const FRAME = CAPS.row + 2000;

const grep = name => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'Grep',
  rev: 1,
  state: 'done',
  input: { pattern: name },
  result: { content: 'a\nb' },
});

// A pane at rest on a conversation that ends with these rows, the views of the rows in
// `lost` given up; then one more frame of it. Answers how many lines of each answer's
// fenced blocks that frame of the pane drew itself, by the answer's name, and its calls.
function frameOf(rows, lost = rows) {
  const d = drive([...conversation(2), ...rows]);
  d.state.run.state = 'idle';
  for (const row of lost) d.v.rows.lost.add(row);
  d.run(1000);
  frames.clear();
  const from = globalThis.__kit.calls.length;
  d.v.render(d.cx);
  const words = pieces(globalThis.__kit.calls.slice(from));
  const lines = {};
  for (const row of rows)
    lines[row.id] = (
      words.match(new RegExp(`"text ${row.id}b\\d+n\\d+"`, 'g')) ?? []
    ).length;
  return { d, lines, calls: frames.calls.at(-1) };
}

// What a row of eight fenced blocks shows with all a row has: drawn by the pane, alone.
const alone = () => frameOf([answer('solo')]).lines.solo;

test('one row whose view was lost has all a row has, as it had', () => {
  const whole = alone();
  // (Some 130 lines of the 240: what 6,000 calls pay for.)
  assert.ok(whole > 100, `${whole} lines`);
  // The same row with a view of its own shows as many: nothing is the pane's to draw.
  const { d, lines } = frameOf([answer('solo')], []);
  assert.equal(lines.solo, 0);
  assert.equal(d.v.rows.views.size, 3);
});

test('two rows whose view was lost: each has its share of what the frame may draw, the older as much as the newer', () => {
  const whole = alone();
  const { lines, calls } = frameOf([answer('old'), answer('new')]);
  // (The newer one was drawn whole, and the older with an eighth: 12 lines of 130.)
  assert.ok(
    lines.old >= lines.new * 0.8,
    `the older shows ${lines.old} lines, the newer ${lines.new}`
  );
  assert.ok(
    lines.old > whole / 3,
    `${lines.old} of the ${whole} it shows alone`
  );
  assert.ok(
    lines.new > whole / 3,
    `${lines.new} of the ${whole} it shows alone`
  );
  // And the frame is no more than a frame may be.
  assert.ok(calls < FRAME, `${calls} calls for the frame`);
  assert.equal(CAPS.row, frameCalls());
});

test('three of them: no one of them is left with the least', () => {
  const { lines, calls } = frameOf([
    answer('one'),
    answer('two'),
    answer('three'),
  ]);
  const shown = [lines.one, lines.two, lines.three];
  assert.ok(
    Math.min(...shown) >= Math.max(...shown) * 0.7,
    `lines shown, oldest first: ${shown.join(' ')}`
  );
  assert.ok(
    Math.min(...shown) > 25,
    `lines shown, oldest first: ${shown.join(' ')}`
  );
  assert.ok(calls < FRAME, `${calls} calls for the frame`);
});

test("what a newer one does not need is the older one's", () => {
  const whole = alone();
  // A search's one line, and before it the heavy answer.
  const { lines, calls } = frameOf([answer('old'), grep('hit')]);
  assert.ok(
    lines.old >= whole * 0.9,
    `${lines.old} lines of the ${whole} it shows alone`
  );
  assert.ok(calls < FRAME, `${calls} calls for the frame`);
});

test('a row with a view of its own between them takes nothing from their shares', () => {
  const rows = [answer('old'), answer('mid'), answer('new')];
  const { d, lines } = frameOf(rows, [rows[0], rows[2]]);
  assert.ok(d.v.rows.views.has(rows[1]), 'the one between them has its view');
  assert.equal(lines.mid, 0, 'which the pane does not draw');
  assert.ok(
    lines.old >= lines.new * 0.8,
    `the older shows ${lines.old} lines, the newer ${lines.new}`
  );
});

test('a row whose view was lost that the frame does not draw has no share', () => {
  const whole = alone();
  // One folded away with the steps of a turn that is over ("4 steps").
  const steps = Array.from({ length: 4 }, (_, i) => grep(`step${i}`));
  const rows = [...steps, ...conversation(2, { tag: 'z' }), answer('solo')];
  const folded = frameOf(rows, [steps[1], rows.at(-1)]);
  assert.equal(folded.d.v.pos.names.includes(steps[1].id), false, 'the step is folded away');
  assert.equal(folded.lines.solo, whole);
  // One before the rows a frame holds (forty of them).
  const many = [answer('far'), ...conversation(60, { tag: 'y' }), answer('solo')];
  const far = frameOf(many, [many[0], many.at(-1)]);
  assert.equal(far.d.v.pos.names.includes('far'), false, 'the old one is not drawn');
  assert.equal(far.lines.solo, whole);
});

test('behind a row drawn anew such a row has what that one left, as any row: no frame is more than a frame may be', () => {
  const stuck = answer('stuck');
  const d = drive([...conversation(2), stuck]);
  d.state.run.state = 'idle';
  d.v.rows.lost.add(stuck);
  d.run(1000);
  // A row comes that takes under half of what a frame has for its own rows.
  frames.clear();
  d.news([answer('fresh', 2)]);
  d.run(1000);
  // (With its whole share behind that row, the frame was 9,300 calls.)
  assert.ok(Math.max(...frames.calls) < FRAME, `${frames.calls.join(' ')}`);
  assert.equal(d.seen.earlier, 0, 'every row is drawn');
  assert.ok(d.v.rows.views.has(d.state.items.at(-1)), 'the new row by a view of its own');
});
