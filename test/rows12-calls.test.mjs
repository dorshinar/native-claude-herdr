// tools/test.sh node test/rows12-calls.test.mjs
// A call whose answer never reaches the pane kept its spinner after its turn had ended: the
// answer's line was too long to travel and the reader left it out (tail.py `left_out`:
// an error row stands where it was), or the turn was cut and nothing was said of the
// call. A turn of Claude's ends only when every call of Claude's own in it was answered
// or cut with it, so a call with no answer by then gets none: its row ends, as it reads
// once the conversation is read back (`history_end`). Not an agent's calls (an agent in
// the background works on), not a call that waits for the person, and an answer that
// does come later is taken as any other.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState, isBusy } from '../mod/store.js';

const feed = (state, d, k = 'c', t = 1000) =>
  apply(state, { s: state.seq + 1, t, k, d });
const said = (id, blocks, more = {}) => ({
  type: 'assistant',
  uuid: `a-${id}-${blocks[0]?.id ?? 'text'}`,
  message: { id, role: 'assistant', model: 'claude-x', content: blocks },
  ...more,
});
const call = (id, name = 'Bash', input = { command: 'make' }) => ({
  type: 'tool_use',
  id,
  name,
  input,
});
const answered = (id, content, more = {}) => ({
  type: 'user',
  uuid: `r-${id}`,
  message: {
    role: 'user',
    content: [{ type: 'tool_result', tool_use_id: id, content }],
  },
  ...more,
});
const LEFT_OUT = {
  type: 'error',
  text: 'One line of the log is too long to be read here (9.0 MB): it was left out.',
  left_out: 9000000,
};
const ENDED = {
  type: 'result',
  subtype: 'success',
  uuid: 'res',
  num_turns: 1,
  duration_ms: 5,
  duration_api_ms: 4,
};
const states = state =>
  [...state.tools.values()].map(row => `${row.toolId}:${row.state}`);

function working() {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', session_id: 'x' });
  feed(state, {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'running',
  });
  return state;
}

test('a line left out where a call’s answer was: the call ends with its turn, under the row that says so', () => {
  const state = working();
  feed(state, said('m1', [call('t1')]));
  feed(state, LEFT_OUT, 'b');
  feed(state, said('m2', [{ type: 'text', text: 'done' }]));
  // While the turn runs nothing is known of it.
  assert.deepEqual(states(state), ['t1:pending']);
  feed(state, ENDED);
  feed(state, {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  });
  assert.equal(isBusy(state), false);
  assert.deepEqual(states(state), ['t1:interrupted']);
  assert.deepEqual(
    state.items.map(row => row.kind),
    ['tool', 'notice', 'text', 'turn']
  );
});

test('a turn that was cut with nothing said of its calls: they end with it', () => {
  const state = working();
  feed(state, said('m1', [call('t1'), call('t2')]));
  state.run.stopping = true;
  feed(state, { ...ENDED, subtype: 'error_during_execution' });
  assert.deepEqual(states(state), ['t1:interrupted', 't2:interrupted']);
  // The steps of an agent Claude waited for end with its call.
  const agent = working();
  feed(
    agent,
    said('m1', [call('ag', 'Agent', { description: 'look', prompt: 'look' })])
  );
  feed(
    agent,
    said('s1', [call('inner', 'Read', { file_path: '/w/a' })], {
      parent_tool_use_id: 'ag',
    })
  );
  feed(agent, { ...ENDED, subtype: 'error_during_execution' });
  assert.deepEqual(states(agent), ['ag:interrupted', 'inner:interrupted']);
});

test('what works on after a turn is left alone: an agent in the background, a call that stepped aside', () => {
  const state = working();
  feed(
    state,
    said('m1', [
      call('bg', 'Agent', {
        description: 'review',
        prompt: 'review',
        run_in_background: true,
      }),
    ])
  );
  feed(
    state,
    answered('bg', 'Async agent launched.', {
      tool_use_result: {
        isAsync: true,
        agentId: 'a1',
        status: 'async_launched',
      },
    })
  );
  feed(
    state,
    said('s1', [call('inner', 'Read', { file_path: '/w/a' })], {
      parent_tool_use_id: 'bg',
    })
  );
  feed(state, said('m2', [call('web', 'WebSearch', { query: 'x' })]));
  feed(
    state,
    answered('web', '[Still running.]', {
      tool_use_result: { detachedToolCall: true },
    })
  );
  feed(state, ENDED);
  assert.deepEqual(states(state), ['bg:done', 'inner:pending', 'web:done']);
  // The agent's call is answered after the turn, as it is at any time.
  feed(state, answered('inner', 'the file', { parent_tool_use_id: 'bg' }));
  assert.deepEqual(states(state), ['bg:done', 'inner:done', 'web:done']);
});

test('an answer that comes after the end is the call’s answer all the same', () => {
  const state = working();
  feed(state, said('m1', [call('t1')]));
  feed(state, ENDED);
  assert.deepEqual(states(state), ['t1:interrupted']);
  feed(state, answered('t1', 'built'));
  assert.deepEqual(states(state), ['t1:done']);
  assert.equal(state.tools.get('t1').result.content, 'built');
});

test('not at the end of a command Claude Code carried out itself, and not a call that waits for the person', () => {
  const state = working();
  feed(state, said('m1', [call('t1')]));
  // (/cost and the like answer with an end of their own: no turn of Claude's ended.)
  feed(state, {
    type: 'result',
    subtype: 'success',
    uuid: 'local',
    num_turns: 0,
    duration_ms: 1,
  });
  assert.deepEqual(states(state), ['t1:pending']);
  const asking = working();
  feed(asking, said('m1', [call('t1'), call('t2')]));
  feed(asking, {
    type: 'control_request',
    request_id: 'q1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      tool_use_id: 't1',
      input: {},
    },
  });
  feed(asking, ENDED);
  assert.deepEqual(states(asking), ['t1:asking', 't2:interrupted']);
});
