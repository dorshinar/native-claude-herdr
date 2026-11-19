// The reducer (mod/store.js) where one broken line used to leave the tests green
// (tools/reviews/mutations-pass3.tsv): what is logged twice, what is not the person's to
// answer, what a conversation that starts over begins without, a message taken back.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState, reopenAsk } from '../mod/store.js';

let seq = 0;
const put = (state, k, d) => apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const stream = (event, parent = null) => ({ type: 'stream_event', parent_tool_use_id: parent, event });
const INIT = { type: 'system', subtype: 'init', session_id: 'S', model: 'm' };
const started = () => {
  const state = createState();
  put(state, 'c', INIT);
  return state;
};
const WORKING = stream({ type: 'message_start', message: { id: 'busy' } });
const request = (id, more) => ({
  type: 'control_request',
  request_id: id,
  request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'make' }, ...more },
});
const texts = state => state.items.filter(row => row.kind === 'text').map(row => row.text);

test('a message of the person that the log holds twice is shown once, at rest and while Claude works', () => {
  const said = { type: 'user', uuid: 'U1', text: 'run the tests' };
  const idle = started();
  put(idle, 'u', said);
  put(idle, 'u', said);
  assert.deepEqual(
    idle.items.filter(row => row.kind === 'user').map(row => row.text),
    ['run the tests']
  );
  const busy = started();
  put(busy, 'c', WORKING);
  put(busy, 'u', said);
  put(busy, 'u', said);
  assert.deepEqual(
    busy.queue.map(q => q.uuid),
    ['U1']
  );
});

test('a question that the log holds twice is one card', () => {
  const s = started();
  put(s, 'c', request('q1'));
  put(s, 'c', request('q1'));
  assert.deepEqual(
    s.asks.map(a => a.id),
    ['q1']
  );
});

test("what Claude Code asks of the host's hooks and MCP servers is no card: it is not the person's to answer", () => {
  const s = started();
  put(s, 'c', WORKING);
  for (const subtype of ['hook_callback', 'mcp_message'])
    put(s, 'c', { type: 'control_request', request_id: `r-${subtype}`, request: { subtype, callback_id: 'c' } });
  assert.deepEqual(s.asks, []);
  assert.equal(s.run.state === 'requires_action', false);
  assert.equal(s.waiting.size, 0);
});

test('an answer to a request this log never showed says nothing of the session, unless it is plainly the first one', () => {
  const answer = response => ({
    type: 'control_response',
    response: { subtype: 'success', request_id: `unseen-${seq}`, response },
  });
  const s = started();
  // A sheet's question, asked by another pane of the slot: it shares field names.
  put(s, 'c', answer({ current_permission_mode: 'bypassPermissions', models: [{ value: 'x' }], account: { email: 'a@b' } }));
  assert.deepEqual([s.session.mode ?? null, s.models ?? [], s.session.account ?? null], [null, [], null]);
  // The session's own first answer, from a log older than the request's line.
  put(s, 'c', answer({ commands: [{ name: 'compact' }], models: [{ value: 'opus' }], current_permission_mode: 'plan' }));
  assert.deepEqual([s.session.mode, s.models.map(m => m.value), s.commands.map(c => c.name)], ['plan', ['opus'], ['compact']]);
});

test('a card put back over a call that already has its result leaves the call as it ended', () => {
  const s = started();
  put(s, 'c', {
    type: 'assistant',
    uuid: 'A1',
    message: { id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'make' } }] },
  });
  put(s, 'c', request('q1', { tool_use_id: 'toolu_1' }));
  const [ask] = s.asks;
  const tool = s.tools.get('toolu_1');
  assert.equal(tool.state, 'asking');
  // Answered, and the call ran; the answer's reply was lost, so the pane puts the card back.
  s.asks = [];
  tool.state = 'done';
  tool.result = { text: 'ok' };
  assert.equal(reopenAsk(s, ask), true);
  assert.equal(tool.state, 'done');
  // One that has not run waits again.
  tool.result = null;
  tool.state = 'running';
  assert.equal(reopenAsk(s, ask), true);
  assert.equal(tool.state, 'asking');
});

test('a call whose input was still being written when the daemon ended is over', () => {
  const s = started();
  put(s, 'c', stream({ type: 'message_start', message: { id: 'm1' } }));
  put(s, 'c', stream({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: {} } }));
  assert.equal(s.tools.get('toolu_1').state, 'streaming');
  put(s, 'b', { type: 'bridge_exit' });
  assert.equal(s.tools.get('toolu_1').state, 'interrupted');
});

test('of the messages given back to the box the last twenty are kept, of the requests seen the last two hundred', () => {
  const s = started();
  put(s, 'c', WORKING);
  for (let n = 1; n <= 25; n += 1) put(s, 'u', { type: 'user', uuid: `U${n}`, text: `m${n}` });
  assert.equal(s.queue.length, 25);
  put(s, 'b', { type: 'bridge_exit' });
  assert.equal(s.returned.length, 20);
  assert.deepEqual([s.returned[0].text, s.returned[19].text], ['m6', 'm25']);
  for (let n = 1; n <= 205; n += 1)
    put(s, 'u', { type: 'control_request', request_id: `r${n}`, request: { subtype: 'get_settings' } });
  assert.equal(s.requests.size, 200);
  assert.deepEqual([s.requests.has('r5'), s.requests.has('r6'), s.requests.has('r205')], [false, true, true]);
});

test('a conversation Claude Code starts over begins without the old checklist and with an empty context', () => {
  const s = started();
  put(s, 'c', {
    type: 'assistant',
    uuid: 'A1',
    message: {
      id: 'm1',
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'toolu_1', name: 'TodoWrite', input: { todos: [{ content: 'ship it', status: 'pending', activeForm: 'Shipping' }] } }],
    },
  });
  assert.equal(s.todos.length, 1);
  s.usage.context = 150000;
  put(s, 'c', { type: 'conversation_reset', trigger: 'clear', new_conversation_id: 'N' });
  assert.deepEqual([s.todos, s.usage.context, s.session.id, s.tools.size], [null, 0, 'N', 0]);
});

// -- a message Claude Code takes back (tombstone) -------------------------------------------------

const whole = (uuid, id, text, parent = null) => ({
  type: 'assistant',
  uuid,
  parent_tool_use_id: parent,
  message: { id, role: 'assistant', content: [{ type: 'text', text }] },
});
const taken = (uuid, id) => ({ type: 'tombstone', message: { uuid, message: { id } } });
const streamed = (state, id, text) => {
  put(state, 'c', stream({ type: 'message_start', message: { id } }));
  put(state, 'c', stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }));
  put(state, 'c', stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }));
};

test('an answer taken back and given again under the same id is one row, from its first block', () => {
  const s = started();
  put(s, 'c', whole('A1', 'm1', 'a first try'));
  assert.deepEqual(texts(s), ['a first try']);
  put(s, 'c', taken('A1', 'm1'));
  assert.deepEqual(texts(s), []);
  // It comes again: streamed, then whole.
  streamed(s, 'm1', 'the ans');
  assert.deepEqual(texts(s), ['the ans']);
  put(s, 'c', whole('A2', 'm1', 'the answer'));
  assert.deepEqual(texts(s), ['the answer']);
  assert.deepEqual(
    s.items.filter(row => row.kind === 'text').map(row => row.id),
    ['m1:0']
  );
});

test('what was only streamed of an answer that is taken back leaves, and what streams next starts clean', () => {
  const s = started();
  streamed(s, 'm1', 'half an ans');
  put(s, 'c', taken(null, 'm1'));
  assert.deepEqual(texts(s), []);
  for (const live of s.live.values()) assert.deepEqual([live.messageId, live.blocks.size], [null, 0]);
  // More of the same block arrives late: there is no row for it to land in.
  put(s, 'c', stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'wer' } }));
  assert.deepEqual(texts(s).filter(text => text.includes('half')), []);
});

test("a subagent's message that is taken back leaves the agent's row too", () => {
  const s = started();
  put(s, 'c', {
    type: 'assistant',
    uuid: 'A1',
    message: { id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_t', name: 'Task', input: { description: 'd', prompt: 'p' } }] },
  });
  put(s, 'c', whole('K1', 'k1', 'the agent says', 'toolu_t'));
  put(s, 'c', whole('K2', 'k2', 'and goes on', 'toolu_t'));
  const agent = s.tools.get('toolu_t');
  assert.deepEqual(
    agent.children.map(row => row.text),
    ['the agent says', 'and goes on']
  );
  put(s, 'c', taken('K1', 'k1'));
  assert.deepEqual(
    agent.children.map(row => row.text),
    ['and goes on']
  );
});
