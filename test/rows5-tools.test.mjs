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
const STILL = 'still running: the result comes later';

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

test('4P4 a search that stepped aside reads "still running", not "no results", and shows what it was told', () => {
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
