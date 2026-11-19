// tools/test.sh node
// What one drawing of a row may cost (mod/transcript.js `Budget`): a sum for what shows
// without being asked, and a second one for what the person paged or unfolded. Each block
// used to show what was asked of it whatever the others took: two blocks paged in one
// row, or a handful of steps unfolded by hand, were more calls of the kit than a view has
// time for. Counted as test/rows3-budget.test.mjs counts: every call of the kit the row's
// own view makes for one drawing.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import {
  answer,
  callsOf,
  edit,
  editor,
  pieces,
  read,
  says,
} from './stubs/heavy.mjs';

const { CAPS } = await import('../mod/rowparts.js');

// What a row's view has time for, with room to spare: own and asked together, and what
// neither counts (the lines that page, the row's own line).
const MOST = 13000;

test('three blocks paged by hand in one answer: the row still fits a drawing, and the block that got no lines says why', async () => {
  const row = answer('big', 3, 300);
  const d = drive([...conversation(4), row]);
  const block = i => `${d.v.key}-md-big-${2 * i + 1}`;
  for (const i of [0, 1, 2]) d.clickOn(`${block(i)}:all:more`);
  d.run(300);
  const calls = callsOf(d, row);
  // (Each showed its 140 lines whatever the others did: 19,000 calls.)
  assert.ok(
    calls.length < MOST,
    `${calls.length} calls for one drawing of the answer`
  );
  const drawn = pieces(calls);
  // The first one asked shows the whole page it was asked for.
  assert.ok(
    drawn.includes('"text bigb0n139"'),
    'the first block shows its page'
  );
  assert.equal(drawn.includes('"text bigb0n140"'), false);
  // The sum for what was asked is one page of the costliest lines: the second block has
  // what the first left of it, the third none, and each says where its lines are.
  const second = Math.floor(
    (CAPS.rowAsked - 100 * CAPS.codeLine) / CAPS.codeLine
  );
  assert.ok(second > 0 && second < 100);
  assert.ok(drawn.includes(`"text bigb1n${40 + second - 1}"`));
  assert.equal(drawn.includes(`"text bigb1n${40 + second}"`), false);
  const words = calls.flatMap(([n, a]) =>
    n === 'child' && typeof a[0] === 'string' ? [a[0]] : []
  );
  // (How many lines the block has besides the ones that show.)
  assert.ok(
    words.includes(`${300 - 40 - second} more lines: fold another block first`),
    `the second block says so: ${words.filter(w => w.includes('more line'))}`
  );
  assert.ok(
    words.includes('260 more lines: fold another block first'),
    'and the third'
  );
  // What shows folded of each is still there: nothing is taken from what was not asked.
  for (const i of [0, 1, 2])
    assert.ok(drawn.includes(`"text bigb${i}n39"`), `block ${i}`);

  // A find that stands in the page of the block that got none of it shows what it found.
  assert.equal(drawn.includes('"text bigb2n120"'), false);
  await d.command('find:text bigb2n120"');
  d.run(500);
  assert.ok(
    pieces(callsOf(d, row)).includes('"text bigb2n120"'),
    'the line that was found is drawn'
  );
  await d.command('find:close');
  d.run(500);
  assert.equal(pieces(callsOf(d, row)).includes('"text bigb2n120"'), false);

  // "Show less" on the first gives its part back: the second shows its page.
  d.clickOn(`${block(0)}:all:less`);
  d.run(300);
  const after = pieces(callsOf(d, row));
  assert.equal(after.includes('"text bigb0n40"'), false);
  assert.ok(
    after.includes('"text bigb1n139"'),
    'the second block shows its page now'
  );
});

test("steps unfolded by hand in an agent's row are paid from what the person asked for: so many show, not all", async () => {
  const agent = editor('ag', 15, {
    state: 'done',
    result: { content: 'done' },
  });
  const d = drive([...conversation(4), agent]);
  const step = i => `${d.v.key}-tool-tool:age${i}`;
  await d.command(`open:${d.v.key}-tool-tool:ag`);
  d.run(300);
  // The newest three steps show their diffs by themselves (rows3-budget.test.mjs); the
  // person unfolds eight older ones.
  const before = pieces(callsOf(d, agent));
  assert.ok(before.includes('"text age14-0"'));
  assert.equal(before.includes('"text age5-0"'), false);
  for (let i = 2; i < 10; i += 1) await d.command(`open:${step(i)}`);
  d.run(300);
  const calls = callsOf(d, agent);
  // (Each showed 28 lines of its diff, outside every count: 20,000 calls.)
  assert.ok(
    calls.length < MOST,
    `${calls.length} calls for one drawing of the agent`
  );
  const drawn = pieces(calls);
  // Drawn from the newest up: the ones unfolded last in the list come first.
  const whole = Math.floor(CAPS.rowAsked / (CAPS.diff * CAPS.diffLine));
  assert.equal(whole, 3);
  for (const i of [9, 8, 7]) {
    assert.ok(drawn.includes(`"text age${i}-27"`), `step ${i} shows its diff`);
    assert.equal(says(calls, `${step(i)}:all:more`), 'Show 32 more lines');
  }
  assert.equal(
    drawn.includes('"text age2-0"'),
    false,
    'the oldest one has no line left'
  );
  assert.equal(says(calls, `${step(2)}:all:more`), 'Show 60 more lines');
  // What shows by itself is as it was: the newest steps keep their lines.
  assert.ok(drawn.includes('"text age14-27"'));
});

test('a block paged by hand takes nothing from what the row shows by itself', () => {
  // Eight blocks of thirty lines: the row's own sum pays for the first four and a part
  // of the fifth. Paging the last one (a click on the line that stands for it) shows it
  // whole, and the first ones as before.
  const row = answer('big', 8, 30);
  const d = drive([...conversation(4), row]);
  const block = i => `${d.v.key}-md-big-${2 * i + 1}`;
  const before = pieces(callsOf(d, row));
  assert.ok(before.includes('"text bigb3n29"'));
  assert.equal(before.includes('"text bigb7n0"'), false);
  const held = says(callsOf(d, row), `${block(4)}:all:more`);
  assert.match(held, /^Show \d+ more lines$/);
  d.clickOn(`${block(7)}:all:more`);
  d.run(300);
  const calls = callsOf(d, row);
  const after = pieces(calls);
  assert.ok(
    after.includes('"text bigb7n29"'),
    'the block that was asked for shows whole'
  );
  assert.ok(
    after.includes('"text bigb3n29"'),
    'and the first ones as they did'
  );
  assert.equal(says(calls, `${block(4)}:all:more`), held);
  assert.ok(calls.length < MOST);
});

// A block paged on and on draws a page of its lines at a time, with what shows folded
// while that is the first page: 200 coloured lines at once (a diff paged twice, a file
// that was read) were 12,000 to 14,000 calls for one drawing, more than a view has.
for (const [what, make, block, line] of [
  ['a diff', () => edit('big', {}, 500), 'tool-tool:big:all', n => `"text big-${n}"`],
  ['a file that was read', () => read('big', {}, 500), 'tool-tool:big:all', n => `"text big-${n}"`],
  ['a fenced block', () => answer('big', 1, 500), 'md-big-1:all', n => `"text bigb0n${n}"`],
]) {
  test(`${what} of five hundred lines, paged to its end: no drawing is more than a page and a bit, and every line is reached`, async () => {
    const row = make();
    const d = drive([...conversation(4), row]);
    if (row.kind === 'tool') await d.command(`open:${d.v.key}-tool-tool:big`);
    d.run(300);
    const seen = new Set();
    const look = () => {
      const calls = callsOf(d, row);
      const drawn = pieces(calls);
      for (let n = 0; n < 500; n += 1) if (drawn.includes(line(n))) seen.add(n);
      return calls;
    };
    let most = look().length;
    for (let page = 1; page <= 5; page += 1) {
      d.clickOn(`${d.v.key}-${block}:more`);
      d.run(300);
      const calls = look();
      most = Math.max(most, calls.length);
      const words = calls.flatMap(([n, a]) => (n === 'child' && typeof a[0] === 'string' ? [a[0]] : []));
      assert.equal(
        words.some(w => w.includes('fold another block first')),
        false,
        `page ${page}: nothing is held back from the one block that is paged`
      );
    }
    assert.ok(most < 9000, `${most} calls for the costliest drawing`);
    assert.equal(seen.size, 500, 'every line showed on some page');
  });
}

test("the oldest step of an agent whose newer steps took all the row shows by itself: paged, it is never held back, and every line of it is reached", async () => {
  // Fifteen edits: the newest take what the row shows unasked. The oldest has a diff of
  // 500 lines, and is the one the person pages.
  const agent = editor('ag', 15, { state: 'done', result: { content: 'done' } });
  agent.children[0] = edit('old', { parent: 'ag' }, 500);
  const d = drive([...conversation(4), agent]);
  await d.command(`open:${d.v.key}-tool-tool:ag`);
  d.run(300);
  const more = `${d.v.key}-tool-tool:old:all:more`;
  assert.equal(says(callsOf(d, agent), more), 'Show 128 more lines (500 not shown)');
  const seen = new Set();
  let most = 0;
  for (let page = 1; page <= 5; page += 1) {
    d.clickOn(more);
    d.run(300);
    const calls = callsOf(d, agent);
    most = Math.max(most, calls.length);
    const drawn = pieces(calls);
    for (let n = 0; n < 500; n += 1) if (drawn.includes(`"text old-${n}"`)) seen.add(n);
    const words = calls.flatMap(([n, a]) => (n === 'child' && typeof a[0] === 'string' ? [a[0]] : []));
    assert.equal(
      words.some(w => w.includes('fold another block first')),
      false,
      `page ${page}: nothing of the one paged block is held back`
    );
  }
  assert.equal(seen.size, 500, 'every line showed on some page');
  // The row's own sum, the page, and the lines that show folded of the paged block.
  assert.ok(most < 14500, `${most} calls for the costliest drawing`);
});

test('one step unfolded by hand is paid as asked for; the steps drawn after it are not', async () => {
  const agent = editor('ag', 15, { state: 'done', result: { content: 'done' } });
  const d = drive([...conversation(4), agent]);
  const step = i => `${d.v.key}-tool-tool:age${i}`;
  await d.command(`open:${d.v.key}-tool-tool:ag`);
  await d.command(`open:${step(9)}`);
  d.run(300);
  const calls = callsOf(d, agent);
  assert.equal(says(calls, `${step(9)}:all:more`), 'Show 32 more lines');
  // The row's own sum went to the newest steps; what was asked for has plenty left, and
  // is not what the older steps show by.
  for (const i of [8, 5, 0]) assert.equal(says(calls, `${step(i)}:all:more`), 'Show 60 more lines', `step ${i}`);
});
