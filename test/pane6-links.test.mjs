// tools/test.sh node
// What a search found, in the pane as it is wired: the list pages as every block does
// (transcript.js `pagedBlock`), and what the list is for holds whoever puts it together:
// a click on a result opens its address, paged to its end every result is there from the
// first on, and a result costs the row little (an agent of many searches shows them all).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { CAPS, pagesOpen } = await import('../mod/rowparts.js');

const hits = (n, tag = '') =>
  Array.from({ length: n }, (_, i) => ({
    title: `Result ${tag}number ${i + 1}.`,
    url: `https://example.org/${tag}page-${i + 1}/`,
  }));
const search = (id, results, more = {}) => ({
  id: `tool:${id}`,
  kind: 'tool',
  toolId: id,
  name: 'WebSearch',
  rev: 1,
  state: 'done',
  input: { query: 'numbers' },
  result: {
    content: 'results',
    structured: {
      query: 'numbers',
      results: [{ content: results }, 'What the search said of them.'],
    },
  },
  ...more,
});
// The calls of the kit that drew the row, and the words among them.
const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
const words = (d, row) =>
  callsOf(d, row).flatMap(([, args]) =>
    args.filter(a => typeof a === 'string')
  );
const count = (d, row) =>
  words(d, row).filter(s => /^Result \S*number \d+\.$/.test(s)).length;

// A conversation that ends with a search of `n` results, its row unfolded.
function withSearch(n) {
  const row = search('ws', hits(n));
  const d = drive([...conversation(6), row]);
  const block = `${d.v.key}-tool-${row.id}`;
  d.v.open.set(block, true);
  d.v.userScrolled();
  d.draw();
  return { d, row, block };
}

test('links: a click on a result opens its address', () => {
  const { d, row } = withSearch(3);
  const opened = [];
  d.cx.open_url = url => opened.push(url);
  assert.equal(count(d, row), 3);
  d.click(`tool-${row.id}-link-1`);
  assert.deepEqual(opened, ['https://example.org/page-2/']);
});

// (24P3: a page at once past the first ones, which fold away above as any block's, and
// a line brings them back. The list only grew: 260 results at the 28 calls each costs
// are more than a row draws for what it was asked.)
test('links: the list pages by its own lines under the hand, a page at once, and a line brings the results before back', () => {
  const { d, row, block } = withSearch(260);
  const all = `${block}:all`;
  let stays = 0;
  const said = d.v.userScrolled.bind(d.v);
  d.v.userScrolled = () => {
    stays += 1;
    said();
  };
  assert.equal(count(d, row), CAPS.links);
  assert.ok(words(d, row).includes('Show 50 more results (250 not shown)'));
  // Under the list, what the search itself answered: after the line that pages.
  const said1 = words(d, row);
  assert.ok(
    said1.indexOf('Show 50 more results (250 not shown)') <
      said1.findIndex(s => s.includes('What the search said'))
  );
  for (let page = 1; page <= 5; page += 1) {
    d.click(`tool-${row.id}:all:more`);
    assert.equal(pagesOpen(d.v.open.get(all)), page);
    assert.equal(count(d, row), page === 1 ? CAPS.links + CAPS.linksPage : CAPS.linksPage);
  }
  assert.equal(stays, 5, 'each click is the hand on the block: the view stays');
  // The last page shows; the ones before folded away above, and a line brings them back.
  assert.ok(!words(d, row).includes('Result number 1.'));
  assert.ok(words(d, row).includes('Result number 211.'));
  assert.ok(words(d, row).includes('Result number 260.'));
  assert.ok(words(d, row).includes('Show 50 results before (results 1–210 not shown)'));
  d.click(`tool-${row.id}:all:before`);
  assert.equal(pagesOpen(d.v.open.get(all)), 4);
  assert.ok(words(d, row).includes('Result number 161.'));
  assert.ok(!words(d, row).includes('Result number 211.'));
  d.click(`tool-${row.id}:all:less`);
  assert.equal(count(d, row), CAPS.links);
});

test('links: a result takes little of what a row draws unasked: an agent of fifteen searches shows the first results of each', () => {
  const steps = Array.from({ length: CAPS.steps }, (_, i) =>
    search(`s${i}`, hits(CAPS.links, `s${i}-`), { parent: 'ag' })
  );
  const agent = {
    id: 'tool:ag',
    kind: 'tool',
    toolId: 'ag',
    name: 'Agent',
    rev: 1,
    state: 'running',
    at: 1_700_000_000_000,
    input: {
      description: 'Look things up',
      prompt: 'Do it',
      subagent_type: 'general-purpose',
    },
    children: steps,
  };
  const d = drive([...conversation(6), agent]);
  // (Every call and thought unfolded, as Ctrl+O does.)
  d.v.toggleDetails(d.cx);
  d.draw();
  assert.equal(count(d, agent), CAPS.steps * CAPS.links);
});
