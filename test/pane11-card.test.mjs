// tools/test.sh node test/pane11-card.test.mjs
// A line of the log has a bound: a request whose line is too long has its long lists cut
// to their two ends, with an item in the middle that says how many went ("… [1200 items
// cut] …", bridge.py `lists_cut`). The card counted cut characters only, and said nothing
// of edits it did not hold; the call that is approved is whole. The card says both.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

const { askCard } = await import('../mod/asks.js');
const { cutItems, cutSays } = await import('../mod/askwords.js');

holdClock();

async function card(request) {
  const { v, ask } = await askingPane({ request });
  const draw = () => {
    v.t = theme;
    return askCard(v, ask);
  };
  return {
    said: () => texts(draw()),
    colorOf: text => {
      const el = elements(draw()).find(e =>
        e.calls.some(([name, args]) => name === 'child' && args[0] === text)
      );
      return el?.calls.filter(([name]) => name === 'text_color').pop()?.[1][0] ?? null;
    },
  };
}

const gone = n => `… [${n} items cut] …`;
const edit = i => ({ old_string: `old ${i}`, new_string: `new ${i}` });
// (A string as the daemon cuts it: half its limit from each end.)
const cutString = n => `${'a'.repeat(8000)}\n… [${n} characters cut] …\n${'b'.repeat(8000)}`;

test('6P9 cutItems: the items every cut list of a request lacks, however deep', () => {
  assert.equal(cutItems({ command: 'ls' }), 0);
  assert.equal(cutItems({ edits: [edit(1), gone(1200), edit(2)] }), 1200);
  assert.equal(cutItems({ a: [1, gone(5), 2], b: { c: [[gone(7)], 'x'] }, d: null }), 12);
  // Only as an item of a list: the same words as a value, or in a sentence, are words.
  assert.equal(cutItems({ note: gone(9) }), 0);
  assert.equal(cutItems({ list: [`see ${gone(9)}`] }), 0);
  assert.equal(cutItems(null), 0);
  assert.equal(cutItems('… [3 items cut] …'), 0);
});

test('6P9 what the card says of it: characters, items, or both', () => {
  assert.equal(cutSays(0, 0), null);
  assert.equal(
    cutSays(12345, 0),
    '12,345 characters in the middle are not shown. Allowing covers them too.'
  );
  assert.equal(
    cutSays(0, 1200),
    '1,200 items in the middle of a list are not shown. Allowing covers them too.'
  );
  assert.equal(
    cutSays(0, 1),
    '1 item in the middle of a list is not shown. Allowing covers it too.'
  );
  assert.equal(
    cutSays(12345, 1200),
    '12,345 characters in the middle and 1,200 items in the middle of a list are not shown. Allowing covers them too.'
  );
});

test('6P9 a card for edits whose list the log cut says how many edits it does not hold', async () => {
  const SAYS = '1,200 items in the middle of a list are not shown. Allowing covers them too.';
  const pane = await card({
    tool_name: 'MultiEdit',
    input: { file_path: '/w/a.txt', edits: [edit(1), edit(2), gone(1200), edit(1203), edit(1204)] },
  });
  const said = pane.said();
  assert.ok(said.includes(SAYS), said.join(' | '));
  assert.equal(pane.colorOf(SAYS), 'warn');
  // The item that says so is no edit: nothing is said of its "fields".
  assert.deepEqual(said.filter(text => /^Edit \d+: /.test(text)), []);
  // With a string cut as well, both are said in one line.
  const both = await card({
    tool_name: 'mcp__files__put',
    input: { parts: [{ body: cutString(345) }, gone(40), { body: 'x' }] },
  });
  assert.ok(
    both
      .said()
      .includes(
        '345 characters in the middle and 40 items in the middle of a list are not shown. Allowing covers them too.'
      ),
    both.said().join(' | ')
  );
  // A list that is whole says nothing.
  const whole = await card({
    tool_name: 'MultiEdit',
    input: { file_path: '/w/a.txt', edits: [edit(1), edit(2)] },
  });
  assert.equal(whole.said().some(text => /not shown\. Allowing/.test(text)), false);
});
