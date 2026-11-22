// tools/test.sh node test/t16-tone.test.mjs
// 16C3: how an agent of a workflow stands is one table (`AGENT_STATES`: a word and a tone
// for each of seven states), and two places said it another way.
//   - On the run's row the dot took its colour from the table and the word beside it from
//     a rule of its own: a blocked agent had an amber dot beside a red "blocked". The word
//     and the reason under it are in the dot's colour (how long a done one took stays dim).
//   - In "Background work" the agent's entry said how it ended by a task's four words: one
//     that was skipped read "stopped", one that was blocked "failed". Its word and colour
//     are its state's; what asks how it ended (Stop, "Read again") still asks the same.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { click, elements, ids as idsOf, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');
const { apply, createState } = await import('../mod/store.js');
const { ids } = await import('../mod/rowparts.js');
const { AGENT_STATES, flowAgent } = await import('../mod/workflow.js');
const { toolRow } = await import('../mod/transcript.js');

const LINES = fs
  .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const RUN = 'wf_e2b287e4-384';
const AT_WORK = 465; // the real run with its first two agents at work
const LIST = LINES.find(line => line.s === AT_WORK).d;

// An agent in each of the seven states, as the wire says them.
const NOW = Date.now();
const A = (index, state, more) => ({
  type: 'workflow_agent',
  index,
  phaseIndex: 1,
  phaseTitle: 'Read',
  label: `ag-${state}`,
  agentId: `a${index}`,
  startedAt: NOW - 9000,
  ...more,
});
const AGENTS = [
  A(1, 'queued', { state: 'start', queuedAt: NOW - 100, startedAt: undefined }),
  A(2, 'running', {
    state: 'progress',
    lastToolName: 'Bash',
    lastToolSummary: 'ls',
  }),
  A(3, 'done', { state: 'done', durationMs: 21000 }),
  A(4, 'failed', { state: 'error', error: 'boom' }),
  A(5, 'skipped', { state: 'error', skipped: true, error: 'skipped by user' }),
  A(6, 'blocked', { state: 'error', blocked: true, error: 'needs ag-failed' }),
  A(7, 'stopped', {
    state: 'error',
    endedWithRun: 'failed',
    error: 'Stopped because the workflow failed',
  }),
];

// A pane on the real run, its list of agents replaced by the seven; the run's row open.
async function watching() {
  farSide({ bridge: { steps: () => new Error('nothing to read here') } });
  const { v, cx } = await realPane();
  const state = createState();
  for (const line of LINES) if (line.s <= AT_WORK) apply(state, line);
  state.session.id ??= 'a-conversation';
  v.session.state = state;
  logged(v, cx, 'c', {
    ...LIST,
    workflow_progress: [
      { type: 'workflow_phase', index: 1, title: 'Read' },
      ...AGENTS,
    ],
  });
  const row = () => v.session.state.tools.get(TOOL);
  const name = ids.tool(v.key, row());
  v.open.set(name, true);
  return { v, cx, row, name, drawn: () => toolRow(v, row(), 0) };
}

const last = (el, call) =>
  el?.calls.filter(([n]) => n === call).pop()?.[1][0] ?? null;
const says = (el, text) =>
  el.calls.some(([n, a]) => n === 'child' && a[0] === text);

test("on a run's row an agent's word, and the reason under it, are in its dot's colour", async () => {
  const w = await watching();
  const drawn = w.drawn();
  const seen = {};
  for (const a of AGENTS) {
    const state = a.label.slice(3);
    const line = elements(drawn).find(
      el => last(el, 'id') === `${w.name}-wf-${a.index}`
    );
    const inside = elements(
      line.calls.filter(([n]) => n === 'child').map(([, args]) => args[0])
    );
    const dot = inside.find(el => last(el, 'w') === 6 && last(el, 'h') === 6);
    const right = inside.find(el =>
      el.calls.some(
        ([n, args]) =>
          n === 'child' &&
          typeof args[0] === 'string' &&
          (state === 'done'
            ? args[0] === '21s'
            : args[0].startsWith(AGENT_STATES[state].word))
      )
    );
    const why = a.error ? inside.find(el => says(el, a.error)) : null;
    assert.ok(dot && right, state);
    seen[state] = [
      last(dot, 'bg'),
      last(right, 'text_color'),
      why ? last(why, 'text_color') : null,
    ];
    // The dot's colour is the table's, and the word's is the dot's.
    assert.equal(last(dot, 'bg'), AGENT_STATES[state].tone, state);
    if (state !== 'done')
      assert.equal(last(right, 'text_color'), last(dot, 'bg'), state);
  }
  assert.deepEqual(seen, {
    queued: ['dim', 'dim', null],
    running: ['accent', 'accent', null],
    done: ['ok', 'dim', null],
    failed: ['bad', 'bad', 'bad'],
    // (One that was skipped or ended with its run says no reason: nothing went wrong in it.)
    skipped: ['dim', 'dim', null],
    blocked: ['warn', 'warn', 'warn'],
    stopped: ['dim', 'dim', null],
  });
});

// An agent's entry in "Background work", opened from its line on the row: the words of
// its line there (its name, what it is, how it stands) and the colour of the last.
async function entryOf(w, index) {
  click(w.drawn(), `${w.name}-wf-${index}`, w.cx);
  await w.cx.settle();
  const sheet = sheetView(w.v, theme);
  const said = texts(sheet);
  const at = said.indexOf(AGENTS[index - 1].label);
  assert.ok(at >= 0, said.join(' | '));
  const word = said[at + 2];
  const el = elements(sheet).find(
    one =>
      says(one, word) &&
      last(one, 'text_size') !== null &&
      last(one, 'flex_none') !== undefined
  );
  return { word, colour: last(el, 'text_color'), ids: idsOf(sheet) };
}

test('in "Background work" an agent\'s entry says how it ended by its own state: skipped, blocked', async () => {
  const w = await watching();
  const seen = {};
  for (const a of AGENTS.slice(2)) {
    const state = a.label.slice(3);
    const entry = await entryOf(w, a.index);
    seen[state] = [entry.word, entry.colour];
    // What asks how it ended still gets a task's word, and decides as before: nothing to
    // stop in one that ended. ("Read again" and the re-read at its end go by `running`
    // and by what was read: test/wf17-agent.test.mjs.)
    const agent = flowAgent(w.v.session.state.tasks.get(TASK), RUN, a.agentId);
    assert.equal(agent.running, false, state);
    assert.ok(['completed', 'failed', 'stopped'].includes(agent.status), state);
    assert.equal(entry.ids.includes(`${w.v.key}-task-stop-open`), false, state);
  }
  assert.deepEqual(seen, {
    // ("finished": the sheet's word for whatever completed, a run or a command too.)
    done: ['finished', 'ok'],
    failed: ['failed', 'bad'],
    skipped: ['skipped', 'dim'],
    blocked: ['blocked', 'warn'],
    stopped: ['stopped', 'dim'],
  });
});

test('an agent at work is an entry that runs, with its clock, as before', async () => {
  const w = await watching();
  click(w.drawn(), `${w.name}-wf-2`, w.cx);
  await w.cx.settle();
  const sheet = sheetView(w.v, theme);
  const said = texts(sheet);
  const at = said.indexOf('ag-running');
  assert.match(said[at + 2], /^running \d/);
  assert.equal(
    flowAgent(w.v.session.state.tasks.get(TASK), RUN, 'a2').status,
    'running'
  );
  // (The run's own Stop is its line's; the agent's entry has none: it is not `live`.)
  assert.equal(idsOf(sheet).includes(`${w.v.key}-task-stop-open`), false);
});
