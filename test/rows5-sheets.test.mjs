// tools/test.sh node test/rows5-sheets.test.mjs
// What the sheets say of the same things the store knows: which work is listed in
// "Background work" (and counted in the header), whose number the context window is,
// and the folder a trust question is about.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { ANSWERS, BRIDGE, OPS } from './stubs/sheet-data.mjs';
import { texts, theme } from './stubs/tree.mjs';

await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');
const { apply, createState, ownBackground, tasksShown } =
  await import('../mod/store.js');

// -- one list of background work ------------------------------------------------------------------

const session = () => {
  const state = createState();
  let seq = 0;
  return {
    state,
    said: (d, t = 1000) => apply(state, { s: (seq += 1), t, k: 'c', d }),
  };
};
const call = (id, name, input = {}) => ({ type: 'tool_use', id, name, input });
// One message with these calls, each written whole.
const message = (s, blocks, t) => {
  for (const block of blocks)
    s.said(
      {
        type: 'assistant',
        uuid: `u-${block.id}`,
        parent_tool_use_id: null,
        message: {
          id: 'm1',
          role: 'assistant',
          model: 'claude-x',
          content: [block],
        },
      },
      t
    );
};
const asks = (s, block, t) =>
  s.said(
    {
      type: 'control_request',
      request_id: `ask-${block.id}`,
      request: {
        subtype: 'can_use_tool',
        tool_name: block.name,
        input: block.input,
        tool_use_id: block.id,
      },
    },
    t
  );
const started = (s, id, toolId, more = {}) =>
  s.said({
    type: 'system',
    subtype: 'task_started',
    task_id: id,
    tool_use_id: toolId,
    description: 'Look around',
    task_type: 'local_agent',
    ...more,
  });
const background = (s, tasks) =>
  s.said({ type: 'system', subtype: 'background_tasks_changed', tasks });
const described = entries => entries.map(x => x.description);

const SHELL = call('sh', 'Bash', { command: 'make', description: 'Build' });
const AGENT = call('ag', 'Agent', {
  description: 'Look around',
  prompt: 'Look',
});

test('4N3 an agent call that waits behind a card is not listed: it has not begun', () => {
  const s = session();
  message(s, [SHELL, AGENT], 1000);
  asks(s, SHELL, 1100);
  assert.equal(s.state.tools.get('ag').waits, true);
  assert.deepEqual(tasksShown(s.state), { list: [], unlisted: 0, running: [] });
  // Its turn comes with the first call's answer: it runs, and is listed so.
  s.said(
    {
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: 'ask-sh',
        response: { behavior: 'allow' },
      },
    },
    5000
  );
  s.said(
    {
      type: 'user',
      uuid: 'r1',
      message: {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'sh', content: 'ok' }],
      },
    },
    6000
  );
  const now = tasksShown(s.state);
  assert.deepEqual(described(now.list), ['Look around']);
  assert.deepEqual(now.running, now.list);
  assert.equal(now.list[0].status, 'running');
});

test('4N3 nor is one that asks, or that was refused: only what ran is work', () => {
  const s = session();
  message(s, [AGENT], 1000);
  asks(s, AGENT, 1100);
  assert.deepEqual(tasksShown(s.state).list, []);
  s.said({
    type: 'user',
    uuid: 'r1',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'ag',
          is_error: true,
          content: "The user doesn't want to proceed with this tool use.",
        },
      ],
    },
  });
  assert.equal(s.state.tools.get('ag').state, 'denied');
  assert.deepEqual(tasksShown(s.state).list, []);
});

test("4H6 what runs is one list: the background work that is the conversation's own, then the agents Claude waits for", () => {
  const s = session();
  message(s, [AGENT], 1000);
  started(s, 'task-ag', 'ag');
  background(s, [
    { task_id: 'a', task_type: 'local_bash', description: 'npm test' },
    {
      task_id: 'b',
      task_type: 'local_agent',
      description: 'furniture',
      ambient: true,
    },
    {
      task_id: 'c',
      task_type: 'remote_agent',
      description: 'elsewhere',
      off_host: true,
    },
  ]);
  const { list, running } = tasksShown(s.state);
  // (What works outside Claude Code is shown as running too, after the conversation's
  // own: pane6-tasks.test.mjs. The session's furniture is not.)
  assert.deepEqual(described(running), ['npm test', 'elsewhere', 'Look around']);
  assert.deepEqual(list, running);
  // The same rule as for what ends with the process.
  assert.deepEqual(
    running.filter(x => x.live && !x.elsewhere).map(x => x.id),
    ownBackground(s.state).map(x => x.task_id)
  );
});

test('3E3 the header counts what "Background work" lists as running, and the Conversation sheet names the same', async () => {
  farSide({ control: ANSWERS, bridge: BRIDGE, ops: OPS });
  const { v, cx } = await realPane();
  const s = session();
  v.session.state = s.state;
  const header = () =>
    texts(v.header(theme)).filter(text => /running|in background/.test(text));
  assert.deepEqual(header(), []);
  // An agent Claude waits for: listed as running, so counted.
  message(s, [AGENT], 1000);
  started(s, 'task-ag', 'ag');
  assert.deepEqual(header(), ['1 running']);
  background(s, [
    { task_id: 'a', task_type: 'local_bash', description: 'npm test' },
    {
      task_id: 'b',
      task_type: 'local_agent',
      description: 'furniture',
      ambient: true,
    },
  ]);
  assert.deepEqual(header(), ['2 running']);
  v.openTasks(cx, null);
  await cx.settle();
  const sheet = texts(sheetView(v, theme));
  assert.equal(
    // (17W2: one that never said when it began reads "running", with no clock at 0ms.)
    sheet.filter(text => /^running\b/.test(text)).length,
    2,
    sheet.join(' | ')
  );
  assert.ok(!sheet.includes('furniture'));
  await v.runLocal('status', '', cx);
  await cx.settle();
  assert.ok(texts(sheetView(v, theme)).includes('npm test · Look around'));
  // The agent ends: one left.
  s.said({
    type: 'user',
    uuid: 'r1',
    message: {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'ag', content: 'Two files.' },
      ],
    },
  });
  assert.deepEqual(header(), ['1 running']);
});

// -- whose number the context window is -----------------------------------------------------------

async function context(autocompactSource) {
  farSide({
    control: {
      ...ANSWERS,
      get_context_usage: {
        ...ANSWERS.get_context_usage,
        maxTokens: 600000,
        rawMaxTokens: 600000,
        autoCompactThreshold: 567000,
        autocompactSource,
      },
    },
    bridge: BRIDGE,
    ops: OPS,
  });
  const { v, cx } = await realPane();
  await v.runLocal('context', '', cx);
  await cx.settle();
  return (
    texts(sheetView(v, theme)).find(text =>
      text.includes('compacts by itself at')
    ) ?? ''
  );
}

test("4P6 /context says who set a window that is not the model's own, whoever it was", async () => {
  const SAID = {
    settings:
      "window set in your settings (autoCompactWindow), not the model's",
    env: "window set by an environment variable (CLAUDE_CODE_AUTO_COMPACT_WINDOW), not the model's",
    // (Claude Code's own name for where that one comes from is "server": 2.1.x.)
    clientdata: "window set by Claude Code's server, not the model's",
    experiment: "window set by an experiment of Claude Code's, not the model's",
  };
  for (const [source, words] of Object.entries(SAID)) {
    const line = await context(source);
    assert.ok(line.endsWith(` · ${words}`), `${source}: ${line}`);
  }
  // The model's own window, however Claude Code names it: nothing to say.
  for (const source of ['model-default', 'unknown-model', 'auto', undefined])
    assert.ok(!(await context(source)).includes('window set'), String(source));
});

// -- the folder a trust question is about ---------------------------------------------------------

test("4S7 the trust question writes out what a folder's name hides", async () => {
  // A name that reads "/w/safe" with what follows it hidden: a right-to-left override and
  // a zero-width space.
  const folder = '/w/safe\u202Egpj.live\u200B';
  farSide({
    ops: {
      cd: () => ({
        ok: true,
        result: {
          status: 'needs_trust',
          directory: folder,
          trust_root: `${folder}/..`,
        },
      }),
    },
  });
  const { v, cx } = await realPane();
  await v.changeFolder(folder, cx);
  await cx.settle();
  assert.equal(v.sheet?.what, 'trust');
  const said = texts(sheetView(v, theme));
  assert.ok(
    said.includes('/w/safe\\u{202E}gpj.live\\u{200B}'),
    said.join(' | ')
  );
  assert.ok(
    said.includes(
      'Trusting it trusts the whole repository at /w/safe\\u{202E}gpj.live\\u{200B}/...'
    ),
    said.join(' | ')
  );
  assert.ok(!said.some(text => /[\u202E\u200B]/.test(text)), 'nothing hidden is drawn');
});
