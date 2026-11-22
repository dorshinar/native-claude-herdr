// tools/test.sh node
// "Background work" as the place to see what the conversation's agents do: which agents
// it lists, and what an agent's entry opens to (its steps as its row in the conversation
// has them, thoughts included, while it runs and after), from recorded conversations.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, elements, ids, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetKey, sheetView } = await import('../mod/sheet.js');
const { apply, applyLines, createState, tasksShown } = await import('../mod/store.js');
// What "Background work" lists.
const taskList = state => tasksShown(state).list;
const names = (await import('../mod/rowparts.js')).ids;

// A recording's lines up to line `until`, and from line `from` on.
const lines = (fixture, until = Infinity, from = 0) =>
  fs
    .readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(line => {
      const seq = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
      return line && seq <= until && seq > from;
    })
    .join('\n');
const stateAt = (fixture, until) => {
  const state = createState();
  applyLines(state, lines(fixture, until));
  return state;
};
const kinds = row => (row.children ?? []).map(step => step.kind);

// The recorded background agent: started at line 1079, a thought (1099), two commands
// (1118, 1138) and their output (1190, 1191), its last words (1274), ended at 1282.
const AGENT = 'ab724c41ed5f5ebbb';

test('tasks: an agent in the background is listed while it runs, with the call whose steps it shows', () => {
  const [agent, ...others] = taskList(stateAt('background.jsonl', 1139));
  assert.deepEqual(others, []);
  assert.equal(agent.id, AGENT);
  assert.equal(agent.live, true);
  assert.equal(agent.kind, 'local_agent');
  assert.equal(agent.row.name, 'Agent');
  // What it did so far is under its call: forwarded while it runs, as a foreground one's.
  assert.deepEqual(kinds(agent.row), ['thinking', 'tool', 'tool']);
});

test('tasks: what ended is listed after, the newest first; an ended agent still has its steps', () => {
  const list = taskList(stateAt('background.jsonl'));
  assert.deepEqual(
    list.map(x => [x.description, x.kind, x.live, x.status]),
    [
      ['Sleep for 90 seconds in background', 'local_bash', false, 'completed'],
      [
        'List files in current directory and count them',
        'local_agent',
        false,
        'completed',
      ],
    ]
  );
  assert.deepEqual(kinds(list[1].row), ['thinking', 'tool', 'tool', 'text']);
  // The agent is there once, not as a task and as a call.
  assert.equal(list.filter(x => x.id === AGENT).length, 1);
});

test('tasks: an agent Claude waits for is listed while it runs, and stays once it ended', () => {
  // (Line 270: it started; 276: its first command; 288: it ended.)
  const [agent, ...others] = taskList(stateAt('subagent.jsonl', 276));
  assert.deepEqual(others, []);
  assert.equal(agent.kind, 'local_agent');
  assert.equal(agent.running, true);
  assert.equal(
    agent.live,
    false,
    'not in the background: nothing to stop by itself'
  );
  assert.equal(agent.status, 'running');
  assert.deepEqual(kinds(agent.row), ['thinking', 'tool']);
  const [ended] = taskList(stateAt('subagent.jsonl'));
  assert.equal(ended.running, false);
  assert.equal(ended.status, 'completed');
  assert.equal(ended.usage.tool_uses, 1);
  assert.deepEqual(kinds(ended.row), ['thinking', 'tool', 'text']);
});

// A conversation read back from its file: the agent's call and answer, and (when the
// daemon found the agent's own file) its steps, each naming the call.
const history = steps => {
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
        id: 'm1',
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
            content: 'Two files.',
          },
        ],
      },
      toolUseResult: {
        status: 'completed',
        agentId: 'aa11bb',
        totalToolUseCount: 1,
        totalTokens: 1200,
      },
    },
    ...steps,
  ];
  let seq = 0;
  const log = (k, d) =>
    apply(state, { s: (seq += 1), t: 1_700_000_000_000 + seq, k, d });
  log('b', { type: 'history_begin', session_id: 's', count: said.length });
  for (const entry of said) log('h', entry);
  log('b', { type: 'history_end', session_id: 's' });
  return state;
};
const STEPS = [
  {
    type: 'assistant',
    uuid: 's1',
    parent_tool_use_id: 'toolu_agent',
    thinkingDurationMs: 2400,
    message: {
      id: 'ms1',
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'I should list the files first.' },
      ],
    },
  },
  {
    type: 'assistant',
    uuid: 's2',
    parent_tool_use_id: 'toolu_agent',
    message: {
      id: 'ms1',
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_ls',
          name: 'Bash',
          input: { command: 'ls' },
        },
      ],
    },
  },
  {
    type: 'user',
    uuid: 's3',
    parent_tool_use_id: 'toolu_agent',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_ls',
          content: 'a.txt\nb.txt',
        },
      ],
    },
  },
];

test("tasks: a conversation read back from its file lists its agents, with the steps the daemon read from the agent's own file", () => {
  const state = history(STEPS);
  // The steps are under the call, not rows of the conversation.
  assert.deepEqual(
    state.items.map(row => row.kind),
    ['user', 'tool']
  );
  const [agent, ...others] = taskList(state);
  assert.deepEqual(others, []);
  assert.equal(agent.id, 'aa11bb');
  assert.equal(agent.status, 'completed');
  assert.equal(agent.running, false);
  assert.deepEqual(agent.usage, { tool_uses: 1, total_tokens: 1200 });
  assert.deepEqual(kinds(agent.row), ['thinking', 'tool']);
  const [thought, call] = agent.row.children;
  assert.equal(thought.text, 'I should list the files first.');
  assert.equal(thought.ms, 2400);
  assert.equal(call.state, 'done');
  assert.equal(call.result.content, 'a.txt\nb.txt');
  // Without the agent's file: its call alone, listed all the same.
  const bare = taskList(history([]));
  assert.equal(bare.length, 1);
  assert.deepEqual(kinds(bare[0].row), []);
});

// A made-up state: `n` agents that ended, one that Claude waits for, a command in the
// background.
function crowd(n) {
  const state = createState();
  const agent = (i, more) => {
    const row = {
      id: `tool:t${i}`,
      kind: 'tool',
      toolId: `t${i}`,
      name: 'Agent',
      rev: 1,
      state: 'done',
      at: 1000 + i,
      endedAt: 2000 + i,
      input: { description: `agent ${i}`, prompt: 'p' },
      result: { content: 'done', structured: { agentId: `ag${i}` } },
      children: [],
      ...more,
    };
    state.tools.set(row.toolId, row);
    state.items.push(row);
    return row;
  };
  for (let i = 0; i < n; i += 1) agent(i);
  agent(900, { state: 'running', result: null, endedAt: null, at: 5000 });
  state.tasks.set('sh1', {
    id: 'sh1',
    kind: 'local_bash',
    description: 'npm test',
    background: true,
    status: 'running',
    startedAt: 4000,
  });
  state.background = [
    { task_id: 'sh1', task_type: 'local_bash', description: 'npm test' },
  ];
  return state;
}

test('tasks: what runs comes first (the background, then what Claude waits for), then the newest that ended', () => {
  const { list, unlisted } = tasksShown(crowd(3));
  assert.deepEqual(
    list.map(x => x.description),
    ['npm test', 'agent 900', 'agent 2', 'agent 1', 'agent 0']
  );
  assert.equal(unlisted, 0);
  assert.deepEqual(
    list.map(x => Boolean(x.live || x.running)),
    [true, true, false, false, false]
  );
});

test('tasks: of many that ended the newest twenty are listed, and the sheet says how many are not', async () => {
  const { list, unlisted } = tasksShown(crowd(26));
  assert.equal(list.length, 22);
  assert.equal(unlisted, 6);
  assert.equal(list[2].description, 'agent 25');
  assert.equal(list.at(-1).description, 'agent 6');
  farSide();
  const { v, cx } = await realPane();
  v.session.state = crowd(26);
  v.openTasks(cx, null);
  await cx.settle();
  assert.ok(
    texts(sheetView(v, theme)).includes(
      '6 earlier ones that ended are not listed.'
    )
  );
});

// -- the sheet -------------------------------------------------------------------------------------

// A pane on the recording at line `until`, the sheet open on the agent.
async function watching(
  until,
  { fixture = 'background.jsonl', show = AGENT } = {}
) {
  farSide();
  const { v, cx } = await realPane({ fixture, until });
  v.openTasks(cx, show);
  await cx.settle();
  const said = () => texts(sheetView(v, theme));
  const agent = () =>
    taskList(v.session.state).find(x => x.kind === 'local_agent');
  // More of the recording arrives, as the log would bring it.
  const more = (from, to) => {
    applyLines(v.session.state, lines(fixture, to, from));
    v.changed();
  };
  return { v, cx, said, agent, more };
}

// Where the sheet's list was sent to (the kit's `scroll_to_item`), all of it so far.
const sentTo = v =>
  elements(sheetView(v, theme))
    .find(el => el.kind === 'ScrollHandle.new')
    .calls.filter(([name]) => name === 'scroll_to_item')
    .map(([, args]) => args[0]);

test("tasks: a running agent's entry opens to what it is doing: prompt, thoughts, calls", async () => {
  const { v, said, agent } = await watching(1139);
  const words = said();
  for (const word of [
    'List files in current directory and count them',
    'Steps',
    'Stop',
    'Show in conversation',
    'Prompt',
    'List all files in /tmp/mc-fx recursively',
    'Count total number of files in /tmp/mc-fx',
  ])
    assert.ok(words.includes(word), `${word}: ${words.join(' | ')}`);
  // A thought is one line until it is clicked, as in a row.
  const thought = agent().row.children[0];
  assert.ok(words.some(word => /^Thought/.test(word)));
  assert.ok(
    !words.some(word => word.startsWith('The user wants me to list all files'))
  );
  click(sheetView(v, theme), names.thinking(v.key, thought), {
    notify() {},
    stop_propagation() {},
  });
  assert.ok(
    said().some(word => word.startsWith('The user wants me to list all files'))
  );
});

test('tasks: Ctrl+O in the sheet unfolds every thought and call, and folds them back: by the key the pane binds, and by nothing else', async () => {
  const { v, cx, said } = await watching(1139);
  const thinks = () =>
    said().some(word => word.startsWith('The user wants me to list all files'));
  assert.equal(thinks(), false);
  // (The pane binds the chord around the sheet: its action is what a press is, 15C3.)
  const press = () =>
    elements(v.render(cx))[0]
      .calls.filter(([n, a]) => n === 'on_action' && a[0] === 'my_claude_details')
      .map(([, a]) => a[1])[0]({}, cx);
  press();
  assert.equal(v.allOpen, true);
  assert.equal(thinks(), true);
  // The key going down in the sheet is no second reader of it (were both heard, one
  // press unfolded and folded back), nor is the same key with Shift, or a plain "o".
  sheetKey(v, { key: 'o', modifiers: { control: true } }, cx);
  sheetKey(v, { key: 'o', modifiers: { control: true, shift: true } }, cx);
  sheetKey(v, { key: 'o', modifiers: {} }, cx);
  assert.equal(v.allOpen, true);
  press();
  assert.equal(thinks(), false);
});

test('tasks: the entry follows the agent while it runs, and ends with its report', async () => {
  const { v, said, more, agent } = await watching(1139);
  const before = said();
  assert.ok(before.some(word => /^running /.test(word)));
  assert.ok(!before.some(word => word.startsWith('Here are all the files')));
  // The commands answer, the agent writes its last words.
  more(1139, 1275);
  assert.deepEqual(kinds(agent().row), ['thinking', 'tool', 'tool', 'text']);
  assert.ok(
    said().some(word => word.startsWith('Here are all the files in /tmp/mc-fx'))
  );
  assert.ok(said().includes('Stop'));
  // It ends: nothing left to stop, and its report is there once (its last words are it).
  more(1275, 1283);
  const after = said();
  assert.ok(after.includes('finished'));
  assert.ok(!after.includes('Stop'));
  assert.equal(
    after.filter(word =>
      word.startsWith('Here are all the files in /tmp/mc-fx')
    ).length,
    1
  );
  // A command that printed something shows it, as in a row, until its line is clicked.
  const call = agent().row.children[1];
  assert.ok(said().includes('/tmp/mc-fx/blue.png'), said().join(' | '));
  click(sheetView(v, theme), names.tool(v.key, call), {
    notify() {},
    stop_propagation() {},
  });
  assert.ok(!said().includes('/tmp/mc-fx/blue.png'));
});

test('tasks: the newest step is kept in view while the agent runs, until the wheel is turned up', async () => {
  const { v, more } = await watching(1139);
  // The sheet opened on the agent: its line comes into view first (the list's first
  // child). From then on each frame sends the list to the mark after the agent's steps:
  // its third child here (the entry's line, its steps, the mark).
  assert.deepEqual(sentTo(v), [0]);
  const first = sentTo(v);
  assert.deepEqual(first.slice(-1), [2]);
  const frames = first.length;
  sentTo(v);
  assert.equal(sentTo(v).length, frames + 2);
  // The wheel turned up: the view is the person's.
  const wheel = (id, e) =>
    elements(sheetView(v, theme))
      .find(el =>
        el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-${id}`)
      )
      .calls.filter(([n]) => n === 'on_scroll_wheel')
      .pop()[1][0](e);
  const count = sentTo(v).length;
  wheel('tasks', { delta: { y: 30 } });
  more(1139, 1192);
  assert.equal(
    sentTo(v).length,
    count + 1,
    'nothing asked after the wheel went up'
  );
  // Turned down to the end again (the list's box 400 px tall, what it holds 1000, the
  // view 590 px down after the turn): it goes after the newest step again.
  const drawing = elements(sheetView(v, theme));
  const handlerOf = id =>
    drawing
      .find(el =>
        el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-${id}`)
      )
      .calls.filter(([n]) => n === 'on_scroll_wheel')
      .pop()[1][0];
  handlerOf('tasks-scroll')({
    delta: { y: -20 },
    bounds: { y: -470, height: 1000 },
  });
  handlerOf('tasks')({ delta: { y: -20 }, bounds: { y: 100, height: 400 } });
  const again = sentTo(v);
  assert.deepEqual(again.slice(-1), [2]);
  // Turned down, but not to the end: still the person's.
  const here = elements(sheetView(v, theme));
  const of = id =>
    here
      .find(el =>
        el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-${id}`)
      )
      .calls.filter(([n]) => n === 'on_scroll_wheel')
      .pop()[1][0];
  of('tasks-scroll')({ delta: { y: 200 }, bounds: { y: -470, height: 1000 } });
  of('tasks')({ delta: { y: 200 }, bounds: { y: 100, height: 400 } });
  const left = sentTo(v).length;
  assert.equal(sentTo(v).length, left);
  assert.equal(v.kept.tasks.follow, false);
});

// (The minor row P03 of mutations-pass5.tsv, in today's shape.)
test('tasks: a wheel turned down that does not say where the list stands leaves the view with the newest step; turned up, it is the person\'s', async () => {
  const { v } = await watching(1139);
  sentTo(v);
  const wheel = e =>
    elements(sheetView(v, theme))
      .find(el =>
        el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-tasks`)
      )
      .calls.filter(([n]) => n === 'on_scroll_wheel')
      .pop()[1][0](e);
  // (Over what floats above the list: no bounds come with the event.)
  wheel({ delta: { y: -30 } });
  assert.notEqual(v.kept.tasks.follow, false);
  const count = sentTo(v).length;
  assert.equal(sentTo(v).length, count + 1, 'each frame still goes after the newest step');
  wheel({ delta: { y: 30 } });
  assert.equal(v.kept.tasks.follow, false);
  const left = sentTo(v).length;
  assert.equal(sentTo(v).length, left);
});

test('tasks: opened on an agent that ended, the list begins at its line and stays where the person puts it', async () => {
  const { v } = await watching(Infinity);
  // (The agent is the list's second entry: a command ended after it.)
  assert.deepEqual(sentTo(v), [1]);
  assert.deepEqual(sentTo(v), [1]);
});

test('tasks: each time the sheet opens, the list begins at its top', async () => {
  const { v, cx } = await watching(Infinity);
  sentTo(v);
  sheetKey(v, { key: 'escape' }, cx);
  // (The kit keeps a scroll area where it was left: by now, anywhere.)
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  assert.deepEqual(sentTo(v).slice(-1), [0]);
  const sent = sentTo(v).length;
  assert.equal(sentTo(v).length, sent, 'once, not with every frame');
});

test('tasks: the list scrolls once it is taller than the room it has, and not before', async () => {
  const { v, cx } = await watching(1139);
  const area = () =>
    elements(sheetView(v, theme)).find(el =>
      el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-tasks-scroll`)
    );
  const has = name => area().calls.some(([n]) => n === name);
  assert.equal(has('max_h'), true);
  assert.equal(has('h'), false);
  // Its children say how tall they are: together more than the room (416 px of a 500 px
  // view).
  const sizes = () =>
    elements(sheetView(v, theme))
      .filter(el => el.calls.some(([n]) => n === 'on_size_change'))
      .map(el => el.calls.filter(([n]) => n === 'on_size_change').pop()[1][0]);
  const before = cx.notified;
  const [head, steps] = sizes();
  head({ height: 44 }, cx);
  assert.equal(cx.notified, before, 'no frame for a list that fits');
  steps({ height: 600 }, cx);
  assert.equal(cx.notified, before + 1);
  assert.equal(has('h'), true);
  assert.equal(has('max_h'), false);
});

test('tasks: "Show in conversation" closes the sheet and brings the agent\'s row as it is, folded; nothing in the sheet is lost', async () => {
  const { v, cx, said, agent } = await watching(1139);
  const row = agent().row;
  const thought = row.children[0];
  const none = { notify() {}, stop_propagation() {} };
  click(sheetView(v, theme), names.thinking(v.key, thought), none);
  assert.equal(v.open.get(names.tool(v.key, row)), undefined);
  click(sheetView(v, theme), `${v.key}-task-show`, cx);
  assert.equal(v.sheet, null);
  // Not unfolded: its steps were just read in the sheet, and a screen of them looks like
  // the sheet again, not like the conversation the call stands in.
  assert.equal(v.open.get(names.tool(v.key, row)), undefined);
  // The row is on its way to the top of the view (findbar.js `bringRow`).
  assert.equal(v.goal.want.row, row.id);
  assert.equal(v.goal.want.index, v.session.state.items.indexOf(row));
  // Opened again, the sheet is as it was left: the agent open, its thought unfolded.
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  assert.ok(said().includes('Show in conversation'));
  assert.ok(
    said().some(word => word.startsWith('The user wants me to list all files'))
  );
});

test('tasks: an agent Claude waits for shows its steps the same way, with nothing to stop', async () => {
  const { said } = await watching(276, {
    fixture: 'subagent.jsonl',
    show: 'aa18e0c7afa892c05',
  });
  const words = said();
  assert.ok(words.includes('Steps'));
  assert.ok(words.includes('Show in conversation'));
  assert.ok(
    words.includes('List all files and directories in /tmp/mc-fx with details')
  );
  assert.ok(words.some(word => /^running /.test(word)));
  assert.ok(!words.includes('Stop'));
});

test("tasks: a command's entry still opens to the end of its output", async () => {
  farSide({
    control: { get_task_output: { output: 'one\ntwo\n', total_bytes: 8 } },
  });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  v.openTasks(cx, 'bouz7t4p0');
  await cx.settle();
  const words = texts(sheetView(v, theme));
  assert.ok(words.includes('Output'));
  assert.ok(words.includes('one\ntwo'));
  assert.ok(!words.includes('Show in conversation'));
  // Every id of the sheet's drawing is there once.
  const all = ids(sheetView(v, theme));
  assert.deepEqual(
    all.filter((id, i) => all.indexOf(id) !== i),
    []
  );
});
