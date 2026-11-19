// tools/test.sh node test/rows5-tools.test.mjs
// A call that stepped aside for a message the person sent now. Claude Code answers it at
// once with a note for Claude and `tool_use_result: { detachedToolCall: true }` in the
// place of what the tool found (today a search or a fetch): the call goes on, and its
// result reaches Claude in a later turn.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bodyParts } from '../mod/rowparts.js';
import { apply, createState } from '../mod/store.js';
import { describe } from '../mod/tools.js';

const NOTE = 'This call is still running in the background. Its result will be delivered in a later turn.';
// (Not "still running": live, nothing tells the pane when the result came, and the row
// would say so for good.)
const STILL = 'the result comes in a later turn';

// The row of a call answered so, as the store makes it from the wire.
function steppedAside(name, input) {
  const state = createState();
  let seq = 0;
  const said = d => apply(state, { s: (seq += 1), t: 1000 + seq, k: 'c', d });
  said({
    type: 'assistant',
    uuid: 'a1',
    parent_tool_use_id: null,
    message: { id: 'm1', role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id: 'call', name, input }] },
  });
  said({
    type: 'user',
    uuid: 'u1',
    parent_tool_use_id: null,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call', content: NOTE }] },
    tool_use_result: { detachedToolCall: true },
  });
  return state.tools.get('call');
}
const shown = row => {
  const d = describe(row, '/w', '/home/u');
  return { d, body: bodyParts(row, d, 'k-tool').parts.map(part => part.text) };
};

test('4P4 a search that stepped aside says that its result comes later, not "no results", and shows what it was told', () => {
  const { d, body } = shown(steppedAside('WebSearch', { query: 'kit scroll position' }));
  assert.equal(d.meta, STILL);
  assert.equal(d.detail, 'kit scroll position');
  assert.deepEqual(body, [NOTE]);
});

test('4P4 so does a fetch, and any other call answered that way', () => {
  const fetch = shown(steppedAside('WebFetch', { url: 'https://example.com/a', prompt: 'What is it?' }));
  assert.equal(fetch.d.meta, STILL);
  assert.deepEqual(fetch.body, [NOTE]);
  // A tool of a plugin, which shows its input and its answer.
  const other = shown(steppedAside('mcp__docs__search', { query: 'x' }));
  assert.equal(other.d.meta, STILL);
  assert.ok(other.body.includes(NOTE));
  // A search whose answer has to be read from its words is not read from this note.
  const glob = shown(steppedAside('Glob', { pattern: '**/*.md' }));
  assert.equal(glob.d.meta, STILL);
  assert.deepEqual(glob.d.list, []);
});

test('4P4 a search that found nothing still says so', () => {
  const row = steppedAside('WebSearch', { query: 'x' });
  row.result.structured = { query: 'x', results: ['Nothing came up.'], durationSeconds: 1 };
  const { d, body } = shown(row);
  assert.equal(d.meta, 'no results');
  assert.deepEqual(body, ['Nothing came up.']);
});

// The result itself reaches Claude later as news of a task that names the call (seen in
// a session's file, 2.1.328; nothing of it is sent live).
const LATER = `<task-notification>
<tool-use-id>call</tool-use-id>
<task-type>tool_call</task-type>
<status>completed</status>
<summary>The WebSearch call finished; its result follows. Carry on from it as if the tool had just returned: do not announce a notification or a background task.</summary>
<result>
Web search results for query: "kit scroll position"

Links: [{"title":"ScrollHandle","url":"https://docs.rs/gpui"}]
</result>
</task-notification>`;

test('4P4 read back, the result that came later is the call\'s answer, and no news of a task', () => {
  const row = steppedAside('WebSearch', { query: 'kit scroll position' });
  const state = createState();
  state.tools.set('call', row);
  state.items.push(row);
  apply(state, {
    s: 9,
    t: 9000,
    k: 'h',
    d: {
      type: 'user',
      uuid: 'u2',
      origin: { kind: 'task-notification', producer: 'session-task' },
      message: { role: 'user', content: LATER },
    },
  });
  assert.deepEqual(
    state.items.map(item => item.kind),
    ['tool'],
    'no note, no message of the person'
  );
  // (The answer is words alone here: its links are read from them, pane6-tools.test.mjs.)
  const { d } = shown(row);
  assert.equal(d.meta, '1 result');
  assert.deepEqual(d.links, [{ title: 'ScrollHandle', url: 'https://docs.rs/gpui' }]);
  assert.equal(row.state, 'done');
  // News of a task that names no call of the conversation says nothing either.
  apply(state, {
    s: 10,
    t: 9500,
    k: 'h',
    d: {
      type: 'user',
      uuid: 'u3',
      origin: { kind: 'task-notification', producer: 'session-task' },
      message: { role: 'user', content: LATER.replace('>call<', '>gone<') },
    },
  });
  assert.deepEqual(state.items.map(item => item.kind), ['tool']);
});

// 5M3
test('a result that came later and failed is the call\'s error: its row says so, and does not read as an answer that worked', () => {
  const told = (status, result) => `<task-notification>
<tool-use-id>call</tool-use-id>
<task-type>tool_call</task-type>
<status>${status}</status>
<summary>The WebFetch call ${status}.</summary>
<result>
${result}
</result>
</task-notification>`;
  for (const [status, result, state, isError] of [
    ['failed', 'Request failed with status code 503', 'error', true],
    ['completed', 'It is a page about scroll handles.', 'done', false],
  ]) {
    const row = steppedAside('WebFetch', { url: 'https://example.com/a', prompt: 'What is it?' });
    const s = createState();
    s.tools.set('call', row);
    s.items.push(row);
    apply(s, {
      s: 9,
      t: 9000,
      k: 'h',
      d: {
        type: 'user',
        uuid: 'u2',
        origin: { kind: 'task-notification', producer: 'session-task' },
        message: { role: 'user', content: told(status, result) },
      },
    });
    assert.equal(row.state, state, status);
    assert.deepEqual(row.result, { content: result, isError, structured: null }, status);
    assert.deepEqual(s.items.map(item => item.kind), ['tool'], status);
  }
});
