// The reducer (mod/store.js) after the fourth pass of the reviews: a message typed ahead
// that a new conversation gave back, why Claude Code was put to sleep, the one size of
// the context, an agent's step whose call has no row, what a conversation read back from
// its file says as it said live.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, applyLines, createState, isBusy, lastOf } from '../mod/store.js';

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const line = (k, d) => JSON.stringify({ s: (seq += 1), t: 1000 + seq, k, d });
const stream = (event, parent = null) => ({
  type: 'stream_event',
  parent_tool_use_id: parent,
  event,
});
const INIT = {
  type: 'system',
  subtype: 'init',
  session_id: 'S',
  model: 'claude-x',
};
const started = () => {
  const state = createState();
  put(state, 'c', INIT);
  return state;
};
const notes = state =>
  state.items.filter(row => row.kind === 'notice').map(row => row.text);

// -- 4D1 ------------------------------------------------------------------------------------------

test('a message typed ahead that /clear gave back is still for the box when both came in one read', () => {
  // The daemon tells Claude Code to give back what waits (`cancelled`) before it ends it
  // for a new conversation: the box takes the words out at the next frame. With the
  // `cancelled` and the new conversation's first line in one read (a hidden tab, a slow
  // link) there was no frame in between, and the words were in no box and in no turn.
  const s = started();
  const log = [
    line('c', stream({ type: 'message_start', message: { id: 'busy' } })),
    line('u', {
      type: 'user',
      uuid: 'ahead',
      text: 'and then run the tests',
      images: [],
      files: [],
    }),
    line('c', {
      type: 'command_lifecycle',
      command_uuid: 'ahead',
      state: 'queued',
    }),
    line('c', {
      type: 'command_lifecycle',
      command_uuid: 'ahead',
      state: 'cancelled',
    }),
    line('b', { type: 'exit', code: 0 }),
    line('b', { type: 'reset', resume: null, reason: 'clear' }),
    line('b', { type: 'spawn', cwd: '/w' }),
  ];
  applyLines(s, log.join('\n'));
  assert.deepEqual(
    s.returned.map(r => [r.uuid, r.text, r.reason]),
    [['ahead', 'and then run the tests', 'cancelled']]
  );
  // Nothing else of the old conversation is kept with it.
  assert.deepEqual([s.items.length, s.queue.length], [0, 0]);
});

// -- 4W5 ------------------------------------------------------------------------------------------

const reaped = more => {
  const s = started();
  put(s, 'b', {
    type: 'reaped',
    quiet_s: 86401,
    background: 0,
    scheduled: false,
    ...more,
  });
  return s;
};

test('a conversation stopped because nobody looked for a day says so, whatever it was at', () => {
  // (A card left over a weekend came back as "asleep" with no reason.)
  const s = reaped({});
  assert.deepEqual(notes(s), [
    'Claude Code was stopped: nobody had looked for a day.',
  ]);
  assert.equal(s.run.state, 'stopped');
  // What ended with it is said behind that, in days and not in minutes.
  assert.deepEqual(notes(reaped({ background: 2 })), [
    'Claude Code was stopped: nobody had looked for a day. 2 background tasks ended with it.',
  ]);
  assert.deepEqual(notes(reaped({ scheduled: true })), [
    'Claude Code was stopped: nobody had looked for a day. Its schedule ended with it.',
  ]);
});

test('a conversation at rest that was put to sleep after its half hour says nothing', () => {
  // (Nothing ended with it: the next message wakes it. A line at every sleep would be noise.)
  for (const quiet_s of [301, 1801])
    assert.deepEqual(notes(reaped({ quiet_s })), [], String(quiet_s));
});

// -- 4P1 ------------------------------------------------------------------------------------------

const RESULT = {
  type: 'result',
  subtype: 'success',
  num_turns: 1,
  duration_api_ms: 10,
  modelUsage: { 'claude-x': { contextWindow: 1000000 } },
};
const context = (totalTokens, maxTokens) => ({ type: 'context', totalTokens, maxTokens });

test('the context meter has one size, the one Claude Code compacts at, before and after a turn', () => {
  // (The person saw "of 600k" until a turn ended, then "of 1M": the model's own window,
  // which a turn's end names, against the size `get_context_usage` gives.)
  const lines = [
    line('b', context(30000, 600000)), // a conversation picked up again
    line('c', RESULT),
    line('b', context(41000, 600000)), // asked at the turn's end
    line('c', RESULT),
  ];
  const s = started();
  const seen = [];
  for (const one of lines) {
    applyLines(s, one);
    seen.push(s.usage.window);
  }
  assert.deepEqual(seen, [600000, 600000, 600000, 600000]);
  // Claude Code's number changes (another model, a window set in the settings): the note says so.
  put(s, 'b', context(41000, 200000));
  assert.equal(s.usage.window, 200000);
  // A pane that opens on the same log later says the same.
  const later = started();
  applyLines(later, lines.join('\n'));
  assert.equal(later.usage.window, 600000);
});

test("a turn's end names the size only where Claude Code has said none", () => {
  // (An older daemon's log, or a Claude Code that did not answer.)
  const s = started();
  put(s, 'c', RESULT);
  assert.equal(s.usage.window, 1000000);
  put(s, 'b', context(41000, 600000));
  assert.equal(s.usage.window, 600000);
  // How full it is stays the turn's own count once a turn has ended.
  put(s, 'c', {
    type: 'assistant',
    message: { id: 'm1', role: 'assistant', model: 'claude-x', usage: { input_tokens: 50000 }, content: [] },
  });
  put(s, 'b', context(41000, 600000));
  assert.equal(s.usage.context, 50000);
});

// -- 4Q1 ------------------------------------------------------------------------------------------

const said = (id, content, parent = null) => ({
  type: 'assistant',
  parent_tool_use_id: parent,
  message: { id, role: 'assistant', model: 'claude-x', content },
});
const STEP = [
  { type: 'thinking', thinking: 'Where to look?' },
  { type: 'text', text: 'An agent wrote this.' },
  { type: 'tool_use', id: 'toolu_in', name: 'Bash', input: { command: 'ls' } },
];

test("an agent's step whose call has no row is not put among the conversation's own rows", () => {
  // Of a long conversation the last six hundred entries are read back: an agent whose call
  // is before them is known by its steps alone. They stood under the last answer as if
  // Claude had written them: find and "copy last answer" read them.
  const s = started();
  put(s, 'c', said('m1', [{ type: 'text', text: 'The answer.' }]));
  const rows = s.items.length;
  // Read back from the agent's own file, and as a running agent's are forwarded.
  put(s, 'h', said('ag1', STEP, 'toolu_gone'));
  put(s, 'c', said('ag2', STEP, 'toolu_gone'));
  put(s, 'c', stream({ type: 'message_start', message: { id: 'ag3' } }, 'toolu_gone'));
  put(s, 'c', stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, 'toolu_gone'));
  put(s, 'c', stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'more' } }, 'toolu_gone'));
  put(s, 'c', stream({ type: 'content_block_stop', index: 0 }, 'toolu_gone'));
  put(s, 'c', stream({ type: 'message_stop' }, 'toolu_gone'));
  assert.equal(s.items.length, rows);
  assert.equal(lastOf(s, 'text').text, 'The answer.');
  assert.equal(s.tools.has('toolu_in'), false);
  assert.equal(s.live.has('toolu_gone'), false);
});

test("an agent's steps under a call that has a row stand under it, as ever", () => {
  const s = started();
  put(s, 'c', said('m1', [{ type: 'tool_use', id: 'toolu_agent', name: 'Agent', input: { prompt: 'Look' } }]));
  const rows = s.items.length;
  put(s, 'h', said('ag1', STEP, 'toolu_agent'));
  put(s, 'c', stream({ type: 'message_start', message: { id: 'ag3' } }, 'toolu_agent'));
  put(s, 'c', stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, 'toolu_agent'));
  put(s, 'c', stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'more' } }, 'toolu_agent'));
  assert.equal(s.items.length, rows);
  assert.deepEqual(
    s.tools.get('toolu_agent').children.map(row => [row.kind, row.text ?? row.name]),
    [
      ['thinking', 'Where to look?'],
      ['text', 'An agent wrote this.'],
      ['tool', 'Bash'],
      ['text', 'more'],
    ]
  );
  // (An agent's own agent: under the inner call's row.)
  put(s, 'h', said('ag4', [{ type: 'text', text: 'deeper' }], 'toolu_in'));
  assert.deepEqual(
    s.tools.get('toolu_in').children.map(row => row.text),
    ['deeper']
  );
});

// -- 4Q5 ------------------------------------------------------------------------------------------

const fromFile = (uuid, content) => ({ type: 'user', uuid, message: { role: 'user', content } });

test('a "!" command read back from the file says how it ended, as it did live', () => {
  // The file has what the command printed and not how it ended: the daemon says that
  // again behind it (`bash_done` without the output, which the file has).
  const s = started();
  put(s, 'h', fromFile('sh1', '<bash-input>make test</bash-input>'));
  put(s, 'h', fromFile('out1', '<bash-stdout>2 failed</bash-stdout><bash-stderr>make: *** [test] Error 2</bash-stderr>'));
  put(s, 'b', { type: 'bash_done', out: 'out1', code: 2, ms: 1300 });
  const row = s.byId.get('bash:out1');
  assert.deepEqual(
    [row.stdout, row.stderr, row.code, row.ms, Boolean(row.running)],
    ['2 failed', 'make: *** [test] Error 2', 2, 1300, false]
  );
  // Live it says what the command printed too, as ever.
  const live = started();
  put(live, 'u', { type: 'bash', uuid: 'sh2', out: 'out2', command: 'true' });
  put(live, 'b', { type: 'bash_done', uuid: 'sh2', out: 'out2', stdout: 'fine', stderr: '', code: 0, ms: 5 });
  const done = live.byId.get('bash:out2');
  assert.deepEqual([done.stdout, done.stderr, done.code, done.running], ['fine', '', 0, false]);
});

const INTERRUPTED = fromFile('int1', [{ type: 'text', text: '[Request interrupted by user]' }]);
const shows = (state, id) => {
  const row = state.byId.get(id);
  return row.forMessage ? 'Stopped for the message sent now' : 'Interrupted';
};

test('a turn that was cut for a message sent now says so when it is read back from the file', () => {
  // (Live the answer to Send now says it; the file has only "[Request interrupted by user]".)
  const s = started();
  put(s, 'h', INTERRUPTED);
  assert.equal(shows(s, 'int:int1'), 'Interrupted');
  const rev = s.byId.get('int:int1').rev;
  put(s, 'b', { type: 'for_message', uuid: 'int1' });
  assert.equal(shows(s, 'int:int1'), 'Stopped for the message sent now');
  assert.ok(s.byId.get('int:int1').rev > rev); // (its view is drawn again)
  // A note about a line that is not among the rows changes nothing.
  put(s, 'b', { type: 'for_message', uuid: 'nowhere' });
  // Live, where the answer said it already, the daemon's note says nothing new.
  const live = started();
  put(live, 'c', stream({ type: 'message_start', message: { id: 'busy' } }));
  put(live, 'c', {
    type: 'control_response',
    response: { subtype: 'success', request_id: 'r1', response: { send_now: 'stopped', still_queued: [] } },
  });
  put(live, 'c', { ...INTERRUPTED, uuid: 'int2' });
  put(live, 'b', { type: 'for_message', uuid: 'int2' });
  assert.equal(shows(live, 'int:int2'), 'Stopped for the message sent now');
});

// -- 4P2 (the pane's side) ------------------------------------------------------------------------

const state = word => ({ type: 'system', subtype: 'session_state_changed', state: word });
const asksFor = id => ({
  type: 'control_request',
  request_id: id,
  request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'make' } },
});
const allowed = id => ({
  type: 'control_response',
  response: { subtype: 'success', request_id: id, response: { behavior: 'allow' } },
});
const DONE = { type: 'result', subtype: 'success', num_turns: 1, duration_api_ms: 10 };
const stands = s => [s.run.state, isBusy(s)];

// A turn that left an agent running in the background: its `result`, and no `idle`.
const leftAnAgent = () => {
  const s = started();
  put(s, 'u', { type: 'user', uuid: 'u1', text: 'start an agent', images: [], files: [] });
  put(s, 'c', state('running'));
  put(s, 'c', stream({ type: 'message_start', message: { id: 'm1' } }));
  put(s, 'c', DONE);
  return s;
};

test("a question of a background agent's, answered after the turn, starts no turn", () => {
  // Claude Code says `requires_action` for the agent's question and `running` once it is
  // answered: the agent runs on, the conversation's turn stays over. (The pane said
  // "Working", with its clock, for as long as the agent took.)
  const s = leftAnAgent();
  assert.deepEqual(stands(s), ['idle', false]);
  put(s, 'c', state('requires_action'));
  put(s, 'c', asksFor('q1'));
  assert.deepEqual(stands(s), ['requires_action', true]);
  put(s, 'u', allowed('q1'));
  assert.deepEqual(stands(s), ['idle', false]);
  put(s, 'c', state('running'));
  assert.deepEqual([...stands(s), s.run.since], ['idle', false, 0]);
  // The agent is done: Claude Code begins a turn by itself to say so, and then rests.
  put(s, 'c', { type: 'system', subtype: 'status', status: 'requesting' });
  assert.deepEqual(stands(s), ['running', true]);
  put(s, 'c', DONE);
  put(s, 'c', state('idle'));
  assert.deepEqual(stands(s), ['idle', false]);
});

test('a question answered while a turn runs leaves the turn running, as ever', () => {
  const s = started();
  put(s, 'u', { type: 'user', uuid: 'u1', text: 'run make', images: [], files: [] });
  put(s, 'c', state('running'));
  put(s, 'c', stream({ type: 'message_start', message: { id: 'm1' } }));
  put(s, 'c', state('requires_action'));
  put(s, 'c', asksFor('q1'));
  put(s, 'u', allowed('q1'));
  assert.deepEqual(stands(s), ['running', true]);
  put(s, 'c', state('running'));
  assert.deepEqual(stands(s), ['running', true]);
});

test('Claude Code that rested and says that it runs has begun a turn, as ever', () => {
  // (A turn nobody typed: a schedule, a watch that saw something.)
  const s = leftAnAgent();
  put(s, 'c', state('idle'));
  put(s, 'c', state('running'));
  assert.deepEqual(stands(s), ['running', true]);
  // And one that has said nothing of its state yet (a log that begins in a turn).
  const fresh = started();
  put(fresh, 'c', state('running'));
  assert.deepEqual(stands(fresh), ['running', true]);
});
