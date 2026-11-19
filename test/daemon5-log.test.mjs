// What a log that starts over keeps (bridge.py: log_over, turns_in, Daemon.behind), read
// by the pane's own store: the rows of turns that failed or were stopped, where each
// usage limit and the goal stand, plugins' status lines, the model the box names.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { applyLines, createState, modelInUse } from '../mod/store.js';

// Real daemons with a stand-in for Claude Code (the python tests' own): a conversation
// in which not every turn ends well, and its log as it was said, as it started over
// under the Claude Code that ran on, and as the next daemon wrote it.
const DRIVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_daemon5 as t
tb, t4 = t.tb, t.t4
talk = t.course("d5z4n")
said = open(talk.d.log.path, encoding="utf-8").read()
with t4.quiet():
    assert talk.d.log_over()
over = open(talk.d.log.path, encoding="utf-8").read()
d = talk.again()
started = open(d.log.path, encoding="utf-8").read()

# A model the person chose, then an answer by another model.
talk = t.Course("d5z4o", model="sonnet")
d, claude = talk.d, talk.claude
talk.turn()
d.handle({"op": "control", "request": {"subtype": "set_model", "model": "haiku"}})
tb.answer_to(d, claude, "set_model", {"model": "claude-haiku-9"})
talk.answered_by("claude-other")
model_said = open(d.log.path, encoding="utf-8").read()
with t4.quiet():
    assert d.log_over()
model_over = open(d.log.path, encoding="utf-8").read()
print(json.dumps({"said": said, "over": over, "started": started, "model_said": model_said, "model_over": model_over}))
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
// A row as the person sees it (its id is the log's own counting: left out).
const rows = state =>
  state.items.map(row => [
    row.kind,
    row.kind === 'notice' ? row.subtype : null,
    row.text ?? null,
    row.kind === 'turn'
      ? [row.ms, row.cost, Boolean(row.failed), Boolean(row.interrupted), row.error ?? null, Boolean(row.echo)]
      : null,
  ]);
const plain = value => JSON.parse(JSON.stringify(value));

test('the rows of turns that failed or were stopped are there again, with what each cost', () => {
  const said = read(logs.said);
  const over = read(logs.over);
  const turns = state => rows(state).filter(row => row[0] === 'turn');
  assert.deepEqual(turns(said), [
    ['turn', null, null, [1201, 0.5, false, false, null, false]],
    ['turn', null, null, [702, 0.5, false, true, null, false]],
    ['turn', null, null, [303, 0, true, false, "You've hit your session limit", true]],
    ['turn', null, null, [1204, 1, false, false, null, false]],
  ]);
  assert.deepEqual(turns(over), turns(said));
  // And for a pane that opens on the next daemon's log.
  assert.deepEqual(turns(read(logs.started)), turns(said));
});

test('under the Claude Code that ran on, a pane shows what it showed: all but a sign-in that failed', () => {
  const said = read(logs.said);
  const over = read(logs.over);
  const kinds = rows(said).map(row => row[1] ?? row[0]);
  assert.deepEqual(kinds, [
    ...['user', 'text', 'turn', 'limit'],
    ...['user', 'text', 'interrupted', 'turn', 'auth'],
    ...['user', 'error', 'turn', 'goal'],
    ...['user', 'text', 'turn'],
  ]);
  // Each row where it was: the limit's and the goal's notes behind the turns they came after.
  assert.deepEqual(
    rows(over),
    rows(said).filter(row => row[1] !== 'auth')
  );
  // Where the limits and the goal stand, and each plugin's line.
  assert.deepEqual(plain(over.rateLimit), plain(said.rateLimit));
  assert.equal(over.rateLimit.rateLimitType, 'seven_day');
  assert.deepEqual(over.limitsSaid, said.limitsSaid);
  assert.deepEqual(over.limitsSaid, { five_hour: 'allowed_warning', seven_day: 'allowed' });
  assert.deepEqual(plain(over.goal), plain(said.goal));
  assert.equal(over.goal.condition, 'the tests pass');
  assert.deepEqual([...over.pluginStatus], [...said.pluginStatus]);
  assert.deepEqual([...over.pluginStatus], [
    ['word-count', '412 words'],
    ['deploy-guard', 'prod v2'],
  ]);
  assert.equal(over.usage.cost, said.usage.cost);
});

test('the next daemon has the conversation and its turns: how the Claude Code before stood is not said for the new one', () => {
  const said = read(logs.said);
  const started = read(logs.started);
  assert.deepEqual(
    rows(started),
    rows(said).filter(row => !['auth', 'limit', 'goal'].includes(row[1]))
  );
  assert.deepEqual([started.rateLimit, started.goal, started.pluginStatus.size], [null, null, 0]);
});

test('the box names the model that wrote the last answer, before and after', () => {
  const said = read(logs.model_said);
  const over = read(logs.model_over);
  assert.equal(modelInUse(said).id, 'claude-other');
  assert.equal(modelInUse(over).id, 'claude-other');
  assert.deepEqual(
    [over.session.model, over.session.modelUsed, over.session.asked],
    [said.session.model, said.session.modelUsed, said.session.asked]
  );
  assert.equal(over.session.asked, 'haiku');
});
