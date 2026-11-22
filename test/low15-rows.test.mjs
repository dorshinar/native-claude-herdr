// tools/test.sh node test/low15-rows.test.mjs
// Pass 15, the rows read back (15B1, 15B2).
// 15B1: what a "!" line printed is told to Claude as one text, `<bash-stdout>…</bash-stdout>
// <bash-stderr>…</bash-stderr>` with nothing between (bridge.py `shell`), and read back
// from the session's file after a wake. The store read it tag by tag: stderr from the
// first `<bash-stderr>` anywhere, so `!grep -n bash-stderr mod/*` came back with a piece
// of what it printed as its errors, where the live row (`bash_done`) had the two apart.
// 15B2: a message stored anew that Claude Code has under its fresh number is read back
// once, under the number it was sent under (bridge.py `read_history`; test_low15.py holds
// the daemon to it): here the daemon's own lines through the store.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import * as store from '../mod/store.js';

const UID = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OUT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const told = (stdout, stderr) =>
  `<bash-stdout>${stdout}</bash-stdout><bash-stderr>${stderr}</bash-stderr>`;

const applied = (lines, whole = false) => {
  const state = store.createState();
  let s = 0;
  const logged = lines.map(([k, d]) => ({ s: (s += 1), t: 1000 + s, k, d }));
  if (whole)
    store.applyLines(
      state,
      `${logged.map(e => JSON.stringify(e)).join('\n')}\n`
    );
  else for (const e of logged) store.apply(state, e);
  return state;
};
// The rows of a "!" line as the person sees them: the line, and what it printed.
const seen = state =>
  state.items.map(row =>
    row.kind === 'bash'
      ? { id: row.id, stdout: row.stdout, stderr: row.stderr }
      : { id: row.id, kind: row.kind, text: row.text, bash: row.bash }
  );

// The same "!" line as a pane that ran it has it, and as one that reads the
// conversation back from its file.
function both(command, stdout, stderr) {
  const said = [`<bash-input>${command}</bash-input>`, told(stdout, stderr)];
  const user = (uuid, content, more) => ({
    type: 'user',
    uuid,
    message: { role: 'user', content },
    ...more,
  });
  const live = [
    ['b', { type: 'bridge' }],
    ['b', { type: 'spawn' }],
    ['u', { type: 'bash', uuid: UID, out: OUT, command }],
    [
      'b',
      {
        type: 'bash_done',
        uuid: UID,
        out: OUT,
        stdout,
        stderr,
        code: 0,
        ms: 5,
      },
    ],
    ['c', user(UID, said[0], { parent_tool_use_id: null, isReplay: true })],
    ['c', user(OUT, said[1], { parent_tool_use_id: null, isReplay: true })],
  ];
  const back = [
    ['b', { type: 'bridge' }],
    ['b', { type: 'history_begin', session_id: 'sess', count: 2 }],
    ['h', user(UID, said[0])],
    ['h', user(OUT, said[1])],
    ['b', { type: 'history_end', session_id: 'sess' }],
  ];
  const one = seen(applied(live));
  assert.deepEqual(seen(applied(live, true)), one, 'line by line and at once');
  return { live: one, back: seen(applied(back)) };
}

const GREP = [
  "mod/store.js:1236:    const err = tag(text, 'bash-stderr', true) ?? '';",
  'mod/bridge.py:6814: "<bash-stdout>%s</bash-stdout><bash-stderr>%s</bash-stderr>" % (stdout, stderr)',
  'last line',
].join('\n');

const CASES = [
  ['a plain line', 'ls', 'a\nb', ''],
  [
    'a line that fails',
    'ls nowhere',
    '',
    'ls: nowhere: No such file or directory',
  ],
  [
    'what it printed names both tags (a grep over this code)',
    'grep -n bash-stderr mod/*',
    GREP,
    '',
  ],
  [
    '…and it said something of its own beside',
    'grep -n bash-stderr mod/* nowhere',
    GREP,
    'grep: nowhere: No such file',
  ],
  [
    'what it printed names the second tag alone',
    'echo',
    'the <bash-stderr> tag, and </bash-stderr> too',
    '',
  ],
  [
    'what it printed names the first tag alone',
    'echo',
    'see <bash-stdout>x</bash-stdout> there',
    'warned',
  ],
  [
    'its errors name the first tag',
    'sh x',
    'ok',
    'x: line 1: </bash-stdout>: not found',
  ],
  [
    'its errors name the second tag',
    'sh x',
    'ok',
    'x: <bash-stderr>y</bash-stderr>: not found',
  ],
  ['nothing printed at all', 'true', '', ''],
];

for (const [name, command, stdout, stderr] of CASES)
  test(`15B1: ${name}: read back as the live row has it`, () => {
    const { live, back } = both(command, stdout, stderr);
    assert.deepEqual(live[1], { id: `bash:${OUT}`, stdout, stderr });
    assert.deepEqual(back, live);
  });

test('15B1: a text of another shape reads as before: each tag by itself', () => {
  const user = (uuid, content) => ({
    type: 'user',
    uuid,
    message: { role: 'user', content },
  });
  const rows = seen(
    applied([
      ['h', user('o1', '<bash-stdout>only this</bash-stdout>')],
      [
        'h',
        user(
          'o2',
          '<bash-stdout>out</bash-stdout>\n<bash-stderr>err</bash-stderr>'
        ),
      ],
    ])
  );
  assert.deepEqual(rows, [
    { id: 'bash:o1', stdout: 'only this', stderr: '' },
    { id: 'bash:o2', stdout: 'out', stderr: 'err' },
  ]);
});

// The daemon's own reader over a session's file (the python tests' bridge, in the run's
// own state folder), as the lines its log would hold.
const DRIVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_low15 as t
tb, bridge = t.tb, t.bridge
tail = [t.FRESH, t.hook(31), t.at(60, tb.said_by("assistant", "a2", "h2", "done"))]
path = t.file("rows", t.HEAD + t.FIRST + [t.boundary(), t.SUMMARY] + tail)
history, extras = bridge.read_history(path)
print(json.dumps([bridge.shrink(bridge.said_whole(e), None, 16000) for e in history]))
`;

test('15B2: a message stored anew that Claude Code has under its fresh number is one row, under the number it was sent under', () => {
  const history = JSON.parse(
    execFileSync(
      'python3',
      ['-c', DRIVER, new URL('.', import.meta.url).pathname],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    )
  );
  const state = applied([
    ['b', { type: 'bridge' }],
    ['b', { type: 'history_begin', session_id: 'sess', count: history.length }],
    ...history.map(d => ['h', d]),
    ['b', { type: 'history_end', session_id: 'sess' }],
  ]);
  const said = state.items.filter(
    row => row.kind === 'user' && row.text === 'and now this'
  );
  assert.deepEqual(
    said.map(row => row.id),
    ['user:sent-2']
  );
  assert.deepEqual(
    ['sent-2', 'fresh-2'].map(uuid => store.spoken(state, uuid)),
    [true, false],
    'known by the number the pane sent it under: not sent again (13Q2)'
  );
  // Where Claude Code has it: behind the compaction, before Claude's answer to it.
  const kinds = state.items.map(row => row.kind);
  const at = state.items.indexOf(said[0]);
  assert.ok(
    kinds.indexOf('compact') >= 0 && kinds.indexOf('compact') < at,
    kinds.join(' ')
  );
  assert.equal(state.items[at + 1]?.text, 'done');
  const ids = state.items.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
});
