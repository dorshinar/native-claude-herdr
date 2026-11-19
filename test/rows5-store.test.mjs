// tools/test.sh node test/rows5-store.test.mjs
// What the store makes of the log, row by row: an agent that was stopped, a loop that
// woke up, two kinds of message a local session writes, a call's time read back, and
// the one wording for a turn cut for a message.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import {
  STOPPED_FOR_MESSAGE,
  apply,
  applyLines,
  createState,
} from '../mod/store.js';

const session = () => {
  const state = createState();
  let seq = 0;
  const log = (k, d, t = 1000) => apply(state, { s: (seq += 1), t, k, d });
  return {
    state,
    said: (d, t) => log('c', d, t),
    read: (d, t) => log('h', d, t),
    bridge: (d, t) => log('b', d, t),
    row: id => state.tools.get(id),
  };
};
const call = (id, name, input = {}) => ({ type: 'tool_use', id, name, input });
// A message of one call, whole (as an agent's arrive, and Claude's own once written).
const calls = (id, block, parent = null) => ({
  type: 'assistant',
  uuid: `u-${block.id}`,
  parent_tool_use_id: parent,
  message: { id, role: 'assistant', model: 'claude-x', content: [block] },
});
const answer = (id, content, parent = null, extra = {}) => ({
  type: 'user',
  uuid: `r-${id}`,
  parent_tool_use_id: parent,
  message: {
    role: 'user',
    content: [{ type: 'tool_result', tool_use_id: id, content }],
  },
  ...extra,
});

// -- an agent that was stopped --------------------------------------------------------------------

// An agent with one step answered and one under way, and an agent of its own with a
// step under way too.
function agentAtWork(background = false) {
  const s = session();
  s.said(
    calls(
      'm1',
      call('agent', 'Agent', { description: 'Look around', prompt: 'Look' })
    )
  );
  s.said({
    type: 'system',
    subtype: 'task_started',
    task_id: 'task-1',
    tool_use_id: 'agent',
    description: 'Look around',
    task_type: 'local_agent',
    is_backgrounded: background,
  });
  s.said(calls('a1', call('done', 'Bash', { command: 'ls' }), 'agent'));
  s.said(answer('done', 'a.txt', 'agent'));
  s.said(calls('a2', call('step', 'Bash', { command: 'sleep 600' }), 'agent'));
  s.said(
    calls('a3', call('inner', 'Agent', { description: 'Deeper' }), 'agent')
  );
  s.said(calls('b1', call('deep', 'Read', { file_path: '/a' }), 'inner'));
  return s;
}
const ends = (s, status) =>
  s.said({
    type: 'system',
    subtype: 'task_notification',
    task_id: 'task-1',
    tool_use_id: 'agent',
    status,
    summary: 'Look around',
    output_file: '',
  });
const states = s =>
  ['done', 'step', 'inner', 'deep'].map(id => s.row(id).state);

test('4Q4 a stopped agent leaves no step waiting for an answer: each reads "interrupted"', () => {
  const s = agentAtWork(true);
  assert.deepEqual(states(s), ['done', 'pending', 'pending', 'pending']);
  const before = s.row('step').rev;
  ends(s, 'stopped');
  // (Its own agent's step too: that agent ended with it.)
  assert.deepEqual(states(s), [
    'done',
    'interrupted',
    'interrupted',
    'interrupted',
  ]);
  assert.ok(s.row('step').rev > before, 'the row is drawn again');
});

test('4Q4 so does one that failed; one that finished is left as it was', () => {
  const failed = agentAtWork();
  ends(failed, 'failed');
  assert.deepEqual(states(failed), [
    'done',
    'interrupted',
    'interrupted',
    'interrupted',
  ]);
  // (A step still open when its agent finished is not said to be cut: nobody stopped it.)
  const finished = agentAtWork();
  ends(finished, 'completed');
  assert.deepEqual(states(finished), ['done', 'pending', 'pending', 'pending']);
});

test('4Q4 an answer that comes after the stop still shows', () => {
  const s = agentAtWork(true);
  ends(s, 'stopped');
  s.said(answer('step', 'late', 'agent'));
  assert.equal(s.row('step').state, 'done');
});

// -- a loop that woke up --------------------------------------------------------------------------

const recorded = name =>
  fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

test('4Q6 a loop that woke up is said once: the prompt Claude Code says again is no message of the person', () => {
  const state = createState();
  applyLines(state, recorded('rows.jsonl'));
  const at = state.items.findIndex(row => row.text === 'The loop woke up');
  assert.ok(at > 0);
  // The /loop the person typed, once (the recording has two loops; this one woke up).
  const typed = state.items.filter(row => row.kind === 'user' && row.text.startsWith('/loop check'));
  assert.equal(typed.length, 1);
  assert.ok(state.items.indexOf(typed[0]) < at);
  // What the woken turn did follows the line.
  assert.equal(state.items[at + 1].kind, 'thinking');
});

test('4Q6 only that echo is skipped: a message the person sends in the woken turn shows', () => {
  const s = session();
  const woke = wakeup_source =>
    s.said({
      type: 'command_lifecycle',
      command_uuid: 'wake-1',
      state: 'started',
      wakeup_source,
    });
  const typed = (uuid, text) =>
    s.said({ type: 'user', uuid, message: { role: 'user', content: text } });
  const users = () =>
    s.state.items.filter(row => row.kind === 'user').map(row => row.text);
  woke('schedule_wakeup');
  typed('wake-1', 'Check the build');
  typed('mine', 'And tell me');
  assert.deepEqual(users(), ['And tell me']);
  assert.deepEqual(
    s.state.items.filter(row => row.kind === 'notice').map(row => row.text),
    ['A scheduled prompt started this turn']
  );
  // The same uuid a second time is somebody's message again.
  typed('wake-1', 'Check the build');
  assert.deepEqual(users(), ['And tell me', 'Check the build']);
});

test('4Q6 read back, the prompt of a wake-up is the same line, and no message of the person', () => {
  // (The session's file marks the entry: seen with 2.1.328, `wakeupSource`.)
  const s = session();
  const prompt = wakeupSource => ({
    type: 'user',
    uuid: `w-${wakeupSource}`,
    wakeupSource,
    message: {
      role: 'user',
      content: '<command-message>loop</command-message>\n<command-name>/loop</command-name>\n<command-args>say tick</command-args>',
    },
  });
  s.bridge({ type: 'history_begin', count: 3 });
  s.read(prompt('loop_wakeup'));
  // The skill's text given with it carries the same mark: Claude's reading, no second line.
  s.read({
    ...prompt('loop_wakeup'),
    uuid: 'w-skill',
    isMeta: true,
    message: {
      role: 'user',
      content: [{ type: 'text', text: '# /loop — schedule a recurring prompt' }],
    },
  });
  s.read(prompt('schedule_wakeup'));
  s.bridge({ type: 'history_end' });
  assert.deepEqual(
    s.state.items.map(row => [row.kind, row.text]),
    [
      ['notice', 'The loop woke up'],
      ['notice', 'A scheduled prompt started this turn'],
    ]
  );
});

// -- kinds of message a local session writes ------------------------------------------------------

test('4P7 a feedback draft is a note, a progress phrase is nothing: neither is "not understood"', () => {
  const s = session();
  s.said({
    type: 'system',
    subtype: 'feedback_draft_queued',
    draft_id: 'd1',
    draft_type: 'bug',
    title: 'Grep misses dotfiles',
    details_preview: 'When…',
  });
  s.said({ type: 'system', subtype: 'task_summary', detail: 'Reading files' });
  s.said({ type: 'system', subtype: 'task_summary', detail: null });
  assert.deepEqual([...s.state.unknown], []);
  const notes = s.state.items.filter(row => row.kind === 'notice');
  assert.equal(notes.length, 1);
  assert.match(
    notes[0].text,
    /^Claude drafted feedback for Anthropic: Grep misses dotfiles\./
  );
  assert.match(notes[0].text, /nothing was sent/);
  // (Any other new kind is still counted, for the Conversation sheet.)
  s.said({ type: 'system', subtype: 'something_new' });
  assert.deepEqual([...s.state.unknown], [['system/something_new', 1]]);
});

// -- a call's time, read back ---------------------------------------------------------------------

// A conversation's file has the moment a call was written and the moment its answer
// was, and who decided that it may run (2.1.328: `permissionDecision` on the answer's
// entry; no `reasonType` where a person was asked). Between the two moments the person
// may have looked at the card for as long as they liked.
const ON_A_CARD = { decision: 'accept', source: 'user_temporary', grantScope: 'once', reasonCode: 'unknown' };
const BY_THE_MODE = { decision: 'accept', source: 'config', reasonType: 'mode' };
const second = n => `2026-11-19T10:00:${String(n).padStart(2, '0')}.000Z`;
// Calls of one message, [id, written at, answered at, who decided, the answer's own form].
function readBack(...made) {
  const s = session();
  s.bridge({ type: 'history_begin', count: made.length * 2 });
  for (const [id, written] of made)
    s.read({ ...calls('m1', call(id, 'Write', { file_path: `/${id}` })), timestamp: second(written) });
  for (const [id, , answered, permissionDecision, toolUseResult] of made)
    s.read({ ...answer(id, 'ok'), toolUseResult, permissionDecision, timestamp: second(answered) });
  s.bridge({ type: 'history_end' });
  return s;
}
// How long the row says the call took, as transcript.js works it out.
const took = row => {
  const began = row.startedAt ?? row.at;
  return row.endedAt && began ? row.endedAt - began : 0;
};

test('4N4 read back, a call is not said to have taken the time its card waited', () => {
  const row = readBack(['w', 0, 45, ON_A_CARD, { type: 'create' }]).row('w');
  assert.equal(row.state, 'done');
  assert.equal(took(row), 0);
  // When it ended is still known: "Background work" lists what ended by it.
  assert.equal(row.endedAt, Date.parse(second(45)));
});

test('4N4 read back, a call nobody was asked about is timed as it is live', () => {
  assert.equal(took(readBack(['w', 0, 45, BY_THE_MODE, { type: 'create' }]).row('w')), 45000);
  // (A file of an older Claude Code says nothing of who decided.)
  assert.equal(took(readBack(['w', 0, 45, undefined, { type: 'create' }]).row('w')), 45000);
});

test('4N4 read back, a call asked about whose answer says how long it took shows that', () => {
  const said = result => took(readBack(['w', 0, 45, ON_A_CARD, result]).row('w'));
  assert.equal(said({ durationMs: 3200 }), 3200);
  assert.equal(said({ durationSeconds: 7 }), 7000);
  assert.equal(said({ totalDurationMs: 61000 }), 61000);
});

test('4N4 read back, the call behind a card counts from that card\'s answer, as it does live', () => {
  // Two writes in one message: the first waited 22 s on its card, the second ran at once
  // after it (seen in a session's file: 13:39:21.1, 13:39:21.4; 13:39:43.2, 13:39:43.3).
  const s = readBack(['a', 0, 22, ON_A_CARD, { type: 'create' }], ['b', 0, 25, BY_THE_MODE, { type: 'create' }]);
  assert.equal(took(s.row('a')), 0);
  assert.equal(took(s.row('b')), 3000);
});

test('4N4 read back, who refused a call is read from the file as from the wire', () => {
  const s = session();
  s.bridge({ type: 'history_begin', count: 2 });
  s.read({ ...calls('m1', call('w', 'Bash', { command: 'rm -rf /' })), timestamp: second(0) });
  s.read({
    type: 'user',
    uuid: 'r-w',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'w', is_error: true, content: 'No.' }] },
    permissionDecision: { decision: 'reject', source: 'user_reject' },
    timestamp: second(9),
  });
  s.bridge({ type: 'history_end' });
  assert.equal(s.row('w').state, 'denied');
  assert.equal(s.row('w').deniedBy, 'user_reject');
});

test('4N4 live, a call that needed no card is timed from when it was written', () => {
  const s = session();
  s.said(calls('m1', call('b', 'Bash', { command: 'make' })), 1000);
  s.said(answer('b', 'done'), 9000);
  assert.equal(took(s.row('b')), 8000);
});

// -- one wording ----------------------------------------------------------------------------------

test('4W10 a turn Claude Code cut for a new message says so in the words the cut row uses', () => {
  const s = session();
  s.said({
    type: 'system',
    subtype: 'turn_preempted',
    reason: 'rapid_followup',
    preempted_by_uuid: 'm2',
    preempted_message_uuids: ['m1'],
  });
  assert.equal(STOPPED_FOR_MESSAGE, 'Stopped to answer your new message');
  assert.deepEqual(
    s.state.items.map(row => row.text),
    [STOPPED_FOR_MESSAGE]
  );
});
