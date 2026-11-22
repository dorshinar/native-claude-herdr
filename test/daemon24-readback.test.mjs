// 13Q2: what the daemon reads back of a slash command Claude Code ran by itself, and of
// a message stored anew (bridge.py `shown_entry`, `read_history`; test_daemon24.py
// `TheNumberAMessageWasSentUnder` holds the daemon to these lines): each is a row under
// the number it was sent under, which is what `spoken` asks. Without one the pane took
// the command for never taken, put it back into the box, and Enter ran it twice.
import assert from 'node:assert/strict';
import test from 'node:test';

import * as store from '../mod/store.js';

const COMMAND =
  '<command-name>/cost</command-name>\n            <command-message>cost</command-message>\n            <command-args></command-args>';

test('13Q2: a command and a message read back under their sent numbers are spoken of', () => {
  const state = store.createState();
  let seq = 0;
  const back = d => store.apply(state, { s: (seq += 1), t: 1, k: 'h', d });
  back({
    type: 'user',
    uuid: 'sent-1',
    timestamp: '2026-11-21T10:00:00.000Z',
    message: { role: 'user', content: COMMAND },
  });
  back({
    type: 'system',
    subtype: 'local_command',
    uuid: 's2',
    content: '<local-command-stdout>Total cost: $0.10</local-command-stdout>',
  });
  back({
    type: 'user',
    uuid: 'sent-2',
    message: { role: 'user', content: [{ type: 'text', text: 'and now this' }] },
  });
  back({
    type: 'user',
    uuid: 'sent-3',
    message: { role: 'user', content: '/nope x' },
  });
  assert.deepEqual(
    ['sent-1', 'sent-2', 'sent-3', 's1', 'fresh-2'].map(uuid => store.spoken(state, uuid)),
    [true, true, true, false, false]
  );
  assert.deepEqual(
    ['sent-1', 'sent-2', 'sent-3'].map(uuid => state.byId.get(`user:${uuid}`).text),
    ['/cost', 'and now this', '/nope x']
  );
});

// 14B2. A command that threw is stored under the other tag; live, Claude Code sends its
// words without it.
test('14B2: the output of a command that failed, read back: its words, not its tags', () => {
  const state = store.createState();
  let seq = 0;
  const back = d => store.apply(state, { s: (seq += 1), t: 1, k: 'h', d });
  back({ type: 'system', subtype: 'local_command', uuid: 's1', content: '<local-command-stderr>Error: no such thing</local-command-stderr>' });
  back({ type: 'system', subtype: 'local_command', uuid: 's2', content: '<local-command-stdout>Total cost: $0.10</local-command-stdout>' });
  assert.deepEqual(
    state.items.map(row => row.text),
    ['Error: no such thing', 'Total cost: $0.10']
  );
});

test('14Q5: a skill sent to the background, live: the note has the words alone, as when it is read back', () => {
  const tail = '\n<forked-skill-launch>{"agent":"x"}</forked-skill-launch>';
  const said = '<local-command-stdout>Running in the background as @x</local-command-stdout>';
  const live = store.createState();
  store.apply(live, {
    s: 1,
    t: 1,
    k: 'c',
    d: {
      type: 'assistant',
      local_command_run: true,
      message: { id: 'm1', model: '<synthetic>', role: 'assistant', content: [{ type: 'text', text: `Running in the background as @x${tail}` }] },
    },
  });
  const back = store.createState();
  store.apply(back, { s: 1, t: 1, k: 'h', d: { type: 'system', subtype: 'local_command', uuid: 's1', content: `${said}${tail}` } });
  assert.deepEqual(
    [live, back].map(state => state.items.map(row => row.text)),
    [['Running in the background as @x'], ['Running in the background as @x']]
  );
});
