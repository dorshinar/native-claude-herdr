// tools/test.sh node
// What the store holds of a Claude Code is that process's own: another one, started in
// the same pane (/restart, a wake), names its commands itself.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState, reset } from '../mod/store.js';

const feed = (state, d, k = 'c') =>
  apply(state, { s: state.seq + 1, t: 1000 + state.seq, k, d });
const names = state => state.commands.map(c => c.name);
let asked = 0;
// Claude Code's hello: the daemon's request and its answer.
const hello = (state, commands) => {
  const id = `mc-${(asked += 1)}`;
  feed(
    state,
    {
      type: 'control_request',
      request_id: id,
      request: { subtype: 'initialize' },
    },
    'u'
  );
  feed(state, {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: id,
      response: {
        commands: commands.map(name => ({ name, description: '' })),
        models: [{ value: 'default' }],
      },
    },
  });
};
const changed = (state, commands) =>
  feed(state, {
    type: 'system',
    subtype: 'commands_changed',
    commands: commands.map(name => ({ name, description: '' })),
  });

test('after /restart the "/" list is the new Claude Code\'s: a command that came with it is there, one that went is gone', () => {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  hello(state, ['compact', 'old-skill']);
  assert.deepEqual(names(state), ['compact', 'old-skill']);
  // (A plugin's commands, said later by the same process.)
  changed(state, ['compact', 'old-skill', 'plugin:go']);
  // /restart: another process, which read the skills as they are now.
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  hello(state, ['compact', 'new-skill']);
  assert.deepEqual(names(state), ['compact', 'new-skill']);
  // And what it says later is taken as before.
  changed(state, ['compact', 'new-skill', 'plugin:go']);
  assert.deepEqual(names(state), ['compact', 'new-skill', 'plugin:go']);
});

test('a new conversation in the pane (/clear) keeps the list until its Claude Code names its own', () => {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  hello(state, ['compact', 'old-skill']);
  reset(state);
  assert.deepEqual(
    names(state),
    ['compact', 'old-skill'],
    'the "/" list is not empty meanwhile'
  );
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  assert.deepEqual(names(state), ['compact', 'old-skill']);
  hello(state, ['compact']);
  assert.deepEqual(names(state), ['compact']);
});

test('within one Claude Code a hello read after its later word does not take the list back', () => {
  // (A log that starts over writes each line that stands once, the hello among them: one
  // read behind the list that process said later must not be the newer word.)
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  changed(state, ['compact', 'plugin:go']);
  hello(state, ['compact']);
  assert.deepEqual(names(state), ['compact', 'plugin:go']);
});
