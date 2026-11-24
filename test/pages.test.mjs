// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// Long blocks a page at a time, in the pane as it is wired (mod/main.js, mod/findbar.js):
// the find opens a block as far down as the text is, and puts it back as it was.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { conversation, drive } from './drive.mjs';

const { pagesOpen } = await import('../mod/rowparts.js');

const said = d => d.seen.calls.flatMap(([, args]) => args.filter(a => typeof a === 'string'));

// A conversation that ends with a command whose output is 2,000 lines; `words[i]` is what
// line i says.
function withLongOutput(words = {}) {
  const out = Array.from({ length: 2000 }, (_, i) => words[i] ?? `line ${i} of it`);
  const rows = conversation(12);
  rows.push({
    id: 'tool:big',
    kind: 'tool',
    toolId: 'big',
    name: 'Bash',
    rev: 1,
    state: 'done',
    input: { command: 'seq 2000' },
    result: { content: out.join('\n') },
  });
  return rows;
}

// (fold24: a command is one line until its head is clicked. These are about the pages
// of an output that shows: the person unfolded the call first.)
function unfolded(d) {
  d.clickOn(`${d.v.key}-tool-tool:big`);
  return d;
}

test('wired: a find deep in a long output opens it that far; closing the bar folds it back', async () => {
  const d = unfolded(drive(withLongOutput({ 1950: 'the needle is here' })));
  const all = `${d.v.key}-tool-tool:big-out:all`;
  assert.equal(said(d).includes('line 9 of it'), true);
  assert.equal(said(d).includes('line 10 of it'), false);
  await d.command('find:the needle');
  d.run(400);
  assert.equal(said(d).includes('the needle is here'), true);
  // 10 lines show folded, then 100 a page: line 1950 is on the 20th.
  assert.equal(pagesOpen(d.v.open.get(all)), 20);
  await d.command('find:close');
  assert.equal(pagesOpen(d.v.open.get(all)), 0);
  assert.equal(said(d).includes('the needle is here'), false);
  assert.equal(said(d).includes('line 9 of it'), true);
});

test('wired: what the person paged open further than the find needs stays theirs', async () => {
  const d = unfolded(drive(withLongOutput({ 50: 'the needle is here' })));
  const all = `${d.v.key}-tool-tool:big-out:all`;
  d.click('tool-tool:big-out:all:more');
  d.click('tool-tool:big-out:all:more');
  d.click('tool-tool:big-out:all:more');
  assert.equal(pagesOpen(d.v.open.get(all)), 3);
  await d.command('find:the needle');
  d.run(400);
  assert.equal(pagesOpen(d.v.open.get(all)), 3);
  await d.command('find:close');
  assert.equal(pagesOpen(d.v.open.get(all)), 3);
  assert.equal(said(d).includes('line 309 of it'), true);
});

test('wired: more of the same words, found further down the same block, opens it further', async () => {
  const d = drive(withLongOutput({ 50: 'needle one', 950: 'needle two' }));
  const all = `${d.v.key}-tool-tool:big-out:all`;
  await d.command('find:needle');
  d.run(400);
  assert.equal(pagesOpen(d.v.open.get(all)), 1);
  await d.command('find:needle two');
  d.run(400);
  assert.equal(pagesOpen(d.v.open.get(all)), 10);
  assert.equal(said(d).includes('needle two'), true);
  // Folded by hand while the bar is open: closing the bar does not open or fold it again.
  d.click('tool-tool:big-out:all:less');
  assert.equal(pagesOpen(d.v.open.get(all)), 0);
  await d.command('find:close');
  assert.equal(pagesOpen(d.v.open.get(all)), 0);
});

test('wired: a find in lines that folded away above brings them back, then puts the block as it was', async () => {
  const d = unfolded(drive(withLongOutput({ 5: 'the needle is here' })));
  const all = `${d.v.key}-tool-tool:big-out:all`;
  // Paged to the end: ten pages are drawn at once, the first thousand lines have folded away.
  d.v.open.set(all, 20);
  d.draw();
  assert.equal(said(d).includes('line 1999 of it'), true);
  assert.equal(said(d).includes('the needle is here'), false);
  assert.equal(said(d).includes('Show 100 lines before (lines 1–1,010 not shown)'), true);
  await d.command('find:the needle');
  d.run(400);
  assert.equal(said(d).includes('the needle is here'), true);
  await d.command('find:close');
  assert.equal(pagesOpen(d.v.open.get(all)), 20);
  assert.equal(said(d).includes('line 1999 of it'), true);
  // The line that pages back does: a page at a time.
  d.click('tool-tool:big-out:all:before');
  assert.equal(pagesOpen(d.v.open.get(all)), 19);
  assert.equal(said(d).includes('line 910 of it'), true);
  assert.equal(said(d).includes('line 1910 of it'), false);
});
