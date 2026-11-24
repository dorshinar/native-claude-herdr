// tools/test.sh node test/rows24-lists.test.mjs
// 24P1: four lists had no cap by count and were charged nothing to the row: a
// ReportFindings row (48 calls a finding: over a row's 6,500 at 135), a TodoWrite or
// TaskList row unfolded (20 an item: 317), the pictures of one message (26: 247), and
// the checklist over the box, which is drawn in the pane's own frame at every frame (17
// a to-do: over a frame's 12,000 at 648, over what the kit ends a frame for at 2,119;
// TaskCreate adds to it for a whole conversation). 24P3: a search's results were
// charged 12 calls for their 28 and never folded away: paged to the last of 5,000 the
// row drew 14,404 calls and said 6,120.
// Now each pages as every other block (transcript.js `pagedList`, rowparts.js `LISTS`),
// and the checklist shows the to-dos around the one the list is at.
// Counted in calls of the kit through the real row and the real pane, never by a time:
// (a) each list at 10 items, at its page's edge, one over it and at 5,000: the first
//     drawing ≤ FIRST, any later one ≤ ANY, and the row says what it cost (+ SLACK);
// (b) every item of 5,000 is reached by paging, a page at a time;
// (c) a find finds an item on a page that is not shown, and the row shows it;
// (d) a list no longer than what shows folded is drawn as it was: no paging line, no
//     box around a page (the 1,516 drawings of the recordings' rows are the same calls
//     as at e98d8ca: compared in scratch, `/tmp/mc-rows24/digest.mjs`);
// (e) the checklist over the box: AT MOST CHECKLIST calls whatever the list, the
//     to-dos around the current one, the counts of what is above and below, the
//     heading's counts of the whole list.
// Red before (at e98d8ca, the caps handed to that tree, which has no `LISTS`): 19 of 20.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, words } from './stubs/heavy.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { CAPS, LISTS, ids, rowTexts } = await import('../mod/rowparts.js');
const { findCommand } = await import('../mod/findbar.js');
const { todosShown } = await import('../mod/tools.js');
// The calls of the kit the pane's own last frame made (not those of its rows' views).
let frame = [];
const render = MyClaude.prototype.render;
MyClaude.prototype.render = function (cx) {
  const from = globalThis.__kit.calls.length;
  const out = render.call(this, cx);
  frame = globalThis.__kit.calls.slice(from);
  return out;
};

const FIRST = CAPS.row + 500; // a row as it shows by itself (test/draw23-lines.test.mjs)
const ANY = CAPS.row + CAPS.rowAsked + 500; // and with all the person asked of it
const SLACK = 250; // what a row draws that it does not count: its own line, a frame
const CHECKLIST = 500; // what the checklist over the box may add to a frame of the pane

const tool = (name, input, structured, content = 'ok') => ({
  id: 'tool:x',
  kind: 'tool',
  toolId: 'x',
  name,
  rev: 1,
  state: 'done',
  input,
  result: { content, structured },
});
// The lists: what a row of `n` items is, what its paging is named by, how it pages, the
// words of item `i` (what a find looks for, and what shows it is drawn; null: a picture
// has none), and the id of item `i`'s element.
const LIST = {
  'a ReportFindings row': {
    how: LISTS.findings,
    row: n =>
      tool(
        'ReportFindings',
        {
          findings: Array.from({ length: n }, (_, i) => ({
            file: `src/part${i}.ts`,
            line: i + 1,
            short_summary: `Summary f${i}q of the count`,
            summary: `Part ${i} reads its count in the first pass and sets it in the second.`,
            failure_scenario: `a list of ${i} parts arrives empty`,
            category: 'bug',
            outcome: i % 3 ? undefined : 'fixed',
          })),
        },
        null
      ),
    says: i => `Summary f${i}q of the count`,
    item: (v, row, i) => `${ids.tool(v.key, row)}-finding-${i}`,
  },
  'a TodoWrite row, unfolded': {
    how: LISTS.todos,
    row: n =>
      tool(
        'TodoWrite',
        {
          todos: Array.from({ length: n }, (_, i) => ({
            content: `Do part t${i}q`,
            status: ['pending', 'in_progress', 'completed'][i % 3],
            activeForm: `Doing part t${i}q`,
          })),
        },
        null
      ),
    says: i => (i % 3 === 1 ? `Doing part t${i}q` : `Do part t${i}q`),
    item: (v, row, i) => `${ids.tool(v.key, row)}-todo-${i}`,
    word: 'to-do',
  },
  'a TaskList row, unfolded': {
    how: LISTS.todos,
    row: n =>
      tool('TaskList', {}, { tasks: Array.from({ length: n }, (_, i) => ({ id: String(i), subject: `Do part k${i}q`, status: 'pending', blockedBy: [] })) }),
    says: i => `#${i} Do part k${i}q`,
    item: (v, row, i) => `${ids.tool(v.key, row)}-todo-${i}`,
    word: 'task',
  },
  'the pictures of one message': {
    how: LISTS.pictures,
    row: n => ({
      id: 'u9',
      kind: 'user',
      rev: 1,
      uuid: 'u-9',
      text: 'see',
      images: Array.from({ length: n }, (_, i) => ({ id: `i${i}`, path: `/tmp/e${i}.png`, media_type: 'image/png' })),
    }),
    name: (v, row) => ids.all(`${v.key}-pics-${row.id}`),
    says: null,
    item: (v, row, i) => `${v.key}-img-${row.id}-${i}`,
  },
  "the pictures of a call's answer": {
    how: LISTS.pictures,
    row: n => ({
      ...tool('mcp__shots__take', { what: 'all' }, null),
      result: {
        content: Array.from({ length: n }, (_, i) => ({ type: 'image', source: { path: `/tmp/s${i}.png`, media_type: 'image/png', bytes: 10 } })),
        structured: null,
      },
    }),
    name: (v, row) => ids.all(`${ids.tool(v.key, row)}-pics`),
    says: null,
    item: (v, row, i) => `${v.key}-img-${row.id}-r${i}`,
  },
  "a WebSearch row's results": {
    how: LISTS.links,
    row: n =>
      tool(
        'WebSearch',
        { query: 'gpui' },
        { query: 'gpui', results: [{ content: Array.from({ length: n }, (_, i) => ({ title: `Title w${i}q of a page`, url: `https://example.com/page/${i}` })) }, 'Found them.'] }
      ),
    says: i => `Title w${i}q of a page`,
    item: (v, row, i) => `${ids.tool(v.key, row)}-link-${i}`,
  },
};
const nameOf = (list, v, row) => (list.name ? list.name(v, row) : ids.all(ids.tool(v.key, row)));
const MANY = 5000;

// Everything that has to be unfolded for the row's body to show.
function unfold(v, row) {
  if (row.kind === 'tool') v.open.set(ids.tool(v.key, row), true);
}
// The row drawn again with so many pages of its list open: its calls, the cost it said.
function paged(d, list, row, pages) {
  d.v.open.set(nameOf(list, d.v, row), pages);
  d.v.changed();
  d.draw();
  d.run(300);
  const calls = callsOf(d, row);
  return { calls, real: calls.length, said: d.v.rows.views.get(row).cost };
}
// A row in a pane, its body showing: the first drawing.
function shown(list, n) {
  const row = list.row(n);
  const d = drive([...conversation(3), row]);
  unfold(d.v, row);
  d.draw();
  d.run(300);
  const calls = callsOf(d, row);
  return { d, row, calls, real: calls.length, said: d.v.rows.views.get(row).cost };
}
// The names of the elements a drawing made.
const named = calls => new Set(calls.filter(([name]) => name === 'id').map(([, args]) => args[0]));
// Which items a drawing shows, by their place.
function items(list, d, row, calls, n) {
  const all = named(calls);
  const out = [];
  for (let i = 0; i < n; i += 1) if (all.has(list.item(d.v, row, i))) out.push(i);
  return out;
}

for (const [what, list] of Object.entries(LIST)) {
  const { after, page } = list.how;

  test(`24P1 (a) (d): ${what}: at 10, at ${after}, at ${after + 1} and at ${MANY.toLocaleString('en')} items the drawing is under its bound and says what it cost`, () => {
    for (const n of [10, after, after + 1, MANY]) {
      const { d, row, calls, real, said } = shown(list, n);
      assert.ok(real <= FIRST, `${n} items: ${real} calls, over ${FIRST}`);
      assert.ok(said + SLACK >= real, `${n} items: ${real} calls, and the row said ${said}`);
      const drawn = items(list, d, row, calls, n);
      const name = nameOf(list, d.v, row);
      if (n <= after) {
        // (d) Whole, as it was: every item, no paging line, no box around a page.
        assert.equal(drawn.length, n, `${n} items: all of them show`);
        assert.deepEqual(
          [...named(calls)].filter(id => id.startsWith(name)),
          [],
          `${n} items: nothing of a paged block`
        );
        assert.ok(said >= n * list.how.cost, `${n} items: charged to the row (${said})`);
      } else {
        // Folded: the first ones, and the line that shows more says how many there are.
        assert.deepEqual(drawn, Array.from({ length: after }, (_, i) => i), `${n} items: the first ${after} show`);
        const more = Math.min(page, n - after);
        const word = list.word ?? list.how.word;
        const rest = n - after > more ? ` (${(n - after).toLocaleString('en')} not shown)` : '';
        assert.ok(
          words(calls).includes(`Show ${more} more ${word}${more === 1 ? '' : 's'}${rest}`),
          `${n} items: ${JSON.stringify(words(calls).filter(w => w.startsWith('Show ')))}`
        );
      }
    }
  });

  test(`24P1 (b): ${what}: every one of ${MANY.toLocaleString('en')} items is reached by paging, a page at a time, each drawing under its bound`, () => {
    const { d, row } = shown(list, MANY);
    const seen = new Set();
    let most = 0;
    const last = Math.ceil((MANY - after) / page);
    for (let pages = 0; pages <= last; pages += 1) {
      const { calls, real, said } = paged(d, list, row, pages);
      most = Math.max(most, real);
      assert.ok(real <= ANY, `${pages} pages: ${real} calls, over ${ANY}`);
      assert.ok(said + SLACK >= real, `${pages} pages: ${real} calls, and the row said ${said}`);
      const drawn = items(list, d, row, calls, MANY);
      // One page at once past the ones that show folded: the first ones fold away.
      assert.ok(drawn.length <= after + page, `${pages} pages: ${drawn.length} items at once`);
      assert.equal(drawn.at(-1), Math.min(MANY, after + pages * page) - 1, `${pages} pages: the last one shown`);
      for (const i of drawn) seen.add(i);
    }
    assert.equal(seen.size, MANY, 'every item showed on some page');
    // What 24P3 measured: the last page of 5,000 says what it costs.
    assert.ok(most <= after * list.how.cost + page * list.how.cost + 600, `the costliest page: ${most} calls`);
  });

  if (list.says)
    test(`24P1 (c): ${what}: a find finds an item on a page that is not shown, and the row shows it there`, () => {
      const at = 4321;
      const { d, row } = shown(list, MANY);
      // What a find reads of the row holds every item, whatever shows.
      const read = rowTexts(row, { key: d.v.key, cwd: d.v.cwd, home: d.v.home }).texts;
      for (const i of [0, after, at, MANY - 1])
        assert.ok(
          read.some(text => text.text.includes(list.says(i))),
          `item ${i} is read`
        );
      findCommand(d.v, list.says(at), d.cx);
      d.draw();
      d.run(300);
      assert.equal(d.v.find.now?.row, row.id, 'the find stands in the row');
      const calls = callsOf(d, row);
      assert.ok(items(list, d, row, calls, MANY).includes(at), 'the item is drawn');
      assert.ok(words(calls).includes(list.says(at)), 'with its words');
      assert.ok(calls.length <= ANY, `${calls.length} calls, over ${ANY}`);
      assert.ok(d.v.rows.views.get(row).cost + SLACK >= calls.length);
      // The page it is on, as a find opens any paged block: by the block's name.
      const pages = d.v.open.get(nameOf(list, d.v, row));
      assert.equal(pages, Math.ceil((at + 1 - after) / page));
    });
}

// -- (e) the checklist over the box ---------------------------------------------------------------

const todo = (i, status = 'pending') => ({ id: String(i), content: `Do part c${i}q`, status, activeForm: `Doing part c${i}q` });
// A list of `n` to-dos, all before `at` done, the one at `at` being done.
const listAt = (n, at) => Array.from({ length: n }, (_, i) => todo(i, i < at ? 'completed' : i === at ? 'in_progress' : 'pending'));
// A frame of a pane with that checklist open: its calls, and the words it drew.
function checklist(todos, open = true) {
  const d = drive(conversation(40));
  d.state.todos = todos;
  if (todos) d.v.open.set(`${d.v.key}-todos`, open);
  d.draw();
  d.draw();
  return { calls: frame.length, said: words(frame) };
}

test(`24P1 (e): the checklist over the box, open: at most ${CHECKLIST} calls whatever the list, at 10, ${CAPS.checklist}, ${CAPS.checklist + 1} and ${MANY.toLocaleString('en')} to-dos`, () => {
  const none = checklist(null).calls;
  let most = 0;
  for (const n of [10, CAPS.checklist, CAPS.checklist + 1, 648, 2119, MANY]) {
    for (const at of [0, n >> 1, n - 1]) {
      const { calls } = checklist(listAt(n, at));
      most = Math.max(most, calls - none);
      assert.ok(calls - none <= CHECKLIST, `${n} to-dos at ${at}: ${calls - none} calls, over ${CHECKLIST}`);
    }
  }
  if (process.env.ROWS24_SAY) console.log(`the checklist's costliest frame: ${most} calls over a pane with none`);
  // (And it is near its bound: a bound of thousands would hold of anything.)
  assert.ok(most > CHECKLIST / 2, `the costliest: ${most} calls`);
  // Folded, the list costs its one line, whatever it holds.
  assert.ok(checklist(listAt(MANY, 7), false).calls - none <= 60);
});

test('24P1 (e): a list that shows whole is drawn as it was: every to-do, no line of what is not shown', () => {
  for (const n of [10, CAPS.checklist]) {
    const { said } = checklist(listAt(n, 3));
    for (let i = 0; i < n; i += 1) assert.ok(said.includes(`Do part c${i}q`), `to-do ${i} of ${n}`);
    assert.deepEqual(
      said.filter(w => w.includes('not shown')),
      []
    );
    assert.ok(said.includes(`3/${n}`));
  }
});

test('24P1 (e): a long list shows the to-dos around the current one, says how many are above and below, and its heading counts the whole list', () => {
  const { said } = checklist(listAt(MANY, 3000));
  // The heading: done of all, and what is being done.
  assert.ok(said.includes(`3000/${MANY}`), JSON.stringify(said.filter(w => w.includes('/'))));
  assert.ok(said.includes('Doing part c3000q'));
  // The window: a few done ones before the current, the ones that come next.
  const lead = CAPS.checklist >> 2;
  const from = 3000 - lead;
  const shown = said.filter(w => /^Do part c\d+q$/.test(w)).map(w => Number(/c(\d+)q/.exec(w)[1]));
  assert.deepEqual(shown, Array.from({ length: CAPS.checklist }, (_, i) => from + i));
  assert.deepEqual(
    said.filter(w => w.includes('not shown')),
    [`… ${from.toLocaleString('en')} more to-dos are not shown`, `… ${(MANY - from - CAPS.checklist).toLocaleString('en')} more to-dos are not shown`]
  );
  // One over the edge: the one to-do that does not show is said so.
  const edge = checklist(listAt(CAPS.checklist + 1, 0)).said;
  assert.deepEqual(
    edge.filter(w => w.includes('not shown')),
    ['… 1 more to-do is not shown']
  );
});

test('24P1 (e): which to-dos show: at the list\'s start, at its end, with none in progress, all done', () => {
  const most = CAPS.checklist;
  assert.deepEqual(todosShown(listAt(5, 2), most), { from: 0, to: 5 });
  assert.deepEqual(todosShown(listAt(most, most - 1), most), { from: 0, to: most });
  assert.deepEqual(todosShown(listAt(100, 0), most), { from: 0, to: most });
  assert.deepEqual(todosShown(listAt(100, 2), most), { from: 0, to: most });
  assert.deepEqual(todosShown(listAt(100, 50), most), { from: 50 - (most >> 2), to: 50 - (most >> 2) + most });
  assert.deepEqual(todosShown(listAt(100, 99), most), { from: 100 - most, to: 100 });
  // None in progress: the first that is not done.
  const waiting = listAt(100, 60).map(t => (t.status === 'in_progress' ? { ...t, status: 'pending' } : t));
  assert.equal(todosShown(waiting, most).from, 60 - (most >> 2));
  // All done (Claude still at work): its last ones.
  assert.deepEqual(todosShown(listAt(100, 100), most), { from: 100 - most, to: 100 });
  // Every to-do is in the window when it is the current one.
  for (let at = 0; at < 100; at += 1) {
    const { from, to } = todosShown(listAt(100, at), most);
    assert.ok(from <= at && at < to && to - from === most, `at ${at}: ${from} to ${to}`);
  }
});
