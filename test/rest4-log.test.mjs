// The notes that only the log has (bridge.py: noted, turns_in, Daemon.replay_history),
// read by the pane's own store: "Model changed" and the hooks' warnings are rows again
// after the log started over, each where it was.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { applyLines, createState } from '../mod/store.js';

// A real daemon with a stand-in for Claude Code (the python tests' own): its log as it
// was said, as it started over under the Claude Code that ran on, and as the next
// daemon wrote it.
const DRIVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_rest4 as t
talk = t.noted_course("r4q10n")
said = open(talk.d.log.path, encoding="utf-8").read()
with t.t4.quiet():
    assert talk.d.log_over()
over = open(talk.d.log.path, encoding="utf-8").read()
d = talk.again()
started = open(d.log.path, encoding="utf-8").read()
print(json.dumps({"said": said, "over": over, "started": started}))
`;

const logs = JSON.parse(
  execFileSync(
    'python3',
    ['-c', DRIVER, new URL('.', import.meta.url).pathname],
    {
      encoding: 'utf8',
      maxBuffer: 1 << 26,
      stdio: ['ignore', 'pipe', 'ignore'],
    }
  )
);

const read = text => {
  const state = createState();
  applyLines(state, text);
  return state;
};
// A row as the person sees it: what it is, and a note's words and when it was said.
const rows = state =>
  state.items.map(row =>
    row.kind === 'notice'
      ? [row.subtype, row.level, row.text, row.at]
      : [row.kind]
  );

const WARNINGS = [
  'SessionStart:startup hook error: it broke',
  'claude-x is overloaded. This turn uses claude-other.',
  'PostToolUse:Edit hook error: it broke',
  'A Stop hook stopped Claude: the tests fail',
  'Stop hook: check.sh: no',
];

test('as they are said, a fallback and the hooks that failed are warning rows among the messages', () => {
  const said = rows(read(logs.said));
  assert.deepEqual(
    said.map(row => row[0]),
    [
      'hook',
      ...['user', 'text', 'turn'],
      ...['user', 'model_fallback', 'text', 'hook', 'turn'],
      ...['user', 'text', 'hook', 'hook', 'turn'],
    ]
  );
  const notes = said.filter(row => row.length > 1);
  assert.deepEqual(
    notes.map(row => row[2]),
    WARNINGS
  );
  assert.ok(notes.every(row => row[1] === 'warning' && row[3] > 0));
});

test('after the log started over they are the same rows in the same places, said when they were', () => {
  const said = rows(read(logs.said));
  assert.deepEqual(rows(read(logs.over)), said);
  // And for a pane that opens on the next daemon's log.
  assert.deepEqual(rows(read(logs.started)), said);
});
