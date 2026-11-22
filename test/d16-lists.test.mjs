// tools/test.sh node test/d16-lists.test.mjs
// 16C2: an id that names a file on Claude's machine (a run's, an agent's) is checked by the
// pane (workflow.js `runNamed`, `AGENT_ID`) and again by the daemon (bridge.py `run_named`,
// `id_named`). The daemon's rule was python's `\w`, every alphabet's letters and digits;
// the pane's is JavaScript's, ASCII: "wf_é" was a run to the daemon and none to the pane.
// Here the two rules side by side, the daemon's run in python, over every character.
//
// 16P1: a workflow says where each of its phases and agents stands with every agent's start
// and end, the whole list each time, and the daemon logged each whole (300 agents: 65 MB
// while the run went). Two things changed, and the pane must end where it ended before:
//   - a pane that opens is sent one whole list of each task, the last (tail.py
//     `snapshot_lines`, run here in python over the log): the store fed what it is sent
//     holds what the store fed the whole log holds;
//   - the daemon logs a task's first list whole and then the rows that changed (bridge.py
//     `on_task_progress`, run here in python over the run's messages), and the store lays
//     them over the last list (store.js `laidOver`): the store fed those lines holds what
//     the store fed the whole lists holds; so does a pane that opens on such a log.
// Over the real run (fixtures/workflow.jsonl) made larger, and over made-up runs: agents
// that start, work, end, fail and are tried again, rows out of order, a phase added late,
// lines without a list in between, two runs at once.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { isDeepStrictEqual } from 'node:util';

const { apply, createState, tasksShown } = await import('../mod/store.js');
const { flowAgent, runNamed } = await import('../mod/workflow.js');

const MOD = name => new URL(`../mod/${name}`, import.meta.url).pathname;
// bridge.py or tail.py as a module, in a python that reads nothing of the person's.
const LOADS = `
import importlib.util, json, os, sys, types
def load(path):
    name = os.path.basename(path)[:-3]
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module
`;
function python(script, args, input) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-d16-'));
  try {
    return JSON.parse(
      execFileSync('python3', ['-I', '-S', '-c', LOADS + script, ...args], {
        env: { ...process.env, XDG_STATE_HOME: home },
        input: JSON.stringify(input),
        timeout: 25000,
        maxBuffer: 1 << 28,
      }).toString()
    );
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------------------ 16C2

// The daemon's word on each id: [a run's, an agent's file is named by it].
const DAEMON_IDS = `
bridge = load(sys.argv[1])
ids = json.load(sys.stdin)
json.dump([[bridge.run_named(i), bridge.agent_file("/nowhere/sess", i) is not None, bridge.agent_file("/nowhere/sess", "a1", i) is not None] for i in ids], sys.stdout)
`;
// The pane's: a run's id, and an agent's (asked the way a click on an agent's line asks).
const paneRun = id => runNamed(id) !== '';
const paneAgent = id =>
  flowAgent(
    {
      id: 'w1',
      status: 'running',
      workflow: [{ type: 'workflow_agent', index: 1, agentId: id }],
    },
    'wf_1',
    id
  ) !== null;

test('16C2: the daemon and the pane take the same words for a run and for an agent', () => {
  const ids = [
    'wf_e2b287e4-384',
    'a5a2deab9480befda',
    'wf_1.2',
    '.',
    '..',
    '...',
    '.a',
    'a.',
    '',
    'wf_é',
    'wf_１',
    'é',
    '١٢٣',
    'wf_ß',
    'ｗｆ',
    'wf_日本',
    'wf_ª',
    'x²',
    'wf_́',
    '\u017f', // (the long s, and the Kelvin sign: letters to python's `\w`)
    '\u212a',
    '../x',
    'a/b',
    'a\\b',
    'a b',
    'a\n',
    '\na',
    'a\u0000',
    'a\r',
    '~',
    'a:b',
    'a ',
    '\ud800',
    'a😀',
    'a'.repeat(80),
    'a'.repeat(81),
    'a'.repeat(120),
    'a'.repeat(121),
  ];
  // Every character of the first plane and some beyond, alone and behind a letter.
  for (let point = 0; point < 0x10000; point += 1) {
    if (point >= 0xd800 && point < 0xe000) continue;
    ids.push(String.fromCodePoint(point), `a${String.fromCodePoint(point)}`);
  }
  for (const point of [0x10000, 0x1d7ce, 0x1d7d8, 0x1e950, 0x20000, 0x1f600])
    ids.push(String.fromCodePoint(point), `a${String.fromCodePoint(point)}`);
  const daemon = python(DAEMON_IDS, [MOD('bridge.py')], ids);
  assert.equal(daemon.length, ids.length);
  const apart = [];
  ids.forEach((id, n) => {
    const [run, agent, inRun] = daemon[n];
    if (run !== paneRun(id) || agent !== paneAgent(id) || inRun !== run)
      apart.push([
        JSON.stringify(id),
        { daemon: daemon[n], pane: [paneRun(id), paneAgent(id)] },
      ]);
  });
  assert.deepEqual(apart.slice(0, 12), []);
  // (The test would say nothing if both took nothing: what each kind takes.)
  const taken = (which, id) => daemon[ids.indexOf(id)][which];
  assert.deepEqual(
    [
      taken(0, 'wf_1.2'),
      taken(1, 'wf_1.2'),
      taken(0, 'a5a2deab9480befda'),
      taken(1, 'a5a2deab9480befda'),
    ],
    [true, false, true, true]
  );
  // 64 letters alone, those and the dot behind "a", and the table's eight.
  assert.equal(ids.filter(paneRun).length, 64 + 65 + 8);
});

// ------------------------------------------------------------------------------ 16P1

const REAL = fs
  .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const isProgress = d => d.type === 'system' && d.subtype === 'task_progress';
const FIRST = REAL.findIndex(e => isProgress(e.d));
const LAST = REAL.findLastIndex(e => isProgress(e.d));
// The real run's lines around its progress: its call, the card, the task's start; and its
// end, the news of it, the next turn's start.
const BEFORE = REAL.slice(0, FIRST).map(e => e.d);
const AFTER = REAL.slice(LAST + 1).map(e => e.d);
const BETWEEN = REAL.slice(FIRST, LAST + 1).filter(e => !isProgress(e.d));
const LISTED = REAL.findLast(e => isProgress(e.d) && e.d.workflow_progress).d;
const BARE = REAL.find(e => isProgress(e.d) && !e.d.workflow_progress).d;
const DONE = LISTED.workflow_progress.filter(
  row => row.type === 'workflow_agent'
);
const copy = value => JSON.parse(JSON.stringify(value));
// A line of the real run as another run's: its task and its call by other names.
const renamed = (d, n) =>
  n
    ? JSON.parse(
        JSON.stringify(d)
          .replaceAll(TASK, `${TASK}${n}`)
          .replaceAll(TOOL, `${TOOL}${n}`)
      )
    : copy(d);

// A small generator of the same numbers each time (mulberry32).
function chance(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.below = n => Math.floor(next() * n);
  next.of = list => list[next.below(list.length)];
  return next;
}

// The real run made larger: so many agents in three phases, sixteen at a time, a whole
// list at each one's start and at each one's end (as the real run's log has it), the rows
// as the real ones, a line without a list after every fifth; around it, the real run's
// own lines.
function realRun(agents, phases = 3, atOnce = 16) {
  const per = Math.floor(agents / phases);
  const rows = Array.from({ length: phases }, (_, p) => ({
    type: 'workflow_phase',
    index: p + 1,
    title: `Phase ${p + 1}`,
  }));
  const said = BEFORE.map(copy);
  let n = 0;
  for (let p = 0; p < phases; p += 1) {
    const mine = Array.from({ length: per }, (_, i) => {
      const {
        state,
        durationMs,
        resultPreview,
        tokens,
        toolCalls,
        agentId,
        startedAt,
        ...row
      } = DONE[i % 2];
      return {
        ...row,
        index: p * per + i + 1,
        label: `review-${p * per + i}`,
        phaseIndex: p + 1,
        state: 'start',
      };
    });
    rows.push(...mine);
    let started = 0;
    let ended = 0;
    while (ended < per) {
      for (const what of ['start', 'done']) {
        if (what === 'start' && started < per && started - ended < atOnce) {
          Object.assign(mine[started], {
            state: 'progress',
            agentId: `a${p * per + started}`,
            startedAt: 1795346550959 + n,
          });
          started += 1;
        } else if (
          what === 'done' &&
          (started - ended >= atOnce || started === per)
        ) {
          const { durationMs, resultPreview, tokens, toolCalls } =
            DONE[ended % 2];
          Object.assign(mine[ended], {
            state: 'done',
            durationMs,
            resultPreview,
            tokens,
            toolCalls,
          });
          ended += 1;
        } else continue;
        n += 1;
        const usage = {
          total_tokens: 1000 * n,
          tool_uses: n,
          duration_ms: 100 * n,
        };
        said.push({
          ...copy(LISTED),
          usage,
          uuid: `u-${n}`,
          workflow_progress: copy(rows),
        });
        if (n % 5 === 0)
          said.push({
            ...copy(BARE),
            usage: { ...usage, duration_ms: 100 * n + 50 },
            uuid: `b-${n}`,
          });
        if (n === 3) said.push(...BETWEEN.map(e => copy(e.d)));
      }
    }
  }
  return [...said, ...AFTER.map(copy)];
}

// One made-up run's words on its progress, by `rnd`: what Claude Code would say, the whole
// list each time it says one.
function madeUpProgress(rnd, task) {
  const said = [];
  const rows = Array.from({ length: 1 + rnd.below(3) }, (_, p) => ({
    type: 'workflow_phase',
    index: p + 1,
    title: `Phase ${p + 1}`,
  }));
  let index = 0;
  let waits = 0;
  const agents = () =>
    rows.filter(
      row => row && typeof row === 'object' && row.type === 'workflow_agent'
    );
  const phases = () =>
    rows.filter(
      row => row && typeof row === 'object' && row.type === 'workflow_phase'
    );
  const add = (place = rows.length) => {
    index += 1;
    // (Their numbers not in the order they come in: one from far ahead now and then.)
    const number = rnd() < 0.15 ? index + 100 + rnd.below(50) : index;
    const phase = rnd.of(phases());
    rows.splice(place, 0, {
      type: 'workflow_agent',
      index: number,
      label: `ag-${number}`,
      phaseIndex: phase?.index ?? 1,
      phaseTitle: phase?.title ?? 'Read',
      model: 'claude-haiku-4-5@20251001',
      state: 'start',
      queuedAt: 1000 + said.length,
      promptPreview: `Do part ${number} and say what you found.`,
    });
  };
  for (let i = rnd.below(4); i > 0; i -= 1) add();
  const steps = 8 + rnd.below(50);
  for (let step = 0; step < steps; step += 1) {
    const some = agents();
    const a = rnd.of(some);
    const what = rnd();
    if (!a || what < 0.14)
      add(rnd() < 0.2 ? rnd.below(rows.length + 1) : rows.length);
    else if (what < 0.34 && a.state === 'start')
      Object.assign(a, {
        state: 'progress',
        agentId: `a${task.slice(-2)}x${a.index}`,
        startedAt: 2000 + step,
        attempt: a.attempt ?? 1,
      });
    else if (what < 0.52 && a.state === 'progress')
      Object.assign(a, {
        lastToolName: rnd.of(['Read', 'Grep', 'Bash']),
        lastToolSummary: `step ${step}`,
        lastProgressAt: 3000 + step,
      });
    else if (what < 0.68 && a.state === 'progress')
      Object.assign(a, {
        state: 'done',
        tokens: 100 * step,
        toolCalls: step,
        durationMs: 40 * step,
        resultPreview: `found ${step}`,
      });
    else if (what < 0.78 && (a.state === 'progress' || a.state === 'start'))
      Object.assign(
        a,
        {
          state: 'error',
          error: rnd.of([
            'boom',
            'Stopped because the workflow was stopped',
            'needs ag-1',
          ]),
        },
        rnd.of([
          {},
          { skipped: true },
          { blocked: true },
          { endedWithRun: true },
        ])
      );
    else if (what < 0.86 && a.state === 'error') {
      // Tried again: what said how it failed is gone from its row.
      for (const key of [
        'error',
        'skipped',
        'blocked',
        'endedWithRun',
        'startedAt',
        'agentId',
      ])
        delete a[key];
      Object.assign(a, {
        state: 'start',
        attempt: (a.attempt ?? 1) + 1,
        lastAttemptReason: 'user-retry',
      });
    } else if (what < 0.91) {
      // A phase the script names late: behind the last phase (in the list's middle), or at its end.
      const number = phases().length + 1;
      const row = {
        type: 'workflow_phase',
        index: number,
        title: `Late ${number}`,
      };
      if (rnd() < 0.5) rows.push(row);
      else
        rows.splice(
          rows.findLastIndex(r => r?.type === 'workflow_phase') + 1,
          0,
          row
        );
    } else if (what < 0.93 && rows.length > 2)
      rows.splice(rnd.below(rows.length), 1); // a row gone
    else if (what < 0.95 && rows.length > 2)
      rows.push(rows.splice(rnd.below(rows.length), 1)[0]); // rows in another order
    else if (what < 0.96)
      rows.push(
        rnd.of([
          '… [3 items cut] …',
          null,
          7,
          { type: 'workflow_agent' },
          { index: 3 },
          copy(rnd.of(rows) ?? {}),
        ])
      ); // what is no row, a row twice
    else if (what < 0.97) Object.assign(a, { state: a.state, model: a.model }); // nothing new
    else if (what < 0.98) a.cached = rnd.of([1, true, '1']); // one value for another that looks like it
    else waits = 1 + rnd.below(4);
    const d = {
      type: 'system',
      subtype: 'task_progress',
      task_id: task,
      tool_use_id: `${TOOL}${task.slice(TASK.length)}`,
    };
    if (rnd() < 0.8) d.description = `Phase: ${a?.label ?? 'none'} at ${step}`;
    if (rnd() < 0.85)
      d.usage = {
        total_tokens: 10 * step,
        tool_uses: step,
        duration_ms: 100 * step,
      };
    if (rnd() < 0.6) d.last_tool_name = a?.label ?? 'x';
    if (rnd() < 0.7) d.summary = `Made-up run ${task}`;
    if (waits > 0) {
      waits -= 1;
      d.usage_limit_wait = rnd() < 0.5 ? { resets_at: 5000 + step } : {};
    }
    if (rnd() < 0.72) d.workflow_progress = copy(rows);
    d.uuid = `u-${task}-${step}`;
    said.push(d);
  }
  return said;
}

// A conversation with one to three made-up runs at once, the real run's own lines around
// each (its call, its task's start; for most its end, with or without a last list on the
// news of it).
function madeUp(seed) {
  const rnd = chance(seed);
  const runs = Array.from({ length: 1 + rnd.below(3) }, (_, n) => ({
    n,
    said: madeUpProgress(rnd, n ? `${TASK}${n}` : TASK),
  }));
  const said = runs.flatMap(run => BEFORE.map(d => renamed(d, run.n)));
  while (runs.some(run => run.said.length)) {
    const run = rnd.of(runs.filter(r => r.said.length));
    said.push(run.said.shift());
    if (run.said.length || rnd() < 0.25) continue;
    const lists = said.filter(
      d =>
        d.task_id === `${TASK}${run.n || ''}` &&
        Array.isArray(d.workflow_progress)
    );
    for (const d of AFTER) {
      // (The next turn's start once: tail.py leaves out one that says what the one
      // before it said, which is no part of this.)
      if (d.subtype === 'init' && said.some(before => before.subtype === 'init')) continue;
      const end = renamed(d, run.n);
      // (The list that rides on the news of a large run's end: cut, rows left out.)
      if (end.subtype === 'task_notification' && lists.length && rnd() < 0.5)
        end.workflow_progress = copy(lists.at(-1).workflow_progress)
          .filter(() => rnd() < 0.7)
          .map(row =>
            row && typeof row === 'object'
              ? { type: row.type, index: row.index, state: 'done' }
              : row
          );
      said.push(end);
    }
  }
  return said;
}

const NOW = 1_795_346_550_000;
// What Claude Code said as lines of the pane's log (`d` → a line's object).
const lines = said => said.map((d, n) => ({ s: n + 1, t: NOW + n, k: 'c', d }));
function held(log) {
  const state = createState();
  for (const line of log) apply(state, copy(line));
  return state;
}
// What the pane holds after a log: the whole state, and what "Background work" lists of it.
const view = state => ({ state, shown: tasksShown(state) });
// Two such are the same, in every part. Where they are not, which parts differ and each
// task's list in short: not node's own account of two whole states (it took a quarter of
// an hour to write one, and no limit of a test ends it).
function same(got, want, what = '') {
  if (isDeepStrictEqual(got, want)) return;
  const parts = Object.keys(want.state).filter(
    key => !isDeepStrictEqual(got.state[key], want.state[key])
  );
  const lists = state =>
    [...state.tasks.values()].map(task => [
      task.id,
      (task.workflow ?? []).map(row => `${row?.type}:${row?.index}:${row?.state}`).join(' '),
    ]);
  assert.fail(
    `${what}: the pane does not hold the same in ${parts.join(', ') || 'what is listed'}: ${JSON.stringify(lists(got.state))} for ${JSON.stringify(lists(want.state))}`.slice(0, 3000)
  );
}
const tasksOf = state =>
  [...state.tasks.values()].map(task => [
    task.id,
    task.workflow?.length ?? null,
  ]);

// A pane that opens on each log and reads to its end: tail.py's answers, the first and
// those that follow it (--past), with so much to an answer.
const READS = `
tail = load(sys.argv[1])
out = []
for name, most in json.load(sys.stdin):
    path = os.path.join(sys.argv[2], name)
    size, place, lines, answers = os.path.getsize(path), 0, [], 0
    while place < size:
        got, after = tail.snapshot_lines(path, most, place)
        assert after > place
        lines += [line.decode("utf-8") for line in got]
        place, answers = after, answers + 1
    out.append([lines, answers])
json.dump(out, sys.stdout)
`;
function opened(logs, most) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-d16-logs-'));
  try {
    logs.forEach((log, n) =>
      fs.writeFileSync(
        path.join(folder, `${n}.jsonl`),
        log.map(line => `${JSON.stringify(line)}\n`).join('')
      )
    );
    return python(
      READS,
      [MOD('tail.py'), folder],
      logs.map((_, n) => [`${n}.jsonl`, most(n)])
    ).map(([sent, answers]) => ({
      sent,
      answers,
      log: sent.map(line => JSON.parse(line)),
    }));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
const withList = log =>
  log.filter(
    line => isProgress(line.d) && Array.isArray(line.d.workflow_progress)
  );

test('16P1: a pane that opens on the real run made larger is sent one list and holds the same', () => {
  const log = lines(realRun(60));
  const size = log.reduce(
    (sum, line) => sum + JSON.stringify(line).length + 1,
    0
  );
  assert.ok(size > 2_000_000, `${size}`); // (the review's 2.8 MB)
  assert.equal(withList(log).length, 120);
  const [got] = opened([log], () => 4 << 20);
  assert.equal(got.answers, 1);
  assert.equal(withList(got.log).length, 1);
  assert.ok(
    got.sent.join('\n').length < size / 20,
    `${got.sent.join('\n').length} of ${size}`
  );
  assert.deepEqual(
    got.log.map(line => line.s),
    log.map(line => line.s)
  );
  const whole = held(log);
  assert.equal(whole.tasks.get(TASK).workflow.length, 63);
  assert.equal(whole.tasks.get(TASK).status, 'completed');
  same(view(held(got.log)), view(whole));
});

test('16P1: over made-up runs a pane that opens holds what the whole log would have left it with', () => {
  const logs = Array.from({ length: 140 }, (_, n) => lines(madeUp(1000 + n)));
  // Some in one answer, some in many small ones (an answer ends at a line and the next
  // goes on behind it: the last list of each reading stays).
  const got = opened(logs, n => [4 << 20, 3000, 12000, 700][n % 4]);
  let fewer = 0;
  let many = 0;
  logs.forEach((log, n) => {
    const whole = held(log);
    same(view(held(got[n].log)), view(whole), `seed ${1000 + n}`);
    assert.deepEqual(
      got[n].log.map(line => line.s),
      log.map(line => line.s),
      `seed ${1000 + n}`
    );
    if (withList(got[n].log).length < withList(log).length) fewer += 1;
    if (got[n].answers > 1) many += 1;
    // In one answer: one list of each task that said one.
    if (got[n].answers === 1)
      assert.equal(
        withList(got[n].log).length,
        new Set(withList(log).map(line => line.d.task_id)).size,
        `seed ${1000 + n}`
      );
  });
  // (What the runs are made of, so that the comparison is of something: lists left out
  // in nearly every one, runs in several answers, runs with and without their end.)
  assert.ok(fewer > 120, `${fewer}`);
  assert.ok(many > 50, `${many}`);
  const ends = logs.map(log => tasksOf(held(log)));
  assert.ok(
    ends.some(tasks => tasks.length === 3) &&
      ends.some(tasks => tasks.some(([, rows]) => rows > 12))
  );
});

// ------------------------------------------------------- 16P1: the rows that changed

// Each conversation as the daemon writes it into its log: every message through the
// handler its subtype has (bridge.py `ON_SYSTEM`), on what stands in for a daemon (the
// handlers read of it the lists they remember, the log's state, the Claude Code that
// runs). `over`: before the message of that place the log starts over, or another Claude
// Code runs: what a reader has from there on begins there.
const WRITES = `
bridge = load(sys.argv[1])
out = []
for said, over in json.load(sys.stdin):
    d = types.SimpleNamespace(lists={}, flows={}, proc="claude 1", log=types.SimpleNamespace(overs=0, short=False, dropped=0))
    wrote = []
    for n, msg in enumerate(said):
        if n == over:
            if n % 2:
                d.log.overs += 1
            else:
                d.proc = "claude 2"
        told = msg.get("type") == "system" and msg.get("subtype") in ("task_progress", "task_notification")
        wrote.append(bridge.Daemon.ON_SYSTEM[msg["subtype"]](d, msg)[0] if told else msg)
    out.append(wrote)
json.dump(out, sys.stdout)
`;
const written = (conversations, overs = []) =>
  python(
    WRITES,
    [MOD('bridge.py')],
    conversations.map((said, n) => [said, overs[n] ?? null])
  );
const size = log =>
  log.reduce((sum, line) => sum + JSON.stringify(line).length + 1, 0);
const withRows = log =>
  log.filter(
    line => isProgress(line.d) && Array.isArray(line.d.workflow_progress_delta)
  );

test('16P1: the real run made larger is one whole list in the log and the pane holds the same', () => {
  const said = realRun(60);
  const [wrote] = written([said]);
  assert.equal(wrote.length, said.length);
  const log = lines(wrote);
  // The first list whole, the 119 after it by their rows: the one agent that began or
  // ended, and where a phase begins its twenty agents, new.
  assert.equal(withList(log).length, 1);
  assert.equal(withRows(log).length, 119);
  const counts = withRows(log).map(line => line.d.workflow_progress_delta.length);
  assert.deepEqual([...new Set(counts)].sort((a, b) => a - b), [1, 20]);
  assert.equal(counts.filter(count => count === 20).length, 2);
  assert.ok(size(lines(said)) > 2_000_000 && size(log) < 200_000, `${size(log)}`);
  // What is no list is written as it came.
  said.forEach((d, n) => {
    if (!Array.isArray(d.workflow_progress)) assert.deepEqual(wrote[n], d);
  });
  const whole = held(lines(said));
  assert.equal(whole.tasks.get(TASK).workflow.length, 63);
  same(view(held(log)), view(whole));
});

test('16P1: over made-up runs the store ends in the same state from the rows that changed as from whole lists', () => {
  const runs = Array.from({ length: 160 }, (_, n) => madeUp(5000 + n));
  const wrote = written(runs);
  let rows = 0;
  let again = 0;
  runs.forEach((said, n) => {
    const log = lines(wrote[n]);
    assert.equal(log.length, said.length);
    same(view(held(log)), view(held(lines(said))), `seed ${5000 + n}`);
    rows += withRows(log).length;
    // (A list whole again in a run's middle: a row gone, rows in another order, a row
    // with no name, a new one among the others.)
    const tasks = new Set(withList(log).map(line => line.d.task_id));
    if (withList(log).length > tasks.size) again += 1;
    assert.ok(size(log) <= size(lines(said)), `seed ${5000 + n}`);
  });
  assert.ok(rows > 1500, `${rows}`);
  assert.ok(again > 40 && again < 160, `${again}`);
});

test('16P1: step by step the pane holds the list Claude Code said last', () => {
  // Not at a run's end alone: after every line, each task's list as the whole lists
  // would have left it.
  const runs = Array.from({ length: 40 }, (_, n) => madeUp(7000 + n));
  const wrote = written(runs);
  runs.forEach((said, n) => {
    const whole = createState();
    const byRows = createState();
    const log = lines(wrote[n]);
    lines(said).forEach((line, i) => {
      apply(whole, copy(line));
      apply(byRows, copy(log[i]));
      assert.ok(
        isDeepStrictEqual(
          [...byRows.tasks.values()].map(task => [task.id, task.workflow]),
          [...whole.tasks.values()].map(task => [task.id, task.workflow])
        ),
        `seed ${7000 + n}, line ${i}`
      );
    });
  });
});

test('16P1: a reader that begins where the log started over, or another Claude Code, is given a whole list first', () => {
  const runs = Array.from({ length: 120 }, (_, n) => madeUp(9000 + n));
  // (Somewhere behind the lines that start the runs, so that their calls have rows.)
  const starts = runs.map(said => said.findIndex(isProgress));
  const overs = runs.map(
    (said, n) => starts[n] + 1 + ((n * 7) % Math.max(1, said.length - starts[n] - 1))
  );
  const wrote = written(runs, overs);
  let midway = 0;
  runs.forEach((said, n) => {
    const head = lines(said).slice(0, starts[n]);
    const from = log => [...head, ...log.slice(overs[n])];
    const log = lines(wrote[n]);
    same(view(held(from(log))), view(held(from(lines(said)))), `seed ${9000 + n}`);
    // …and one that read all of it holds the same as ever.
    same(view(held(log)), view(held(lines(said))), `seed ${9000 + n}`);
    const first = new Map();
    for (const line of log.slice(overs[n]))
      if (isProgress(line.d) && !first.has(line.d.task_id)) {
        if (Array.isArray(line.d.workflow_progress)) first.set(line.d.task_id, 'whole');
        else if (Array.isArray(line.d.workflow_progress_delta)) first.set(line.d.task_id, 'rows');
      }
    assert.ok(![...first.values()].includes('rows'), `seed ${9000 + n}`);
    if (withRows(log.slice(0, overs[n])).length && first.size) midway += 1;
  });
  assert.ok(midway > 60, `${midway}`);
});

test('16P1: a pane that opens on a log of rows that changed holds what the whole lists would have left it with', () => {
  const runs = Array.from({ length: 140 }, (_, n) => madeUp(3000 + n));
  runs.push(realRun(60));
  const logs = written(runs).map(lines);
  const got = opened(logs, n => [4 << 20, 3000, 12000, 700, 40000][n % 5]);
  let lean = 0;
  logs.forEach((log, n) => {
    same(view(held(got[n].log)), view(held(lines(runs[n]))), `run ${n}`);
    assert.deepEqual(got[n].log.map(line => line.s), log.map(line => line.s), `run ${n}`);
    if (withRows(got[n].log).length < withRows(log).length) lean += 1;
  });
  // (Rows before a task's last whole list are left out of some: the lists that came
  // whole again in a run's middle.)
  assert.ok(lean > 30, `${lean}`);
});

test('16P1: a log of whole lists, as a daemon of before wrote it, reads as it did', () => {
  // The store tells the rows that changed from a list by their key alone: a list is a
  // list however few its rows, and a line with both is the list.
  const A = (index, state) => ({ type: 'workflow_agent', index, label: `ag${index}`, state });
  const state = createState();
  const say = (n, more) =>
    apply(state, { s: n, t: NOW + n, k: 'c', d: { type: 'system', subtype: 'task_progress', task_id: 'w1', ...more } });
  const rows = () => state.tasks.get('w1').workflow;
  say(1, { workflow_progress: [A(1, 'start'), A(2, 'start'), A(3, 'start')] });
  say(2, { workflow_progress: [A(2, 'done')] });
  assert.deepEqual(rows(), [A(2, 'done')]);
  say(3, { workflow_progress: [A(1, 'start'), A(2, 'done')], workflow_progress_delta: [A(9, 'start')] });
  assert.deepEqual(rows(), [A(1, 'start'), A(2, 'done')]);
  say(4, { workflow_progress_delta: [A(1, 'done'), A(3, 'start')] });
  assert.deepEqual(rows(), [A(1, 'done'), A(2, 'done'), A(3, 'start')]);
  // A row is taken whole: what it no longer says is gone.
  say(5, { workflow_progress_delta: [{ type: 'workflow_agent', index: 2 }] });
  assert.deepEqual(rows(), [A(1, 'done'), { type: 'workflow_agent', index: 2 }, A(3, 'start')]);
  // No rows, and what is no list: the list stands.
  say(6, { workflow_progress_delta: [] });
  say(7, { workflow_progress_delta: 'rows', usage: { tool_uses: 3 } });
  assert.deepEqual(rows(), [A(1, 'done'), { type: 'workflow_agent', index: 2 }, A(3, 'start')]);
  assert.deepEqual(state.tasks.get('w1').usage, { tool_uses: 3 });
  // Rows for a task that never said a list (a reader of before the first): they stand alone.
  apply(state, { s: 8, t: NOW, k: 'c', d: { type: 'system', subtype: 'task_progress', task_id: 'w2', workflow_progress_delta: [A(4, 'start')] } });
  assert.deepEqual(state.tasks.get('w2').workflow, [A(4, 'start')]);
});
