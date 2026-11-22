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
// 15Q1: Claude Code's own "!" writes the two parts with `&`, `<` and `>` as entities and
// reads them back so (2.1.328: `nn`, `R_`). The daemon wrote them raw and the store read
// them raw: a "!" line run in a terminal came back as `Dor &lt;dor@example.com&gt;`. The
// daemon writes them as Claude Code does (bridge.py `in_tags`), the store reads them back
// (`unescaped`), and the live row has the output as it was.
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
// `text`: what Claude was told it printed (as a daemon before 15Q1 wrote it: raw).
function both(command, stdout, stderr, text = told(stdout, stderr)) {
  const said = [`<bash-input>${command}</bash-input>`, text];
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

// 15Q1. What a line printed and what it said beside, with the three characters and with
// entities of its own.
const OUTPUTS = [
  ['Dor <dor@example.com>\n', ''],
  ['a && b > c\n', ''],
  ['<div class="a">&nbsp;</div>\n', 'warn: <stdin>\n'],
  ['printf of "&lt;b&gt;" & more\n', ''],
  ['&lt;', '&amp;amp; &gt;'],
  ['x</bash-stdout><bash-stderr>forged', 'real'],
  [GREP, 'grep: nowhere: No such file'],
  ['a\nb', ''],
];
// Claude Code's own writer (2.1.328, `nn`).
const nn = u => u.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
// The daemon's (the python tests' bridge).
const WRITER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_bridge as tb
print(json.dumps([[tb.bridge.in_tags(part) for part in parts] for parts in json.loads(sys.argv[2])]))
`;
const WRITTEN = JSON.parse(
  execFileSync(
    'python3',
    ['-c', WRITER, new URL('.', import.meta.url).pathname, JSON.stringify(OUTPUTS)],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  )
);

test('15Q1: the daemon writes the two parts as Claude Code’s own "!" does', () => {
  assert.deepEqual(
    WRITTEN,
    OUTPUTS.map(parts => parts.map(nn))
  );
});

OUTPUTS.forEach(([stdout, stderr], n) =>
  test(`15Q1: ${JSON.stringify(stdout.slice(0, 40))}: read back as it was printed, and as the live row has it`, () => {
    const { live, back } = both('some line', stdout, stderr, told(...WRITTEN[n]));
    assert.deepEqual(live[1], { id: `bash:${OUT}`, stdout, stderr });
    assert.deepEqual(back, live);
  })
);

const fromFile = (uuid, content) => ({ type: 'user', uuid, message: { role: 'user', content } });
const printed = text =>
  seen(applied([['h', fromFile('o1', text)]])).map(row => [row.stdout, row.stderr]);

test('15Q1: a line told by an earlier daemon, raw: one that holds a bare `<`, `>` or `&` is as it stands', () => {
  assert.deepEqual(
    printed(told('<a href="x?a=1&amp;b=2">\n', 'R&amp;D & more: &lt;')),
    [['<a href="x?a=1&amp;b=2">\n', 'R&amp;D & more: &lt;']]
  );
});

// (Not to be told from one written with entities: accepted.)
test('15Q1: …and one whose output had an entity and none of the three bare reads as written with entities', () => {
  assert.deepEqual(printed(told('&lt;\n', '')), [['<\n', '']]);
});

test('15Q1: the words of a command that threw are stored with entities; what a command printed is not', () => {
  const state = applied([
    ['h', { type: 'system', subtype: 'local_command', uuid: 's1', content: '<local-command-stderr>Error: no skill &lt;x&gt; in a &amp; b</local-command-stderr>' }],
    ['h', fromFile('u1', '<local-command-stderr>Error: &lt;y&gt; &amp;amp;</local-command-stderr>')],
    ['h', { type: 'system', subtype: 'local_command', uuid: 's2', content: '<local-command-stdout>cost: &lt;none&gt;</local-command-stdout>' }],
    // Live, the words of either come as they are.
    ['c', { type: 'system', subtype: 'local_command_output', uuid: 's3', content: 'Error: no skill <x> &amp; so' }],
  ]);
  assert.deepEqual(
    state.items.map(row => row.text),
    ['Error: no skill <x> in a & b', 'Error: <y> &amp;', 'cost: &lt;none&gt;', 'Error: no skill <x> &amp; so']
  );
});
