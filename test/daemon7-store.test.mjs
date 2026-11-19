// tools/test.sh node test/daemon7-store.test.mjs
// The reducer (mod/store.js) with what the daemon says since the fourth pass's leftovers:
// what a turn cost, in the turn's own line; the folder said anew by a log that started
// over; the late result of a call that stepped aside, read from the session's file.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState } from '../mod/store.js';
import { describe } from '../mod/tools.js';

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const turns = state =>
  state.items.filter(row => row.kind === 'turn').map(row => row.cost);
const notes = state =>
  state.items.filter(row => row.kind === 'notice').map(row => row.text);
const result = (uuid, total, more = {}) => ({
  type: 'result',
  subtype: 'success',
  uuid,
  num_turns: 1,
  total_cost_usd: total,
  ...more,
});

// -- 4G4 ------------------------------------------------------------------------------------------

test("a turn's row costs what the daemon says the turn cost", () => {
  // Live, after a Claude Code was started again: the session's file said 1.2 (with what
  // the one before spent after its last turn), and the turn that follows cost 0.3.
  const live = createState();
  put(live, 'c', result('r1', 0.5, { turn_cost_usd: 0.5 }));
  put(live, 'c', result('r2', 1.0, { turn_cost_usd: 0.5 }));
  put(live, 'b', { type: 'history_end', cost: 1.2 });
  put(live, 'c', result('r3', 1.5, { turn_cost_usd: 0.3 }));
  assert.deepEqual(turns(live), [0.5, 0.5, 0.3]);
  // Read back: the same lines, with no word of the file between them. (It read 0.5.)
  const back = createState();
  put(back, 'c', result('r1', 0.5, { turn_cost_usd: 0.5 }));
  put(back, 'c', result('r2', 1.0, { turn_cost_usd: 0.5 }));
  put(back, 'c', result('r3', 1.5, { turn_cost_usd: 0.3 }));
  put(back, 'b', { type: 'history_end', cost: 1.5 });
  assert.deepEqual(turns(back), turns(live));
  assert.equal(back.usage.cost, 1.5);
});

test('the first turn read back of a long conversation costs its own, not all that came before it', () => {
  // (Of a conversation of more than six hundred entries the turns before are not read back.)
  const s = createState();
  put(s, 'c', result('r40', 57.25, { turn_cost_usd: 0.75 }));
  assert.deepEqual(turns(s), [0.75]);
  assert.equal(s.usage.cost, 57.25);
  // A command of the person's cost nothing.
  put(s, 'c', result('r-sh', 57.25, { turn_cost_usd: 0, num_turns: 0 }));
  assert.deepEqual(turns(s), [0.75, 0]);
});

test("a daemon that names no cost of the turn's own leaves it to what the session's cost grew by", () => {
  // (An older daemon's log, a recorded one.)
  const s = createState();
  put(s, 'c', result('r1', 0.5));
  put(s, 'c', result('r2', 0.75));
  assert.deepEqual(turns(s), [0.5, 0.25]);
});

// -- 4K2 ------------------------------------------------------------------------------------------

test('the folder said anew by a log that started over sets it and makes no row', () => {
  const s = createState();
  put(s, 'b', { type: 'spawn', cwd: '/w/old', home: '/home/u' });
  put(s, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    cwd: '/w/old',
    additional_directories: [],
  });
  // As they were said: rows.
  put(s, 'b', { type: 'moved', cwd: '/w/new' });
  put(s, 'b', { type: 'dirs', dirs: ['/w/more'], added: '/w/more' });
  assert.deepEqual(notes(s), [
    'Working folder is now /w/new',
    'Added /w/more as a working folder',
  ]);
  // The log starts over: the rows are read back behind their message, then the start's
  // line and the last turn's `init`, which name the folder as it was; then how it is.
  const again = createState();
  put(again, 'b', { type: 'moved', cwd: '/w/new' });
  put(again, 'b', { type: 'dirs', dirs: ['/w/more'], added: '/w/more' });
  put(again, 'b', { type: 'spawn', cwd: '/w/old', home: '/home/u' });
  put(again, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    cwd: '/w/old',
    additional_directories: [],
  });
  assert.deepEqual([again.session.cwd, again.session.dirs], ['/w/old', []]);
  put(again, 'b', { type: 'moved', cwd: '/w/new', again: true });
  put(again, 'b', { type: 'dirs', dirs: ['/w/more'], again: true });
  assert.deepEqual(
    [again.session.cwd, again.session.dirs],
    ['/w/new', ['/w/more']]
  );
  assert.deepEqual(notes(again), notes(s));
});

// -- 4G2 ------------------------------------------------------------------------------------------

const LATER = `<task-notification>
<tool-use-id>call</tool-use-id>
<task-type>tool_call</task-type>
<status>completed</status>
<summary>The WebSearch call finished; its result follows.</summary>
<result>
Web search results for query: "kit scroll position"

Links: [{"title":"ScrollHandle","url":"https://docs.rs/gpui"}]
</result>
</task-notification>`;

test('the late result of a call that stepped aside is its answer live, as the daemon reads it from the file', () => {
  const s = createState();
  put(s, 'c', {
    type: 'assistant',
    uuid: 'a1',
    parent_tool_use_id: null,
    message: {
      id: 'm1',
      role: 'assistant',
      model: 'claude-x',
      content: [
        {
          type: 'tool_use',
          id: 'call',
          name: 'WebSearch',
          input: { query: 'kit scroll position' },
        },
      ],
    },
  });
  put(s, 'c', {
    type: 'user',
    uuid: 'u1',
    parent_tool_use_id: null,
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'call',
          content: '[Still running.]',
        },
      ],
    },
    tool_use_result: { detachedToolCall: true },
  });
  const row = s.tools.get('call');
  assert.equal(
    describe(row, '/w', '/home/u').meta,
    'the result comes in a later turn'
  );
  // The daemon's line: the file's message, with no word of where it came from.
  put(s, 'c', {
    type: 'user',
    message: { role: 'user', content: LATER },
    uuid: 'late-1',
    session_id: 'S',
    from_file: true,
  });
  // (The answer is words alone here: its links are read from them, pane6-tools.test.mjs.)
  const d = describe(row, '/w', '/home/u');
  assert.equal(d.meta, '1 result');
  assert.deepEqual(d.links, [
    { title: 'ScrollHandle', url: 'https://docs.rs/gpui' },
  ]);
  assert.equal(row.state, 'done');
  assert.deepEqual(
    s.items.map(item => item.kind),
    ['tool'],
    'no note, and no message of the person'
  );
  // Read back from the file as well (the log started over): still one answer.
  put(s, 'h', {
    type: 'user',
    uuid: 'late-1',
    origin: { kind: 'task-notification', producer: 'session-task' },
    message: { role: 'user', content: LATER },
  });
  assert.deepEqual(
    s.items.map(item => item.kind),
    ['tool']
  );
});
