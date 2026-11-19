// tools/test.sh node test/tests4-store.test.mjs
// Lines of mod/store.js that could be taken out with every other test still green (rows
// S09 and S15 of tools/reviews/mutations-pass3.tsv, 3Y2). Each test was seen to fail with
// its line out.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { apply, createState } from '../mod/store.js';

const feed = (state, d, k = 'c') =>
  apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const stream = (state, event) =>
  feed(state, { type: 'stream_event', parent_tool_use_id: null, event });
// What the transcript holds, in a word a row.
const held = state =>
  state.items.map(row =>
    row.kind === 'user'
      ? `user${row.slash ? ' slash' : ''}: ${row.text}`
      : row.kind
  );

// S09. A response may be closed with no word of its blocks (no content_block_stop for a
// call whose input was still coming, no `abandoned_blocks`: Claude Code before it said
// which blocks get no message). The call is then no longer among the blocks being
// written, and nothing but the process's end is left to say that it was never made.
for (const [how, last] of [
  ['Claude Code ended', state => feed(state, { type: 'exit', code: 1 }, 'b')],
  ['its daemon ended', state => feed(state, { type: 'bridge_exit' }, 'b')],
]) {
  test(`a call still being written when its response was closed without a word of it, then ${how}: it is not shown as going on`, () => {
    const state = createState();
    stream(state, { type: 'message_start', message: { id: 'm1' } });
    stream(state, {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'tool_use', id: 'w1', name: 'Write', input: {} },
    });
    stream(state, {
      type: 'content_block_delta',
      index: 0,
      delta: {
        type: 'input_json_delta',
        partial_json: '{"file_path":"/w/a.txt"',
      },
    });
    stream(state, { type: 'message_stop' });
    const call = state.tools.get('w1');
    assert.equal(call.state, 'streaming', 'until then it is being written');
    const before = call.rev;
    last(state);
    assert.equal(call.state, 'interrupted');
    assert.ok(call.rev > before, 'and its row is drawn again');
  });
}

// S15. What this pane sent is known by its own line in the log: a slash command it sent
// comes back as Claude Code's account of it, which begins with a tag, and is that
// command whatever shape the account has. (As recorded, 2.1.327 writes the account as
// one string; in parts, as a client's message is, it is still not the person's words.)
test("a slash command this pane sent is Claude Code's account of it, also when the account comes in parts", () => {
  const account =
    '<command-name>/compact</command-name>\n            <command-message>compact</command-message>\n            <command-args></command-args>';
  for (const content of [account, [{ type: 'text', text: account }]]) {
    const state = createState();
    feed(
      state,
      { type: 'user', uuid: 'u1', text: '/compact', images: [], files: [] },
      'u'
    );
    feed(state, {
      type: 'user',
      uuid: 'u1',
      isReplay: true,
      parent_tool_use_id: null,
      message: { role: 'user', content },
    });
    assert.deepEqual(held(state), ['user slash: /compact'], typeof content);
  }
});
