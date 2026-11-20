// tools/test.sh node test/rows12-news.test.mjs
// 7B2: news of a task is a message of tags (<task-notification>: <task-id>, <status>,
// <summary>, then a report in <result> or what a watch saw in <event>). The store read
// <event>, <status> and <task-type> anywhere in it: a background agent whose report
// quotes "<event>…</event>" got a line of its own for that and "1 event"; a watch whose
// line holds "<status>…</status>" (a watch on a log of such news) was marked ended while
// it ran on. The tags are read where Claude Code puts them, and what a report or a
// watch's line holds is nobody's tag. The daemon picks such news from the session's file
// by the same rule (bridge.py `news_tags`): both are fed the same bodies here.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { apply, createState, newsTags } from '../mod/store.js';

const feed = (state, d, k = 'c') =>
  apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const told = (uuid, body) => ({
  type: 'user',
  uuid,
  origin: { kind: 'task-notification', producer: 'session-task' },
  message: {
    role: 'user',
    content: `<task-notification>\n${body}\n</task-notification>`,
  },
});
const started = (id, kind, description) => ({
  type: 'system',
  subtype: 'task_started',
  task_id: id,
  tool_use_id: 'toolu_1',
  description,
  task_type: kind,
  is_backgrounded: true,
});
const notes = state =>
  state.items
    .filter(row => row.kind === 'notice')
    .map(row => [row.text, row.status]);

// An agent's end as Claude Code writes it (2.1.328: fixtures/background.jsonl), its
// report given.
const ended = report =>
  `<task-id>a1</task-id>\n<tool-use-id>toolu_1</tool-use-id>\n<output-file>/tmp/x/tasks/a1.output</output-file>\n<status>completed</status>\n<summary>Agent "review the store" finished</summary>\n<note>A task-notification fires each time this agent stops.</note>\n<result>${report}</result>\n<usage><subagent_tokens>16298</subagent_tokens><tool_uses>2</tool_uses><duration_ms>4614</duration_ms></usage>`;
const seen = line =>
  `<task-id>w1</task-id>\n<summary>Monitor event: "watch the log"</summary>\n<event>${line}</event>`;

test('7B2 a report that quotes <event> is a report: no line for it, no event counted', () => {
  const state = createState();
  feed(state, started('a1', 'local_agent', 'review the store'));
  const report =
    "The store reads <event>tock</event> from the news of a watch's end. Fine.";
  feed(state, told('n1', ended(report)));
  assert.deepEqual(notes(state), [
    ['Agent "review the store" finished', 'completed'],
  ]);
  const task = state.tasks.get('a1');
  assert.equal(task.events ?? 0, 0);
  assert.equal(task.lastEvent ?? null, null);
  assert.equal(task.status, 'completed');
  assert.equal(task.report, report);
});

test('7B2 a watch whose line holds <status> runs on, and its line is shown whole', () => {
  const state = createState();
  feed(state, started('w1', 'local_bash', 'watch the log'));
  const line =
    '{"k":"c","d":"<status>completed</status> <result>all of it</result>"}';
  feed(state, told('e1', seen(line)));
  assert.equal(state.tasks.get('w1').status, 'running');
  assert.equal(state.tasks.get('w1').events, 1);
  assert.equal(state.tasks.get('w1').lastEvent, line);
  feed(state, told('e2', seen('second line')));
  assert.equal(state.tasks.get('w1').events, 2);
  assert.equal(state.tasks.get('w1').status, 'running');
  assert.deepEqual(notes(state), [
    [`watch the log: ${line}`, 'event'],
    ['watch the log: second line', 'event'],
  ]);
});

test('7B2 a report that quotes the tags of a call that stepped aside is news of its agent', () => {
  const state = createState();
  feed(state, started('a1', 'local_agent', 'review the store'));
  const report =
    'A late answer is told as <task-type>tool_call</task-type> with a <tool-use-id>toolu_other</tool-use-id> and a <task-id>zz</task-id>.';
  feed(state, told('n1', ended(report)));
  assert.deepEqual(notes(state), [
    ['Agent "review the store" finished', 'completed'],
  ]);
  assert.equal(state.tasks.get('a1').status, 'completed');
  assert.equal(state.tasks.has('zz'), false);
});

// Bodies of a notification, and what its own tags are.
const BODIES = [
  [
    ended('plain'),
    {
      status: 'completed',
      result: 'plain',
      event: null,
      'task-type': null,
      'task-id': 'a1',
    },
  ],
  [
    ended(
      'quotes <event>tock</event>, <status>failed</status>, <task-type>tool_call</task-type> and </result> itself'
    ),
    {
      status: 'completed',
      result:
        'quotes <event>tock</event>, <status>failed</status>, <task-type>tool_call</task-type> and </result> itself',
      event: null,
      'task-type': null,
      'task-id': 'a1',
    },
  ],
  [
    seen('tock 1'),
    {
      status: null,
      result: null,
      event: 'tock 1',
      'task-type': null,
      'task-id': 'w1',
    },
  ],
  [
    seen(
      '<status>completed</status><result>x</result><task-id>other</task-id></event> and on'
    ),
    {
      status: null,
      result: null,
      event:
        '<status>completed</status><result>x</result><task-id>other</task-id></event> and on',
      'task-type': null,
      'task-id': 'w1',
    },
  ],
  // A watch's end with the last thing it saw (6Q7), and a call's late answer.
  [
    '<task-id>b7x9</task-id>\n<tool-use-id>toolu_1</tool-use-id>\n<status>completed</status>\n<summary>Monitor "tock counter" stream ended</summary>\n<event>tock 4</event>',
    {
      status: 'completed',
      result: null,
      event: 'tock 4',
      'task-type': null,
      'task-id': 'b7x9',
    },
  ],
  [
    '<tool-use-id>toolu_search</tool-use-id>\n<task-type>tool_call</task-type>\n<status>completed</status>\n<summary>The WebSearch call finished; its result follows.</summary>\n<result>\nfound <event>it</event>\n</result>',
    {
      status: 'completed',
      result: '\nfound <event>it</event>\n',
      event: null,
      'task-type': 'tool_call',
      'task-id': null,
    },
  ],
  // A summary that names a tag, one that is never closed, and nothing at all.
  [
    '<task-id>w2</task-id>\n<summary>Monitor event: "grep <event> and <result>"</summary>\n<event>one</event>',
    {
      status: null,
      result: null,
      event: 'one',
      'task-type': null,
      'task-id': 'w2',
    },
  ],
  [
    '<task-id>w3</task-id>\n<status>completed\n<summary>cut',
    {
      status: null,
      result: null,
      event: null,
      'task-type': null,
      'task-id': 'w3',
    },
  ],
  [
    '',
    {
      status: null,
      result: null,
      event: null,
      'task-type': null,
      'task-id': null,
    },
  ],
];
const NAMES = ['status', 'result', 'event', 'task-type', 'task-id'];

test('7B2 the tags of a notification are its own: one after another, a report and a line opaque', () => {
  for (const [body, own] of BODIES) {
    const tags = newsTags(body);
    assert.deepEqual(
      Object.fromEntries(NAMES.map(name => [name, tags.get(name) ?? null])),
      own,
      body
    );
  }
});

test('7B2 the daemon reads them by the same rule', () => {
  const driver = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_bridge as tb
out = []
for body in json.load(sys.stdin):
    tags = tb.bridge.news_tags("<task-notification>\\n" + body + "\\n</task-notification>")
    out.append({name: tags.get(name) for name in ${JSON.stringify(NAMES)}})
print(json.dumps(out))
`;
  const theirs = JSON.parse(
    execFileSync(
      'python3',
      ['-c', driver, new URL('.', import.meta.url).pathname],
      {
        input: JSON.stringify(BODIES.map(([body]) => body)),
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      }
    )
  );
  assert.deepEqual(
    theirs,
    BODIES.map(([, own]) => own)
  );
});
