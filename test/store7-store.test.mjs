// tools/test.sh node test/store7-store.test.mjs
// The reducer (mod/store.js) with what the fifth pass found: an answer the log cut in its
// middle, the folder notes, a turn that auto mode ended by itself, a command's wrapper
// that Claude Code marks as the person's, a zeroed crash result, the meter after a
// compaction, and how often "Background work" is worked out.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState, cutOut, tasksShown } from '../mod/store.js';

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
const rows = (state, kind) => state.items.filter(row => row.kind === kind);
const notes = state => rows(state, 'notice').map(row => row.text);

// What the daemon writes of a string longer than `limit` (bridge.py `shrink`).
const shrunk = (text, limit = 60000) =>
  text.length > limit
    ? `${text.slice(0, limit / 2)}\n… [${text.length - limit} characters cut] …\n${text.slice(-limit / 2)}`
    : text;

// -- 5B1: an answer over 60,000 characters ---------------------------------------------------------

const stream = (state, event) =>
  put(state, 'c', { type: 'stream_event', event });
// An answer written piece by piece, then its finished block as the log has it.
function written(kind, whole, said = shrunk(whole)) {
  const state = createState();
  const delta = kind === 'text' ? 'text_delta' : 'thinking_delta';
  stream(state, { type: 'message_start', message: { id: 'm1' } });
  stream(state, {
    type: 'content_block_start',
    index: 0,
    content_block: { type: kind, [kind]: '' },
  });
  for (let at = 0; at < whole.length; at += 9000)
    stream(state, {
      type: 'content_block_delta',
      index: 0,
      delta: { type: delta, [kind]: whole.slice(at, at + 9000) },
    });
  stream(state, { type: 'content_block_stop', index: 0 });
  put(state, 'c', {
    type: 'assistant',
    message: {
      id: 'm1',
      role: 'assistant',
      model: 'claude-x',
      content: [{ type: kind, [kind]: said }],
    },
  });
  return rows(state, kind)[0];
}
const long = n =>
  Array.from({ length: n }, (_, i) => `line ${i} of the answer`).join('\n');

test('an answer over 60,000 characters keeps its middle when its block ends: the pane holds it whole from the stream', () => {
  const whole = long(4000);
  assert.equal(whole.length > 60000, true);
  assert.equal(cutOut(shrunk(whole)), whole.length - 60000);
  const row = written('text', whole);
  assert.equal(row.text.length, whole.length);
  assert.equal(row.text, whole);
  assert.equal(row.final, true);
  // A thought of that length the same.
  assert.equal(written('thinking', whole).text, whole);
});

test("a finished block's text still takes the place of the streamed one wherever it is not the cut copy of it", () => {
  // (Claude Code's last word on a block: a short one, as before.)
  assert.equal(
    written('text', 'streamed so far', 'the block as it ended').text,
    'the block as it ended'
  );
  // A pane that has only the end of the stream (the log started over under it) holds
  // less than the cut copy: the cut copy it is.
  const whole = long(4000);
  const late = createState();
  stream(late, { type: 'message_start', message: { id: 'm1' } });
  stream(late, {
    type: 'content_block_start',
    index: 0,
    content_block: { type: 'text', text: '' },
  });
  stream(late, {
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text: whole.slice(-200) },
  });
  put(late, 'c', {
    type: 'assistant',
    message: {
      id: 'm1',
      role: 'assistant',
      content: [{ type: 'text', text: shrunk(whole) }],
    },
  });
  assert.equal(rows(late, 'text')[0].text, shrunk(whole));
  // Nor is a part of the stream that begins and ends as the copy does (a text that
  // repeats itself) and is shorter than it.
  const same = 'a'.repeat(70000);
  assert.equal(written('text', same.slice(0, 40000), shrunk(same)).text, shrunk(same));
  // A streamed text that is longer and is not what the copy was cut from (another
  // beginning) does not stand in for it either.
  const other = `${'x'.repeat(70000)}${whole.slice(-30000)}`;
  assert.equal(written('text', other, shrunk(whole)).text, shrunk(whole));
});

test('how many characters a cut copy lacks is read from its marker; a whole text lacks none', () => {
  assert.equal(cutOut('short'), 0);
  assert.equal(cutOut(null), 0);
  assert.equal(cutOut(shrunk('a'.repeat(24698), 16000)), 8698);
  assert.equal(
    shrunk('a'.repeat(24698), 16000).length,
    16000 + '\n… [8698 characters cut] …\n'.length
  );
});

// -- 5B5 ------------------------------------------------------------------------------------------

test('the notes of a folder write out a character that does not show or turns the others around', () => {
  // (As the header and the folder question do: "txt.exe" after a right-to-left override
  // reads "exe.txt".)
  const s = createState();
  put(s, 'b', { type: 'moved', cwd: '/w/a\u202Etxt.exe' });
  put(s, 'b', { type: 'moved', cwd: '/w/tree\u200B', worktree: true });
  put(s, 'b', { type: 'dirs', dirs: ['/w/x\u2066'], added: '/w/x\u2066' });
  assert.deepEqual(notes(s), [
    'Working folder is now /w/a\\u{202E}txt.exe',
    'Working in the worktree /w/tree\\u{200B}',
    'Added /w/x\\u{2066} as a working folder',
  ]);
  // The folder itself is kept as it is: it is what later commands are told.
  assert.equal(s.session.cwd, '/w/tree\u200B');
  // A plain name reads as it did.
  const plain = createState();
  put(plain, 'b', { type: 'moved', cwd: '/w/src' });
  assert.deepEqual(notes(plain), ['Working folder is now /w/src']);
});

// -- 5Q1 ------------------------------------------------------------------------------------------

const AUTO = /^Auto mode ended this turn/;
// A turn that auto mode ended by itself, as Claude Code says it: the abort's own message,
// then a result like a Stop's with the mark that says nobody asked for it.
function autoEnded(more = {}, { aborted = true } = {}) {
  const s = createState();
  put(s, 'u', {
    type: 'user',
    uuid: 'u1',
    text: 'do it',
    images: [],
    files: [],
  });
  put(s, 'c', {
    type: 'command_lifecycle',
    command_uuid: 'u1',
    state: 'started',
  });
  if (aborted)
    put(s, 'c', {
      type: 'user',
      uuid: 'i1',
      message: {
        role: 'user',
        content: [{ type: 'text', text: '[Request interrupted by user]' }],
      },
    });
  put(s, 'c', {
    type: 'result',
    subtype: 'error_during_execution',
    is_error: true,
    num_turns: 2,
    uuid: 'r1',
    terminal_reason: 'aborted_streaming',
    stopped_by_permission_check: true,
    ...more,
  });
  return s;
}

test("a turn auto mode ended by itself failed, in words of the pane: it is not the person's Stop", () => {
  const s = autoEnded();
  const [turn] = rows(s, 'turn');
  assert.equal(turn.interrupted, false);
  assert.equal(turn.failed, true);
  assert.match(turn.error, AUTO);
  // Nobody interrupted it: the line that says so of a Stop is not left above it.
  assert.deepEqual(rows(s, 'interrupted'), []);
  assert.equal(s.run.state, 'idle');
  // Without the mark the same lines are a Stop, as before.
  const stopped = autoEnded({ stopped_by_permission_check: undefined });
  assert.equal(rows(stopped, 'turn')[0].interrupted, true);
  assert.equal(rows(stopped, 'turn')[0].failed, false);
  assert.equal(rows(stopped, 'interrupted').length, 1);
});

test('the mark counts whatever else the result says: a success, a Stop that was asked too', () => {
  // (A host that does not report such a turn as an error says "success".)
  const fine = autoEnded(
    { subtype: 'success', is_error: false },
    { aborted: false }
  );
  const [turn] = rows(fine, 'turn');
  assert.equal(turn.failed, true);
  assert.equal(turn.local, false);
  assert.match(turn.error, AUTO);
  // The person pressed Stop a moment before: Claude Code says it ended by itself.
  const s = createState();
  put(s, 'u', {
    type: 'user',
    uuid: 'u1',
    text: 'do it',
    images: [],
    files: [],
  });
  put(s, 'u', {
    type: 'control_request',
    request_id: 'p1',
    request: { subtype: 'interrupt' },
  });
  assert.equal(s.run.stopping, true);
  put(s, 'c', {
    type: 'result',
    subtype: 'error_during_execution',
    is_error: true,
    stopped_by_permission_check: true,
  });
  assert.equal(rows(s, 'turn')[0].interrupted, false);
  assert.match(rows(s, 'turn')[0].error, AUTO);
  assert.equal(s.run.stopping, false);
});

// -- 5Q3 ------------------------------------------------------------------------------------------

// Seen with 2.1.328: a command that makes a prompt (a skill, a project's own command)
// comes back with the mark the person's message went out with, live and in the session's
// file; one that Claude Code answers itself (/color, /compact) comes back without.
const PROMPT_COMMAND =
  '<command-message>hi</command-message>\n<command-name>/hi</command-name>';
const LOCAL_COMMAND =
  '<command-name>/color</command-name>\n            <command-message>color</command-message>\n            <command-args>blue</command-args>';
const HUMAN = { origin: { kind: 'human' } };
const shown = state =>
  rows(state, 'user').map(
    r => `${r.slash ? 'slash' : r.bash ? 'bash' : 'own'}: ${r.text}`
  );
const echo = (state, uuid, content, more = {}) =>
  put(state, 'c', {
    type: 'user',
    uuid,
    isReplay: true,
    parent_tool_use_id: null,
    message: { role: 'user', content },
    ...more,
  });
const filed = (state, uuid, content, more = {}) =>
  put(state, 'h', {
    type: 'user',
    uuid,
    message: { role: 'user', content },
    isSidechain: false,
    ...more,
  });

test("a command's wrapper is Claude Code's account of it, whatever mark it carries: the row is the command", () => {
  // Live: the pane sent "/hi" as the person's own, and the wrapper comes back marked.
  const live = createState();
  put(live, 'u', {
    type: 'user',
    uuid: 'u1',
    text: '/hi',
    images: [],
    files: [],
  });
  echo(live, 'u1', PROMPT_COMMAND, HUMAN);
  // (Not marked `slash` since 5B8: a command that carries the person's mark began a turn,
  // and "Go back" offers it as a message. See daemon10-pane.test.mjs.)
  assert.deepEqual(shown(live), ['own: /hi']);
  // Read back from the session's file: no line of the pane's, the mark is there.
  const back = createState();
  filed(back, 'u1', PROMPT_COMMAND, HUMAN);
  assert.deepEqual(shown(back), ['own: /hi']);
  // With arguments, and in the other order Claude Code writes (its own commands).
  for (const [said, row] of [
    [
      `${PROMPT_COMMAND}\n<command-args>there, </command-args> twice</command-args>`,
      'own: /hi there, </command-args> twice',
    ],
    [LOCAL_COMMAND, 'own: /color blue'],
    [
      '<command-message>look</command-message>\n<command-name>look</command-name>\n<skill-format>true</skill-format>',
      'own: /look',
    ],
  ]) {
    const s = createState();
    filed(s, 'u1', said, HUMAN);
    assert.deepEqual(shown(s), [row], said);
  }
});

test('a "!" line\'s wrappers and what a command printed are Claude Code\'s too, marked or not', () => {
  const s = createState();
  filed(s, 'b1', '<bash-input>ls</bash-input>', HUMAN);
  filed(
    s,
    'b2',
    '<bash-stdout>a.txt\n</bash-stdout><bash-stderr></bash-stderr>',
    HUMAN
  );
  filed(
    s,
    'c1',
    '<local-command-stdout>Session color set to: blue</local-command-stdout>',
    HUMAN
  );
  assert.deepEqual(shown(s), ['bash: !ls']);
  assert.deepEqual(
    rows(s, 'bash').map(r => r.stdout),
    ['a.txt\n']
  );
  assert.deepEqual(notes(s), ['Session color set to: blue']);
});

test('what the person wrote is still theirs when it begins with such a tag, or is one from end to end', () => {
  // More than the wrapper: their words, by the mark.
  for (const said of [
    `${PROMPT_COMMAND} what do these mean`,
    '<command-message>loop</command-message> and this?',
    '<command-name>/x</command-name><command-name>/y</command-name>',
    '<command-name>/x</command-name>\n<command-args>a</command-args> what does this mean',
    '<command-args>only arguments</command-args>',
    '<bash-input>ls</bash-input> then what',
    '<bash-stdout>a.txt</bash-stdout><bash-stderr></bash-stderr> explain',
    '<local-command-stdout>Compacted</local-command-stdout> why is this in my log?',
  ]) {
    const s = createState();
    filed(s, 'u1', said, HUMAN);
    assert.deepEqual(shown(s), [`own: ${said}`], said);
  }
  // Exactly a wrapper, typed in this pane (a question pasted from a log): the pane's own
  // line has those words under the same uuid.
  for (const said of [PROMPT_COMMAND, '<bash-input>ls</bash-input>']) {
    const live = createState();
    put(live, 'u', {
      type: 'user',
      uuid: 'u1',
      text: said,
      images: [],
      files: [],
    });
    echo(live, 'u1', [{ type: 'text', text: said }], HUMAN);
    assert.deepEqual(shown(live), [`own: ${said}`], said);
    // Read back: what a client sent keeps the parts it was sent as.
    const back = createState();
    filed(back, 'u1', [{ type: 'text', text: said }], HUMAN);
    assert.deepEqual(shown(back), [`own: ${said}`], said);
  }
});

// -- 5Q7 ------------------------------------------------------------------------------------------

test('a result that names no cost (a start that failed) leaves what the session has cost on screen', () => {
  const s = createState();
  put(s, 'c', {
    type: 'result',
    subtype: 'success',
    num_turns: 1,
    total_cost_usd: 2.5,
    uuid: 'r1',
  });
  assert.equal(s.usage.cost, 2.5);
  // Claude Code could not start again and writes a zeroed result before it leaves.
  put(s, 'c', {
    type: 'result',
    subtype: 'error_during_execution',
    is_error: true,
    num_turns: 0,
    total_cost_usd: 0,
    errors: ['could not start'],
    uuid: 'r2',
  });
  assert.equal(s.usage.cost, 2.5);
  assert.equal(rows(s, 'turn')[1].cost, 0);
  // It grows as before.
  put(s, 'c', {
    type: 'result',
    subtype: 'success',
    num_turns: 1,
    total_cost_usd: 3,
    uuid: 'r3',
  });
  assert.equal(s.usage.cost, 3);
  assert.equal(rows(s, 'turn')[2].cost, 0.5);
});

// -- 4V5 ------------------------------------------------------------------------------------------

const context = (totalTokens, maxTokens = 200000) => ({
  type: 'context',
  totalTokens,
  maxTokens,
});
const answer = (id, input_tokens) => ({
  type: 'assistant',
  message: {
    id,
    role: 'assistant',
    model: 'claude-x',
    usage: { input_tokens },
    content: [{ type: 'text', text: 'ok' }],
  },
});
const boundary = {
  type: 'system',
  subtype: 'compact_boundary',
  uuid: 'cb1',
  compact_metadata: { trigger: 'auto', pre_tokens: 168000 },
};
const TURN = {
  type: 'result',
  subtype: 'success',
  num_turns: 3,
  duration_api_ms: 10,
};

test("after a compaction the meter takes Claude Code's count until a turn's own arrives", () => {
  // A turn fills the context; it is compacted inside the turn, and the turn ends with no
  // further answer (stopped, or its next request failed): the turn's own count is the
  // one from before the compaction.
  const s = createState();
  put(s, 'c', answer('m1', 168000));
  put(s, 'c', boundary);
  put(s, 'c', { ...TURN, subtype: 'error_during_execution', is_error: true });
  assert.equal(s.usage.context, 168000);
  put(s, 'b', context(21000));
  assert.equal(s.usage.context, 21000);
  // Asked again before the next turn (a pane's start, a log that started over): still it.
  put(s, 'b', context(21500));
  assert.equal(s.usage.context, 21500);
  // The next turn's own count is newer than anything asked for before it.
  put(s, 'c', answer('m2', 30000));
  put(s, 'b', context(21500));
  assert.equal(s.usage.context, 30000);
  put(s, 'c', TURN);
  put(s, 'b', context(29000));
  assert.equal(s.usage.context, 30000);
});

test('a compaction the turn went on after is counted by the turn, live as well', () => {
  const s = createState();
  put(s, 'c', answer('m1', 168000));
  put(s, 'c', boundary);
  put(s, 'c', {
    type: 'stream_event',
    event: {
      type: 'message_start',
      message: {
        id: 'm2',
        usage: { input_tokens: 9000, cache_read_input_tokens: 14000 },
      },
    },
  });
  assert.equal(s.usage.context, 23000);
  put(s, 'c', TURN);
  put(s, 'b', context(22000));
  assert.equal(s.usage.context, 23000);
});

// -- 5P1 ------------------------------------------------------------------------------------------

// A state whose tool calls say how often all of them were read.
function counted() {
  const state = createState();
  let walks = 0;
  const tools = state.tools;
  const values = tools.values.bind(tools);
  tools.values = () => {
    walks += 1;
    return values();
  };
  return { state, walks: () => walks };
}
const agentCall = (id, description) => ({
  type: 'assistant',
  message: {
    id: `m-${id}`,
    role: 'assistant',
    content: [
      {
        type: 'tool_use',
        id,
        name: 'Agent',
        input: { description, prompt: 'look', subagent_type: 'Explore' },
      },
    ],
  },
});

test('"Background work" is worked out once for a state that did not change, however often it is asked', () => {
  const { state, walks } = counted();
  put(state, 'c', agentCall('a1', 'first'));
  const before = walks();
  const first = tasksShown(state);
  for (let frame = 0; frame < 200; frame += 1)
    assert.equal(tasksShown(state), first);
  assert.equal(walks() - before, 1);
  assert.deepEqual(
    first.running.map(x => x.description),
    ['first']
  );
});

test('a change is seen the next time it is asked: a line of the log, an answer given in the pane', async () => {
  const { dropAsk } = await import('../mod/store.js');
  const { state, walks } = counted();
  put(state, 'c', agentCall('a1', 'first'));
  assert.equal(tasksShown(state).running.length, 1);
  put(state, 'c', agentCall('a2', 'second'));
  assert.deepEqual(
    tasksShown(state).running.map(x => x.description),
    ['first', 'second']
  );
  put(state, 'c', {
    type: 'user',
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'a1', content: 'done' }],
    },
  });
  const now = tasksShown(state);
  assert.deepEqual(
    now.running.map(x => x.description),
    ['second']
  );
  assert.deepEqual(
    now.list.map(x => [x.description, x.status]),
    [
      ['second', 'running'],
      ['first', 'completed'],
    ]
  );
  // A card answered in the pane changes rows with no line of the log: read again.
  put(state, 'c', agentCall('a3', 'third'));
  put(state, 'c', {
    type: 'control_request',
    request_id: 'q1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Agent',
      tool_use_id: 'a3',
      input: {},
    },
  });
  assert.deepEqual(
    tasksShown(state).running.map(x => x.description),
    ['second']
  );
  const asked = walks();
  dropAsk(state, 'q1', 'allow', 5000);
  assert.deepEqual(
    tasksShown(state).running.map(x => x.description),
    ['second', 'third']
  );
  assert.equal(walks() - asked, 1);
  // Another conversation's state has an answer of its own.
  const other = createState();
  assert.deepEqual(tasksShown(other), { list: [], unlisted: 0, running: [] });
});

test('a state put together by hand is read again too: another list of the background, a call or a task more', () => {
  // (Tests build states without the log's lines; nothing in the pane does.)
  const state = createState();
  assert.deepEqual(tasksShown(state).list, []);
  state.background = [{ task_id: 't1', task_type: 'local_bash', description: 'make' }];
  assert.deepEqual(
    tasksShown(state).running.map(x => x.id),
    ['t1']
  );
  state.tools.set('a1', {
    id: 'tool:a1',
    kind: 'tool',
    toolId: 'a1',
    name: 'Agent',
    state: 'running',
    input: { description: 'by hand' },
  });
  assert.deepEqual(
    tasksShown(state).running.map(x => x.id),
    ['t1', 'a1']
  );
  state.tasks.set('t0', { id: 't0', background: true, status: 'completed', endedAt: 5 });
  assert.deepEqual(
    tasksShown(state).list.map(x => x.id),
    ['t1', 'a1', 't0']
  );
});
