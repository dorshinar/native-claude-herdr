// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// The real pane with its rows' own views (mod/rowviews.js), driven as the app would
// (drive.mjs): what its frames draw themselves, which view draws a row while it is written
// and after, how many views there are whatever the window does, and that a click in a
// row's view reaches the pane.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

// The words a frame's calls put there (plain ones, and markdown's): the pane's own, or
// those of the views it holds.
const words = (seen, { own }) =>
  (own ? seen.calls.slice(0, seen.own) : seen.calls.slice(seen.own)).flatMap(
    ([name, args]) =>
      name === 'child' && typeof args[0] === 'string'
        ? [args[0]]
        : name === 'markdown'
          ? [args[1]]
          : []
  );

const view = (d, row) => d.v.rows.views.get(row)?.entity ?? null;
const draws = (d, row) => (view(d, row) ? stateOf(view(d, row)).draws : null);

const bash = (id, output, more = {}) => ({
  id: `tool:${id}`,
  kind: 'tool',
  toolId: id,
  name: 'Bash',
  rev: 1,
  state: 'done',
  input: { command: `run ${id}` },
  result: { content: output },
  ...more,
});

test('pane: the rows a frame drew are their own views from the next, and sixty frames draw none again', () => {
  const rows = conversation(30);
  const d = drive(rows);
  // (The first frame drew them itself; the timer after it made the views.)
  assert.equal(d.views().length, 30);
  assert.equal(d.mounted().length, 30);
  assert.deepEqual(
    words(d.seen, { own: true }).filter(w => /^(answer|question) /.test(w)),
    []
  );
  assert.equal(
    words(d.seen, { own: false }).filter(w => /^(answer|question) /.test(w))
      .length,
    30
  );
  const before = d.v.rows.count.draws;
  assert.equal(before, 30);
  const calls = d.seen.own;
  for (let frame = 0; frame < 60; frame += 1) d.draw();
  assert.equal(d.v.rows.count.draws, before);
  assert.equal(
    d.seen.own,
    calls,
    "the pane's own frame is the same size every time"
  );
  // A box for each row and what stands around the rows, not the rows: twenty rows more
  // are a dozen calls each in a frame of the pane.
  const each = (calls - drive(conversation(10)).seen.own) / 20;
  assert.ok(each > 0 && each <= 14, `${each} calls a row in a frame of the pane`);
});

test('pane: a row is in its own view from its second frame, while it is written and when it is done', () => {
  const d = drive(conversation(12));
  const row = {
    id: 'a-new',
    kind: 'text',
    rev: 1,
    text: 'One',
    streaming: true,
  };
  // The row's first frame is the pane's; the next is its view's. (`news` runs both.)
  d.state.items.push(row);
  d.state.rev += 1;
  d.v.changed();
  assert.equal(view(d, row), null);
  d.draw();
  const made = d.v.rows.count.made;
  const its = view(d, row);
  assert.ok(its, 'the row has a view');
  assert.ok(words(d.seen, { own: false }).includes('One'));
  assert.equal(words(d.seen, { own: true }).includes('One'), false);
  // More of it arrives, piece by piece: the same view draws each, and only that view.
  const others = d.v.rows.count.draws - draws(d, row);
  for (const piece of [' two', ' three', ' four']) {
    row.text += piece;
    row.rev += 1;
    d.state.rev += 1;
    d.v.changed();
    assert.equal(stateOf(its).dirty, true, 'told with the news, not a frame later');
    d.draw();
    assert.equal(view(d, row), its);
    assert.ok(words(d.seen, { own: false }).includes(row.text));
    assert.equal(words(d.seen, { own: true }).includes(row.text), false);
  }
  assert.equal(draws(d, row), 4);
  assert.equal(
    d.v.rows.count.draws - draws(d, row),
    others,
    'no other row was drawn again'
  );
  // It is done: nothing moves. The same view, told once more.
  row.streaming = false;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  assert.equal(view(d, row), its);
  assert.equal(stateOf(its).released, false);
  assert.equal(d.v.rows.count.made, made);
  assert.equal(draws(d, row), 5);
  assert.ok(d.atEnd(), 'the view followed the end throughout');
});

test('pane: a late answer to a finished call draws its row again; "everything open" draws the calls and thoughts', () => {
  const call = bash('b1', '', { state: 'running', result: null });
  const thought = {
    id: 'th1',
    kind: 'thinking',
    rev: 1,
    text: 'Let me think.',
    ms: 1500,
  };
  const rows = [
    ...conversation(6),
    thought,
    call,
    { id: 'a-end', kind: 'text', rev: 1, text: 'Done.' },
  ];
  const d = drive(rows);
  assert.equal(draws(d, call), 1);
  // The command's output, a moment after the turn went on.
  call.state = 'done';
  call.result = { content: 'late output' };
  call.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  assert.equal(draws(d, call), 2);
  // (fold24: the row is one line: what the command printed shows with everything open.)
  assert.equal(words(d.seen, { own: false }).includes('late output'), false);
  const all = d.v.rows.count.draws;
  // Ctrl+O: the thought unfolds. Rows that read nothing of it are drawn again too (the
  // one word for what every row reads says so): once.
  d.v.toggleDetails(d.cx);
  d.draw();
  assert.ok(words(d.seen, { own: false }).includes('late output'));
  assert.equal(draws(d, thought), 2);
  assert.equal(draws(d, call), 3);
  assert.equal(d.v.rows.count.draws, all + rows.length);
});

test('pane: a fold clicked in a row draws that row again, and the pane looks where that leaves the view', async () => {
  const call = bash('b1', 'one\ntwo');
  const rows = [
    ...conversation(8),
    call,
    { id: 'a-end', kind: 'text', rev: 1, text: 'Done.' },
  ];
  const d = drive(rows);
  // (Until nothing else asks the pane for a frame.)
  d.run(5000);
  const head = `${d.v.key}-tool-tool:b1`;
  const all = d.v.rows.count.draws;
  const frames = d.v.perf.frames;
  // (fold24: a command is one line until its head is clicked. The fold that is clicked
  // here unfolds it; it folded it.)
  assert.equal(words(d.seen, { own: false }).includes('two'), false);
  // The click is the view's own call: its `notify` draws the row; the pane is told too.
  d.clickOn(head);
  assert.ok(d.v.perf.frames > frames, 'the pane drew');
  assert.equal(draws(d, call), 2);
  assert.equal(d.v.rows.count.draws, all + 1);
  assert.ok(words(d.seen, { own: false }).includes('two'));
  assert.equal(d.v.open.get(head), true);
  // What a fold starts in the scroll (the view stays where it is until the layout is
  // done) ends as it does for a row the pane draws.
  d.run(500);
  assert.equal(d.v.pos.pinned, false);
  assert.ok(d.atEnd());
  // Folded by its line again, and unfolded from outside the row (a scripted command, a
  // find): the view read that.
  d.clickOn(head);
  d.run(500);
  assert.equal(words(d.seen, { own: false }).includes('two'), false);
  await d.command(`open:${head}`);
  d.run(100);
  assert.equal(draws(d, call), 4);
  assert.ok(words(d.seen, { own: false }).includes('two'));
});

test('pane: copy and "go back" in a row\'s view reach the pane', () => {
  const rows = conversation(8);
  const d = drive(rows);
  const first = rows[0];
  assert.ok(view(d, first));
  d.clickOn(`${d.v.key}-ucopy-${first.id}`);
  assert.equal(d.cx.clipboard, 'question 0');
  assert.equal(d.v.copied, `u:${first.id}`);
  assert.equal(draws(d, first), 2, 'the button says "Copied"');
  d.run(1500);
  assert.equal(d.v.copied, null);
  assert.equal(draws(d, first), 3);
  // The sheet opens over the transcript: the pane's own state, drawn by the pane.
  d.clickOn(`${d.v.key}-urewind-${first.id}`);
  assert.equal(d.v.sheet?.what, 'rewind');
  assert.equal(d.v.sheet.uuid, first.uuid);
});

test('pane: never more views than rows in the frame, whatever the window does; a closed pane has none', async () => {
  let seed = 11;
  const random = n => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const d = drive(conversation(200));
  let most = 0;
  let batch = 0;
  for (let round = 0; round < 160; round += 1) {
    const what = random(9);
    if (what === 0 && d.seen.earlier) d.click('earlier');
    else if (what === 1 && d.seen.later) d.click('later');
    else if (what === 2)
      d.news(conversation(1 + random(5), { tag: `n${(batch += 1)}-` }));
    else if (what === 3)
      await d.command(`scroll:${['prev', 'next', 'top', 'bottom'][random(4)]}`);
    else if (what === 4) d.scroll(random(2) ? 300 : -300);
    else if (what === 5) await d.command(`find:answer ${random(200)}`);
    else if (what === 6) await d.command('find:close');
    else if (what === 7 && d.seen.latest) d.click('latest');
    else d.run(300);
    const inFrame = d.seen.names.filter(name => name != null).length;
    const live = d.views().length;
    assert.ok(
      live <= inFrame,
      `round ${round}: ${live} views, ${inFrame} rows in the frame`
    );
    assert.ok(live <= 80, `round ${round}: ${live} views`);
    assert.equal(live, d.v.rows.views.size, 'a view nobody keeps');
    most = Math.max(most, live);
  }
  assert.ok(most >= 40, `${most} views at most`);
  // Another conversation in the pane: the old rows' views go with their rows.
  const fresh = conversation(5, { tag: 'fresh-' });
  await d.command('find:close');
  d.state.items.length = 0;
  d.state.items.push(...fresh);
  d.state.rev += 1;
  d.v.changed();
  d.v.sticky();
  d.draw();
  d.run(2000);
  assert.deepEqual(
    d.views().map(entity => stateOf(entity).props.row.id).sort(),
    fresh.map(row => row.id).sort()
  );
  await d.v.close(d.cx);
  assert.equal(d.views().length, 0);
});
