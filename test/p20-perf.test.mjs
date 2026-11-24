// tools/test.sh node test/p20-perf.test.mjs
// 20P2: what one key put into the box was found character by character over the whole
// text (two thirds of a key in a large box): by slices now, with the same answers.
// 20P3: a card's reason and Claude's line of a command were written out at every frame.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { askCard } = await import('../mod/asks.js');
const { insertedChunk } = await import('../mod/input.js');

// As it was: the first unlike character from each end.
function byCharacters(before, now) {
  if (now.length <= before.length) return null;
  let head = 0;
  while (head < before.length && before[head] === now[head]) head += 1;
  let tail = 0;
  while (tail < before.length - head && before[before.length - 1 - tail] === now[now.length - 1 - tail]) tail += 1;
  return { at: head, text: now.slice(head, now.length - tail) };
}

const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

test('20P2: what a key put in is found as before, around every edge of a slice', () => {
  const rand = rng(20);
  const letters = 'ab\n 😀';
  const text = n => Array.from({ length: n }, () => letters[Math.floor(rand() * 5)]).join('');
  // Lengths around one, two and three slices, a change at each kind of place.
  for (const n of [0, 1, 5, 2047, 2048, 2049, 4095, 4096, 4097, 6200]) {
    const before = text(n);
    for (const at of new Set([0, 1, 2047, 2048, 2049, n - 2049, n - 2048, n - 1, n, Math.floor(rand() * (n + 1))])) {
      if (at < 0 || at > n) continue;
      for (const put of ['x', 'a', '\n', text(3), text(2048), text(5000)])
        for (const over of [0, 1, 3]) {
          const now = before.slice(0, at) + put + before.slice(Math.min(n, at + over));
          assert.deepEqual(insertedChunk(before, now), byCharacters(before, now), `${n} ${at} ${put.length} ${over}`);
        }
    }
  }
  // Nothing added.
  assert.equal(insertedChunk('abc', 'abc'), null);
  assert.equal(insertedChunk('abc', 'ab'), null);
  assert.deepEqual(insertedChunk('', 'x'), { at: 0, text: 'x' });
  // Half a pair is a character of its own here, as it was.
  assert.deepEqual(insertedChunk('😀', '😀😁'), byCharacters('😀', '😀😁'));
});

test('20P3: a card\'s reason and Claude\'s line are written out once, not at every frame', async () => {
  let reads = 0;
  const request = {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    display_name: 'Bash',
    tool_use_id: 'tu1',
    input: {
      command: 'ls',
      get description() {
        reads += 1;
        return 'Lists the‮ folder';
      },
    },
    get decision_reason() {
      reads += 1;
      return 'Because​ it asks';
    },
  };
  const { v, ask } = await askingPane({ request });
  v.t = theme;
  const first = texts(askCard(v, ask));
  const once = reads;
  assert.ok(once >= 2, String(once));
  assert.ok(first.includes('Lists the\\u{202E} folder'), JSON.stringify(first));
  // (25S3: the reason in quotation marks, behind who says it.)
  assert.ok(first.includes('"Because\\u{200B} it asks"'), JSON.stringify(first));
  for (let i = 0; i < 5; i += 1) assert.deepEqual(texts(askCard(v, ask)), first);
  // (The getters are read again by other parts of the card; the two lines are not made
  // again: what they cost is the writing out, kept under the card's own keys.)
  // (25S3: the lines of the "why" are kept as one list, `|whys`.)
  const why = `${v.key}-ask-${ask.id}|whys`;
  const says = `${v.key}-ask-${ask.id}|says`;
  assert.ok(v.cache.has(why));
  assert.ok(v.cache.has(says));
  // What is kept is what is drawn: a card that kept its lines and still wrote them out
  // again would not show these.
  v.cache.set(why, { value: ['KEPT WHY'] });
  v.cache.set(says, { value: 'KEPT SAYS' });
  const drawn = texts(askCard(v, ask));
  assert.ok(drawn.includes('KEPT WHY'), JSON.stringify(drawn));
  assert.ok(drawn.some(text => text.includes('KEPT SAYS')), JSON.stringify(drawn));
});
