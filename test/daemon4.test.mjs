// A log that starts over while its daemon lives (bridge.py's log_over), read by the pane's
// own store: what a pane shows from the new log is what it showed from the old one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { applyLines, createState, reset } from '../mod/store.js';

// A real daemon with a stand-in for Claude Code (the python tests' own), a conversation
// held the live way, and the log before and after it started over.
const DRIVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_daemon4 as t
tb, bridge = t.tb, t.bridge
talk = t.Talk("d4f2n", model="haiku")
d, claude = talk.d, talk.claude
talk.turn()
talk.says({"type": "system", "subtype": "session_title_changed", "title": "Two questions"},
          {"type": "system", "subtype": "commands_changed", "commands": t.COMMANDS + [{"name": "added", "description": "by a plugin"}]})
d.handle({"op": "control", "request": {"subtype": "set_model", "model": "haiku"}})
tb.answer_to(d, claude, "set_model", {"model": "claude-haiku-9"})
talk.turn()
talk.says({"type": "system", "subtype": "status", "status": None, "permissionMode": "plan"},
          {"type": "system", "subtype": "background_tasks_changed", "tasks": [{"id": "t9", "ambient": True}]},
          {"type": "prompt_suggestion", "suggestion": "ask a third"})
d.note("statusline", text="main | 12%")
old = open(d.log.path, encoding="utf-8").read()
with t.quiet():
    assert d.log_over()
tb.answer_to(d, claude, "get_context_usage", {"totalTokens": 1234, "maxTokens": 200000})
new = open(d.log.path, encoding="utf-8").read()
talk.turn()
later = open(d.log.path, encoding="utf-8").read()
print(json.dumps({"old": old, "new": new, "later": later}))
`;

const logs = JSON.parse(
  execFileSync('python3', ['-c', DRIVER, new URL('.', import.meta.url).pathname], {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
);

const read = text => {
  const state = createState();
  applyLines(state, text);
  return state;
};
// A row as the person sees it.
const rows = state =>
  state.items.map(row => [
    row.id,
    row.kind,
    row.text ?? null,
    row.kind === 'turn' ? [row.ms, row.cost, row.tokens, row.failed, row.interrupted] : null,
  ]);
// What a pane draws with beside the rows, and where it comes from the log alone.
const stands = state => ({
  commands: state.commands,
  models: state.models,
  settings: state.settings,
  statusLine: state.statusLine,
  suggestion: state.suggestion,
  background: state.background,
  run: [state.run.state, state.run.status, state.run.spawnedAt, state.run.since, state.run.streaming],
  // (A model that was chosen before the last answer is not asked again in the new log:
  // nothing is pending there either way. The model the box names is the same: see
  // daemon5-log.test.mjs.)
  session: {
    ...state.session,
    pendingModel: state.session.pendingModel ?? null,
    pendingModelBy: state.session.pendingModelBy ?? null,
  },
  usage: state.usage,
  asks: state.asks,
  queue: state.queue,
});
const plain = value => JSON.parse(JSON.stringify(value));

test('a pane that opens on the new log shows the rows and the session the old log showed', () => {
  const before = read(logs.old);
  const after = read(logs.new);
  assert.deepEqual(rows(after), rows(before));
  assert.deepEqual(
    rows(before).map(row => row[1]),
    ['user', 'text', 'turn', 'user', 'text', 'turn']
  );
  assert.deepEqual(plain(stands(after)), plain(stands(before)));
  // (What the session is, said once: it is there.)
  assert.equal(after.commands.length, 3);
  assert.equal(after.session.model, 'claude-x');
  assert.equal(after.session.mode, 'plan');
  assert.equal(after.session.title, 'Two questions');
  assert.equal(after.usage.cost, 1);
  // The meter: how full the context is from the last message, how much fits as Claude Code
  // says it now (the turns' ends are read before the session's model is known).
  assert.deepEqual([after.usage.context, after.usage.window], [2015, 200000]);
  assert.equal(after.run.state, 'idle');
  // The new log is the shorter one, and has nothing of a turn under way in it.
  assert.ok(logs.new.length < logs.old.length);
  assert.equal(after.live.size, 0);
});

test('a pane that was reading goes on from the new log as one that opens on it', () => {
  // (The reader is told to begin again: the pane resets what it has, and reads from 0.)
  const reading = read(logs.old);
  reset(reading);
  applyLines(reading, logs.later);
  const opened = read(logs.later);
  assert.deepEqual(rows(reading), rows(opened));
  assert.deepEqual(plain(stands(reading)), plain(stands(opened)));
  assert.deepEqual(
    rows(opened).map(row => row[1]),
    ['user', 'text', 'turn', 'user', 'text', 'turn', 'user', 'text', 'turn']
  );
  // How full the context is was asked again, and the turn after counts on from the cost so far.
  assert.equal(opened.usage.cost, 1.5);
  assert.equal(opened.items.at(-1).cost, 0.5);
});
