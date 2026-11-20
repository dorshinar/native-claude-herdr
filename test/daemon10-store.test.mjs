// tools/test.sh node test/daemon10-store.test.mjs
// The reducer (mod/store.js) with what the daemon says since the fifth pass's leftovers:
// a loop that stopped with the Claude Code that had its next wake-up.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState } from '../mod/store.js';

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const notices = state => state.items.filter(row => row.kind === 'notice');
const notes = state => notices(state).map(row => row.text);

// -- 5V1 ------------------------------------------------------------------------------------------

const LOST =
  'The loop stopped: its next wake-up was lost when Claude Code stopped or was restarted. To start it again, send';

test('a loop that stopped with its Claude Code is said in the conversation, with the command that starts it again', () => {
  const s = createState();
  put(s, 'b', { type: 'exit', code: 0 });
  put(s, 'b', {
    type: 'loop_lost',
    due: 1795119000000,
    prompt: '/loop check the deploy',
  });
  assert.deepEqual(notes(s), [`${LOST}: /loop check the deploy`]);
  const [row] = notices(s);
  assert.deepEqual([row.level, row.subtype], ['warning', 'loop']);
  // It says nothing of how Claude Code stands: asleep stays asleep.
  assert.equal(s.run.state, 'exited');
});

test('read back behind its message it is one row there, and the log said anew does not double it', () => {
  const s = createState();
  const line = { type: 'loop_lost', due: 5, prompt: '/loop check' };
  put(s, 'b', line);
  put(s, 'b', { type: 'reset', resume: 'S' });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 1 });
  put(s, 'h', {
    type: 'assistant',
    uuid: 'a1',
    message: {
      id: 'm1',
      role: 'assistant',
      content: [{ type: 'text', text: 'tick' }],
    },
  });
  put(s, 'b', line);
  put(s, 'b', { type: 'history_end', session_id: 'S' });
  assert.deepEqual(
    s.items.map(row => row.kind),
    ['text', 'notice']
  );
  assert.deepEqual(notes(s), [`${LOST}: /loop check`]);
});

test("a command that is not the loop's own line, or too long to read in a row, is not named", () => {
  const said = prompt => {
    const s = createState();
    put(s, 'b', { type: 'loop_lost', due: 5, prompt });
    return notes(s)[0];
  };
  const plain = `${LOST} its /loop command again.`;
  // No command known (an older call, a daemon that read none), or something that is no text.
  assert.equal(said(null), plain);
  assert.equal(said(undefined), plain);
  assert.equal(said(['/loop x']), plain);
  // Not a /loop line: sending it would run it once and start no loop.
  assert.equal(said('check the deploy'), plain);
  assert.equal(said('/looping check'), plain);
  assert.equal(said('<<autonomous-loop-dynamic>>'), plain);
  // The bare command is one.
  assert.equal(said('/loop'), `${LOST}: /loop`);
  // Long, or of several lines: the row would be a page, and cut it would not be the command.
  assert.equal(said(`/loop ${'x'.repeat(200)}`), plain);
  assert.equal(
    said(`/loop ${'x'.repeat(194)}`),
    `${LOST}: /loop ${'x'.repeat(194)}`
  );
  assert.equal(said('/loop check\nthe deploy'), plain);
  // Characters that do not show are written out, as everywhere a row names what Claude wrote.
  assert.equal(said('/loop a‮b'), `${LOST}: /loop a\\u{202E}b`);
});

// -- 5B6 ------------------------------------------------------------------------------------------

// What the daemon writes of a string longer than `limit` (bridge.py `shrink`).
const shrunk = (text, limit = 60000) =>
  text.length > limit
    ? `${text.slice(0, limit / 2)}\n… [${text.length - limit} characters cut] …\n${text.slice(-limit / 2)}`
    : text;
const LONG = Array.from({ length: 4000 }, (_, i) => `line ${i} of a pasted log`).join('\n');
const MESSAGE_CUT =
  'This message is shown cut: about 43k characters are missing from its middle. Claude has all of it: the arrow under the message, then "Restore conversation", brings it back whole.';
const ANSWER_CUT =
  "This answer is shown cut: about 43k characters are missing from its middle. The conversation's file on Claude's machine has all of it.";
const kinds = state => state.items.map(row => row.kind);
const sent = (uuid, text) => ({ type: 'user', uuid, text, images: [], files: [] });
const echoed = (uuid, text) => ({
  type: 'user',
  uuid,
  isReplay: true,
  message: { role: 'user', content: [{ type: 'text', text }] },
});
const answered = (id, text) => ({
  type: 'assistant',
  uuid: `a-${id}`,
  message: { id, role: 'assistant', model: 'claude-x', content: [{ type: 'text', text }] },
});

test('the words of a message the log has whole make a whole row, live and waiting, and go back to the box whole', () => {
  // (As the daemon writes them now: bridge.py `Said`. 102,889 characters here.)
  assert.equal(LONG.length > 90000, true);
  const s = createState();
  put(s, 'u', sent('u1', LONG));
  put(s, 'c', echoed('u1', LONG));
  put(s, 'c', answered('m1', LONG));
  assert.deepEqual(kinds(s), ['user', 'text']);
  assert.deepEqual(
    s.items.map(row => row.text.length),
    [LONG.length, LONG.length]
  );
  // One that waits behind the turn, and a Stop gives it back: in any pane's box, whole.
  put(s, 'u', sent('u2', LONG));
  assert.equal(s.queue.length, 1);
  put(s, 'b', { type: 'exit', code: 0 });
  assert.deepEqual(
    s.returned.map(r => [r.uuid, r.text.length]),
    [['u2', LONG.length]]
  );
  assert.deepEqual(notes(s), []);
});

test("a person's message that still comes cut says so under its row, once", () => {
  // (A log an older helper wrote, or a message of more than half a million characters.)
  const cut = shrunk(LONG);
  const live = createState();
  put(live, 'u', sent('u1', cut));
  assert.deepEqual(kinds(live), ['user', 'notice']);
  assert.deepEqual(notes(live), [MESSAGE_CUT]);
  // (Its line is the row's own, by name: one for a row, whatever is said of the row again.)
  assert.deepEqual(
    [notices(live)[0].id, notices(live)[0].level, notices(live)[0].subtype],
    ['cut:user:u1', 'warning', 'cut']
  );
  // Claude Code says the message again as a turn takes it in: the same row, no second line.
  put(live, 'c', echoed('u1', cut));
  assert.deepEqual(kinds(live), ['user', 'notice']);
  // Read back from the session's file (16,000 characters of it, by an older helper).
  const back = createState();
  put(back, 'h', { type: 'user', uuid: 'u1', message: { role: 'user', content: shrunk(LONG, 16000) } });
  assert.deepEqual(kinds(back), ['user', 'notice']);
  assert.match(notes(back)[0], /^This message is shown cut: about 87k characters are missing/);
  // One that waited: said where its row comes to stand, not while it waits.
  const waited = createState();
  put(waited, 'c', { type: 'system', subtype: 'session_state_changed', state: 'running' });
  put(waited, 'u', sent('u1', 'first'));
  put(waited, 'u', sent('u2', cut));
  assert.deepEqual(notes(waited), []);
  put(waited, 'c', echoed('u2', cut));
  assert.deepEqual(notes(waited), [MESSAGE_CUT]);
});

test("an answer that still comes cut says so under its words; one the pane saw written whole does not", () => {
  const cut = shrunk(LONG);
  const s = createState();
  put(s, 'c', answered('m1', cut));
  put(s, 'c', answered('m2', 'short'));
  assert.deepEqual(kinds(s), ['text', 'notice', 'text']);
  assert.deepEqual(notes(s), [ANSWER_CUT]);
  // Read back: the same.
  const back = createState();
  put(back, 'h', { ...answered('m1', cut), type: 'assistant' });
  assert.deepEqual(notes(back), [ANSWER_CUT]);
  // Written piece by piece in this pane: the row holds all of it, whatever the finished
  // block's copy lacks (5B1), and says nothing.
  const seen = createState();
  const stream = event => put(seen, 'c', { type: 'stream_event', event });
  stream({ type: 'message_start', message: { id: 'm1' } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  for (let at = 0; at < LONG.length; at += 9000)
    stream({
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: LONG.slice(at, at + 9000) },
    });
  stream({ type: 'content_block_stop', index: 0 });
  put(seen, 'c', answered('m1', cut));
  assert.deepEqual([kinds(seen), seen.items[0].text.length], [['text'], LONG.length]);
  // …and one that was not seen whole (the pane opened in its middle) does.
  const late = createState();
  const more = event => put(late, 'c', { type: 'stream_event', event });
  more({ type: 'message_start', message: { id: 'm1' } });
  more({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  more({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'only its end' } });
  put(late, 'c', answered('m1', cut));
  assert.deepEqual(notes(late), [ANSWER_CUT]);
});

test("what a tool answered cut, a thought, and an agent's own words say nothing: the cut was made for them", () => {
  const cut = shrunk(LONG);
  const s = createState();
  put(s, 'c', {
    type: 'assistant',
    message: {
      id: 'm1',
      role: 'assistant',
      model: 'claude-x',
      content: [
        { type: 'thinking', thinking: cut },
        { type: 'tool_use', id: 'toolu_1', name: 'Task', input: { prompt: cut } },
      ],
    },
  });
  // An agent's words, under its call.
  put(s, 'c', { ...answered('m2', cut), parent_tool_use_id: 'toolu_1' });
  put(s, 'c', {
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: cut }] },
  });
  assert.deepEqual(notes(s), []);
  // A text that only speaks of a cut is none.
  put(s, 'c', answered('m3', 'the log says "… [12 characters cut] …" in its middle'));
  assert.deepEqual(notes(s), []);
});

// -- 5B7 ------------------------------------------------------------------------------------------

// A compaction the person asked for, as Claude Code 2.1.328 says it and as its file keeps
// it: the file has the command behind the compaction it asked for, with the time it was typed.
const SUMMARY_SAID =
  'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.';
const COMPACT = '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>';
const stamp = ms => new Date(1795119480000 + ms).toISOString();
const typedBack = (uuid, content, ms, more = {}) => ({
  type: 'user',
  uuid,
  timestamp: stamp(ms),
  message: { role: 'user', content },
  ...more,
});
const boundary = { type: 'system', subtype: 'compact_boundary', uuid: 'b1', content: 'Conversation compacted' };
function compactedLive() {
  const s = createState();
  put(s, 'u', sent('c1', '/compact'));
  put(s, 'c', { ...boundary, compact_metadata: { trigger: 'manual', pre_tokens: 52350 } });
  put(s, 'c', { ...typedBack('s1', SUMMARY_SAID, 12000), isSynthetic: true });
  put(s, 'c', typedBack('o1', '<local-command-stdout>Compacted </local-command-stdout>', 12300, { isReplay: true }));
  put(s, 'c', typedBack('c1', COMPACT, 0, { isReplay: true }));
  return s;
}
function compactedBack(typedAt = 0) {
  const s = createState();
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 5 });
  put(s, 'h', { ...boundary, timestamp: stamp(12200), compactMetadata: { trigger: 'manual', preTokens: 52350 } });
  put(s, 'h', typedBack('s1', SUMMARY_SAID, 12000, { isCompactSummary: true, isVisibleInTranscriptOnly: true }));
  put(s, 'h', typedBack('m1', '<local-command-caveat>The command below was run directly</local-command-caveat>', typedAt, { isMeta: true }));
  put(s, 'h', typedBack('c1', COMPACT, typedAt));
  put(s, 'h', typedBack('o1', '<local-command-stdout>Compacted </local-command-stdout>', 12300));
  put(s, 'b', { type: 'history_end', session_id: 'S' });
  return s;
}
const shown = state => state.items.map(row => (row.kind === 'user' ? row.text : row.kind));

test('"/compact" stands above "Conversation compacted" read back from the file, as it does live', () => {
  assert.deepEqual(shown(compactedLive()), ['/compact', 'compact']);
  const back = compactedBack();
  assert.deepEqual(shown(back), ['/compact', 'compact']);
  // The same rows as live: the command as a command, the summary in the compaction's row.
  const [command, compact] = back.items;
  assert.deepEqual([command.slash, command.uuid, compact.summary], [true, 'c1', SUMMARY_SAID]);
  assert.deepEqual(notes(back), []);
});

test('only a command typed before the compaction that stands right above it moves', () => {
  // A command typed after a compaction (one Claude Code made by itself): under it.
  assert.deepEqual(shown(compactedBack(60000)), ['compact', '/compact']);
  // Typed before, with something between the two rows: where the file has it.
  const s = createState();
  put(s, 'h', { ...boundary, timestamp: stamp(12200) });
  put(s, 'h', {
    type: 'assistant',
    uuid: 'a1',
    timestamp: stamp(13000),
    message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'went on' }] },
  });
  put(s, 'h', typedBack('c1', COMPACT, 0));
  assert.deepEqual(shown(s), ['compact', 'text', '/compact']);
  // Words of the person's that are no command stay where they are.
  const words = createState();
  put(words, 'h', { ...boundary, timestamp: stamp(12200) });
  put(words, 'h', typedBack('u9', [{ type: 'text', text: 'and now?' }], 0));
  assert.deepEqual(shown(words), ['compact', 'and now?']);
});
