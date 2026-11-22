// tools/test.sh node test/wf17-agent.test.mjs
// 16H2, 16H3, 16H4: one agent of a workflow, open in Background work, read again.
//   A "Read again" that failed (or the three tries at the agent's end) left the steps as
//   they stood and said nothing: they looked like its newest.
//   The reading emptied what was in sight before the page came, and a page of no steps
//   that named a place to ask again from left it empty.
//   A running agent whose file was not written yet read "is gone from Claude's machine".
// On the real run's files (fixtures/workflow-run/), read by the daemon's own reader, as
// test/wf16-agent.test.mjs does. (No id of the fixture is written here: each is taken
// from its lines.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, ids as idsOf, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { apply, createState } = await import('../mod/store.js');
const { againSays, tookPage } = await import('../mod/steps.js');
const { ids } = await import('../mod/rowparts.js');
const { toolRow } = await import('../mod/transcript.js');

const FIXTURES = new URL('../fixtures/', import.meta.url);
const LINES = fs
  .readFileSync(new URL('workflow.jsonl', FIXTURES), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
// The lines of the real log by their numbers: the first list of agents, read-b begun,
// read-b ended, the run over.
const AT = { first: 451, began: 465, ended: 471, over: 476 };
const TOOL = LINES.find(line => line.s === AT.first).d.tool_use_id;

const DRIVER = [
  'import importlib.util, json, sys',
  'spec = importlib.util.spec_from_file_location("bridge", sys.argv[1])',
  'bridge = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(bridge)',
  'folder, agent, before, limit, tool, run = sys.argv[2:8]',
  'json.dump(bridge.steps_page(folder, agent, before or None, limit or None, tool or None, run=run or None), sys.stdout)',
].join('\n');
const pages = new Map();
const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-wf17-'));
process.on('exit', () => fs.rmSync(STATE, { recursive: true, force: true }));
// A page of the agent's file as the helper answers it, for what `steps …` was asked with
// (`before`: from that place, whatever the question named).
function page(args, before = null) {
  const option = name =>
    args.includes(name) ? args[args.indexOf(name) + 1] : '';
  const asked = ['--agent', '--before', '--limit', '--tool', '--run'].map(
    option
  );
  if (before !== null) asked[1] = before;
  const key = JSON.stringify(asked);
  if (!pages.has(key))
    pages.set(
      key,
      JSON.parse(
        execFileSync(
          'python3',
          [
            '-I',
            '-S',
            '-c',
            DRIVER,
            new URL('../mod/bridge.py', import.meta.url).pathname,
            new URL('workflow-run', FIXTURES).pathname,
            ...asked,
          ],
          { env: { ...process.env, XDG_STATE_HOME: STATE }, timeout: 20000 }
        ).toString()
      )
    );
  return pages.get(key);
}

// A pane on the real run as it stood at the log's line `until`, the run's row drawn open;
// `steps(args)` answers each question for an agent's steps.
async function watching(until, steps) {
  const far = farSide({ bridge: { steps } });
  const { v, cx } = await realPane();
  const state = createState();
  for (const line of LINES) if (line.s <= until) apply(state, line);
  state.session.id ??= 'a-conversation';
  v.session.state = state;
  const row = () => v.session.state.tools.get(TOOL);
  const name = ids.tool(v.key, row());
  v.open.set(name, true);
  const w = {
    v,
    cx,
    open: async index => {
      click(toolRow(v, row(), 0), `${name}-wf-${index}`, cx);
      await cx.settle();
    },
    said: () => texts(sheetView(v, theme)),
    has: text => w.said().some(word => word.includes(text)),
    asked: () => far.ran().filter(what => what.startsWith('steps ')),
    can: id => idsOf(sheetView(v, theme)).includes(id),
    again: async () => {
      click(sheetView(v, theme), `${v.key}-task-again`, cx);
      await cx.settle();
    },
    goesOn: to => {
      for (const line of LINES)
        if (line.s > until && line.s <= to) apply(v.session.state, line);
      until = to;
    },
    ticks: async n => {
      for (let i = 0; i < n; i += 1) {
        sheetTick(v, cx);
        await cx.settle();
      }
    },
    rec: () => v.kept.tasks.earlier.of.values().next().value,
  };
  return w;
}
// read-b at work (the real list at 465), its sheet open: the first `upTo()` steps of its
// file are there to read, or what `instead(args)` answers.
async function atWork(upTo, instead = () => null) {
  const w = await watching(AT.first, args => {
    const other = instead(args);
    if (other) return other;
    const whole = page(args);
    return { ...whole, steps: whole.steps.slice(0, upTo()) };
  });
  w.goesOn(AT.began);
  await w.open(2);
  return w;
}

const FAILED = 'could not be read again: ';
const STALE =
  'These steps are as of the last read that worked. They could not be read again: ';

// -- 16H2 -----------------------------------------------------------------------------------------

test('a "Read again" that failed says so beside the button and with the steps, until one works', async () => {
  let fails = false;
  const w = await atWork(
    () => 3,
    () => (fails ? new Error('ssh: no route') : null)
  );
  assert.equal(w.has('select:Workflow'), true);
  assert.equal(w.has(FAILED), false);
  fails = true;
  await w.again();
  // What was read stays, and is said to be old; the button is still there.
  assert.equal(w.has('select:Workflow'), true);
  const why = w.said().find(text => text.startsWith(FAILED));
  assert.match(why, /^could not be read again: .*ssh: no route/);
  assert.equal(
    w
      .said()
      .some(text => text.startsWith(STALE) && text.includes('ssh: no route')),
    true
  );
  assert.equal(w.can(`${w.v.key}-task-again`), true);
  assert.equal(w.can(`${w.v.key}-task-again-failed`), true);
  // For as long as it is so: a tick of the clock changes nothing.
  await w.ticks(2);
  assert.equal(w.has(FAILED), true);
  // The next one works: nothing is said any more.
  fails = false;
  await w.again();
  assert.equal(w.has('could not be read again'), false);
  assert.equal(w.can(`${w.v.key}-task-again-failed`), false);
  w.v.session.close();
});

test("the three tries at the agent's end that all failed say so, and a click reads once more", async () => {
  let fails = false;
  let upTo = 3;
  const w = await atWork(
    () => upTo,
    () => (fails ? new Error('ssh: no route') : null)
  );
  fails = true;
  w.goesOn(AT.ended);
  await w.ticks(6);
  assert.equal(w.asked().length, 1 + 3);
  assert.equal(w.has('select:Workflow'), true);
  assert.equal(
    w.said().some(text => text.startsWith(STALE)),
    true
  );
  assert.equal(
    w.said().some(text => text.startsWith(FAILED)),
    true
  );
  // The agent ended and its last steps are not read: the button stays for them.
  assert.equal(w.can(`${w.v.key}-task-again`), true);
  fails = false;
  upTo = 5;
  await w.again();
  assert.equal(
    w.has('because the Workflow tool is not accessible in this session.'),
    true
  );
  assert.equal(w.has('could not be read again'), false);
  assert.equal(w.can(`${w.v.key}-task-again`), false);
  w.v.session.close();
});

test('againSays: nothing while the last reading worked or one is under way; no "these steps" with none in sight', () => {
  const rec = { stale: null, reading: false, rows: [], row: { children: [] } };
  assert.equal(againSays(rec), null);
  assert.equal(againSays(null), null);
  rec.stale = `timed  out\n${'x'.repeat(200)}`;
  assert.deepEqual(againSays(rec), {
    why: `could not be read again: timed out ${'x'.repeat(69)}…`,
    says: null,
  });
  rec.rows = [{}];
  assert.equal(againSays(rec).says.startsWith(STALE), true);
  rec.reading = true;
  assert.equal(againSays(rec), null);
});

// -- 16H3 -----------------------------------------------------------------------------------------

test('a page of no steps that names a place is asked again from there, and the steps stay meanwhile', async () => {
  let upTo = 3;
  let empty = false;
  const w = await atWork(
    () => upTo,
    args => {
      if (!empty) return null;
      if (!args.includes('--before')) return { steps: [], before: 7 };
      // (The real file's last page stands in for the page before that place.)
      const whole = page(args, '');
      return { ...whole, steps: whole.steps.slice(0, upTo) };
    }
  );
  const first = w.asked().length;
  empty = true;
  upTo = 4;
  await w.again();
  // Asked twice: the file's end, then the place the first answer named.
  const asked = w.asked().slice(first);
  assert.equal(asked.length, 2);
  assert.deepEqual(
    asked.map(what => / --before (\S+)/.exec(what)?.[1] ?? null),
    [null, '7']
  );
  // The steps are the new page's: the call that was under way has its answer.
  const call = w.rec().rows.find(r => r.kind === 'tool');
  assert.deepEqual(
    [call.state, call.result?.content],
    ['done', 'No matching deferred tools found']
  );
  assert.equal(w.has('could not be read again'), false);
  w.v.session.close();
});

test('answers of no steps, each naming a place: what was read stays, and the sheet says it is old', async () => {
  let empty = false;
  const w = await atWork(
    () => 3,
    () => (empty ? { steps: [], before: 7 } : null)
  );
  const first = w.asked().length;
  const rows = w.rec().rows;
  empty = true;
  await w.again();
  // Asked as often as an earlier page is (four times), not for ever.
  assert.equal(w.asked().length - first, 4);
  assert.equal(w.has('select:Workflow'), true, 'the steps in sight were wiped');
  assert.equal(w.rec().rows, rows);
  assert.equal(
    w.said().some(text => text === `${FAILED}no step came`),
    true
  );
  // An answer that the file is gone, with steps in sight: the same.
  empty = false;
  const gone = await atWork(
    () => 3,
    () => (empty ? { steps: [], before: null, missing: true } : null)
  );
  empty = true;
  await gone.again();
  assert.equal(gone.has('select:Workflow'), true);
  assert.equal(gone.has(`${FAILED}its file is not there`), true);
  assert.equal(gone.has('Nothing written yet'), false);
  w.v.session.close();
  gone.v.session.close();
});

// -- 16H4 -----------------------------------------------------------------------------------------

const GONE =
  "The agent's own file is gone from Claude's machine: its steps cannot be shown.";
const NOT_YET = 'Nothing written yet: the agent has only begun.';

test('a running agent whose file is not there yet: nothing written yet, read again when asked', async () => {
  let there = false;
  const w = await atWork(
    () => 3,
    () => (there ? null : { steps: [], before: null, missing: true })
  );
  assert.equal(w.has(NOT_YET), true);
  assert.equal(w.has('is gone from'), false);
  // It is read again when he asks: still nothing, said the same way, and no failure.
  assert.equal(w.can(`${w.v.key}-task-again`), true);
  await w.again();
  assert.equal(w.asked().length, 2);
  assert.equal(w.has(NOT_YET), true);
  assert.equal(w.has('could not be read again'), false);
  // The file is there now.
  there = true;
  await w.again();
  assert.equal(w.has('select:Workflow'), true);
  assert.equal(w.has(NOT_YET), false);
  w.v.session.close();
});

test('the same agent ended with no file: read again by the sheet, and then its file is gone', async () => {
  const w = await atWork(
    () => 3,
    () => ({ steps: [], before: null, missing: true })
  );
  assert.equal(w.has(NOT_YET), true);
  w.goesOn(AT.ended);
  await w.ticks(6);
  // (Once: the far side answered, and the tries are for where it does not.)
  assert.equal(w.asked().length, 2);
  assert.equal(w.has(GONE), true);
  assert.equal(w.has(NOT_YET), false);
  w.v.session.close();
});

test('tookPage: "nothing written yet" only of a workflow\'s agent that runs', () => {
  const said = more => {
    const rec = {
      rows: [],
      row: { children: [] },
      run: null,
      live: false,
      ...more,
    };
    assert.equal(
      tookPage(rec, { steps: [], before: null, missing: true }),
      false
    );
    return [rec.said, rec.before];
  };
  assert.deepEqual(said({ run: 'wf_1', live: true }), [NOT_YET, null]);
  assert.deepEqual(said({ run: 'wf_1', live: false }), [GONE, null]);
  // (An agent of the conversation itself: its file is written before its first step shows.)
  assert.deepEqual(said({ run: null, live: true }), [GONE, null]);
  assert.equal(
    said({ run: 'wf_1', live: false, rows: [{}] })[0],
    "The agent's own file is gone from Claude's machine: its earlier steps cannot be shown."
  );
});
