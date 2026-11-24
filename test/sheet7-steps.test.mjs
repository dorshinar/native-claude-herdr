// tools/test.sh node test/sheet7-steps.test.mjs
// "Background work": an agent's earlier steps are read when asked for. The log has an
// agent's last steps only (the last 60 messages of each of the last 40 agents after a
// start of the pane's helper, of older agents none): the "Steps" of an agent that did
// more began in the middle, and nothing said so. The pane asks its helper on Claude's
// machine for the pages before, one at a time (bridge.py `steps`), and draws them before
// the log's own, as those are drawn.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, ids, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetKey, sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState } = await import('../mod/store.js');
const { stepRows } = await import('../mod/steps.js');
const names = (await import('../mod/rowparts.js')).ids;

// -- an agent's own file, and what the log has of it -------------------------------------------------

// What an agent's file holds of its step `n`: the call, and its answer.
const stepOf = n => [
  {
    type: 'assistant',
    uuid: `s${n}-a`,
    message: {
      id: `m${n}`,
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: `toolu_${n}`,
          name: 'Bash',
          input: { command: `echo ${n}`, description: `Numbered step ${n}` },
        },
      ],
    },
  },
  {
    type: 'user',
    uuid: `s${n}-r`,
    message: {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: `toolu_${n}`, content: `out ${n}` },
      ],
    },
  },
];
const fileOf = count =>
  Array.from({ length: count }, (_, n) => stepOf(n)).flat();

// What the pane's helper answers for a page of that file (bridge.py `steps_page`): a
// place is an entry's number in the file.
function page(file, args) {
  const option = name =>
    args.includes(name) ? args[args.indexOf(name) + 1] : null;
  const before = option('--before');
  let end = file.length;
  if (before !== null) {
    end = /^\d+$/.test(before)
      ? Number(before)
      : file.findIndex(e => e.uuid === before);
    if (end < 0) return { steps: [], before: null, unknown: true };
  }
  const start = Math.max(0, end - Number(option('--limit')));
  return {
    steps: file
      .slice(start, end)
      .map(e => ({ ...e, parent_tool_use_id: option('--tool') })),
    before: start > 0 ? start : null,
  };
}

// A conversation read back from its file: an agent that ended, and of its file's steps
// the ones from step `from` on (as the daemon reads back the last ones). `more`: of the
// agent's call.
function history(file, from, { answered = true } = {}) {
  const state = createState();
  const said = [
    {
      type: 'user',
      uuid: 'u1',
      message: { role: 'user', content: 'Use an agent' },
    },
    {
      type: 'assistant',
      uuid: 'a1',
      message: {
        id: 'm-agent',
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: 'toolu_agent',
            name: 'Agent',
            input: { description: 'Look around', prompt: 'Look around' },
          },
        ],
      },
    },
    ...(answered
      ? [
          {
            type: 'user',
            uuid: 'u2',
            message: {
              role: 'user',
              content: [
                {
                  type: 'tool_result',
                  tool_use_id: 'toolu_agent',
                  content: 'Looked around.',
                },
              ],
            },
            toolUseResult: { status: 'completed', agentId: 'aa11bb' },
          },
        ]
      : []),
    ...file
      .slice(from * 2)
      .map(e => ({ ...e, parent_tool_use_id: 'toolu_agent' })),
  ];
  let seq = 0;
  const log = (k, d) =>
    apply(state, { s: (seq += 1), t: 1_700_000_000_000 + seq, k, d });
  log('b', { type: 'history_begin', session_id: 'sess', count: said.length });
  for (const entry of said) log('h', entry);
  log('b', { type: 'history_end', session_id: 'sess' });
  return state;
}

// A pane on that conversation, "Background work" open on the agent. `steps`: what the far
// side answers (by default: the pages of the file).
async function watching(file, from, { steps = null, show = 'aa11bb' } = {}) {
  const far = farSide({
    bridge: { steps: steps ?? (args => page(file, args)) },
  });
  const { v, cx } = await realPane();
  v.session.state = history(file, from);
  v.openTasks(cx, show);
  await cx.settle();
  const row = v.session.state.tools.get('toolu_agent');
  const back = names.stepsBack(names.steps(names.tool(v.key, row)));
  const said = () => texts(sheetView(v, theme));
  return {
    v,
    cx,
    far,
    row,
    back,
    said,
    // The steps that show, by their numbers.
    numbered: () =>
      said()
        .map(word => /^Numbered step (\d+)$/.exec(word)?.[1])
        .filter(Boolean)
        .map(Number),
    // What the line over the first step says, or null.
    line: () => {
      const all = said();
      return (
        all.find(word =>
          /^(Show earlier steps|Show its steps|Reading…|No earlier steps|No steps of this agent|The agent's own file|Some earlier steps|Try again: could not read)/.test(
            word
          )
        ) ?? null
      );
    },
    // What was asked of the pane's helper, without the conversation's slot.
    asked: () => far.ran().filter(what => what.startsWith('steps ')),
    press: async id => {
      click(sheetView(v, theme), id, cx);
      await cx.settle();
    },
  };
}
const span = (from, to) =>
  Array.from({ length: to - from }, (_, i) => from + i);

// -- the rows of steps read from the file -----------------------------------------------------------

test('steps read from the file make the rows the log would make of them', () => {
  const file = fileOf(4);
  const logged = history(file, 0).tools.get('toolu_agent').children;
  const read = stepRows(
    'toolu_agent',
    file.map(e => ({ ...e, parent_tool_use_id: 'toolu_agent' }))
  );
  const facts = rows =>
    rows.map(row => [
      row.kind,
      row.name,
      row.state,
      row.input?.description,
      row.result?.content,
      row.wire,
      row.parent,
    ]);
  assert.deepEqual(facts(read), facts(logged));
  assert.equal(read.length, 4);
  assert.deepEqual(read[0].result.content, 'out 0');
});

test('a call at the end of a page whose answer the pane does not have is not said to run', () => {
  // The page ends between two calls of one message and their answers: the pane's own
  // steps begin at the second call (the first one's answer among them is nobody's there).
  const calls = ['x', 'y'].map(id => ({
    type: 'assistant',
    uuid: `c-${id}`,
    message: {
      id: 'm-two',
      content: [
        { type: 'tool_use', id: `toolu_${id}`, name: 'Bash', input: {} },
      ],
    },
  }));
  const [first] = stepRows('toolu_agent', [calls[0]]);
  assert.equal(first.state, 'done');
  assert.equal(first.result, null);
  // Read from the file's end, with nothing of the agent after it: the call was cut short.
  const [cut] = stepRows('toolu_agent', [calls[0]], true);
  assert.equal(cut.state, 'interrupted');
});

test('what a page has of a message is told apart from what the log has of the same message', () => {
  // A thought and the words after it are two entries of one message: the thought in the
  // page, the words in the log. The store names each by its number among the parts it saw.
  const thought = {
    type: 'assistant',
    uuid: 't1',
    message: {
      id: 'm-split',
      content: [{ type: 'thinking', thinking: 'Hm.' }],
    },
  };
  const words = {
    type: 'assistant',
    uuid: 't2',
    parent_tool_use_id: 'toolu_agent',
    message: { id: 'm-split', content: [{ type: 'text', text: 'So.' }] },
  };
  const [read] = stepRows('toolu_agent', [thought]);
  const state = history([], 0);
  apply(state, { s: 99, t: 1, k: 'h', d: words });
  const [own] = state.tools.get('toolu_agent').children;
  assert.equal(own.id, 'm-split:0');
  assert.notEqual(read.id, own.id);
});

// -- the line over an agent's first step ---------------------------------------------------------------

test("the line over an agent's first step asks for the page before the oldest step the pane has, and says that it reads", async () => {
  // A file of 150 steps; the log has the last 30 (60 messages).
  const w = await watching(fileOf(150), 120);
  // The last fifteen show; the fifteen before are the pane's own, a click away.
  assert.deepEqual(w.numbered(), span(135, 150));
  assert.equal(w.line(), null, 'not over steps that are not the first');
  await w.press(`${w.back}:earlier`);
  assert.deepEqual(w.numbered(), span(120, 150));
  assert.equal(w.line(), 'Show earlier steps');
  assert.deepEqual(w.asked(), [], 'nothing is read before it is asked for');
  // Clicked: it reads, and says so until the answer is there.
  click(sheetView(w.v, theme), `${w.back}:read`, w.cx);
  assert.equal(w.line(), 'Reading…');
  await w.cx.settle();
  assert.deepEqual(w.asked(), [
    'steps --session sess --agent aa11bb --before s120-a --limit 60 --tool toolu_agent',
  ]);
  // (It is told which conversation's files to read: `Session.far`.)
  assert.deepEqual(w.far.asked.find(a => a.verb === 'steps').args.slice(-2), [
    '--slot',
    w.v.slot,
  ]);
  w.v.session.close();
});

test('the page stands before what is shown: the steps being read stay, and the ones that were read are a click away', async () => {
  const w = await watching(fileOf(150), 120);
  await w.press(`${w.back}:earlier`);
  await w.press(`${w.back}:read`);
  // Thirty steps came (60 messages). What shows is what showed.
  assert.deepEqual(w.numbered(), span(120, 150));
  assert.ok(
    w.said().includes('Show 15 earlier steps (30 not shown)'),
    w.said().join(' | ')
  );
  assert.equal(w.line(), null);
  // Paged back into them: drawn as any step, their output with them.
  await w.press(`${w.back}:earlier`);
  assert.deepEqual(w.numbered(), span(105, 120));
  assert.ok(
    w.said().includes('out 119'),
    'a step that was read shows its output'
  );
  await w.press(`${w.back}:earlier`);
  assert.deepEqual(w.numbered(), span(90, 105));
  // At the first of them the line is there again: the next page is asked for by the
  // place the answer named.
  assert.equal(w.line(), 'Show earlier steps');
  await w.press(`${w.back}:read`);
  assert.deepEqual(w.asked().slice(1), [
    'steps --session sess --agent aa11bb --before 180 --limit 60 --tool toolu_agent',
  ]);
  assert.deepEqual(w.numbered(), span(90, 105));
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'));
  // Every id of the drawing is there once.
  const all = ids(sheetView(w.v, theme));
  assert.deepEqual(
    all.filter((id, i) => all.indexOf(id) !== i),
    []
  );
  w.v.session.close();
});

test('where nothing is earlier the line says so, and asks no more', async () => {
  // A file of 40 steps; the log has the last 10: the page before them is all there is.
  const w = await watching(fileOf(40), 30);
  assert.equal(w.line(), 'Show earlier steps');
  await w.press(`${w.back}:read`);
  assert.deepEqual(w.asked(), [
    'steps --session sess --agent aa11bb --before s30-a --limit 60 --tool toolu_agent',
  ]);
  // Paged to the agent's first step.
  for (let n = 0; n < 4 && w.line() === null; n += 1)
    await w.press(`${w.back}:earlier`);
  assert.ok(w.numbered().includes(0), `${w.numbered()}`);
  assert.equal(w.line(), 'No earlier steps: the agent began here.');
  assert.throws(
    () => click(sheetView(w.v, theme), `${w.back}:read`, w.cx),
    /nothing to click/
  );
  assert.equal(w.asked().length, 1);
  w.v.session.close();
});

test('an agent the log has every step of is told so at the first click', async () => {
  const w = await watching(fileOf(5), 0);
  assert.deepEqual(w.numbered(), span(0, 5));
  await w.press(`${w.back}:read`);
  assert.equal(w.line(), 'No earlier steps: the agent began here.');
  assert.deepEqual(w.numbered(), span(0, 5));
  w.v.session.close();
});

test('a file that is gone, a step the file does not know, a helper that cannot be reached: each is said in plain words', async () => {
  const gone = await watching(fileOf(40), 30, {
    steps: () => ({ steps: [], before: null, missing: true }),
  });
  await gone.press(`${gone.back}:read`);
  assert.equal(
    gone.line(),
    "The agent's own file is gone from Claude's machine: its earlier steps cannot be shown."
  );
  assert.deepEqual(gone.numbered(), span(30, 40), 'what was there stays');
  gone.v.session.close();

  const unknown = await watching(fileOf(40), 30, {
    steps: () => ({ steps: [], before: null, unknown: true }),
  });
  await unknown.press(`${unknown.back}:read`);
  assert.equal(
    unknown.line(),
    "The agent's own file does not have the step these begin at: earlier steps cannot be found."
  );
  unknown.v.session.close();

  // The far side does not answer: said by the line itself, which offers the same again
  // (not in the pane's error line: test/pane9-sheet.test.mjs).
  let down = true;
  const file = fileOf(40);
  const away = await watching(file, 30, {
    steps: args =>
      down
        ? new Error('ssh: connect to host cloudtop: Connection timed out')
        : page(file, args),
  });
  await away.press(`${away.back}:read`);
  assert.equal(away.v.error, null);
  assert.equal(
    away.line(),
    'Try again: could not read the earlier steps (ssh: connect to host cloudtop: Connection timed out)'
  );
  down = false;
  await away.press(`${away.back}:read`);
  assert.equal(away.asked().length, 2);
  assert.ok(away.said().includes('Show 15 earlier steps (25 not shown)'));
  away.v.session.close();
});

test('a stretch of the file with no step in it is asked past, and a member of the answer the pane does not know is not in the way', async () => {
  const file = fileOf(60);
  let n = 0;
  const w = await watching(file, 50, {
    steps: args => {
      n += 1;
      // The first answer: nothing, and the place it got to.
      if (n === 1) return { steps: [], before: 90, cut: 3 };
      return { ...page(file, args), cut: 3, left: ['unread'] };
    },
  });
  await w.press(`${w.back}:read`);
  assert.deepEqual(w.asked(), [
    'steps --session sess --agent aa11bb --before s50-a --limit 60 --tool toolu_agent',
    'steps --session sess --agent aa11bb --before 90 --limit 60 --tool toolu_agent',
  ]);
  assert.ok(
    w.said().includes('Show 15 earlier steps (25 not shown)'),
    w.said().join(' | ')
  );
  w.v.session.close();
});

// -- an agent the log has no step of -------------------------------------------------------------------

test('an agent the log has no step of still offers Steps, and reads its last page when the entry opens', async () => {
  const file = fileOf(100);
  const far = farSide({ bridge: { steps: args => page(file, args) } });
  const { v, cx } = await realPane();
  // (Of its file nothing was read back: it is not among the last agents.)
  v.session.state = history(file, 100);
  v.openTasks(cx, null);
  await cx.settle();
  const said = () => texts(sheetView(v, theme));
  assert.ok(said().includes('Steps'), said().join(' | '));
  assert.deepEqual(far.ran(), [], 'nothing is read for a list');
  // Its entry is opened: the last page is read, and the sheet says so meanwhile.
  click(sheetView(v, theme), `${v.key}-task-out-0`, cx);
  assert.ok(said().includes('Reading…'), said().join(' | '));
  await cx.settle();
  assert.deepEqual(far.ran(), [
    'steps --session sess --agent aa11bb --limit 60 --tool toolu_agent',
  ]);
  const numbered = said()
    .map(word => /^Numbered step (\d+)$/.exec(word)?.[1])
    .filter(Boolean)
    .map(Number);
  assert.deepEqual(numbered, span(85, 100), 'its last fifteen steps');
  assert.ok(said().includes('Show 15 earlier steps'));
  assert.ok(!said().includes('Reading…'));
  // Once: the sheet's clock asks no more.
  for (let n = 0; n < 3; n += 1) {
    sheetTick(v, cx);
    await cx.settle();
  }
  assert.equal(far.ran().length, 1);
  v.session.close();
});

test('…opened with the sheet, or found open when the sheet opens again, it is read the same; one that cannot be read says so and offers it again', async () => {
  const file = fileOf(3);
  let down = true;
  const far = farSide({
    bridge: {
      steps: args => (down ? new Error('no route to host') : page(file, args)),
    },
  });
  const { v, cx } = await realPane();
  v.session.state = history(file, 3);
  v.openTasks(cx, 'aa11bb');
  await cx.settle();
  const said = () => texts(sheetView(v, theme));
  assert.equal(far.ran().length, 1, 'read as the sheet opens on it');
  assert.equal(v.error, null);
  assert.ok(
    said().includes('Try again: could not read the steps (no route to host)'),
    said().join(' | ')
  );
  // Not asked again by itself, second after second.
  sheetTick(v, cx);
  await cx.settle();
  assert.equal(far.ran().length, 1);
  // The sheet is closed and opened again (the entry is still the open one): read again.
  down = false;
  sheetKey(v, { key: 'escape' }, cx);
  v.openTasks(cx, null);
  await cx.settle();
  sheetTick(v, cx);
  await cx.settle();
  assert.equal(far.ran().length, 2);
  assert.ok(said().includes('Numbered step 2'), said().join(' | '));
  assert.ok(!said().includes('Show its steps'));
  v.session.close();
});

test('an agent with no step that still runs is asked nothing by itself, and a file with no step says so', async () => {
  const far = farSide({
    bridge: { steps: () => ({ steps: [], before: null }) },
  });
  const { v, cx } = await realPane();
  // The call has no answer yet and the turn goes on: the agent runs.
  v.session.state = history([], 0, { answered: false });
  const call = v.session.state.tools.get('toolu_agent');
  call.state = 'running';
  call.task = { id: 'aa11bb', status: 'running', startedAt: 1 };
  v.openTasks(cx, 'aa11bb');
  await cx.settle();
  sheetTick(v, cx);
  await cx.settle();
  assert.deepEqual(far.ran(), []);
  // It ended with nothing: asked once, and told that there is nothing.
  call.state = 'done';
  call.task.status = 'completed';
  call.result = { content: 'done', structured: { agentId: 'aa11bb' } };
  v.session.state.rev += 1; // (a state changed by hand says so: store.js `tasksShown`)
  sheetTick(v, cx);
  await cx.settle();
  assert.equal(far.ran().length, 1);
  assert.ok(
    texts(sheetView(v, theme)).includes('No steps of this agent were found.'),
    texts(sheetView(v, theme)).join(' | ')
  );
  v.session.close();
});

// -- what is kept, and for how long ----------------------------------------------------------------------

test('what was read is kept for each agent while the sheet is open, and let go of with the conversation', async () => {
  const w = await watching(fileOf(150), 120);
  await w.press(`${w.back}:earlier`);
  await w.press(`${w.back}:read`);
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'));
  // The entry is folded and opened again: nothing is read a second time.
  await w.press(`${w.v.key}-task-out-0`);
  await w.press(`${w.v.key}-task-out-0`);
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'));
  assert.equal(w.asked().length, 1);
  // Another conversation in the pane (the same call's name, were it there): none of it.
  w.v.session.state.session.id = 'another';
  assert.ok(
    !w.said().includes('Show 15 earlier steps (30 not shown)'),
    w.said().join(' | ')
  );
  assert.equal(w.line(), 'Show earlier steps');
  w.v.session.close();
});

test('an answer that comes after the conversation changed is dropped, and nothing more is asked for it', async () => {
  const w = await watching(fileOf(150), 120, {
    steps: () => {
      // (While the far side reads, the pane's conversation becomes another. The answer
      // is one that would be asked past: no step, and the place it got to.)
      w.v.session.state.session.id = 'another';
      return { steps: [], before: 90 };
    },
  });
  await w.press(`${w.back}:earlier`);
  await w.press(`${w.back}:read`);
  assert.equal(w.asked().length, 1);
  assert.deepEqual(w.numbered(), span(120, 150));
  assert.equal(w.v.error ?? null, null);
  w.v.session.close();
});

test('a recorded conversation has no file to read: nothing is offered', async () => {
  const w = await watching(fileOf(150), 120);
  w.v.session.recorded = true;
  await w.press(`${w.back}:earlier`);
  assert.deepEqual(w.numbered(), span(120, 150));
  assert.equal(w.line(), null);
  w.v.session.close();
});

test('while the person reads further up, a page that comes moves nothing: the same steps show', async () => {
  const w = await watching(fileOf(150), 120);
  await w.press(`${w.back}:earlier`); // (as far back as the pane's own go)
  // The view is the person's (the wheel went up): the steps are held where they are.
  w.v.kept.tasks.follow = false;
  const before = w.numbered();
  assert.deepEqual(before, span(120, 150));
  await w.press(`${w.back}:read`);
  assert.deepEqual(w.numbered(), before);
  assert.ok(
    !w.said().some(word => /later step/.test(word)),
    w.said().join(' | ')
  );
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'));
  w.v.session.close();
});

// -- a page that ended at the helper's read bound ------------------------------------------------------

// What the line says once a page came back short: the steps before it are large (an agent
// full of pictures, or of very long lines), and the helper reads only so much for a page.
const LARGE =
  'Show earlier steps (the ones before are large: few come at a time)';

test('a page that ended at what the helper reads for one says so in the line, and the next is offered from the place it named', async () => {
  // A file of 100 steps; the log has the last 10. The first answer: five steps where
  // sixty were asked for, the place it got to, and `unread`.
  const file = fileOf(100);
  let short = true;
  const w = await watching(file, 90, {
    steps: args => {
      if (!short) return page(file, args);
      short = false;
      return {
        steps: file
          .slice(170, 180)
          .map(e => ({ ...e, parent_tool_use_id: 'toolu_agent' })),
        before: 170,
        unread: true,
      };
    },
  });
  assert.equal(w.line(), 'Show earlier steps');
  await w.press(`${w.back}:read`);
  // The five that came stand before the pane's own, and show: fifteen steps fit.
  assert.deepEqual(w.numbered(), span(85, 100));
  assert.equal(w.line(), LARGE);
  // Clicked: the next page is asked for where the short one ended.
  await w.press(`${w.back}:read`);
  assert.deepEqual(w.asked().slice(1), [
    'steps --session sess --agent aa11bb --before 170 --limit 60 --tool toolu_agent',
  ]);
  // A whole page came: nothing more is said of size.
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'));
  for (let n = 0; n < 4 && w.line() === null; n += 1)
    await w.press(`${w.back}:earlier`);
  assert.equal(w.line(), 'Show earlier steps');
  w.v.session.close();
});

test('a page that brought no step at all is asked past a few times, and then the line says why nothing came and still offers the next', async () => {
  let place = 4000;
  const w = await watching(fileOf(40), 30, {
    // Every answer: no step, the place it got to (a little further back each time).
    steps: () => ({ steps: [], before: (place -= 100), unread: true }),
  });
  await w.press(`${w.back}:read`);
  assert.deepEqual(
    w.asked().map(what => /--before (\S+)/.exec(what)[1]),
    ['s30-a', '3900', '3800', '3700']
  );
  assert.equal(w.line(), LARGE);
  assert.deepEqual(w.numbered(), span(30, 40), 'what was there stays');
  // The next click goes on from where the last answer got to.
  await w.press(`${w.back}:read`);
  assert.equal(/--before (\S+)/.exec(w.asked()[4])[1], '3600');
  w.v.session.close();
});

test('…and where it names no place to go on from, the line says that steps were too large and offers nothing', async () => {
  const w = await watching(fileOf(40), 30, {
    steps: () => ({ steps: [], before: null, unread: true }),
  });
  await w.press(`${w.back}:read`);
  assert.equal(w.line(), 'Some earlier steps were too large to read.');
  assert.throws(
    () => click(sheetView(w.v, theme), `${w.back}:read`, w.cx),
    /nothing to click/
  );
  w.v.session.close();
});

test('an agent the log has no step of, whose last page ended at the bound, says the same under its entry', async () => {
  const file = fileOf(100);
  const far = farSide({
    bridge: { steps: () => ({ steps: [], before: 500, unread: true }) },
  });
  const { v, cx } = await realPane();
  v.session.state = history(file, 100);
  v.openTasks(cx, 'aa11bb');
  await cx.settle();
  assert.equal(far.ran().length, 4);
  assert.ok(
    texts(sheetView(v, theme)).includes(
      'Show its steps (they are large: few come at a time)'
    ),
    texts(sheetView(v, theme)).join(' | ')
  );
  v.session.close();
});
