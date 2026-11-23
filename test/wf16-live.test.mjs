// tools/test.sh node test/wf16-live.test.mjs
// FB3, on a real run: Claude Code 2.1.330, three haiku agents in two phases, as the pane's
// log has it (fixtures/workflow.jsonl: the request for permission, the call's answer,
// every word of the task; its first line is the call as the session's file has it, the
// log's own was before the cut) and as the run left it on disk (fixtures/workflow-run/).
// What the real lines showed that the made-up ones of wf15-view.test.mjs did not:
//   the card of the call drew the script as a JSON string, "\n" and all;
//   the news of the end says nothing of what the run returned, and no message to Claude
//   follows it on the stream: the row's "Result" never showed while the pane was open.
// The daemon now says what the run returned with the news of its end (`workflow_result`,
// from the run's file), and takes the message from the session's file (bridge.py
// `on_task_notification`, `watch_file`; test/test_wf16.py): here the pane's side of both,
// and the row at each moment of the real run.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { click, elements, ids as idsOf, texts, theme } from './stubs/tree.mjs';

holdClock();
const { apply, createState, tasksShown } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { CAPS, bodyParts, rowTexts } = await import('../mod/rowparts.js');
const { askCard } = await import('../mod/asks.js');
const { unseen, workflowAsk } = await import('../mod/askwords.js');

const FIXTURES = new URL('../fixtures/', import.meta.url);
const jsonl = name =>
  fs
    .readFileSync(new URL(name, FIXTURES), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
const LINES = jsonl('workflow.jsonl');
const SESSION = jsonl('workflow-run/session.jsonl');
const RUN = 'wf_e2b287e4-384'; // the run's id: the answer and the files have it
const TASK = 'w8x2krw8j'; // the task's: every event has it
const TOOL = 'toolu_vrtx_01TRghkGeFySeuTA8LWkt8eE';
const RUN_FILE = JSON.parse(
  fs.readFileSync(
    new URL(`workflow-run/workflows/${RUN}.json`, FIXTURES),
    'utf8'
  )
);
const SCRIPT = RUN_FILE.script;
// The lines of the log by their numbers: the request, the first list of agents, the
// second phase begun, the news of the end, the last word of the task.
const AT = { asked: 442, first: 451, second: 472, news: 475, over: 476 };
// The message that told Claude the end, as the session's file has it,
const NEWS = SESSION.find(e => e.origin?.kind === 'task-notification');
// and as the daemon writes it into the log from there (bridge.py `watch_file`).
const FROM_FILE = {
  type: 'user',
  message: { role: 'user', content: NEWS.message.content },
  uuid: NEWS.uuid,
  origin: NEWS.origin,
  session_id: NEWS.sessionId,
  from_file: true,
};

function fed(lines) {
  const state = createState();
  for (const line of lines) apply(state, line);
  return state;
}
const upTo = s => LINES.filter(line => line.s <= s);
// The log of the run as a daemon writes it now: the news of the end with what the run
// returned (`returned`: the daemon's word, null for a daemon that found no file), and
// behind the task's last word the message from the session's file (`told`).
function live({ returned = null, told = false } = {}) {
  const lines = LINES.map(line =>
    line.s === AT.news && returned !== null
      ? { ...line, d: { ...line.d, workflow_result: returned } }
      : line
  );
  if (!told) return lines;
  const at = lines.findIndex(line => line.s === AT.over);
  return [
    ...lines.slice(0, at + 1),
    { s: AT.over + 0.5, t: lines[at].t + 77, k: 'c', d: FROM_FILE },
    ...lines.slice(at + 1),
  ];
}
const shown = state => {
  const row = state.tools.get(TOOL);
  const d = describe(row, '/w', null);
  return { row, d, parts: bodyParts(row, d, 'T').parts };
};
const part = (parts, type, name) =>
  parts.find(p => p.type === type && (!name || p.name === name));
const line = d => [d.detail, d.meta, d.under, d.since, d.open, d.running];
const listed = state =>
  tasksShown(state).list.map(x => [
    x.id,
    x.kind,
    x.live,
    x.status,
    x.usage,
    x.summary,
    x.description,
  ]);

// What the daemon reads of the run's files (bridge.py, run in python): what the run
// returned as the news of its end carries it, and the lines a start tells of the run
// with the session's file read back (`h`: its entries as the log has them).
const DRIVER = [
  'import importlib.util, json, sys',
  'spec = importlib.util.spec_from_file_location("bridge", sys.argv[1])',
  'bridge = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(bridge)',
  'path, run = sys.argv[2], sys.argv[3]',
  'entries = bridge.read_history(path)[0]',
  'out = [{"k": "h", "d": bridge.said_whole(e), "t": None} for e in entries]',
  'bridge.Daemon.replay_workflows(None, path, entries, lambda kind, data, limit=None, t=None: out.append({"k": kind, "d": data, "t": t}))',
  'json.dump({"returned": bridge.run_returned(bridge.run_read(bridge.run_file(path, run))), "back": out}, sys.stdout)',
].join('\n');
let daemonSaid = null;
function daemon() {
  if (daemonSaid) return daemonSaid;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-wf16-'));
  try {
    fs.mkdirSync(path.join(folder, 'sess'));
    fs.cpSync(
      new URL('workflow-run/workflows', FIXTURES),
      path.join(folder, 'sess', 'workflows'),
      {
        recursive: true,
      }
    );
    fs.copyFileSync(
      new URL('workflow-run/session.jsonl', FIXTURES),
      path.join(folder, 'sess.jsonl')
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
      ],
      { env: { ...process.env, XDG_STATE_HOME: folder }, timeout: 20000 }
    );
    daemonSaid = JSON.parse(out.toString());
    return daemonSaid;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

// -- the fixture is the run ---------------------------------------------------------------------

// (15T10: a check of the fixture alone. No code of the pane or of the daemon is asked:
// it says what the recorded run is, which the tests below build on. A change of the
// code cannot turn it red; a fixture recorded anew can.)
test('the fixture itself: the recorded run has two ids, and no message to Claude behind the news of its end', () => {
  const of = subtype =>
    LINES.filter(l => l.d.subtype === subtype && l.d.task_id === TASK);
  const answer = LINES.find(l => l.d.tool_use_result).d.tool_use_result;
  // The events' `run_id` is the task's run; the answer's `runId` names the run's files.
  assert.deepEqual(
    [
      of('task_started')[0].d.run_id,
      answer.runId,
      answer.taskId,
      RUN_FILE.runId,
      RUN_FILE.taskId,
    ],
    ['0mwrqzcim-99128d54', RUN, TASK, RUN, TASK]
  );
  assert.equal(
    answer.transcriptDir.endsWith(`/subagents/workflows/${RUN}`),
    true
  );
  // The news of the end: how it ended, a file's name, the totals. Nothing it returned.
  const news = of('task_notification')[0].d;
  assert.deepEqual(Object.keys(news).sort(), [
    'output_file',
    'run_id',
    'session_id',
    'status',
    'subtype',
    'summary',
    'task_id',
    'tool_use_id',
    'type',
    'usage',
    'uuid',
  ]);
  assert.equal(
    LINES.some(
      l =>
        l.d.type === 'user' && JSON.stringify(l.d).includes('task-notification')
    ),
    false
  );
  // The session's file has the message, 77 ms after the news.
  assert.equal(
    NEWS.message.content.includes(`<task-id>${TASK}</task-id>`),
    true
  );
  assert.equal(
    Date.parse(NEWS.timestamp) - LINES.find(l => l.s === AT.news).t,
    77
  );
});

// -- the card of the call -----------------------------------------------------------------------

async function card(request, fixture = {}) {
  const { v, cx, ask, box } = await askingPane({
    fixture: 'workflow.jsonl',
    until: AT.asked,
    ...fixture,
    request,
  });
  const pane = {
    v,
    ask,
    draw: () => {
      v.t = theme;
      return askCard(v, ask);
    },
    said: () => texts(pane.draw()),
    // The card's code as it reads, a row a line: the pieces of each row put together.
    can: name => idsOf(pane.draw()).includes(`${box}:${name}`),
    press: async name => {
      await click(pane.draw(), `${box}:${name}`, cx);
    },
    colorOf: text => {
      const el = elements(pane.draw()).find(e =>
        e.calls.some(([name, args]) => name === 'child' && args[0] === text)
      );
      return el?.calls.find(([name]) => name === 'text_color')?.[1][0] ?? null;
    },
  };
  return pane;
}
// Every letter the card draws, with no blank between them: a line of code is several
// coloured pieces.
const letters = pane => pane.said().join('').replace(/\s+/g, '');
const has = (pane, text) => letters(pane).includes(text.replace(/\s+/g, ''));

test('the card of the real call shows the script as code, under the words for the run', async () => {
  const pane = await card({});
  const said = pane.said();
  assert.equal(
    said.includes('Run this workflow?'),
    true,
    said.slice(0, 6).join(' | ')
  );
  assert.equal(
    said.includes('Tiny test workflow with read and sum phases'),
    true
  );
  // Every line of the script, as it is written: no quoted string with "\n" in it.
  for (const row of SCRIPT.split('\n')) assert.equal(has(pane, row), true, row);
  assert.equal(
    said.some(text => text.includes('\\n')),
    false
  );
  assert.equal(
    said.some(text => text.includes('"script"')),
    false
  );
  // Coloured as the row's Script fold colours it (a file named workflow.js).
  assert.notEqual(pane.colorOf('export'), null);
  assert.equal(pane.colorOf('export'), pane.colorOf('const'));
  // All 23 lines are on the card: nothing to open, and nothing said to be left out.
  assert.equal(SCRIPT.split('\n').length < CAPS.card, true);
  assert.equal(pane.can('more'), false);
  assert.equal(
    said.some(text => /not shown/.test(text)),
    false
  );
});

test('a long script is on the card from its first line to its last: the box opens page by page', async () => {
  const rows = Array.from(
    { length: 400 },
    (_, n) => `await agent('step ${n}')`
  );
  const pane = await card({
    input: { script: rows.join('\n'), args: { pr: 12 } },
  });
  assert.equal(has(pane, rows[0]) && has(pane, rows[CAPS.card - 1]), true);
  assert.equal(has(pane, rows[CAPS.card]), false);
  // What is not in sight is said, in the box's own words, and a click brings it: page by
  // page to the last line, every line drawn on its way.
  assert.equal(
    pane.said().includes(`Show ${CAPS.cardPage} more lines (${rows.length + 5 - CAPS.card} not shown)`),
    true
  );
  const seen = new Set();
  const look = () => rows.forEach((row, n) => has(pane, `${row}\n`) && seen.add(n));
  look();
  for (let n = 0; pane.can('more') && n < 100; n += 1) {
    await pane.press('more');
    look();
  }
  assert.equal(seen.size, rows.length);
  assert.equal(has(pane, rows[rows.length - 1]), true);
  assert.equal(pane.can('more'), false);
  // What the call hands the script stands under it.
  assert.equal(has(pane, '"pr": 12'), true);
});

test('a call by a name or by a file says which, and shows what it hands the script', async () => {
  const named = await card({
    description: undefined,
    input: { name: 'review', args: { pr: 12, deep: true } },
  });
  assert.equal(named.said().includes('Run the workflow review?'), true);
  assert.equal(has(named, '"pr": 12') && has(named, '"deep": true'), true);
  assert.equal(
    named.said().some(text => text.startsWith('args:')),
    false
  );
  assert.equal(
    named.said().some(text => text.includes('"name"')),
    false
  );
  const file = await card({
    input: { scriptPath: '/w/flows/review.js', resumeFromRunId: 'wf_1' },
  });
  assert.equal(
    file.said().includes('Run the workflow in flows/review.js?'),
    true
  );
  // Any other word of the call is said as it is, as on every card.
  assert.equal(file.said().includes('resumeFromRunId: wf_1'), true);
  // A name beside a script is such a word: the script is what runs.
  const both = await card({ input: { script: 'return 1', name: 'review' } });
  assert.deepEqual(
    [
      both.said().includes('Run this workflow?'),
      both.said().includes('name: review'),
    ],
    [true, true]
  );
});

test('workflowAsk: each way a call gives its script, and what is no script at all', () => {
  const ask = input =>
    workflowAsk({ input, description: 'Review the diff' }, '/w', '/home/me');
  assert.deepEqual(ask({ script: 'return 1', args: [1] }), {
    title: 'Run this workflow?',
    line: 'Review the diff',
    code: 'return 1',
    path: 'workflow.js',
    more: [{ head: 'args: what the call hands the script', named: 'args', text: '[\n  1\n]', path: 'args.json' }],
    drawn: ['script', 'args'],
  });
  assert.deepEqual(ask({ name: 'review' }), {
    title: 'Run the workflow review?',
    line: 'Review the diff',
    code: '',
    path: 'args.json',
    more: [],
    drawn: ['name', 'args'],
  });
  assert.deepEqual(
    [
      ask({ scriptPath: '/home/me/f.js', args: 'x' }).title,
      ask({ scriptPath: '/home/me/f.js', args: 'x' }).code,
    ],
    ['Run the workflow in ~/f.js?', '"x"']
  );
  // Words of the wrong kind are no script, no name, no file: the card draws the input whole.
  for (const input of [
    {},
    { script: 5 },
    { script: '  ' },
    { name: { a: 1 } },
    { scriptPath: ['x'] },
    null,
  ])
    assert.equal(workflowAsk({ input }), null, JSON.stringify(input));
  assert.equal(
    workflowAsk({ input: { script: 'x' }, description: 7 }).line,
    ''
  );
  assert.equal(workflowAsk(undefined), null);
  // What `unseen` says under the box: every key the title and the box do not hold.
  assert.deepEqual(
    unseen('Workflow', { script: 'x', args: { a: 1 }, name: 'n' }).map(
      l => l.text
    ),
    ['name: n']
  );
  assert.deepEqual(unseen('Workflow', { name: 'n', args: { a: 1 } }), []);
  assert.deepEqual(
    unseen('Workflow', { scriptPath: '/f.js', name: 'n' }).map(l => l.text),
    ['name: n']
  );
  // (No script: no card of the workflow's own, and nothing is said twice.)
  assert.deepEqual(unseen('Workflow', { resumeFromRunId: 'wf_1' }), []);
});

// 15T5 (y03): the file is what runs. With the title made by the name first, the card
// asked "Run the workflow review?" and the file stood nowhere on it (`drawn` counts
// `scriptPath` as shown, so nothing said it under the box either).
test('15T5: a call with a name and a file: the question names the file that runs, and the name is said under the box', async () => {
  const input = { scriptPath: '/w/flows/other.js', name: 'review', args: { pr: 12 } };
  assert.deepEqual(workflowAsk({ input }, '/w', '/home/me'), {
    title: 'Run the workflow in flows/other.js?',
    line: '',
    code: '{\n  "pr": 12\n}',
    path: 'args.json',
    drawn: ['scriptPath', 'args'],
    more: [],
  });
  const pane = await card({ description: undefined, input });
  assert.deepEqual(
    [
      pane.said().includes('Run the workflow in flows/other.js?'),
      pane.said().includes('name: review'),
      pane.said().some(text => text.startsWith('Run the workflow review')),
      has(pane, '"pr": 12'),
    ],
    [true, true, false, true]
  );
});
test('a call that names no script keeps the card every other tool has: its input, whole', async () => {
  const pane = await card({ input: { resumeFromRunId: 'wf_1' } });
  assert.equal(pane.said().includes('Allow Workflow?'), true);
  assert.equal(has(pane, '"resumeFromRunId": "wf_1"'), true);
});

// -- the row, at each moment of the run ---------------------------------------------------------

test('the real run under way, at its first list of agents: one at work, one that waits', () => {
  const state = fed(upTo(AT.first));
  const { d, parts } = shown(state);
  assert.deepEqual(line(d), [
    'probe · Tiny test workflow with read and sum phases',
    '0/2 agents done · running',
    'phase 1 of 2',
    1795346550818,
    true,
    true,
  ]);
  const { groups } = part(parts, 'workflow');
  assert.deepEqual(
    groups.map(g => [
      g.title,
      g.says,
      g.agents.map(a => [a.label, a.state, a.right, a.since, a.facts]),
    ]),
    [
      [
        'Read',
        '0/2 done',
        [
          // (`startedAt`: it has a place and works; `queuedAt` alone: it waits for one.)
          ['read-a', 'running', 'running', 1795346550959, 'haiku-4-5'],
          ['read-b', 'queued', 'queued', null, 'haiku-4-5'],
        ],
      ],
      ['Sum', 'not started yet', []],
    ]
  );
  assert.deepEqual(
    parts.map(p => p.type),
    ['workflow', 'script']
  );
  assert.equal(part(parts, 'script').code, SCRIPT);
  // Background work lists it, live, with what Claude Code says of it now.
  assert.deepEqual(listed(state), [
    [
      TASK,
      'local_workflow',
      true,
      'running',
      { total_tokens: 0, tool_uses: 0, duration_ms: 222 },
      'Tiny test workflow with read and sum phases',
      'Tiny test workflow with read and sum phases',
    ],
  ]);
  assert.equal(tasksShown(state).running.length, 1);
});

test('the real run in its second phase: two answered, the third at work, the totals so far', () => {
  const state = fed(upTo(AT.second));
  const { d, parts } = shown(state);
  assert.deepEqual(line(d).slice(1), [
    '2/3 agents done · running',
    'phase 2 of 2 · 26k tokens · 1 tool use',
    1795346550818,
    true,
    true,
  ]);
  const { groups } = part(parts, 'workflow');
  assert.deepEqual(
    groups.map(g => [
      g.title,
      g.says,
      g.agents.map(a => [a.label, a.state, a.right, a.facts, a.result]),
    ]),
    [
      [
        'Read',
        '2/2 done',
        [
          ['read-a', 'done', '22s', 'haiku-4-5 · 13k tokens', 'ok'],
          [
            'read-b',
            'done',
            '8s',
            'haiku-4-5 · 14k tokens · 1 tool use',
            'The Workflow tool is not available in the deferred tools list. Based on the ava…',
          ],
        ],
      ],
      ['Sum', '0/1 done', [['sum', 'running', 'running', 'haiku-4-5', '']]],
    ]
  );
  assert.equal(groups[1].agents[0].since, 1795346572591);
  // Between two lists the totals alone came (the lines 469, 470): the list stands.
  const between = shown(fed(upTo(470)));
  assert.equal(between.d.under, 'phase 1 of 2 · 13k tokens · 1 tool use');
  assert.equal(part(between.parts, 'workflow').groups[0].says, '0/2 done');
  // Find and Copy read the row as it is drawn.
  const read = rowTexts(state.tools.get(TOOL), {
    key: 'k',
    cwd: '/w',
  }).texts.flatMap(t => t.text.split('\n'));
  for (const text of [
    'Read',
    '2/2 done',
    'read-b',
    'haiku-4-5 · 14k tokens · 1 tool use',
    'sum',
    'running',
  ])
    assert.equal(read.includes(text), true, text);
});

// 15T7 (w33): the real tests above never looked at `what`. The wire keeps an agent's
// last call after it ended (read-b: `lastToolName`), and "now:" is said of one at work.
test('15T7: the real run: "now: <its call>" stands under an agent while it works and under none that is done, though the wire still names the call', () => {
  const agents = state =>
    part(shown(state).parts, 'workflow').groups.flatMap(g => g.agents);
  const readB = state => agents(state).find(a => a.label === 'read-b');
  // While it worked. (The real log has no list of that moment: the call took under the
  // ten seconds between two lists. The real list that names the call, with read-b set
  // back to at work, is what such a list would be.)
  const named = upTo(AT.second)
    .filter(l => l.d?.workflow_progress?.some(r => r.lastToolName))
    .pop();
  const during = {
    ...named,
    s: AT.second + 0.5,
    d: {
      ...named.d,
      workflow_progress: named.d.workflow_progress.map(r =>
        r.label === 'read-b'
          ? { ...r, state: 'progress', durationMs: undefined, resultPreview: undefined }
          : r
      ),
    },
  };
  const atWork = readB(fed([...upTo(AT.second), during]));
  assert.deepEqual(
    [atWork.state, atWork.what],
    ['running', 'now: ToolSearch(select:Workflow)']
  );
  for (const s of [AT.second, AT.over]) {
    const state = fed(upTo(s));
    const wire = state.tasks.get(TASK).workflow.find(r => r.label === 'read-b');
    assert.deepEqual(
      [wire.state, typeof wire.lastToolName, wire.lastToolName.length > 0],
      ['done', 'string', true]
    );
    assert.deepEqual(
      agents(state)
        .filter(a => a.state === 'done')
        .map(a => [a.label, a.what]),
      s === AT.second
        ? [
            ['read-a', ''],
            ['read-b', ''],
          ]
        : [
            ['read-a', ''],
            ['read-b', ''],
            ['sum', ''],
          ]
    );
    // Nor does a find or Copy read such a line of them.
    const read = rowTexts(state.tools.get(TOOL), { key: 'k', cwd: '/w' }).texts.flatMap(t =>
      t.text.split('\n')
    );
    assert.deepEqual(
      read.filter(text => text.includes('now: ')),
      []
    );
  }
});

test('the real run at its end, as the old daemon logged it: no Result', () => {
  // (The defect the real run showed: kept, so that the next two tests say what changed.)
  const { d, parts } = shown(fed(LINES));
  assert.deepEqual(line(d).slice(1), [
    '3/3 agents done · finished',
    '39k tokens · 1 tool use · 49s',
    null,
    false,
    false,
  ]);
  assert.deepEqual(
    parts.map(p => p.type),
    ['workflow', 'script']
  );
});

test('the real run at its end: what it returned shows with the news of the end', () => {
  const { returned } = daemon();
  assert.equal(returned, JSON.stringify(RUN_FILE.result));
  const state = fed(live({ returned }));
  const { d, parts } = shown(state);
  assert.deepEqual(line(d).slice(1), [
    '3/3 agents done · finished',
    '39k tokens · 1 tool use · 49s',
    null,
    false,
    false,
  ]);
  assert.deepEqual(
    parts.map(p => [p.type, p.name ?? null]),
    [
      ['workflow', null],
      ['outcome', null],
      ['pre', 'result'],
      ['script', null],
    ]
  );
  const result = part(parts, 'pre', 'result').texts()[0].text;
  assert.deepEqual(JSON.parse(result), RUN_FILE.result);
  assert.equal(result.split('\n')[1], '  "readA": "ok",');
  // At the news itself, before anything else is said: not a moment later.
  const atNews = shown(fed(live({ returned }).filter(l => l.s <= AT.news)));
  assert.equal(Boolean(part(atNews.parts, 'pre', 'result')), true);
  // Every agent as its last list had it, each with what it answered.
  assert.deepEqual(
    part(parts, 'workflow').groups.flatMap(g =>
      g.agents.map(a => [a.label, a.state, a.result])
    ),
    [
      ['read-a', 'done', 'ok'],
      [
        'read-b',
        'done',
        'The Workflow tool is not available in the deferred tools list. Based on the ava…',
      ],
      ['sum', 'done', 'done'],
    ]
  );
  // Background work keeps the ended run: how it ended, what it used, its last summary.
  assert.deepEqual(listed(state), [
    [
      TASK,
      'local_workflow',
      false,
      'completed',
      { total_tokens: 39154, tool_uses: 1, duration_ms: 49272 },
      'Dynamic workflow "Tiny test workflow with read and sum phases" completed',
      'Tiny test workflow with read and sum phases',
    ],
  ]);
  assert.equal(tasksShown(state).running.length, 0);
});

test("the message from the session's file adds Claude Code's count and the line of the end, once", () => {
  const { returned } = daemon();
  const state = fed(live({ returned, told: true }));
  const { parts } = shown(state);
  assert.equal(part(parts, 'outcome').counts, '3 agents: 3 done');
  // What the run returned is said once, whichever word of it came first.
  assert.equal(parts.filter(p => p.name === 'result').length, 1);
  assert.deepEqual(
    JSON.parse(part(parts, 'pre', 'result').texts()[0].text),
    RUN_FILE.result
  );
  const notices = state.items.filter(
    item => item.kind === 'notice' && item.task === TASK
  );
  assert.deepEqual(
    notices.map(item => [item.text, item.status]),
    [
      [
        'Dynamic workflow "Tiny test workflow with read and sum phases" completed',
        'completed',
      ],
    ]
  );
  // The message alone (a daemon that found no file of the run): the same row.
  const alone = shown(fed(live({ told: true })));
  assert.deepEqual(
    alone.parts.map(p => p.texts?.().map(t => t.text)),
    parts.map(p => p.texts?.().map(t => t.text))
  );
  // Where the line stands: behind the task's last word, before the turn it starts.
  const at = state.items.indexOf(notices[0]);
  assert.equal(state.items[at - 1].kind, 'turn');
});

// -- read back -----------------------------------------------------------------------------------

test('the real run read back from its files after a reload shows what it showed live', () => {
  const { returned, back } = daemon();
  // The session's file: the call, its answer, what Claude said, the message of the end.
  assert.deepEqual(
    back.map(l => (l.k === 'h' ? l.d.type : l.d.subtype)),
    [
      'assistant',
      'user',
      'assistant',
      'user',
      'user',
      'assistant',
      'assistant',
      'task_started',
      'task_progress',
      'task_updated',
      'task_notification',
    ]
  );
  const read = fed([
    {
      s: 1,
      t: 1,
      k: 'b',
      d: { type: 'history_begin', session_id: 's', count: 7 },
    },
    ...back.map((l, n) => ({ s: n + 2, t: l.t ?? 1, k: l.k, d: l.d })),
    { s: 99, t: 1, k: 'b', d: { type: 'history_end', session_id: 's' } },
  ]);
  const now = fed(live({ returned, told: true }));
  const rowParts = state => {
    const { d, parts } = shown(state);
    return {
      line: line(d),
      parts: parts.map(p => ({
        type: p.type,
        name: p.name ?? null,
        counts: p.counts ?? null,
        texts: p.texts().map(t => [t.name, t.text, t.md]),
      })),
      groups: part(parts, 'workflow').groups,
    };
  };
  assert.deepEqual(rowParts(read), rowParts(now));
  assert.equal(rowParts(read).parts.length, 4);
  assert.deepEqual(listed(read), listed(now));
  // The run's own id rides on what the daemon tells of a run read back: the task's
  // events live have another (`run_id`), and the files are named by this one.
  const told = l => l.k === 'c' && l.d.subtype === 'task_notification';
  assert.equal(back.find(told).d.workflow_result, returned);
});
