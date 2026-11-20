// tools/test.sh node test/pane9-sheet.test.mjs
// "Background work", three things.
// - "Stop" stood beside a task that works outside Claude Code (a server's long task):
//   its line says where it works, and it is not stopped from here.
// - A read of an agent's earlier steps that failed was said in the pane's error line,
//   over the box, while the line in the sheet offered the same again without a word: it
//   is said where the person asked, in that line, once.
// - What was read of agents' earlier steps was let go of each time the sheet opened:
//   after "Show in conversation" and back, every page was read again. It stays while the
//   pane lives, within a bound (steps.js `KEPT`).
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
const { KEPT, earlierFor, keepEarlier, tookPage } =
  await import('../mod/steps.js');
const names = (await import('../mod/rowparts.js')).ids;

// -- Stop ---------------------------------------------------------------------------------------------------

test('a task that works outside Claude Code has no Stop; the command beside it has', async () => {
  farSide();
  const { v, cx } = await realPane();
  const state = createState();
  apply(state, {
    s: 1,
    t: 1000,
    k: 'c',
    d: {
      type: 'system',
      subtype: 'background_tasks_changed',
      tasks: [
        { task_id: 'a', task_type: 'local_bash', description: 'npm test' },
        {
          task_id: 'c',
          task_type: 'mcp_task',
          description: 'index the wiki',
          off_host: true,
        },
      ],
    },
  });
  v.session.state = state;
  v.openTasks(cx, null);
  await cx.settle();
  const drawn = sheetView(v, theme);
  const stops = ids(drawn).filter(id => id.includes('-task-stop-'));
  assert.deepEqual(
    stops,
    [`${v.key}-task-stop-0`],
    'only the command of this conversation'
  );
  assert.ok(
    texts(drawn).includes('MCP · works outside Claude Code'),
    'its line says why'
  );
  v.session.close();
});

// -- an agent's earlier steps ---------------------------------------------------------------------------------

// What an agent's file holds of its step `n` (as test/sheet7-steps.test.mjs): the call,
// and its answer. `pad`: characters more in the answer.
const stepOf = (n, pad = 0) => [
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
        {
          type: 'tool_result',
          tool_use_id: `toolu_${n}`,
          content: `out ${n}${'x'.repeat(pad)}`,
        },
      ],
    },
  },
];
const fileOf = count =>
  Array.from({ length: count }, (_, n) => stepOf(n)).flat();

// What the pane's helper answers for a page of that file (bridge.py `steps_page`).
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
// the ones from step `from` on.
function history(file, from) {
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

// A pane on that conversation, "Background work" open on the agent.
async function watching(file, from, steps = null) {
  const far = farSide({
    bridge: { steps: steps ?? (args => page(file, args)) },
  });
  const { v, cx } = await realPane();
  v.session.state = history(file, from);
  v.openTasks(cx, 'aa11bb');
  await cx.settle();
  const row = v.session.state.tools.get('toolu_agent');
  const back = names.stepsBack(names.steps(names.tool(v.key, row)));
  const said = () => texts(sheetView(v, theme));
  return {
    v,
    cx,
    far,
    back,
    said,
    numbered: () =>
      said()
        .map(word => /^Numbered step (\d+)$/.exec(word)?.[1])
        .filter(Boolean)
        .map(Number),
    asked: () => far.ran().filter(what => what.startsWith('steps ')),
    press: async id => {
      click(sheetView(v, theme), id, cx);
      await cx.settle();
    },
    // The sheet closed (Esc) and opened again, on the list or on the agent.
    again: async (show = null) => {
      sheetKey(v, { key: 'escape' }, cx);
      v.openTasks(cx, show);
      await cx.settle();
      sheetTick(v, cx);
      await cx.settle();
    },
  };
}

const FAILED =
  'Try again: could not read the earlier steps (ssh: connect to host cloudtop: Connection timed out)';

test('a read of earlier steps that failed is said in the line that was pressed, which offers it again: not in the line over the box', async () => {
  let down = true;
  const file = fileOf(40);
  const w = await watching(file, 30, args =>
    down
      ? new Error('ssh: connect to host cloudtop: Connection timed out')
      : page(file, args)
  );
  await w.press(`${w.back}:read`);
  assert.equal(w.v.error, null, "nothing in the pane's own line");
  assert.ok(w.said().includes(FAILED), w.said().join(' | '));
  assert.ok(
    !w.said().includes('Show earlier steps'),
    'said once: the line is the one to press'
  );
  // Pressed again while the far side is still away: the same line, asked once more.
  await w.press(`${w.back}:read`);
  assert.equal(w.asked().length, 2);
  assert.ok(w.said().includes(FAILED));
  assert.equal(w.v.error, null);
  // And when it answers: the page, and no word of the failure left.
  down = false;
  await w.press(`${w.back}:read`);
  assert.equal(w.asked().length, 3);
  assert.ok(
    w.said().includes('Show 15 earlier steps (25 not shown)'),
    w.said().join(' | ')
  );
  assert.ok(!w.said().some(word => word.startsWith('Try again: could not read')));
  w.v.session.close();
});

test('…for an agent the log has no step of, under its entry, in the same words without "earlier"', async () => {
  const file = fileOf(3);
  const w = await watching(file, 3, () => new Error('no route to host'));
  assert.equal(w.asked().length, 1, 'read as the sheet opens on it');
  assert.equal(w.v.error, null);
  assert.ok(
    w.said().includes('Try again: could not read the steps (no route to host)'),
    w.said().join(' | ')
  );
  w.v.session.close();
});

test('what was read of earlier steps is still there when the sheet opens again: nothing is read a second time', async () => {
  const w = await watching(fileOf(150), 120);
  await w.press(`${w.back}:earlier`);
  await w.press(`${w.back}:read`);
  assert.equal(w.asked().length, 1);
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'));
  // "Show in conversation" closes the sheet; the header's count opens it again.
  await w.again();
  assert.ok(
    w.said().includes('Show 15 earlier steps (30 not shown)'),
    w.said().join(' | ')
  );
  assert.equal(w.asked().length, 1, 'no page was read again');
  // …and opened on the agent itself.
  await w.again('aa11bb');
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'));
  assert.equal(w.asked().length, 1);
  // Another conversation in the pane has none of it.
  w.v.session.state.session.id = 'another';
  assert.ok(!w.said().includes('Show 15 earlier steps (30 not shown)'));
  w.v.session.close();
});

test('a read that failed with nothing read is asked again when the sheet opens again, as it was', async () => {
  const file = fileOf(3);
  let down = true;
  const w = await watching(file, 3, args =>
    down ? new Error('no route to host') : page(file, args)
  );
  assert.equal(w.asked().length, 1);
  down = false;
  await w.again();
  assert.equal(w.asked().length, 2);
  assert.ok(w.said().includes('Numbered step 2'), w.said().join(' | '));
  w.v.session.close();
});

// -- the bound ---------------------------------------------------------------------------------------------------

// A pane as steps.js reads it, and the call that started agent `n`.
const paneOf = () => ({
  key: 'k',
  kept: { tasks: {} },
  session: { recorded: false, state: { session: { id: 'sess' } } },
});
const callOf = n => ({
  id: `tool:t${n}`,
  kind: 'tool',
  toolId: `t${n}`,
  children: [],
});
// Agent `n`'s record after one page of `chars` characters was read into it.
function read(v, n, chars) {
  const rec = earlierFor(v, callOf(n), `agent${n}`);
  tookPage(rec, { steps: stepOf(n, chars), before: 7 });
  return rec;
}
const held = (v, n) => earlierFor(v, callOf(n), `agent${n}`).raw.length > 0;

test('what is kept of earlier steps is bounded: past it the agents looked at longest ago are let go of, never the one being read', () => {
  const v = paneOf();
  const third = Math.ceil(KEPT / 3);
  read(v, 1, third);
  read(v, 2, third);
  keepEarlier(v);
  assert.deepEqual(
    [held(v, 1), held(v, 2)],
    [true, true],
    'within the bound: both stay'
  );
  const three = read(v, 3, third);
  keepEarlier(v, three);
  assert.equal(held(v, 3), true);
  assert.equal(held(v, 2), true);
  // (Asked in this order: 1 was looked at longest ago.)
  assert.equal(held(v, 1), false, 'the oldest went');
  assert.equal(
    earlierFor(v, callOf(1), 'agent1').before,
    undefined,
    'to be read anew when asked'
  );
  // One agent alone past the bound stays while it is the one being read.
  const big = read(v, 4, KEPT + 10);
  keepEarlier(v, big);
  assert.equal(held(v, 4), true);
  assert.deepEqual([held(v, 2), held(v, 3)], [false, false]);
  // …and goes when another is read.
  const next = read(v, 5, 10);
  keepEarlier(v, next);
  assert.deepEqual([held(v, 4), held(v, 5)], [false, true]);
});

test('an agent looked at again counts as looked at last', () => {
  const v = paneOf();
  const third = Math.ceil(KEPT / 3);
  read(v, 1, third);
  read(v, 2, third);
  earlierFor(v, callOf(1), 'agent1'); // (its entry is drawn again)
  const three = read(v, 3, third);
  keepEarlier(v, three);
  assert.deepEqual([held(v, 1), held(v, 2), held(v, 3)], [true, false, true]);
});

test('a page that is read brings what is kept back within the bound: another agent, looked at before, is let go of', async () => {
  const w = await watching(fileOf(150), 120);
  // (Another agent of this conversation, read a while ago: a page as large as the bound.)
  read(w.v, 9, KEPT);
  assert.equal(held(w.v, 9), true);
  await w.press(`${w.back}:earlier`);
  await w.press(`${w.back}:read`);
  assert.ok(w.said().includes('Show 15 earlier steps (30 not shown)'), 'the page that was read is there');
  assert.equal(held(w.v, 9), false);
  w.v.session.close();
});
