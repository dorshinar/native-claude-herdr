// tools/test.sh node test/fold24-runs.test.mjs
// A run of tool calls is ONE line (mod/transcript.js `FOLDED`): consecutive plain calls
// with none of Claude's words or the person's between them, the thoughts between them
// with them, once three of its rows are done with (calls that ended well, thoughts that
// were thought), a call among them. "14 tool calls, 1 failed: Bash ×8, Read ×4,
// Edit ×2", with the chevron and the click a folded run of quiet steps had.
// What must be seen stays out of the fold, each as the row it is, under the line: the
// call that runs now, one that failed, was refused or was cut short, one that waits for
// the person, a thought being thought, and a call the person unfolded themselves.
// A run is named by its first call, and a row is of a run or not for as long as it is
// there: a run that grows call by call keeps its name, and what the person did with it.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  change,
  counted,
  failed,
  kids,
  lineSays,
  linesOf,
  person,
  recordings,
  said,
  thought,
  words,
} from './stubs/fold24.mjs';

const { apply, createState } = await import('../mod/store.js');
const { foldRuns, recentRows } = await import('../mod/transcript.js');
const { CAPS } = await import('../mod/rowparts.js');

const kit = globalThis.__kit;
const calls = (n, name) =>
  Array.from({ length: n }, (_, i) => call(i + 1, name));
const shows = (d, text) => said(d).some(line => line.includes(text));

test('one call and two stay the rows they are; three are one line, and so are fifty', () => {
  for (const [n, want, line] of [
    [1, ['u0', 'tool:c1', 'a99'], null],
    [2, ['u0', 'tool:c1', 'tool:c2', 'a99'], null],
    [3, ['u0', 'fold:tool:c1', 'a99'], '3 tool calls: Bash ×3'],
    [50, ['u0', 'fold:tool:c1', 'a99'], '50 tool calls: Bash ×50'],
  ]) {
    const d = drive([person(0), ...calls(n), words(99)]);
    assert.deepEqual(kids(d), want, `${n} calls`);
    assert.equal(lineSays(d, 'fold:tool:c1'), line, `${n} calls`);
    // (Each of one and two is its one line.)
    if (n < 3) assert.equal(counted(d.seen.calls).heads, n);
    else assert.equal(counted(d.seen.calls).heads, 0, 'no call has a row');
  }
});

test('the line counts the calls and names their kinds by number, in the order each first came', () => {
  const order = 'BBRBBERBBRBERB'.split('');
  const names = { B: 'Bash', R: 'Read', E: 'Edit' };
  const d = drive([
    person(0),
    ...order.map((k, i) => call(i + 1, names[k])),
    words(99),
  ]);
  assert.equal(
    lineSays(d, 'fold:tool:c1'),
    '14 tool calls: Bash ×8, Read ×4, Edit ×2'
  );
  const mixed = drive([
    person(0),
    call(1, 'Grep'),
    call(2, 'mcp__notion__notion-search'),
    call(3, 'mcp__notion__notion-search'),
    words(99),
  ]);
  assert.equal(
    lineSays(mixed, 'fold:tool:c1'),
    // (fold25, 25S1: a server's tool is said with its server.)
    '3 tool calls: Grep, notion search (notion) ×2'
  );
});

test('a click on the line shows each call as its one line; a second click folds the run', () => {
  const d = drive([person(0), ...calls(5), words(99)]);
  d.click('fold:tool:c1');
  assert.deepEqual(kids(d), [
    'u0',
    'fold:tool:c1',
    'tool:c1',
    'tool:c2',
    'tool:c3',
    'tool:c4',
    'tool:c5',
    'a99',
  ]);
  assert.equal(lineSays(d, 'fold:tool:c1'), '5 tool calls: Bash ×5');
  d.run(300);
  const n = counted(d.seen.calls);
  assert.deepEqual(
    [n.heads, n.bodies],
    [5, 0],
    'five lines, nothing under them'
  );
  assert.equal(shows(d, 'printed 3'), false);
  d.click('fold:tool:c1');
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'a99']);
});

test('a call that failed is never behind a count that reads fine: the line says it, and the call stands under it', () => {
  const rows = calls(5);
  rows[2] = failed(3);
  const d = drive([person(0), ...rows, words(99)]);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c3', 'a99']);
  assert.equal(lineSays(d, 'fold:tool:c1'), '5 tool calls, 1 failed: Bash ×5');
  d.run(300);
  assert.equal(shows(d, 'it broke at 3'), true, 'with its line of why');
  // Refused, cut short: each said, each under the line.
  const more = calls(8);
  more[1] = failed(2);
  more[3] = call(4, 'Edit', { state: 'denied', deniedBy: 'user_reject' });
  more[5] = call(6, 'Bash', { state: 'interrupted', result: null });
  more[6] = failed(7);
  const e = drive([person(0), ...more, words(99)]);
  assert.deepEqual(kids(e), [
    'u0',
    'fold:tool:c1',
    'tool:c2',
    'tool:c4',
    'tool:c6',
    'tool:c7',
    'a99',
  ]);
  assert.equal(
    lineSays(e, 'fold:tool:c1'),
    '8 tool calls, 2 failed, 1 denied, 1 interrupted: Bash ×7, Edit'
  );
  // Two that ended well and one that failed: no run to fold, every row as it is.
  const few = drive([person(0), call(1), failed(2), call(3), words(99)]);
  assert.deepEqual(kids(few), ['u0', 'tool:c1', 'tool:c2', 'tool:c3', 'a99']);
});

test('the call that runs now has its own row under the line, which counts the ones that ended; so has one that waits for the person', () => {
  const rows = calls(4);
  rows[3] = call(4, 'Bash', {
    state: 'running',
    result: null,
    at: 1_700_000_000_000,
  });
  const d = drive([person(0), ...rows]);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c4']);
  assert.equal(lineSays(d, 'fold:tool:c1'), '3 tool calls: Bash ×3');
  // It ends, the next one asks.
  change(d, rows[3], { state: 'done', result: { content: 'printed 4' } });
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
  assert.equal(lineSays(d, 'fold:tool:c1'), '4 tool calls: Bash ×4');
  const asks = call(5, 'Edit', { state: 'asking', result: null });
  d.news([asks]);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c5']);
  d.run(300);
  assert.equal(shows(d, 'needs you'), true);
  assert.equal(lineSays(d, 'fold:tool:c1'), '4 tool calls: Bash ×4');
  // Three at once, none ended: nothing to fold yet.
  const busy = [1, 2, 3].map(n =>
    call(n, 'Read', { state: 'pending', result: null })
  );
  const e = drive([person(0), ...busy]);
  assert.deepEqual(kids(e), ['u0', 'tool:c1', 'tool:c2', 'tool:c3']);
});

test('thoughts between the calls fold with them and are not counted; one being thought shows', () => {
  const live = thought(4, { streaming: true });
  const d = drive([
    person(0),
    thought(1),
    call(1),
    thought(2),
    call(2, 'Read'),
    call(3),
    thought(3),
    live,
  ]);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'think:4']);
  assert.equal(lineSays(d, 'fold:tool:c1'), '3 tool calls: Bash ×2, Read');
  change(d, live, { streaming: false });
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
  // A thought that was thought is one of the three rows a run folds from: thought,
  // read, thought, read is one line (it was four, where the look before had one).
  const e = drive([
    person(0),
    thought(1),
    call(1, 'Read'),
    thought(2),
    call(2, 'Read'),
    words(99),
  ]);
  assert.deepEqual(kids(e), ['u0', 'fold:tool:c1', 'a99']);
  assert.equal(lineSays(e, 'fold:tool:c1'), '2 tool calls: Read ×2');
  // Not thoughts alone, nor two rows, nor a thought with no word to show.
  const none = drive([
    person(0),
    thought(1),
    thought(2),
    thought(3),
    words(4),
    thought(5),
    call(5),
    words(6),
    thought(7, { text: '' }),
    call(7),
    call(8),
    words(99),
  ]);
  assert.deepEqual(kids(none), [
    'u0',
    'think:1',
    'think:2',
    'think:3',
    'a4',
    'think:5',
    'tool:c5',
    'a6',
    'tool:c7',
    'tool:c8',
    'a99',
  ]);
});

test("Claude's words, the person's, an agent's row each end a run; an answer of no word does not", () => {
  const agent = {
    id: 'tool:ag',
    kind: 'tool',
    toolId: 'ag',
    name: 'Agent',
    rev: 1,
    state: 'done',
    input: { description: 'Look around', prompt: 'Look' },
    result: { content: 'done' },
  };
  const d = drive([
    person(0),
    call(1),
    call(2),
    call(3),
    words(4, 'Now the rest.'),
    call(5),
    call(6),
    agent,
    call(7),
    call(8),
    person(9),
    call(10),
    call(11),
    { id: 'a12', kind: 'text', rev: 1, text: '\n\n', streaming: false },
    call(13),
    words(99),
  ]);
  assert.deepEqual(kids(d), [
    'u0',
    'fold:tool:c1',
    'a4',
    'tool:c5',
    'tool:c6',
    'tool:ag',
    'tool:c7',
    'tool:c8',
    'u9',
    'fold:tool:c10',
    'a99',
  ]);
  assert.equal(lineSays(d, 'fold:tool:c10'), '3 tool calls: Bash ×3');
});

// The log's own lines, as the daemon writes them.
const line = (state, k, d) =>
  apply(state, { s: state.seq + 1, t: 1_700_000_000_000, k, d });
const say = (state, text) => {
  line(state, 'u', {
    type: 'user',
    uuid: `u-${text}`,
    text,
    images: [],
    files: [],
  });
  line(state, 'c', {
    type: 'user',
    uuid: `u-${text}`,
    message: { role: 'user', content: text },
  });
};
const asked = (state, ...ids) =>
  line(state, 'c', {
    type: 'assistant',
    message: {
      id: `msg_${ids[0]}`,
      role: 'assistant',
      content: ids.map(id => ({
        type: 'tool_use',
        id,
        name: 'Read',
        input: { file_path: `/w/${id}.ts` },
      })),
    },
  });
const answered = (state, id, bad = false) =>
  line(state, 'c', {
    type: 'user',
    message: {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: id, content: 'x', is_error: bad },
      ],
    },
  });
// What reading every row finds, of copies of the rows: nothing kept for the real ones.
const whole = (state, open = false) =>
  foldRuns(
    state.items.map(row => ({ ...row })),
    null,
    open
  );

test('a run that grows call by call keeps its name and what the person did with it; what is read of the log is what reading every row finds', () => {
  const d = drive([]);
  const s = d.state;
  const step = () => {
    d.v.changed();
    d.draw();
    assert.deepEqual(foldRuns(s.items, s), whole(s), `at line ${s.seq}`);
  };
  say(s, 'go');
  step();
  const names = [];
  const lines = [];
  for (let n = 1; n <= 12; n += 1) {
    asked(s, `t${n}`);
    step();
    answered(s, `t${n}`);
    step();
    const runs = foldRuns(s.items, s);
    names.push(runs.map(run => run.id).join());
    lines.push(kids(d).length);
    // He unfolds the run when it has four calls, and reads on.
    if (n === 4) d.click('fold:tool:t1');
    if (n >= 4) {
      assert.equal(d.v.open.get('fold:tool:t1'), true, `open at ${n} calls`);
      assert.equal(kids(d).length, 2 + n, `every call has its line at ${n}`);
    }
  }
  assert.deepEqual(names, [
    '',
    '',
    ...Array.from({ length: 10 }, () => 'fold:tool:t1'),
  ]);
  // (The person's message, then: a call, two, the run's line, and then the open run.)
  assert.deepEqual(lines.slice(0, 4), [2, 3, 2, 2]);
  assert.equal(lineSays(d, 'fold:tool:t1'), '12 tool calls: Read ×12');
});

test('calls made at once and answered out of order: the run is named by the first of them from its first line on', () => {
  const d = drive([]);
  const s = d.state;
  say(s, 'go');
  asked(s, 'p1', 'p2', 'p3', 'p4', 'p5');
  d.v.changed();
  d.draw();
  assert.deepEqual(foldRuns(s.items, s), []);
  const names = new Set();
  for (const id of ['p3', 'p5', 'p2', 'p4', 'p1']) {
    answered(s, id, id === 'p4');
    d.v.changed();
    d.draw();
    assert.deepEqual(foldRuns(s.items, s), whole(s), `after ${id}`);
    for (const run of foldRuns(s.items, s)) names.add(run.id);
    if (id === 'p2') {
      // Three ended: the run folds, the two that have not stand under its line.
      assert.deepEqual(
        kids(d),
        ['u-go', 'fold:tool:p1', 'tool:p1', 'tool:p4'].map(k =>
          k === 'u-go' ? kids(d)[0] : k
        )
      );
      assert.equal(lineSays(d, 'fold:tool:p1'), '3 tool calls: Read ×3');
    }
  }
  assert.deepEqual([...names], ['fold:tool:p1']);
  assert.equal(lineSays(d, 'fold:tool:p1'), '5 tool calls, 1 failed: Read ×5');
  assert.deepEqual(kids(d).slice(1), ['fold:tool:p1', 'tool:p4']);
});

test('a call the person unfolded stays in sight when the run folds over it', () => {
  const last = call(3, 'Bash', {
    state: 'running',
    result: null,
    at: 1_700_000_000_000,
  });
  const d = drive([person(0), call(1), call(2), last]);
  assert.deepEqual(kids(d), ['u0', 'tool:c1', 'tool:c2', 'tool:c3']);
  d.clickOn(`${d.v.key}-tool-tool:c2`);
  assert.equal(shows(d, 'printed 2'), true);
  change(d, last, { state: 'done', result: { content: 'printed 3' } });
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'tool:c2']);
  d.run(300);
  assert.equal(shows(d, 'printed 2'), true, 'what he reads is still there');
  assert.equal(lineSays(d, 'fold:tool:c1'), '3 tool calls: Bash ×3');
  // Folded by its own line, it goes behind the run's.
  d.clickOn(`${d.v.key}-tool-tool:c2`);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1']);
});

test('Ctrl+O unfolds the runs with the calls, and puts them back; a run folded by hand under it stays folded', () => {
  const d = drive([
    person(0),
    ...calls(4),
    words(50),
    call(51),
    call(52),
    call(53),
    words(99),
  ]);
  assert.deepEqual(kids(d), [
    'u0',
    'fold:tool:c1',
    'a50',
    'fold:tool:c51',
    'a99',
  ]);
  d.v.toggleDetails(d.cx);
  d.run(300);
  assert.equal(kids(d).length, 5 + 7, 'every call has its row');
  assert.equal(shows(d, 'printed 2') && shows(d, 'printed 52'), true);
  d.click('fold:tool:c51');
  assert.equal(kids(d).length, 5 + 4, 'the one he folded');
  d.v.toggleDetails(d.cx);
  d.run(300);
  assert.deepEqual(kids(d), [
    'u0',
    'fold:tool:c1',
    'a50',
    'fold:tool:c51',
    'a99',
  ]);
  assert.equal(shows(d, 'printed 2'), false);
});

test('an answer written under a run of calls reads none of them again, piece after piece, nor does a call that comes after it', () => {
  // Rows put there by hand, each telling when its kind is asked (what the runs read of a
  // row first): two runs of three hundred calls, Claude's words between them.
  const seen = { first: 0, second: 0 };
  const told = (row, which) =>
    new Proxy(row, {
      get(target, key) {
        if (key === 'kind') seen[which] += 1;
        return target[key];
      },
    });
  const rows = [
    person(0),
    ...Array.from({ length: 300 }, (_, i) => told(call(i + 1), 'first')),
    words(400, 'Now the rest.'),
    ...Array.from({ length: 300 }, (_, i) => told(call(i + 501), 'second')),
  ];
  const s = createState();
  s.items.push(...rows);
  // (The first line applied says from where the log tells all.)
  line(s, 'c', { type: 'system', subtype: 'status', status: 'requesting' });
  assert.equal(foldRuns(s.items, s).length, 2);
  const runs = foldRuns(s.items, s);
  line(s, 'c', {
    type: 'stream_event',
    event: {
      type: 'message_start',
      message: { id: 'msg_new', role: 'assistant', content: [] },
    },
  });
  line(s, 'c', {
    type: 'stream_event',
    event: {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' },
    },
  });
  foldRuns(s.items, s);
  seen.first = 0;
  seen.second = 0;
  for (let n = 0; n < 40; n += 1) {
    line(s, 'c', {
      type: 'stream_event',
      event: {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: `word${n} ` },
      },
    });
    assert.equal(foldRuns(s.items, s), runs, 'the runs that were found');
  }
  assert.ok(s.items.at(-1).text.startsWith('word0 word1 '), 'the pieces arrived');
  // (It was every row of the run over the answer, at every piece: 12,000 and more.)
  assert.deepEqual(seen, { first: 0, second: 0 });
  // A call more after the answer, and its answer: neither run is read.
  line(s, 'c', {
    type: 'stream_event',
    event: { type: 'content_block_stop', index: 0 },
  });
  line(s, 'c', { type: 'stream_event', event: { type: 'message_stop' } });
  line(s, 'c', {
    type: 'assistant',
    message: {
      id: 'msg_new',
      role: 'assistant',
      content: [{ type: 'text', text: s.items.at(-1).text }],
    },
  });
  foldRuns(s.items, s);
  assert.deepEqual(seen, { first: 0, second: 0 }, 'nor when the answer ended');
  // (The store itself looks at the rows around a call that comes or ends: counted from
  // after it did.)
  asked(s, 'late');
  seen.second = 0;
  foldRuns(s.items, s);
  assert.deepEqual(seen, { first: 0, second: 0 }, 'at a call after the answer');
  answered(s, 'late');
  seen.second = 0;
  const after = foldRuns(s.items, s);
  assert.deepEqual(seen, { first: 0, second: 0 }, 'and at its end');
  assert.equal(after[0], runs[0], 'and each is the run it was');
  // (Last: reading every row asks each of them.)
  assert.deepEqual(after, whole(s));
});

test('reading only what the log changed finds the runs that reading every row finds, at every line of every recording, in both looks', () => {
  let checked = 0;
  const most = { false: 0, true: 0 };
  for (const name of recordings()) {
    for (const open of [false, true]) {
      const state = createState();
      for (const env of linesOf(name)) {
        apply(state, env);
        const quick = foldRuns(state.items, state, open);
        const all = foldRuns(
          state.items.map(row => ({ ...row })),
          null,
          open
        );
        assert.deepEqual(quick, all, `${name} at line ${env.s}, open: ${open}`);
        checked += 1;
        most[open] = Math.max(most[open], quick.length);
      }
    }
  }
  assert.ok(
    checked > 6000 && most.false >= 2 && most.true >= 5,
    `${checked} lines, ${most.false} runs at most, ${most.true} in the look before`
  );
});

test('the same for a long turn made at random: calls alone and at once, answered in any order, some failing, thoughts and words between, messages of the person', () => {
  // (A small generator of its own: the same walk at every run.)
  let seed = 24;
  const next = n => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    // (Its high bits: the low ones come round after a few steps.)
    return Math.floor(seed / 65536) % n;
  };
  let runs = 0;
  let lines = 0;
  for (const open of [false, true]) {
    const s = createState();
    const waiting = [];
    let made = 0;
    say(s, 'go');
    for (let step = 0; step < 700; step += 1) {
      const what = next(24);
      if (what < 9) {
        const ids = Array.from({ length: 1 + next(3) }, () => `r${(made += 1)}`);
        asked(s, ...ids);
        waiting.push(...ids);
      } else if (what < 16 && waiting.length) {
        const [id] = waiting.splice(next(waiting.length), 1);
        answered(s, id, next(9) === 0);
      } else if (what < 18)
        line(s, 'c', {
          type: 'assistant',
          message: {
            id: `msg_h${step}`,
            role: 'assistant',
            content: [{ type: 'thinking', thinking: `hm ${step}` }],
          },
        });
      else if (what < 22)
        line(s, 'c', {
          type: 'assistant',
          message: {
            id: `msg_x${step}`,
            role: 'assistant',
            content: [{ type: 'text', text: next(4) ? `So ${step}.` : '' }],
          },
        });
      else if (what === 22) say(s, `more ${step}`);
      else continue;
      const quick = foldRuns(s.items, s, open);
      assert.deepEqual(quick, whole(s, open), `step ${step}, open: ${open}`);
      lines += 1;
      runs = Math.max(runs, quick.length);
    }
    assert.ok(s.items.length > 300, `${s.items.length} rows`);
  }
  assert.ok(lines > 800 && runs >= 10, `${lines} lines, ${runs} runs at most`);
});

test("a run's line is paid from the frame's sum for what it costs; fifty folded calls cost a frame one line", () => {
  const d = drive([person(0)]);
  const rows = calls(50);
  kit.calls.length = 0;
  const view = recentRows(d.v, rows, {
    limit: 40,
    budget: Infinity,
    calls: Infinity,
  });
  const cost = kit.calls.splice(0).length;
  assert.equal(view.elements.length, 1);
  assert.deepEqual(view.names, ['fold:tool:c1']);
  assert.deepEqual(view.ids, [null], 'the line draws no row');
  assert.equal(view.from, 0, 'and every row of the run is in it');
  assert.ok(
    cost <= CAPS.fold && cost >= CAPS.fold - 4,
    `the line took ${cost} calls of the kit, and is charged ${CAPS.fold}`
  );
  // What a frame of the pane has for its rows goes down by that for each line.
  const many = [];
  for (let n = 0; n < 30; n += 1)
    many.push(
      ...[1, 2, 3].map(i => call(n * 10 + i)),
      words(n * 10 + 5, 'And then.')
    );
  kit.calls.length = 0;
  const some = recentRows(d.v, many, {
    limit: 80,
    budget: Infinity,
    calls: 6 * CAPS.fold,
  });
  kit.calls.length = 0;
  assert.equal(some.cut, true, 'a frame that has no more for its rows ends');
  assert.ok(
    some.elements.length < 60,
    `${some.elements.length} of 60 rows and lines drawn`
  );
});
