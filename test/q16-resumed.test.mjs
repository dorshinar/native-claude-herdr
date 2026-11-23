// tools/test.sh node test/q16-resumed.test.mjs
// 16Q1: a workflow's run that was started again (`resumeFromRunId`). Claude Code keeps the
// run's id for the second call and gives it another task; the second end writes the run's
// file over. The daemon found the file by the run's id alone (bridge.py `replay_workflows`,
// `flow_returned`), and the pane showed what it was told:
//   read back, the first call's row, whose own end said "failed", read "3/3 agents done ·
//     finished" with what the resume returned;
//   live, the resume's row showed what the EARLIER end returned (the daemon's word stands
//     over Claude Code's own message: store.js, 16B3).
// The daemon now tells a call from the file its own task left (test/test_q16.py). Here:
// what the two rows say, with the real daemon's lines (bridge.py run in python over the
// real run's files, fixtures/workflow-run/, with a second call made of the first).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { apply, createState, tasksShown } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { bodyParts } = await import('../mod/rowparts.js');

const FIXTURES = new URL('../fixtures/', import.meta.url);
const jsonl = name =>
  fs
    .readFileSync(new URL(name, FIXTURES), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
const LINES = jsonl('workflow.jsonl');
const SESSION = jsonl('workflow-run/session.jsonl');
const RUN = 'wf_e2b287e4-384';
const TASK = 'w8x2krw8j';
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const TASK2 = 'w3resume7'; // the task of the call that started the run again
const TOOL2 = 'toolu_vrtx_01StartedAgainQ16Q16Q16Q';
const RUN_FILE = JSON.parse(
  fs.readFileSync(
    new URL(`workflow-run/workflows/${RUN}.json`, FIXTURES),
    'utf8'
  )
);
const RESUMED = { sum: 'done by the resume' };
const ABOUT = 'Tiny test workflow with read and sum phases';

// A line of the real run as the second call's: its task and its call by other names.
const again = thing =>
  JSON.parse(
    JSON.stringify(thing).replaceAll(TASK, TASK2).replaceAll(TOOL, TOOL2)
  );
const NEWS = SESSION.find(e => e.origin?.kind === 'task-notification');
// The message that told Claude the first end: it failed, one agent of three done.
const FAILED = `${NEWS.message.content.split('<status>')[0]}<status>failed</status>
<summary>Dynamic workflow "${ABOUT}" failed: TypeError: x is not a function</summary>
<usage><agent_count>3</agent_count><agents_done>1</agents_done><agents_error>2</agents_error><agents_skipped>0</agents_skipped><agents_empty_result>0</agents_empty_result><subagent_tokens>100</subagent_tokens><tool_uses>1</tool_uses><duration_ms>4000</duration_ms></usage>
</task-notification>`;
// The message that told Claude the resume's end, with what the resume returned.
const RESUME_NEWS = again(NEWS.message.content).replace(
  /<result>[\s\S]*<\/result>/,
  `<result>${JSON.stringify(RESUMED)}</result>`
);
// The session's file: the real call and its answer, the first end, the second call and
// its answer (the same run, another task), the second end.
const [CALL, ANSWER] = SESSION;
const TWO_CALLS = [
  CALL,
  ANSWER,
  {
    ...NEWS,
    parentUuid: ANSWER.uuid,
    message: { ...NEWS.message, content: FAILED },
  },
  again({ ...CALL, uuid: 'q16-call', parentUuid: NEWS.uuid }),
  again({
    ...ANSWER,
    uuid: 'q16-answer',
    parentUuid: 'q16-call',
    sourceToolAssistantUUID: 'q16-call',
  }),
  {
    ...NEWS,
    uuid: 'q16-news',
    parentUuid: 'q16-answer',
    message: { ...NEWS.message, content: RESUME_NEWS },
  },
];

// What the daemon says (bridge.py, run in python) of a session's folder with `file` as
// the run's file: `back`, the lines a start tells with the session's file read back;
// `news`, the news of the second task's end as the daemon logs it then.
const DRIVER = [
  'import importlib.util, json, sys',
  'spec = importlib.util.spec_from_file_location("bridge", sys.argv[1])',
  'bridge = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(bridge)',
  'path, run, task = sys.argv[2], sys.argv[3], sys.argv[4]',
  'entries = bridge.read_history(path)[0]',
  'out = [{"k": "h", "d": bridge.said_whole(e), "t": None} for e in entries]',
  'bridge.Daemon.replay_workflows(None, path, entries, lambda kind, data, limit=None, t=None: out.append({"k": kind, "d": data, "t": t}))',
  'class Daemon:',
  '    session_id, flows, lists, look = "sess", {task: run}, {}, bridge.threading.Event()',
  '    transcript = lambda self, session: path',
  '    flow_returned = bridge.Daemon.flow_returned',
  'bridge.RUN_WAIT = 0.05',
  'news = bridge.Daemon.on_task_notification(Daemon(), {"type": "system", "subtype": "task_notification", "task_id": task, "status": "completed"})[0]',
  'json.dump({"back": out, "news": news}, sys.stdout)',
].join('\n');
function daemon(file) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-q16-'));
  try {
    fs.mkdirSync(path.join(folder, 'sess', 'workflows'), { recursive: true });
    if (file)
      fs.writeFileSync(
        path.join(folder, 'sess', 'workflows', `${RUN}.json`),
        JSON.stringify(file)
      );
    fs.writeFileSync(
      path.join(folder, 'sess.jsonl'),
      TWO_CALLS.map(e => `${JSON.stringify(e)}\n`).join('')
    );
    const out = execFileSync(
      'python3',
      [
        '-I',
        '-S',
        '-c',
        DRIVER,
        new URL('../mod/bridge.py', import.meta.url).pathname,
        path.join(folder, 'sess.jsonl'),
        RUN,
        TASK2,
      ],
      { env: { ...process.env, XDG_STATE_HOME: folder }, timeout: 20000 }
    );
    return JSON.parse(out.toString());
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

function fed(lines) {
  const state = createState();
  for (const line of lines) apply(state, line);
  return state;
}
// A conversation read back: the lines a daemon's start tells.
const readBack = back =>
  fed([
    {
      s: 1,
      t: 1,
      k: 'b',
      d: { type: 'history_begin', session_id: 's', count: 6 },
    },
    ...back.map((l, n) => ({ s: n + 2, t: l.t ?? 1, k: l.k, d: l.d })),
    { s: 99, t: 1, k: 'b', d: { type: 'history_end', session_id: 's' } },
  ]);
// A call's row as it reads: its line, the line under it, each part with its texts.
function shown(state, tool) {
  const row = state.tools.get(tool);
  const d = describe(row, '/w', null);
  const parts = bodyParts(row, d, 'T').parts;
  return {
    line: [d.detail, d.meta, d.under],
    parts: parts.map(p => [p.type, p.name ?? null, p.counts ?? null]),
    result: parts.find(p => p.name === 'result')?.texts()[0].text ?? null,
    texts: parts.map(p => p.texts().map(t => t.text)),
  };
}

test('read back: the first call says how its own run ended, the second what the resume returned', () => {
  const { back } = daemon({ ...RUN_FILE, taskId: TASK2, result: RESUMED });
  const state = readBack(back);
  // The first call: what the session's file says of it. Its answer (the run by its
  // name), and the message that told Claude it failed, with Claude Code's own count.
  const first = shown(state, TOOL);
  assert.deepEqual(first.line, [
    `probe · ${ABOUT}`,
    'run failed',
    '100 tokens · 1 tool use · 4s',
  ]);
  assert.deepEqual(first.parts, [
    ['outcome', null, '3 agents: 1 done · 2 with an error'],
    ['script', null, null],
  ]);
  assert.equal(first.result, null);
  // The row of a run that left no file at all reads the same, part for part.
  assert.deepEqual(first, shown(readBack(daemon(null).back), TOOL));
  // The second call: the run's file, which its own task left.
  const second = shown(state, TOOL2);
  assert.deepEqual(second.line, [
    `probe · ${ABOUT}`,
    '3/3 agents done · finished',
    '39k tokens · 1 tool use · 49s',
  ]);
  assert.deepEqual(second.parts, [
    ['workflow', null, null],
    ['outcome', null, '3 agents: 3 done'],
    ['pre', 'result', null],
    ['script', null, null],
  ]);
  assert.deepEqual(JSON.parse(second.result), RESUMED);
  // Each end is said once, in its own words; Background work lists the run it was told.
  assert.deepEqual(
    state.items
      .filter(i => i.kind === 'notice')
      .map(i => [i.task, i.status, i.text]),
    [
      [
        TASK,
        'failed',
        `Dynamic workflow "${ABOUT}" failed: TypeError: x is not a function`,
      ],
      [TASK2, 'completed', `Dynamic workflow "${ABOUT}" completed`],
    ]
  );
  assert.deepEqual(
    tasksShown(state).list.map(x => [x.id, x.kind, x.status]),
    [[TASK2, 'local_workflow', 'completed']]
  );
});

test("read back with the first end's file still there: the second call is not told from it", () => {
  // (The resume's own write never landed, or it has not ended yet. The file is the
  // real one, which names the first task.)
  const { back } = daemon(RUN_FILE);
  const state = readBack(back);
  assert.deepEqual(
    back.filter(l => l.k === 'c').map(l => [l.d.task_id, l.d.subtype]),
    ['task_started', 'task_progress', 'task_updated', 'task_notification'].map(
      s => [TASK, s]
    )
  );
  // The second call's row: what its own message said, and no list of another run's agents.
  const second = shown(state, TOOL2);
  assert.deepEqual(
    second.parts.map(p => p[0]),
    ['outcome', 'pre', 'script']
  );
  assert.deepEqual(JSON.parse(second.result), RESUMED);
});

test("live: at the resume's end the earlier end's file is on disk, and the row shows what the resume returned", () => {
  // The daemon's line for the news of the second task's end, the file being the first's.
  const { news } = daemon(RUN_FILE);
  // The resume as the pane's log has it: the real run's lines by the second task, the
  // news as the daemon logged it, and behind it the message from the session's file.
  const lines = again(LINES).map(line =>
    line.d.subtype === 'task_notification'
      ? { ...line, d: { ...line.d, ...news } }
      : line
  );
  const at = lines.findIndex(line => line.d.subtype === 'task_notification');
  const told = {
    s: lines[at + 1].s + 0.5,
    t: lines[at + 1].t + 77,
    k: 'c',
    d: {
      type: 'user',
      message: { role: 'user', content: RESUME_NEWS },
      uuid: 'q16-news',
      origin: NEWS.origin,
      from_file: true,
    },
  };
  const row = shown(
    fed([...lines.slice(0, at + 2), told, ...lines.slice(at + 2)]),
    TOOL2
  );
  assert.deepEqual(JSON.parse(row.result), RESUMED);
  assert.deepEqual(row.line.slice(1), [
    '3/3 agents done · finished',
    '39k tokens · 1 tool use · 49s',
  ]);
});
