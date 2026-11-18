// The reducer's rules that no recorded conversation happens to reach.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { apply, applyLines, createState, reset } from '../mod/store.js';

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

test("Claude Code's own notifications are cut like a plugin's", () => {
  const state = createState();
  for (let i = 0; i < 450; i += 1) feed(state, { type: 'system', subtype: 'notification', key: `k${i}`, text: `t${i}` });
  assert.ok(state.toasts.length <= 200);
  assert.equal(state.toastsCut + state.toasts.length, 450);
  assert.equal(state.toasts.at(-1).text, 't449');
});

test('a call being typed is a changed row only when its input was read again', () => {
  const state = createState();
  const stream = (event, parent = null) => feed(state, { type: 'stream_event', parent_tool_use_id: parent, event });
  const type = (json, parent) => stream({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: json } }, parent);
  feed(state, { type: 'assistant', message: { id: 'a', role: 'assistant', content: [{ type: 'tool_use', id: 'agent', name: 'Agent', input: {} }] } });
  for (const parent of [null, 'agent']) {
    const id = parent ? 'inner' : 'outer';
    stream({ type: 'message_start', message: { id: `m-${id}` } }, parent);
    stream({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id, name: 'Write', input: {} } }, parent);
    const row = state.tools.get(id);
    const around = state.tools.get('agent');
    // Short, it is read at every piece.
    let before = row.rev;
    type('{"file_path":"/w/a.txt","content":"', parent);
    assert.equal(row.rev > before, true);
    assert.equal(row.input.file_path, '/w/a.txt');
    // A long one is read again once it grew by a twentieth: until then nothing of the row
    // changed, and neither did the agent it runs in.
    type('x'.repeat(6000), parent);
    assert.equal(row.input.content.length, 6000);
    before = [row.rev, around.rev];
    for (let i = 0; i < 5; i += 1) type('yyyyyyyyyy', parent);
    assert.deepEqual([row.rev, around.rev], before);
    assert.equal(row.input.content.length, 6000);
    type('z'.repeat(400), parent);
    assert.equal(row.rev > before[0], true);
    assert.equal(row.input.content.length, 6450);
    if (parent) assert.equal(around.rev > before[1], true);
  }
});

test('the words Claude Code puts where a turn had no answer are not an answer', () => {
  const said = (model, text) => ({ type: 'assistant', uuid: `u-${model}-${text.length}`, message: { id: `m-${model}-${text.length}`, role: 'assistant', model, content: [{ type: 'text', text }] } });
  const texts = state => state.items.filter(row => row.kind === 'text').map(row => row.text);
  for (const kind of ['c', 'h']) {
    const state = createState();
    feed(state, said('<synthetic>', 'No response requested.'), kind);
    assert.deepEqual(texts(state), [], kind);
    // Claude Code's answer to a slash command stays, and so do the same words from Claude.
    feed(state, said('<synthetic>', 'Session renamed to: x'), kind);
    feed(state, said('claude-haiku-4-5', 'No response requested.'), kind);
    assert.deepEqual(texts(state), ['Session renamed to: x', 'No response requested.'], kind);
  }
  // Recorded: read back after a `!` command, the conversation has no such line.
  const recorded = createState();
  applyLines(recorded, text('background.jsonl'));
  assert.equal(recorded.items.some(row => row.kind === 'text' && row.text === 'No response requested.'), false);
});

test('a Stop that lands as the turn ends is not the next turn\'s', () => {
  const state = createState();
  const send = uuid => feed(state, { type: 'user', uuid, text: 'go', images: [], files: [] }, 'u');
  const stop = () => feed(state, { type: 'control_request', request_id: 'i', request: { subtype: 'interrupt' } }, 'u');
  const turns = () => state.items.filter(row => row.kind === 'turn');
  feed(state, { type: 'system', subtype: 'init' });
  // Asked for while the turn runs: the working line says so, and the turn's end is an
  // interruption, not a failure.
  send('a');
  stop();
  assert.equal(state.run.stopping, true);
  feed(state, { type: 'result', subtype: 'error_during_execution', is_error: true, uuid: 'r1' });
  assert.equal(state.run.stopping, false);
  assert.deepEqual([turns()[0].interrupted, turns()[0].failed], [true, false]);
  // Asked for as the turn ends: the request lands after its result.
  send('b');
  feed(state, { type: 'result', subtype: 'success', uuid: 'r2' });
  stop();
  send('c');
  assert.equal(state.run.stopping, false);
  feed(state, { type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['boom'], uuid: 'r3' });
  assert.deepEqual([turns()[2].interrupted, turns()[2].failed, turns()[2].error], [false, true, 'boom']);
  // Asked for, and Claude Code ended instead of answering.
  send('d');
  stop();
  feed(state, { type: 'exit', code: 1 }, 'b');
  assert.equal(state.run.stopping, false);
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
