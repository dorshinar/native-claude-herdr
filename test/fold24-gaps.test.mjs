// tools/test.sh node test/fold24-gaps.test.mjs
// What the tests of the folded tool calls did not hold (pass 24's tests lens, 24T: of 42
// faults planted in the folding's code, 13 lived). One test here for each that a person
// can meet, named by the lens' number of the fault it kills (F06 … F42); 24T6's two
// (F15: a line "0 tool calls:" over a call that runs; F27: a run that is stale after a
// burst of lines) and 24T4's (F40: "/tools folded" in a pane that is folded) among them.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { LOG } from './stubs/fold24-walk.mjs';
import {
  call,
  change,
  counted,
  failed,
  kids,
  person,
  said,
  thought,
  words,
} from './stubs/fold24.mjs';

const { createState } = await import('../mod/store.js');
const { foldRuns, recentRows } = await import('../mod/transcript.js');
const { CAPS } = await import('../mod/rowparts.js');

const kit = globalThis.__kit;
const shows = (d, text) => said(d).some(line => line.includes(text));
const running = n =>
  call(n, 'Bash', { state: 'running', result: null, at: 1_700_000_000_000 });
// "/tools open", "/tools folded", and the frame that follows.
async function tools(d, word) {
  await d.v.runLocal('tools', word, d.cx);
  d.draw();
}
// What reading every row finds, of copies of the rows: nothing kept for the real ones.
const whole = (state, open = false) =>
  foldRuns(
    state.items.map(row => ({ ...row })),
    null,
    open
  );

test('F06: a thought the person unfolded stays in sight when the run folds over it', () => {
  const last = running(3);
  const d = drive([person(0), thought(1), call(1), last]);
  assert.deepEqual(kids(d), ['u0', 'think:1', 'tool:c1', 'tool:c3']);
  d.clickOn(`${d.v.key}-think-think:1`);
  // (What it thought is drawn under its line: a box more.)
  const boxes = () =>
    d.seen.calls.filter(([name]) => name === 'border_l').length;
  const unfolded = boxes();
  assert.ok(unfolded > 0, 'the thought shows');
  change(d, last, { state: 'done', result: { content: 'printed 3' } });
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'think:1']);
  d.run(300);
  assert.equal(boxes(), unfolded, 'what he reads is still there');
  // Folded by its own line, it goes behind the run's.
  d.clickOn(`${d.v.key}-think-think:1`);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
});

test('F11: an answer of no word begins no run, and the words of an answer that follows no call are not read', () => {
  const none = n => ({
    id: `a${n}`,
    kind: 'text',
    rev: 1,
    text: '\n\n',
    streaming: false,
  });
  const runs = foldRuns([
    person(0),
    none(1),
    call(2),
    call(3),
    call(4),
    words(9),
  ]);
  assert.deepEqual(
    runs.map(run => [run.start, run.end, run.id]),
    [[2, 4, 'fold:tool:c2']]
  );
  // (A conversation of answers: each was asked for its words at every change.)
  let read = 0;
  const told = row =>
    new Proxy(row, {
      get(target, key) {
        if (key === 'text' || key === 'streaming') read += 1;
        return target[key];
      },
    });
  const talk = [];
  for (let n = 0; n < 200; n += 1)
    talk.push(person(2 * n), told(words(2 * n + 1)));
  assert.deepEqual(foldRuns(talk), []);
  assert.equal(read, 0);
});

test('F15: thoughts and a call that has not ended well are no run: no line "0 tool calls:" over a call that runs', () => {
  for (const state of [
    'running',
    'pending',
    'asking',
    'denied',
    'interrupted',
  ]) {
    const d = drive([
      person(0),
      thought(1),
      thought(2),
      thought(3),
      call(4, 'Bash', { state, result: null }),
    ]);
    assert.deepEqual(
      kids(d),
      ['u0', 'think:1', 'think:2', 'think:3', 'tool:c4'],
      state
    );
    assert.equal(
      said(d).some(text => /^\d+ tool calls?/.test(text)),
      false,
      state
    );
  }
  const d = drive([person(0), thought(1), thought(2), thought(3), failed(4)]);
  assert.deepEqual(kids(d), ['u0', 'think:1', 'think:2', 'think:3', 'tool:c4']);
});

test('F18: in the look before, Ctrl+O unfolds the calls and leaves a run of quiet steps folded, as it did', async () => {
  const d = drive([
    person(0),
    call(1, 'Read'),
    call(2, 'Read'),
    call(3, 'Grep'),
    words(4),
    person(10),
  ]);
  await tools(d, 'open');
  d.run(300);
  const folded = ['u0', 'fold:tool:c1', 'a4', 'u10'];
  assert.deepEqual(kids(d), folded);
  d.v.toggleDetails(d.cx);
  d.run(300);
  assert.deepEqual(kids(d), folded);
  d.v.toggleDetails(d.cx);
  d.run(300);
  assert.deepEqual(kids(d), folded);
});

test('F19: a run that begins before the first row a frame may draw is not folded there: its rows from there on are drawn one by one', () => {
  const d = drive([person(0)]);
  const rows = [
    person(0),
    call(1),
    call(2),
    call(3),
    call(4),
    call(5),
    call(6),
    words(99),
  ];
  const draw = floor => {
    kit.calls.length = 0;
    const view = recentRows(d.v, rows, {
      limit: 40,
      budget: Infinity,
      calls: Infinity,
      floor,
    });
    kit.calls.length = 0;
    return view;
  };
  assert.deepEqual(draw(0).names, ['u0', 'fold:tool:c1', 'a99']);
  // (Its line would stand before the floor: the rows went with it, and nothing said so.
  // Then its rows from the floor on were drawn one by one, a second shape of the same
  // page. scroll26: the line is drawn, as on every page that begins inside a run
  // (25B1), and a find unfolds the run its row is in: test/fold24-find.test.mjs.)
  const cut = draw(3);
  assert.deepEqual(cut.names, ['fold:tool:c1', 'a99']);
  assert.equal(cut.from, 1);
  // A run that begins at the floor is folded as ever.
  assert.deepEqual(draw(1).names, ['fold:tool:c1', 'a99']);
});

test('F27: after a burst of more lines than the log names the rows of (256), every row is read: a call of an earlier run that ended in the burst is in its run', () => {
  const s = createState();
  LOG.person(s, 0);
  LOG.asked(s, ['Read', 'Read', 'Read'], 1);
  LOG.answered(s, 'c1', false);
  LOG.answered(s, 'c1-1', false);
  // Two ended, one runs: no run to fold yet.
  assert.deepEqual(foldRuns(s.items, s), []);
  // The burst, with no frame between its lines: the third ends, Claude speaks, and
  // three hundred calls come and end.
  const named = s.touched.n;
  LOG.answered(s, 'c1-2', false);
  LOG.words(s, 2, 'Now the rest.');
  for (let n = 10; n < 310; n += 1) {
    LOG.asked(s, ['Bash'], n);
    LOG.answered(s, `c${n}`, false);
  }
  assert.ok(
    s.touched.n - named > s.touched.rows.length,
    `${s.touched.n - named} rows changed, ${s.touched.rows.length} are named`
  );
  const runs = foldRuns(s.items, s);
  assert.deepEqual(runs, whole(s));
  assert.deepEqual(
    runs.map(run => [run.id, run.count]),
    [
      ['fold:tool:c1', '3 tool calls:'],
      ['fold:tool:c10', '300 tool calls:'],
    ]
  );
});

test('F31: in the look before, a quiet step in the middle of a folded run that is quiet no more (steps of its own) ends the run there: the steps before it are a run still', () => {
  const s = createState();
  LOG.person(s, 0);
  LOG.asked(s, ['Read', 'Read', 'Read', 'Skill', 'Read', 'Read', 'Read'], 1);
  for (const id of ['c1', 'c1-1', 'c1-2', 'c1-3', 'c1-4', 'c1-5', 'c1-6'])
    LOG.answered(s, id, false);
  LOG.words(s, 2, 'Done.');
  LOG.person(s, 3);
  assert.deepEqual(
    foldRuns(s.items, s, true).map(run => [run.start, run.end]),
    [[1, 7]]
  );
  LOG.asked(s, ['Read'], 50, 'c1-3');
  const runs = foldRuns(s.items, s, true);
  assert.deepEqual(runs, whole(s, true));
  // (fold25, 24C3b: the second half's fold is kept under the name the run had, so
  // that what he unfolded stays unfolded; its line has a name of its own. It was
  // 'fold:tool:c1-4', a new name, folded.)
  assert.deepEqual(
    runs.map(run => [run.start, run.end, run.id, run.name]),
    [
      [1, 3, 'fold:tool:c1', undefined],
      [5, 7, 'fold:tool:c1', 'fold:tool:c1+tool:c1-4'],
    ]
  );
});

test("F33: a run's line is paid from what the frame has: a frame that draws one row anew ends when the lines have used it up", () => {
  const d = drive([person(0)]);
  const rows = [];
  for (let n = 0; n < 30; n += 1)
    rows.push(
      ...[1, 2, 3].map(i => call(n * 10 + i)),
      words(n * 10 + 5, 'And then.')
    );
  // Every answer has its own view but the newest, which this frame draws: after it,
  // only the lines cost the frame anything.
  const newest = rows.at(-1);
  const views = {
    mount: row => (row.kind === 'text' && row !== newest ? {} : null),
    plain: () => false,
    want: () => true,
  };
  const draw = calls => {
    kit.calls.length = 0;
    const view = recentRows(d.v, rows, {
      limit: 80,
      budget: Infinity,
      calls,
      views,
    });
    kit.calls.length = 0;
    return view;
  };
  const few = draw(CAPS.head + 5 * CAPS.fold);
  assert.equal(few.cut, true);
  const lines = few.names.filter(name => name.startsWith('fold:')).length;
  assert.ok(lines >= 4 && lines <= 6, `${lines} lines drawn`);
  // With enough for all of them, all thirty.
  const all = draw(CAPS.row + 40 * CAPS.fold);
  assert.equal(all.cut, false);
  assert.equal(all.names.filter(name => name.startsWith('fold:')).length, 30);
});

test('F40 (24T4): "/tools folded" in a pane that is folded and "/tools open" in one that is open: he is told the look, and nothing changes', async () => {
  const d = drive([
    person(0),
    call(1),
    call(2),
    call(3),
    words(4),
    call(5),
    words(9),
  ]);
  const drawn = () => [kids(d).join(' '), said(d).join('|')];
  globalThis.__notified = [];
  try {
    const before = drawn();
    await tools(d, 'folded');
    d.run(300);
    assert.equal(d.v.toolsOpen, false);
    assert.deepEqual(drawn(), before, 'the same drawing');
    assert.equal(d.v.error, null);
    assert.deepEqual(globalThis.__notified.at(-1)[1], {
      title: 'Tool calls are folded',
      body: 'A click on a line unfolds it, Ctrl+O all of them. As before: /tools open',
      level: 'success',
      timeout: 8000,
    });
    assert.equal(globalThis.__notified.length, 1, 'told once');
    await tools(d, 'open');
    d.run(300);
    assert.equal(d.v.toolsOpen, true);
    const open = drawn();
    assert.notDeepEqual(open, before);
    await tools(d, 'open');
    d.run(300);
    assert.equal(d.v.toolsOpen, true);
    assert.deepEqual(drawn(), open, 'the same drawing');
    assert.deepEqual(globalThis.__notified.at(-1)[1], {
      title: 'Tool calls show what they did',
      body: 'To fold them again: /tools folded',
      level: 'success',
      timeout: 8000,
    });
    assert.equal(globalThis.__notified.length, 3);
  } finally {
    globalThis.__notified = undefined;
  }
});

test('F41: "/tools open" and back leave the view on the row it showed: the look changed under his hand, as a fold he opened', async () => {
  // At the conversation's end, the last turn's six commands one line: in the look
  // before they are six rows, and the row at the top edge is the row it was. (The
  // view went on following the end: what he was reading left by the top.)
  const last = drive(
    [...conversation(20), person(30), ...[1, 2, 3, 4, 5, 6].map(n => call(n))],
    { rowH: 120, viewH: 400 }
  );
  assert.equal(last.atEnd(), true);
  const top = last.place();
  await tools(last, 'open');
  last.run(1500);
  assert.equal(kids(last).includes('tool:c6'), true);
  assert.deepEqual(last.place(), top, 'in the look before');
  await tools(last, 'folded');
  last.run(1500);
  assert.equal(kids(last).includes('tool:c6'), false);
  assert.deepEqual(last.place(), top, 'and folded again');
  // The same further up, with the calls above what he reads.
  const d = drive(
    [
      person(0),
      call(1),
      call(2),
      call(3),
      call(4),
      call(5),
      call(6),
      ...conversation(20, { tag: 'x' }),
    ],
    { rowH: 120, viewH: 400 }
  );
  assert.equal(d.atEnd(), true);
  d.scroll(900);
  const where = d.place();
  assert.equal(d.atEnd(), false);
  assert.match(where.id, /^[au]x/, 'a row below the run');
  // (Six commands are one line folded and six rows in the look before.)
  await tools(d, 'open');
  d.run(300);
  assert.equal(kids(d).includes('tool:c6'), true);
  assert.deepEqual(d.place(), where, 'in the look before');
  await tools(d, 'folded');
  d.run(300);
  assert.equal(kids(d).includes('tool:c6'), false);
  assert.deepEqual(d.place(), where, 'and folded again');
});

test('F42: a call that waits for the person does not open by itself: its card over the box shows what it asks, not the row too', async () => {
  // A plan to approve is no plain call and would show by itself: not while it asks.
  const plan = call(1, 'ExitPlanMode', {
    state: 'asking',
    result: null,
    input: { plan: 'First the store.\n\nThen the pane.' },
  });
  const d = drive([person(0), plan]);
  d.run(300);
  assert.equal(shows(d, 'needs you'), true);
  assert.equal(counted(d.seen.calls).bodies, 0, 'the plan, while it asks');
  // The same for an edit in the look before, where a call shows what it did by itself:
  // its lines once it is answered.
  const edit = call(2, 'Edit', {
    state: 'asking',
    result: null,
    input: {
      file_path: '/w/a.ts',
      old_string: 'one\ntwo',
      new_string: 'one\nthree',
    },
  });
  const e = drive([person(0), edit]);
  await tools(e, 'open');
  e.run(300);
  assert.equal(shows(e, 'needs you'), true);
  assert.equal(counted(e.seen.calls).bodies, 0, 'the edit, while it asks');
  change(e, edit, { state: 'done', result: { content: 'it is done' } });
  e.run(300);
  assert.equal(counted(e.seen.calls).bodies, 1, 'answered');
});
