// Rows that cost a frame much to draw, for the tests that count what a frame costs in
// calls of the kit: edits with long diffs, files that were read, answers of many fenced
// blocks, agents whose steps are such rows.
import { stateOf } from './views.mjs';

export const code = (n, tag = '') =>
  Array.from(
    { length: n },
    (_, i) =>
      `  const value${i} = compute(${i}, "text ${tag}${i}"); // line ${i}`
  );

// An edit whose diff has `lines` lines: 28 of them show folded (CAPS.diff).
export const edit = (name, more = {}, lines = 60) => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'Edit',
  rev: 1,
  state: 'done',
  ...more,
  input: { file_path: `/w/src/${name}.ts`, old_string: 'a', new_string: 'b' },
  result: {
    content: 'ok',
    structured: {
      filePath: `/w/src/${name}.ts`,
      structuredPatch: [
        {
          oldStart: 10,
          newStart: 10,
          oldLines: lines / 2,
          newLines: lines / 2,
          lines: code(lines, `${name}-`).map((l, k) =>
            k % 3 === 0 ? `-${l}` : k % 3 === 1 ? `+${l}` : ` ${l}`
          ),
        },
      ],
    },
  },
});

// A file of `lines` lines that was read: forty show folded (CAPS.code).
export const read = (name, more = {}, lines = 400) => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'Read',
  rev: 1,
  state: 'done',
  ...more,
  input: { file_path: `/w/src/${name}.ts` },
  result: {
    content: 'file',
    structured: {
      type: 'text',
      file: {
        filePath: `/w/src/${name}.ts`,
        content: code(lines, `${name}-`).join('\n'),
        numLines: lines,
        startLine: 1,
        totalLines: lines,
      },
    },
  },
});

// A running agent with those steps.
export const agent = (name, children, more = {}) => ({
  id: `tool:${name}`,
  kind: 'tool',
  toolId: name,
  name: 'Agent',
  rev: 1,
  state: 'running',
  at: 1_700_000_000_000,
  input: {
    description: `Refactor ${name}`,
    prompt: 'Do it',
    subagent_type: 'general-purpose',
  },
  children,
  ...more,
});

// An agent whose `steps` steps are all edits.
export const editor = (name, steps = 15, more = {}) =>
  agent(
    name,
    Array.from({ length: steps }, (_, i) =>
      edit(`${name}e${i}`, { parent: name })
    ),
    more
  );

// An answer of `blocks` fenced blocks, `lines` lines each.
export const answer = (name, blocks = 8, lines = 30, more = {}) => ({
  id: name,
  kind: 'text',
  rev: 1,
  ...more,
  text: Array.from(
    { length: blocks },
    (_, i) =>
      `Step ${i} of ${name}:\n\n\`\`\`ts\n${code(lines, `${name}b${i}n`).join('\n')}\n\`\`\`\n`
  ).join('\n'),
});

// The calls of the kit that the row's own view made for its last drawing (test/drive.mjs).
export const callsOf = (d, row) =>
  stateOf(d.v.rows.views.get(row).entity).calls;

// The words a drawing put there, as one text.
export const pieces = calls =>
  calls
    .flatMap(([name, args]) =>
      name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
    )
    .join('');

// What the line named `id` says: the first words put there after it.
export function says(calls, id) {
  const at = calls.findIndex(([name, args]) => name === 'id' && args[0] === id);
  if (at < 0) return null;
  for (let i = at + 1; i < calls.length; i += 1) {
    const [name, args] = calls[i];
    if (name === 'id') return null;
    if (name === 'child' && typeof args[0] === 'string') return args[0];
  }
  return null;
}

// Every frame of a pane made from here on, in calls of the kit of its own (not those of
// the rows' views): `frames.calls` is the list, `frames.clear()` starts it over. Asked
// for before the pane is made: a pane draws its first frame as the driver makes it.
export function countFrames(MyClaude) {
  const frames = { calls: [], clear: () => void (frames.calls.length = 0) };
  const render = MyClaude.prototype.render;
  MyClaude.prototype.render = function (cx) {
    const from = globalThis.__kit.calls.length;
    const out = render.call(this, cx);
    frames.calls.push(globalThis.__kit.calls.length - from);
    return out;
  };
  return frames;
}

// A pane on a conversation with an agent that runs in the background, "Background work"
// open on it (test/drive.mjs gives `drive` and `conversation`): { d, agent }. `children`:
// the agent's steps. `running: false`: the agent has ended.
export function watching(drive, conversation, children, { rows = 12, running = true } = {}) {
  const made = agent('ag', children, {
    state: 'done',
    input: {
      description: 'Refactor things',
      prompt: 'Do it',
      subagent_type: 'general-purpose',
      run_in_background: true,
    },
    result: {
      content: 'Async agent launched',
      structured: { isAsync: true, status: 'async_launched', agentId: 'agent1' },
    },
  });
  const d = drive([...conversation(rows), made]);
  const s = d.state;
  s.tools.set('ag', made);
  for (const step of children) if (step.kind === 'tool') s.tools.set(step.toolId, step);
  const task = {
    id: 'agent1',
    toolId: 'ag',
    kind: 'local_agent',
    description: 'Refactor things',
    background: true,
    status: running ? 'running' : 'completed',
    startedAt: 1_700_000_000_000,
    endedAt: running ? null : 1_700_000_100_000,
  };
  s.tasks.set('agent1', task);
  made.task = task;
  s.background = running
    ? [{ task_id: 'agent1', task_type: 'local_agent', description: 'Refactor things' }]
    : [];
  d.draw();
  d.v.openTasks(d.cx, 'agent1');
  // (The driver starts no tasks: what the sheet's own start does with `show`.)
  d.v.kept.tasks.open = 'agent1';
  d.draw();
  return { d, agent: made };
}

// The words a drawing put there, one by one.
export const words = calls =>
  calls.flatMap(([name, args]) => (name === 'child' && typeof args[0] === 'string' ? [args[0]] : []));
