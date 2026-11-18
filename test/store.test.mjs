// The reducer's rules that no recorded conversation happens to reach.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { apply, applyLines, createState, isBusy, reset } from '../mod/store.js';

const fixtures = fs.readdirSync(new URL('../fixtures/', import.meta.url)).filter(n => n.endsWith('.jsonl'));
const text = name => fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const feed = (state, d, k = 'c') => apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });

// A state's shape with what changes by itself left out.
const shape = state => {
  const out = {};
  for (const [key, value] of Object.entries(state)) {
    if (key === 'rev' || key === 'seq') continue;
    out[key] = value instanceof Map ? [...value] : value;
  }
  return JSON.parse(JSON.stringify(out));
};

test('a conversation started over leaves nothing behind', () => {
  const KEPT = ['commands', 'models', 'outputStyles', 'settings', 'agentsInfo'];
  for (const name of fixtures) {
    const state = createState();
    applyLines(state, text(name));
    reset(state);
    const got = shape(state);
    const fresh = shape(createState());
    for (const key of KEPT) {
      delete got[key];
      delete fresh[key];
    }
    assert.deepEqual(got, fresh, name);
  }
});

test('an answer is read by what was asked', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', permissionMode: 'auto', model: 'm' });
  const ask = (id, subtype) => feed(state, { type: 'control_request', request_id: id, request: { subtype } }, 'u');
  const answer = (id, response) =>
    feed(state, { type: 'control_response', response: { subtype: 'success', request_id: id, response } });
  // A sandbox's "mode" and a context answer's "agents" are their own.
  ask('1', 'get_sandbox_dialog');
  answer('1', { mode: 'regular' });
  ask('2', 'get_context_usage');
  answer('2', { agents: [{ agentType: 'x', tokens: 1 }] });
  assert.equal(state.session.mode, 'auto');
  assert.deepEqual(state.agentsInfo, []);
  // The answer to a mode change is one.
  ask('3', 'set_permission_mode');
  answer('3', { mode: 'plan' });
  assert.equal(state.session.mode, 'plan');
  answer('4', { mode: 'default' }); // nobody asked
  assert.equal(state.session.mode, 'plan');
  // initialize is taken whole.
  ask('5', 'initialize');
  answer('5', { commands: [{ name: 'x' }], models: [{ value: 'default' }], agents: [{ name: 'a' }], output_style: 'S' });
  assert.equal(state.commands.length, 1);
  assert.equal(state.session.outputStyle, 'S');
  assert.deepEqual(state.session.agents, ['a']);
});

test('every queued message a Stop cancels comes back, and the queue is given back on exit', () => {
  const state = createState();
  const queue = uuid => {
    feed(state, { type: 'user', uuid, text: `text ${uuid}`, images: [], files: [] }, 'u');
    feed(state, { type: 'command_lifecycle', command_uuid: uuid, state: 'queued' });
  };
  feed(state, { type: 'system', subtype: 'init' });
  feed(state, { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  queue('a');
  queue('b');
  queue('c');
  feed(state, { type: 'command_lifecycle', command_uuid: 'a', state: 'cancelled' });
  feed(state, { type: 'command_lifecycle', command_uuid: 'b', state: 'cancelled' });
  assert.deepEqual(state.returned.map(r => r.text), ['text a', 'text b']);
  assert.ok(state.returned[0].seq < state.returned[1].seq);
  feed(state, { type: 'exit', code: 1 }, 'b');
  assert.deepEqual(state.returned.map(r => r.text), ['text a', 'text b', 'text c']);
  assert.equal(state.queue.length, 0);
});

test('background work belongs to one process', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 't' }] });
  assert.equal(state.background.length, 1);
  reset(state);
  assert.deepEqual(state.background, []);
});

test('a refusal reads the same live and from the session file', () => {
  const live = createState();
  const read = createState();
  const call = { id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'ExitPlanMode', input: { plan: 'p' } }] };
  const words = 'The user wants to keep planning. The user said:\nsmaller steps';
  const result = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: words }] };
  feed(live, { type: 'assistant', message: call });
  feed(live, { type: 'user', message: result, tool_result_meta: { non_execution_kind: 'denied', user_feedback: 'smaller steps' } });
  feed(read, { type: 'assistant', message: call }, 'h');
  feed(read, { type: 'user', message: result }, 'h');
  for (const state of [live, read]) {
    const row = state.tools.get('t1');
    assert.equal(row.state, 'denied');
    assert.equal(row.feedback, 'smaller steps');
  }
  // A rule's refusal, and one whose reason arrives after the result.
  for (const content of ['Permission to use Bash has been denied.', 'File is in a directory that is denied by your permission settings.']) {
    const state = createState();
    feed(state, { type: 'assistant', message: { id: 'm', role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Read', input: {} }] } }, 'h');
    feed(state, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content }] } }, 'h');
    assert.equal(state.tools.get('t').state, 'denied', content);
  }
  const late = createState();
  feed(late, { type: 'assistant', message: { id: 'm', role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: {} }] } });
  feed(late, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content: 'blocked' }] } });
  assert.equal(late.tools.get('t').state, 'error');
  feed(late, { type: 'system', subtype: 'permission_denied', tool_use_id: 't', decision_reason_type: 'classifier' });
  assert.equal(late.tools.get('t').state, 'denied');
});

test("two skills in one message keep their own words", () => {
  const state = createState();
  feed(state, {
    type: 'assistant',
    message: {
      id: 'm',
      role: 'assistant',
      content: [
        { type: 'tool_use', id: 's1', name: 'Skill', input: { skill: 'alpha' } },
        { type: 'tool_use', id: 's2', name: 'Skill', input: { skill: 'beta' } },
      ],
    },
  });
  const result = id => feed(state, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Launching skill' }] } });
  const body = name => feed(state, { type: 'user', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: /skills/${name}\n\n# ${name}` }] } });
  result('s1');
  body('alpha');
  result('s2');
  body('beta');
  assert.match(state.tools.get('s1').loaded, /# alpha/);
  assert.match(state.tools.get('s2').loaded, /# beta/);
});

test('a limit warning is news once per window, however the windows take turns', () => {
  const state = createState();
  const warn = type => feed(state, { type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: type, utilization: 0.9 } });
  warn('five_hour');
  warn('seven_day');
  warn('five_hour');
  warn('seven_day');
  assert.equal(state.items.filter(r => r.kind === 'notice' && r.subtype === 'limit').length, 2);
});

test("the context window is the session's own model's, not a subagent's", () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', model: 'claude-haiku-4-5@20251001' });
  feed(state, {
    type: 'result',
    subtype: 'success',
    num_turns: 1,
    modelUsage: {
      'claude-haiku-4-5-20251001': { contextWindow: 200000 },
      'claude-sonnet-5-5': { contextWindow: 1000000 },
    },
  });
  assert.equal(state.usage.window, 200000);
});

test('toasts dealt with do not pile up, and a reader can still count', () => {
  const state = createState();
  for (let i = 0; i < 450; i += 1) feed(state, { type: 'system', subtype: 'ui_toast', text: `t${i}` });
  assert.ok(state.toasts.length <= 200);
  assert.equal(state.toastsCut + state.toasts.length, 450);
});

test('a broken line in a log does not stop the ones after it', () => {
  const state = createState();
  const good = JSON.stringify({ s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init', model: 'm' } });
  applyLines(state, `${good}\n{"s":2,"t":1,"k":"c","d":{"type":\n${good.replace('"s":1', '"s":3')}\n`);
  assert.equal(state.session.model, 'm');
});

test("a start says the home folder of Claude's machine, and a later start without one keeps it", () => {
  const state = createState();
  apply(state, { s: 1, t: 1, k: 'b', d: { type: 'spawn', cwd: '/data/dor/x', home: '/data/dor' } });
  assert.equal(state.session.home, '/data/dor');
  apply(state, { s: 2, t: 2, k: 'b', d: { type: 'spawn', cwd: '/data/dor/y' } });
  assert.equal(state.session.home, '/data/dor');
  assert.equal(createState().session.home, null);
});

test('a mode or a model asked for is the session\'s only once Claude Code said so', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', permissionMode: 'default', model: 'claude-old' });
  const ask = (id, request) => feed(state, { type: 'control_request', request_id: id, request }, 'u');
  const answer = (id, response) =>
    feed(state, { type: 'control_response', response: { subtype: 'success', request_id: id, response } });
  const refuse = id =>
    feed(state, { type: 'control_response', response: { subtype: 'error', request_id: id, error: 'no' } });
  // Asked: not yet the mode. Refused: never was.
  ask('1', { subtype: 'set_permission_mode', mode: 'auto' });
  assert.equal(state.session.mode, 'default');
  refuse('1');
  assert.equal(state.session.mode, 'default');
  ask('2', { subtype: 'set_permission_mode', mode: 'plan' });
  answer('2', { mode: 'plan' });
  assert.equal(state.session.mode, 'plan');
  // A model: shown as asked for until the answer; a refusal leaves the one before.
  ask('3', { subtype: 'set_model', model: 'opus' });
  assert.equal(state.session.pendingModel, 'opus');
  refuse('3');
  assert.equal(state.session.pendingModel, null);
  assert.equal(state.session.model, 'claude-old');
  ask('4', { subtype: 'set_model', model: 'haiku' });
  answer('4', { model: 'claude-haiku-9' });
  assert.equal(state.session.pendingModel, null);
  assert.equal(state.session.model, 'claude-haiku-9');
});

test('Claude Code says how the session stands: running, waiting for the person, idle', () => {
  const state = createState();
  const stands = how => feed(state, { type: 'system', subtype: 'session_state_changed', state: how });
  stands('running');
  assert.equal(state.run.state, 'running');
  assert.ok(state.run.since > 0, "the turn's clock runs");
  assert.equal(isBusy(state), true);
  stands('idle');
  assert.equal(state.run.state, 'idle');
  assert.equal(state.run.since, 0);
  assert.equal(isBusy(state), false);
  // Waiting for an answer is work too, though no turn's clock runs.
  stands('requires_action');
  assert.equal(state.run.state, 'requires_action');
  assert.equal(state.run.since, 0);
  assert.equal(isBusy(state), true);
  assert.deepEqual([...state.unknown], [], 'it is not one of the events nobody reads');
});

test('a session that waits for the person is at work until the answer, whatever else arrives', () => {
  const state = createState();
  feed(state, {
    type: 'control_request',
    request_id: 'a',
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' } },
  });
  assert.equal(state.run.state, 'requires_action');
  assert.equal(isBusy(state), true);
  // A message that starts does not make it "running": the question still stands.
  feed(state, { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  assert.equal(state.run.state, 'requires_action');
  // Nor does the end of a turn make it idle.
  feed(state, { type: 'result', subtype: 'success', num_turns: 1 });
  assert.equal(state.run.state, 'requires_action');
  assert.equal(state.run.since, 0);
  assert.equal(isBusy(state), true);
  // The answer does: Claude goes on.
  feed(state, { type: 'control_response', response: { subtype: 'success', request_id: 'a', response: { behavior: 'allow' } } }, 'u');
  assert.deepEqual(state.asks, []);
  assert.equal(state.run.state, 'running');
});

test('a folder nobody trusted yet: Claude Code was not started, and the state says which folder', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'session_state_changed', state: 'running' });
  feed(state, { type: 'untrusted', cwd: '/w/new' }, 'b');
  assert.equal(state.run.untrusted, '/w/new');
  assert.equal(state.run.state, 'stopped');
  assert.equal(isBusy(state), false);
  // The start that follows the person's yes forgets the question.
  feed(state, { type: 'spawn', cwd: '/w/new' }, 'b');
  assert.equal(state.run.untrusted, null);
  assert.equal(state.run.state, 'starting');
});

test('how full the context is comes from a whole message too: a pane that opens was not given the stream', () => {
  const state = createState();
  let n = 0;
  const message = (usage, { model = 'claude-x', parent = null } = {}) =>
    feed(state, {
      type: 'assistant',
      parent_tool_use_id: parent,
      message: { id: `m${(n += 1)}`, role: 'assistant', model, content: [{ type: 'text', text: 'hi' }], usage },
    });
  message({ input_tokens: 10, cache_read_input_tokens: 2000, cache_creation_input_tokens: 300, output_tokens: 99 });
  assert.equal(state.usage.context, 2310);
  message({ input_tokens: 4000 });
  assert.equal(state.usage.context, 4000);
  // A subagent's message counts its own context, not this conversation's.
  feed(state, {
    type: 'assistant',
    message: { id: 'call', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: {} }] },
  });
  message({ input_tokens: 77 }, { parent: 't1' });
  assert.equal(state.usage.context, 4000);
  // Claude Code's own words (the answer to a slash command) come with no count that
  // means anything, and a message without one leaves what is known.
  message({ input_tokens: 5 }, { model: '<synthetic>' });
  message({ input_tokens: 0, output_tokens: 3 });
  message(undefined);
  assert.equal(state.usage.context, 4000);
});
