// tools/test.sh node
// A block that pages (a command's output, a file, a diff, a fenced block, what a card asks
// about) is put together in one place, transcript.js `pagedBlock`: these hold what that
// place must do for every kind of block, in the pane as it is wired.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { conversation, drive } from './drive.mjs';

const { pagesOpen } = await import('../mod/rowparts.js');

// A conversation that ends with a command whose output is 2,000 lines.
function withLongOutput() {
  const rows = conversation(12);
  rows.push({
    id: 'tool:big',
    kind: 'tool',
    toolId: 'big',
    name: 'Bash',
    rev: 1,
    state: 'done',
    input: { command: 'seq 2000' },
    result: {
      content: Array.from({ length: 2000 }, (_, i) => `line ${i} of it`).join(
        '\n'
      ),
    },
  });
  return rows;
}

test("paged: a block of the conversation paged by its own lines is the person's hand on it: the view stays there", () => {
  const d = drive(withLongOutput());
  const all = `${d.v.key}-tool-tool:big-out:all`;
  // (fold24: a command is one line until it is unfolded: here it was, before the hand
  // comes to its output.)
  d.v.open.set(`${d.v.key}-tool-tool:big`, true);
  d.v.changed();
  d.run(3000);
  let stays = 0;
  const said = d.v.userScrolled.bind(d.v);
  d.v.userScrolled = () => {
    stays += 1;
    said();
  };
  assert.equal(d.v.pos.chasing, true, 'the view follows the end');
  // "Show more", often enough for the first lines to fold away, then the line over the
  // block that brings them back, then "Show less".
  for (let i = 0; i < 12; i += 1) d.click('tool-tool:big-out:all:more');
  assert.equal(pagesOpen(d.v.open.get(all)), 12);
  assert.equal(stays, 12, 'each click said so');
  assert.equal(
    d.v.pos.chasing,
    false,
    'the end is not gone after: the block grew under the hand'
  );
  d.click('tool-tool:big-out:all:before');
  assert.equal(pagesOpen(d.v.open.get(all)), 11);
  assert.equal(stays, 13);
  d.click('tool-tool:big-out:all:less');
  assert.equal(pagesOpen(d.v.open.get(all)), 0);
  assert.equal(stays, 14);
});
