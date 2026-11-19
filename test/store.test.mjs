// The reducer's rules that no recorded conversation happens to reach.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { apply, applyLines, createState, isBusy, ownBackground, reset, shownMode } from '../mod/store.js';
import { describe } from '../mod/tools.js';

const fixtures = fs.readdirSync(new URL('../fixtures/', import.meta.url)).filter(n => n.endsWith('.jsonl'));
const text = name => fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const feed = (state, d, k = 'c') => apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });

// A state's shape with what changes by itself left out.
const shape = state => {
  const out = {};
  for (const [key, value] of Object.entries(state)) {
    if (key === 'rev' || key === 'seq') continue;
    out[key] = value instanceof Map ? [...value] : value;
  }
  return JSON.parse(JSON.stringify(out));
};

test('a conversation started over leaves nothing behind', () => {
  const KEPT = ['commands', 'models', 'outputStyles', 'settings', 'agentsInfo'];
  for (const name of fixtures) {
    const state = createState();
    applyLines(state, text(name));
    reset(state);
    const got = shape(state);
    const fresh = shape(createState());
    for (const key of KEPT) {
      delete got[key];
      delete fresh[key];
    }
    assert.deepEqual(got, fresh, name);
  }
});

test('an answer is read by what was asked', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', permissionMode: 'auto', model: 'm' });
  const ask = (id, subtype) => feed(state, { type: 'control_request', request_id: id, request: { subtype } }, 'u');
  const answer = (id, response) =>
    feed(state, { type: 'control_response', response: { subtype: 'success', request_id: id, response } });
  // A sandbox's "mode" and a context answer's "agents" are their own.
  ask('1', 'get_sandbox_dialog');
  answer('1', { mode: 'regular' });
  ask('2', 'get_context_usage');
  answer('2', { agents: [{ agentType: 'x', tokens: 1 }] });
  assert.equal(state.session.mode, 'auto');
  assert.deepEqual(state.agentsInfo, []);
  // The answer to a mode change is one.
  ask('3', 'set_permission_mode');
  answer('3', { mode: 'plan' });
  assert.equal(state.session.mode, 'plan');
  answer('4', { mode: 'default' }); // nobody asked
  assert.equal(state.session.mode, 'plan');
  // initialize is taken whole.
  ask('5', 'initialize');
  answer('5', { commands: [{ name: 'x' }], models: [{ value: 'default' }], agents: [{ name: 'a' }], output_style: 'S' });
  assert.equal(state.commands.length, 1);
  assert.equal(state.session.outputStyle, 'S');
  assert.deepEqual(state.session.agents, ['a']);
});

test('every queued message a Stop cancels comes back, and the queue is given back on exit', () => {
  const state = createState();
  const queue = uuid => {
    feed(state, { type: 'user', uuid, text: `text ${uuid}`, images: [], files: [] }, 'u');
    feed(state, { type: 'command_lifecycle', command_uuid: uuid, state: 'queued' });
  };
  feed(state, { type: 'system', subtype: 'init' });
  feed(state, { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  queue('a');
  queue('b');
  queue('c');
  feed(state, { type: 'command_lifecycle', command_uuid: 'a', state: 'cancelled' });
  feed(state, { type: 'command_lifecycle', command_uuid: 'b', state: 'cancelled' });
  assert.deepEqual(state.returned.map(r => r.text), ['text a', 'text b']);
  feed(state, { type: 'exit', code: 1 }, 'b');
  assert.deepEqual(state.returned.map(r => r.text), ['text a', 'text b', 'text c']);
  assert.equal(state.queue.length, 0);
});

test('background work belongs to one process', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 't' }] });
  assert.equal(state.background.length, 1);
  reset(state);
  assert.deepEqual(state.background, []);
});

test('a refusal reads the same live and from the session file', () => {
  const live = createState();
  const read = createState();
  const call = { id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'ExitPlanMode', input: { plan: 'p' } }] };
  const words = 'The user wants to keep planning. The user said:\nsmaller steps';
  const result = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: words }] };
  feed(live, { type: 'assistant', message: call });
  feed(live, { type: 'user', message: result, tool_result_meta: { non_execution_kind: 'denied', user_feedback: 'smaller steps' } });
  feed(read, { type: 'assistant', message: call }, 'h');
  feed(read, { type: 'user', message: result }, 'h');
  for (const state of [live, read]) {
    const row = state.tools.get('t1');
    assert.equal(row.state, 'denied');
    assert.equal(row.feedback, 'smaller steps');
  }
  // A rule's refusal, and one whose reason arrives after the result.
  for (const content of ['Permission to use Bash has been denied.', 'File is in a directory that is denied by your permission settings.']) {
    const state = createState();
    feed(state, { type: 'assistant', message: { id: 'm', role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Read', input: {} }] } }, 'h');
    feed(state, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content }] } }, 'h');
    assert.equal(state.tools.get('t').state, 'denied', content);
  }
  const late = createState();
  feed(late, { type: 'assistant', message: { id: 'm', role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: {} }] } });
  feed(late, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content: 'blocked' }] } });
  assert.equal(late.tools.get('t').state, 'error');
  feed(late, { type: 'system', subtype: 'permission_denied', tool_use_id: 't', decision_reason_type: 'classifier' });
  assert.equal(late.tools.get('t').state, 'denied');
});

test("two skills in one message keep their own words", () => {
  const state = createState();
  feed(state, {
    type: 'assistant',
    message: {
      id: 'm',
      role: 'assistant',
      content: [
        { type: 'tool_use', id: 's1', name: 'Skill', input: { skill: 'alpha' } },
        { type: 'tool_use', id: 's2', name: 'Skill', input: { skill: 'beta' } },
      ],
    },
  });
  const result = id => feed(state, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Launching skill' }] } });
  const body = name => feed(state, { type: 'user', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: /skills/${name}\n\n# ${name}` }] } });
  result('s1');
  body('alpha');
  result('s2');
  body('beta');
  assert.match(state.tools.get('s1').loaded, /# alpha/);
  assert.match(state.tools.get('s2').loaded, /# beta/);
});

test('a limit warning is news once per window, however the windows take turns', () => {
  const state = createState();
  const warn = type => feed(state, { type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: type, utilization: 0.9 } });
  warn('five_hour');
  warn('seven_day');
  warn('five_hour');
  warn('seven_day');
  assert.equal(state.items.filter(r => r.kind === 'notice' && r.subtype === 'limit').length, 2);
});

test("the context window is the session's own model's, not a subagent's", () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', model: 'claude-haiku-4-5@20251001' });
  feed(state, {
    type: 'result',
    subtype: 'success',
    num_turns: 1,
    modelUsage: {
      'claude-haiku-4-5-20251001': { contextWindow: 200000 },
      'claude-sonnet-5-5': { contextWindow: 1000000 },
    },
  });
  assert.equal(state.usage.window, 200000);
});

test('toasts dealt with do not pile up, and a reader can still count', () => {
  const state = createState();
  for (let i = 0; i < 450; i += 1) feed(state, { type: 'system', subtype: 'ui_toast', text: `t${i}` });
  assert.ok(state.toasts.length <= 200);
  assert.equal(state.toastsCut + state.toasts.length, 450);
});

test("Claude Code's own notifications are cut like a plugin's", () => {
  const state = createState();
  for (let i = 0; i < 450; i += 1) feed(state, { type: 'system', subtype: 'notification', key: `k${i}`, text: `t${i}` });
  assert.ok(state.toasts.length <= 200);
  assert.equal(state.toastsCut + state.toasts.length, 450);
  assert.equal(state.toasts.at(-1).text, 't449');
});

test('a call being typed is a changed row only when its input was read again', () => {
  const state = createState();
  const stream = (event, parent = null) => feed(state, { type: 'stream_event', parent_tool_use_id: parent, event });
  const type = (json, parent) => stream({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: json } }, parent);
  feed(state, { type: 'assistant', message: { id: 'a', role: 'assistant', content: [{ type: 'tool_use', id: 'agent', name: 'Agent', input: {} }] } });
  for (const parent of [null, 'agent']) {
    const id = parent ? 'inner' : 'outer';
    stream({ type: 'message_start', message: { id: `m-${id}` } }, parent);
    stream({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id, name: 'Write', input: {} } }, parent);
    const row = state.tools.get(id);
    const around = state.tools.get('agent');
    // Short, it is read at every piece.
    let before = row.rev;
    type('{"file_path":"/w/a.txt","content":"', parent);
    assert.equal(row.rev > before, true);
    assert.equal(row.input.file_path, '/w/a.txt');
    // A long one is read again once it grew by a twentieth: until then nothing of the row
    // changed, and neither did the agent it runs in.
    type('x'.repeat(6000), parent);
    assert.equal(row.input.content.length, 6000);
    before = [row.rev, around.rev];
    for (let i = 0; i < 5; i += 1) type('yyyyyyyyyy', parent);
    assert.deepEqual([row.rev, around.rev], before);
    assert.equal(row.input.content.length, 6000);
    type('z'.repeat(400), parent);
    assert.equal(row.rev > before[0], true);
    assert.equal(row.input.content.length, 6450);
    if (parent) assert.equal(around.rev > before[1], true);
  }
});

test('the words Claude Code puts where a turn had no answer are not an answer', () => {
  const said = (model, text) => ({ type: 'assistant', uuid: `u-${model}-${text.length}`, message: { id: `m-${model}-${text.length}`, role: 'assistant', model, content: [{ type: 'text', text }] } });
  const texts = state => state.items.filter(row => row.kind === 'text').map(row => row.text);
  for (const kind of ['c', 'h']) {
    const state = createState();
    feed(state, said('<synthetic>', 'No response requested.'), kind);
    assert.deepEqual(texts(state), [], kind);
    // Claude Code's answer to a slash command stays, and so do the same words from Claude.
    feed(state, said('<synthetic>', 'Session renamed to: x'), kind);
    feed(state, said('claude-haiku-4-5', 'No response requested.'), kind);
    assert.deepEqual(texts(state), ['Session renamed to: x', 'No response requested.'], kind);
  }
  // Recorded: read back after a `!` command, the conversation has no such line.
  const recorded = createState();
  applyLines(recorded, text('background.jsonl'));
  assert.equal(recorded.items.some(row => row.kind === 'text' && row.text === 'No response requested.'), false);
});

test('a Stop that lands as the turn ends is not the next turn\'s', () => {
  const state = createState();
  const send = uuid => feed(state, { type: 'user', uuid, text: 'go', images: [], files: [] }, 'u');
  const stop = () => feed(state, { type: 'control_request', request_id: 'i', request: { subtype: 'interrupt' } }, 'u');
  const turns = () => state.items.filter(row => row.kind === 'turn');
  feed(state, { type: 'system', subtype: 'init' });
  // Asked for while the turn runs: the working line says so, and the turn's end is an
  // interruption, not a failure.
  send('a');
  stop();
  assert.equal(state.run.stopping, true);
  feed(state, { type: 'result', subtype: 'error_during_execution', is_error: true, uuid: 'r1' });
  assert.equal(state.run.stopping, false);
  assert.deepEqual([turns()[0].interrupted, turns()[0].failed], [true, false]);
  // Asked for as the turn ends: the request lands after its result.
  send('b');
  feed(state, { type: 'result', subtype: 'success', uuid: 'r2' });
  stop();
  send('c');
  assert.equal(state.run.stopping, false);
  feed(state, { type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['boom'], uuid: 'r3' });
  assert.deepEqual([turns()[2].interrupted, turns()[2].failed, turns()[2].error], [false, true, 'boom']);
  // Asked for, and Claude Code ended instead of answering.
  send('d');
  stop();
  feed(state, { type: 'exit', code: 1 }, 'b');
  assert.equal(state.run.stopping, false);
});

// -- what Claude Code writes in the person's name ------------------------------------------------

// A message as it reaches the store in each of three ways. `sent`: the pane sent it (so its
// own line comes first); else it is only what Claude Code says was said.
const ways = {
  // Live: the pane's line, Claude Code's echo, then an answer streaming.
  live(state, uuid, content, extra, sent) {
    if (sent) feed(state, { type: 'user', uuid, text: sent, images: [], files: [] }, 'u');
    feed(state, { type: 'user', uuid, isReplay: true, parent_tool_use_id: null, message: { role: 'user', content }, ...extra });
    feed(state, { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start', message: { id: `m-${uuid}` } } });
    feed(state, { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_stop' } });
  },
  // A pane that opens later: the same log without what only streamed.
  snapshot(state, uuid, content, extra, sent) {
    if (sent) feed(state, { type: 'user', uuid, text: sent, images: [], files: [] }, 'u');
    feed(state, { type: 'user', uuid, isReplay: true, parent_tool_use_id: null, message: { role: 'user', content }, ...extra });
  },
  // Read back from the session's file.
  history(state, uuid, content, extra) {
    feed(state, { type: 'user', uuid, parentUuid: 'p', isSidechain: false, message: { role: 'user', content }, ...extra }, 'h');
  },
};
// What the transcript then holds, without what differs by the way alone.
const held = state =>
  state.items.map(row =>
    row.kind === 'user'
      ? `user${row.slash ? ' slash' : ''}${row.bash ? ' bash' : ''}: ${row.text}`
      : row.kind === 'notice'
        ? `note ${row.level}/${row.subtype}: ${row.text}`
        : row.kind === 'bash'
          ? `bash: ${row.stdout}|${row.stderr}`
          : row.kind
  );

test('a message that mentions one of Claude Code\'s tags stays the person\'s, however it is read', () => {
  const mentions = [
    'why is there a <local-command-stdout>Compacted</local-command-stdout> line in the log?',
    'the log says <local-command-stderr>boom</local-command-stderr>, is that mine?',
    'what does <command-name>/compact</command-name> with <command-args>now</command-args> do',
    'I ran it and got <bash-input>ls</bash-input> then <bash-stdout>a.txt</bash-stdout><bash-stderr></bash-stderr>',
    'pasted:\n<task-notification>\n<task-id>t9</task-id>\n<status>completed</status>\n<summary>Agent "x" finished</summary>\n</task-notification>\nwhy twice?',
    'is <task-notification> the tag, or <command-message>?',
    '  \n look: <bash-stdout>x</bash-stdout>',
  ];
  for (const said of mentions) {
    const rows = {};
    for (const [way, tell] of Object.entries(ways)) {
      // As the pane sends it (a list of parts) and as a terminal session stores it (a string).
      for (const content of [[{ type: 'text', text: said }], said]) {
        const state = createState();
        tell(state, 'u1', content, {}, said);
        assert.deepEqual(held(state), [`user: ${said}`], `${way}: ${said}`);
        assert.equal(state.byId.get('user:u1').delivery, 'delivered', `${way}: ${said}`);
        assert.equal(state.tasks.size, 0, `${way}: ${said}`);
        rows[way] = held(state);
      }
    }
    assert.deepEqual(rows.live, rows.history);
    assert.deepEqual(rows.snapshot, rows.history);
  }
});

test('what Claude Code wraps in its tags is read for what it is, the same however it is read', () => {
  // As recorded: a slash command (its name first, or its message first), what a command
  // printed, a `!` command and its output, news of a background task.
  const wrappers = [
    ['<command-name>/context</command-name>\n            <command-message>context</command-message>\n            <command-args></command-args>', ['user slash: /context'], '/context'],
    ['<command-message>loop</command-message>\n<command-name>/loop</command-name>\n<command-args>say tick</command-args>', ['user slash: /loop say tick'], '/loop say tick'],
    ['<local-command-stdout>Set model to haiku</local-command-stdout>', ['note info/command_output: Set model to haiku']],
    ['<local-command-stderr>no such model</local-command-stderr>', ['note error/command_output: no such model']],
    ['<bash-input>ls -la | head -5</bash-input>', ['user bash: !ls -la | head -5']],
    ['<bash-stdout>a.txt\n</bash-stdout><bash-stderr>warn</bash-stderr>', ['bash: a.txt\n|warn']],
    [
      '<task-notification>\n<task-id>t1</task-id>\n<status>completed</status>\n<summary>Agent "look" finished</summary>\n<result>done</result>\n</task-notification>',
      ['note info/task: Agent "look" finished'],
    ],
    // One that mentions another: read by the tag it begins with.
    ['<bash-input>echo "<local-command-stdout>x</local-command-stdout>"</bash-input>', ['user bash: !echo "<local-command-stdout>x</local-command-stdout>"']],
    ['<bash-stdout><command-name>/x</command-name> and <task-notification>y</task-notification></bash-stdout><bash-stderr></bash-stderr>', ['bash: <command-name>/x</command-name> and <task-notification>y</task-notification>|']],
    [
      '<task-notification>\n<task-id>t2</task-id>\n<status>completed</status>\n<summary>Agent "tags" finished</summary>\n<result>It writes <command-name>/x</command-name> and <bash-stdout>out</bash-stdout>.</result>\n</task-notification>',
      ['note info/task: Agent "tags" finished'],
    ],
    ['\n  <local-command-stdout>after a blank line</local-command-stdout>\n', ['note info/command_output: after a blank line']],
  ];
  for (const [content, expected, typed] of wrappers) {
    for (const [way, tell] of Object.entries(ways)) {
      const state = createState();
      tell(state, 'u1', content, {}, typed);
      assert.deepEqual(held(state), expected, `${way}: ${content.slice(0, 40)}`);
    }
  }
  // News of a task is told by where it comes from too: whatever stands before the tag.
  for (const [way, tell] of Object.entries(ways)) {
    const state = createState();
    tell(
      state,
      'u1',
      'While you worked:\n<task-notification>\n<task-id>t3</task-id>\n<status>failed</status>\n<summary>Background command "make" failed</summary>\n</task-notification>',
      { origin: { kind: 'task-notification' } }
    );
    assert.deepEqual(held(state), ['note error/task: Background command "make" failed'], way);
  }
  // What is Claude's reading and not the person's words stays out, whatever it mentions.
  for (const [way, tell] of Object.entries(ways)) {
    const state = createState();
    tell(state, 'u1', [{ type: 'text', text: 'A reminder about <bash-stdout>x</bash-stdout> and <command-name>/y</command-name>.' }], { isMeta: true });
    assert.deepEqual(held(state), [], way);
    // A skill's words go to its call, even when they are about these tags.
    feed(state, { type: 'assistant', message: { id: 'm', role: 'assistant', content: [{ type: 'tool_use', id: 's1', name: 'Skill', input: { skill: 'tags' } }] } });
    feed(state, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 's1', content: 'Launching skill' }] } });
    tell(state, 'u2', [{ type: 'text', text: 'Base directory for this skill: /skills/tags\n\nA slash command arrives as <command-name>/x</command-name>.' }], { isMeta: true, sourceToolUseID: 's1' });
    assert.deepEqual(held(state).filter(line => !line.startsWith('tool')), [], way);
    assert.match(state.tools.get('s1').loaded, /arrives as <command-name>/);
  }
  // A slash command's own record, in the session's file: no note for what its arguments mention.
  const file = createState();
  feed(file, { type: 'system', subtype: 'local_command', content: '<command-name>/btw</command-name>\n<command-message>btw</command-message>\n<command-args>what is <local-command-stdout>x</local-command-stdout></command-args>' }, 'h');
  feed(file, { type: 'system', subtype: 'local_command', content: '<command-message>loop</command-message>\n<command-name>/loop</command-name>' }, 'h');
  assert.deepEqual(held(file), []);
  feed(file, { type: 'system', subtype: 'local_command', content: '<local-command-stdout>Noted.</local-command-stdout>' }, 'h');
  feed(file, { type: 'system', subtype: 'local_command_output', content: 'Plain words' });
  assert.deepEqual(held(file), ['note info/command_output: Noted.', 'note info/command_output: Plain words']);
});

test("what the pane sent is the person's, whichever of Claude Code's own first words it begins with", () => {
  const pasted = [
    'This session is being continued from a previous conversation that ran out of context. Is this summary right?',
    '[Request interrupted by user for tool use] is what it said. Why?',
    'Base directory for this skill: /w/.claude/skills/x\nwhat is this line for?',
    'Caveat: The messages below were generated by the user while running local commands. What does that mean?',
    '[Image: source: /tmp/shot.png]',
  ];
  for (const said of pasted) {
    // Sent from here: one bubble with the words, delivered, and no row of another kind.
    for (const way of ['live', 'snapshot']) {
      const state = createState();
      ways[way](state, 'u1', [{ type: 'text', text: said }], {}, said);
      assert.deepEqual(held(state), [`user: ${said}`], `${way}: ${said}`);
      assert.equal(state.byId.get('user:u1').delivery, 'delivered', `${way}: ${said}`);
    }
    // Typed while Claude worked: the same, when its turn comes.
    const busy = createState();
    feed(busy, { type: 'user', uuid: 'u0', text: 'first', images: [], files: [] }, 'u');
    feed(busy, { type: 'user', uuid: 'u1', text: said, images: [], files: [] }, 'u');
    feed(busy, { type: 'user', uuid: 'u1', isReplay: true, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'text', text: said }] } });
    assert.deepEqual(held(busy), ['user: first', `user: ${said}`], said);
    assert.equal(busy.queue.length, 0, said);
  }
  // A pasted summary read back from the session's file is told from Claude Code's own
  // by its shape (the parts a client sent; Claude Code writes one string, and marks it).
  const [summary] = pasted;
  const back = createState();
  ways.history(back, 'u1', [{ type: 'text', text: summary }], {});
  assert.deepEqual(held(back), [`user: ${summary}`]);
  for (const [content, extra] of [
    [summary, {}],
    [[{ type: 'text', text: summary }], { isCompactSummary: true }],
  ]) {
    const own = createState();
    ways.history(own, 'c1', content, extra);
    assert.deepEqual(held(own), ['compact'], JSON.stringify(extra));
  }
  // What Claude Code says in the person's name under the same first words stays its own:
  // nobody here sent it.
  for (const way of ['live', 'history']) {
    const cut = createState();
    ways[way](cut, 'i1', [{ type: 'text', text: '[Request interrupted by user]' }], {});
    assert.deepEqual(held(cut).filter(kind => kind !== 'turn'), ['interrupted'], way);
    const caveat = createState();
    ways[way](caveat, 'c1', 'Caveat: The messages below were generated by the user while running local commands. DO NOT respond.', {});
    assert.deepEqual(held(caveat).filter(kind => kind !== 'turn'), [], way);
  }
  // A command the pane sent comes back as Claude Code's account of it, not as its words.
  const command = createState();
  ways.live(command, 'u1', '<command-name>/compact</command-name>', {}, '/compact');
  assert.deepEqual(held(command).filter(kind => kind !== 'turn'), ['user slash: /compact']);
  // So does anything else that comes back under a sent message's name without beginning
  // as it did: it is read for what it says.
  const other = createState();
  ways.snapshot(other, 'u1', '[Request interrupted by user]', {}, '/stop-now');
  assert.deepEqual(held(other), ['user: /stop-now', 'interrupted']);
  // Live, a summary nobody here sent is Claude Code's, whatever its shape.
  const live = createState();
  ways.live(live, 'c1', [{ type: 'text', text: summary }], {});
  assert.deepEqual(held(live).filter(kind => kind !== 'turn'), ['compact']);
});

test('what the person typed is theirs even when it begins with one of Claude Code\'s tags', () => {
  const typed = [
    '<local-command-stdout>Compacted</local-command-stdout> why is this line in my log?',
    '<local-command-stderr>boom</local-command-stderr> is that mine?',
    '<command-name>/compact</command-name>\n<command-message>compact</command-message> what do these mean',
    '<command-message>loop</command-message> and this?',
    '<bash-input>ls</bash-input> then what',
    '<bash-stdout>a.txt</bash-stdout><bash-stderr></bash-stderr> explain',
    '<task-notification>\n<task-id>t9</task-id>\n<status>completed</status>\n<summary>Agent "x" finished</summary>\n</task-notification>\nwhy twice?',
    '<system-reminder>be brief</system-reminder> what is this tag?',
    '<local-command-caveat>Caveat</local-command-caveat> and this one?',
    '<user-prompt-submit-hook>x</user-prompt-submit-hook> and this?',
  ];
  for (const said of typed) {
    // The pane sent it: its own line in the log has the words, under the same uuid. Read
    // back from the session's file: it is the list of parts it was sent as (Claude Code
    // writes its own wrappers as one string).
    for (const [way, tell] of Object.entries(ways)) {
      const state = createState();
      tell(state, 'u1', [{ type: 'text', text: said }], {}, said);
      assert.deepEqual(held(state), [`user: ${said}`], `${way}: ${said}`);
      assert.equal(state.byId.get('user:u1').delivery, 'delivered', `${way}: ${said}`);
      assert.equal(state.tasks.size, 0, `${way}: ${said}`);
    }
    // Sent while Claude worked: it waits in the queue, and is theirs when its turn comes.
    const busy = createState();
    feed(busy, { type: 'user', uuid: 'u0', text: 'first', images: [], files: [] }, 'u');
    feed(busy, { type: 'user', uuid: 'u1', text: said, images: [], files: [] }, 'u');
    assert.equal(busy.queue.length, 1, said);
    feed(busy, { type: 'user', uuid: 'u1', isReplay: true, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'text', text: said }] } });
    assert.deepEqual(held(busy), ['user: first', `user: ${said}`], said);
    assert.equal(busy.queue.length, 0, said);
    // The session's file says a person wrote it: theirs, whatever its shape.
    const file = createState();
    ways.history(file, 'u1', said, { origin: { kind: 'human' } });
    assert.deepEqual(held(file), [`user: ${said}`], said);
  }
  // Not what Claude Code marks as its own, in the same shape.
  for (const [way, tell] of Object.entries(ways)) {
    const state = createState();
    tell(state, 'm1', [{ type: 'text', text: '<system-reminder>The date changed.</system-reminder>' }], { isMeta: true });
    tell(state, 'm2', [{ type: 'text', text: '<task-notification>\n<task-id>t1</task-id>\n<status>completed</status>\n<summary>Agent "look" finished</summary>\n</task-notification>' }], { origin: { kind: 'task-notification' } });
    assert.deepEqual(held(state), ['note info/task: Agent "look" finished'], way);
  }
  // What the pane sent as a command comes back as Claude Code's account of it: a command.
  const slash = createState();
  ways.live(slash, 'u1', '<command-name>/context</command-name>\n<command-message>context</command-message>\n<command-args></command-args>', {}, '/context');
  assert.deepEqual(held(slash), ['user slash: /context']);
  const bang = createState();
  feed(bang, { type: 'bash', uuid: 'b1', out: 'b2', command: 'ls' }, 'u');
  feed(bang, { type: 'user', uuid: 'b1', isReplay: true, parent_tool_use_id: null, message: { role: 'user', content: '<bash-input>ls</bash-input>' } });
  feed(bang, { type: 'user', uuid: 'b2', isReplay: true, parent_tool_use_id: null, message: { role: 'user', content: '<bash-stdout>a.txt\n</bash-stdout><bash-stderr></bash-stderr>' } });
  assert.deepEqual(held(bang).slice(0, 1), ['user bash: !ls']);
  assert.equal(bang.items.filter(row => row.kind === 'user').length, 1);
});

test('what a command printed is read to its last closing tag, not cut at one it prints itself', () => {
  for (const [way, tell] of Object.entries(ways)) {
    const out = createState();
    tell(out, 'u1', '<bash-stdout>the tag is </bash-stdout> and it ends a block\nlast line\n</bash-stdout><bash-stderr>warn: </bash-stderr> seen</bash-stderr>');
    assert.deepEqual(held(out), ['bash: the tag is </bash-stdout> and it ends a block\nlast line\n|warn: </bash-stderr> seen'], way);
    const said = createState();
    tell(said, 'u1', '<local-command-stdout>Wrote </local-command-stdout> into notes.md, twice</local-command-stdout>');
    assert.deepEqual(held(said), ['note info/command_output: Wrote </local-command-stdout> into notes.md, twice'], way);
    const input = createState();
    tell(input, 'u1', '<bash-input>echo "</bash-input>" | wc -c</bash-input>');
    assert.deepEqual(held(input), ['user bash: !echo "</bash-input>" | wc -c'], way);
    const args = createState();
    tell(args, 'u1', '<command-name>/loop</command-name>\n<command-message>loop</command-message>\n<command-args>say </command-args> and </command-name> aloud</command-args>');
    assert.deepEqual(held(args), ['user slash: /loop say </command-args> and </command-name> aloud'], way);
    // A task's report holds anything; its id, status and summary are the first ones.
    const task = createState();
    tell(
      task,
      'u1',
      '<task-notification>\n<task-id>t5</task-id>\n<status>completed</status>\n<summary>Agent "tags" finished</summary>\n<result>The file ends with </result> and has <summary>another</summary> and <status>failed</status> in it.\nDone.</result>\n</task-notification>'
    );
    assert.deepEqual(held(task), ['note info/task: Agent "tags" finished'], way);
    assert.equal(
      task.tasks.get('t5').report,
      'The file ends with </result> and has <summary>another</summary> and <status>failed</status> in it.\nDone.',
      way
    );
    assert.equal(task.tasks.get('t5').status, 'completed', way);
  }
});

test('no recorded message of Claude Code\'s own is shown as the person\'s', () => {
  let users = 0;
  for (const name of fixtures) {
    const state = createState();
    applyLines(state, text(name));
    for (const row of state.items) {
      if (row.kind !== 'user') continue;
      users += 1;
      assert.doesNotMatch(row.text, /^\s*<(?:command-|local-command-|bash-|task-notification)/, `${name}: ${row.text.slice(0, 60)}`);
    }
  }
  assert.equal(users >= 50, true, `user rows: ${users}`);
});

// -- what is under way when something ends -------------------------------------------------------

// Everything a state shows as still going on, by name: empty once nothing is.
function underWay(state, { own = false } = {}) {
  const going = [];
  const walk = rows => {
    for (const row of rows) {
      if (row.streaming) going.push(`${row.id} is being written`);
      if (row.kind === 'tool' && ['pending', 'running', 'asking', 'streaming'].includes(row.state))
        going.push(`${row.id} is ${row.state}`);
      if (row.kind === 'tool' && describe(row, state.session.cwd).running) going.push(`${row.id} runs in the background`);
      if (row.kind === 'user' && row.delivery === 'sending') going.push(`${row.id} is being sent`);
      // A `!` command is the daemon's own: it outlives Claude Code, not the daemon.
      if (own && row.kind === 'bash' && row.running) going.push(`${row.id} runs`);
      if (row.children) walk(row.children);
    }
  };
  walk(state.items);
  for (const task of state.tasks.values())
    if (!task.status || task.status === 'running' || task.status === 'pending') going.push(`task ${task.id} runs`);
  if (state.background.length) going.push('background work');
  if (state.asks.length) going.push('a question');
  if (state.queue.length) going.push('a queued message');
  for (const [key, live] of state.live) if (live.blocks.size) going.push(`a message of ${key || 'Claude'} is open`);
  const run = state.run;
  for (const key of ['since', 'status', 'retry', 'hook', 'streaming', 'thinkingTokens', 'stopping'])
    if (run[key]) going.push(`run.${key}`);
  if (state.auth?.authenticating) going.push('a login');
  return going;
}

// A conversation with one of everything under way: an answer and a thought being written,
// a call being typed, one waiting to be allowed, an agent writing, a background command, a
// watch, a hook, a login, a message queued.
function busy() {
  const state = createState();
  const stream = (event, parent = null) => feed(state, { type: 'stream_event', parent_tool_use_id: parent, event });
  const open = (index, content_block, parent) => stream({ type: 'content_block_start', index, content_block }, parent);
  const delta = (index, d, parent) => stream({ type: 'content_block_delta', index, delta: d }, parent);
  feed(state, { type: 'system', subtype: 'init', session_id: 's' });
  feed(state, { type: 'user', uuid: 'u1', text: 'go', images: [], files: [] }, 'u');
  feed(state, { type: 'user', uuid: 'u1', isReplay: true, message: { role: 'user', content: [{ type: 'text', text: 'go' }] } });
  // An agent, a background command and a watch, started by a message that is whole.
  feed(state, {
    type: 'assistant',
    message: {
      id: 'm0',
      role: 'assistant',
      content: [
        { type: 'tool_use', id: 'agent', name: 'Agent', input: { description: 'look', prompt: 'p' } },
        { type: 'tool_use', id: 'bash', name: 'Bash', input: { command: 'sleep 99', run_in_background: true } },
        { type: 'tool_use', id: 'watch', name: 'Monitor', input: { command: 'tail -f log' } },
        { type: 'tool_use', id: 'rm', name: 'Bash', input: { command: 'rm x' } },
      ],
    },
  });
  feed(state, { type: 'system', subtype: 'task_started', task_id: 'ta', tool_use_id: 'agent', task_type: 'local_agent', description: 'look' });
  feed(state, { type: 'system', subtype: 'task_started', task_id: 'tb', tool_use_id: 'bash', task_type: 'local_bash', description: 'sleep 99', is_backgrounded: true });
  feed(state, {
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'bash', content: 'Command running in background with ID: tb' }] },
    tool_use_result: { stdout: '', stderr: '', backgroundTaskId: 'tb' },
  });
  feed(state, { type: 'system', subtype: 'task_started', task_id: 'tw', tool_use_id: 'watch', task_type: 'monitor', description: 'tail', is_backgrounded: true });
  feed(state, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'watch', content: 'Monitor started' }] }, tool_use_result: { taskId: 'tw' } });
  feed(state, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'tb' }, { task_id: 'tw' }] });
  feed(state, { type: 'control_request', request_id: 'ask1', request: { subtype: 'can_use_tool', tool_name: 'Bash', tool_use_id: 'rm', input: {} } });
  // The agent is writing.
  stream({ type: 'message_start', message: { id: 'ma' } }, 'agent');
  open(0, { type: 'text', text: '' }, 'agent');
  delta(0, { type: 'text_delta', text: 'Looking at' }, 'agent');
  // So is Claude: a thought, an answer, a call.
  stream({ type: 'message_start', message: { id: 'm1' } });
  open(0, { type: 'thinking', thinking: '' });
  delta(0, { type: 'thinking_delta', thinking: 'Let me' });
  open(1, { type: 'text', text: '' });
  delta(1, { type: 'text_delta', text: 'Half an ans' });
  open(2, { type: 'tool_use', id: 'write', name: 'Write', input: {} });
  delta(2, { type: 'input_json_delta', partial_json: '{"file_path":"/w/a' });
  feed(state, { type: 'system', subtype: 'thinking_tokens', estimated_tokens: 40 });
  feed(state, { type: 'system', subtype: 'hook_started', hook_id: 'h', hook_name: 'PreToolUse' });
  feed(state, { type: 'auth_status', isAuthenticating: true, output: ['open https://login'] });
  feed(state, { type: 'user', uuid: 'u2', text: 'and then this', images: [], files: [] }, 'u');
  return state;
}

test('when Claude Code ends, nothing it had under way is shown as going on', () => {
  for (const ending of ['exit', 'bridge_exit']) {
    const state = busy();
    assert.equal(underWay(state).length > 12, true, underWay(state).join('; '));
    feed(state, ending === 'exit' ? { type: 'exit', code: 137 } : { type: 'bridge_exit' }, 'b');
    assert.deepEqual(underWay(state), [], ending);
    assert.equal(state.run.state, ending === 'exit' ? 'exited' : 'stopped');
    // What there was of it stays: the words so far, the calls, the tasks and how they ended.
    const rows = new Map([...state.byId].map(([id, row]) => [id, row]));
    assert.equal(rows.get('m1:1').text, 'Half an ans');
    assert.equal(rows.get('m1:0').text, 'Let me');
    assert.equal(rows.get('ma:0').text, 'Looking at');
    assert.deepEqual(
      ['agent', 'bash', 'watch', 'rm', 'write'].map(id => state.tools.get(id).state),
      ['interrupted', 'done', 'done', 'interrupted', 'interrupted']
    );
    assert.deepEqual([...state.tasks.values()].map(t => [t.id, t.status]), [['ta', 'stopped'], ['tb', 'stopped'], ['tw', 'stopped']]);
    assert.equal(describe(state.tools.get('bash')).meta, 'background · stopped');
    // The message that was waiting goes back to the box.
    assert.deepEqual(state.returned.map(r => r.text), ['and then this']);
    assert.equal(state.auth.authenticating, false);
  }
});

test('when Claude Code ends, a message it never took is given back and says so', () => {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, { type: 'user', uuid: 'u1', text: 'are you there', images: [], files: [] }, 'u');
  assert.equal(state.byId.get('user:u1').delivery, 'sending');
  feed(state, { type: 'exit', code: 1 }, 'b');
  assert.equal(state.byId.get('user:u1').delivery, 'discarded');
  assert.deepEqual(state.returned.map(r => r.text), ['are you there']);
  // One that Claude Code took stays as it is.
  const taken = createState();
  feed(taken, { type: 'user', uuid: 'u1', text: 'hello', images: [], files: [] }, 'u');
  feed(taken, { type: 'user', uuid: 'u1', isReplay: true, message: { role: 'user', content: [{ type: 'text', text: 'hello' }] } });
  feed(taken, { type: 'exit', code: 1 }, 'b');
  assert.equal(taken.byId.get('user:u1').delivery, 'delivered');
  assert.deepEqual(taken.returned, []);
});

test('a message given back when the daemon ended without a word of Claude Code may have run; one given back at an `exit` has not', () => {
  const queued = () => {
    const state = createState();
    feed(state, { type: 'spawn', cwd: '/w' }, 'b');
    feed(state, { type: 'system', subtype: 'session_state_changed', state: 'running' });
    feed(state, { type: 'user', uuid: 'u1', text: 'and then this', images: [], files: [] }, 'u');
    return state;
  };
  const silent = queued();
  feed(silent, { type: 'bridge_exit' }, 'b');
  assert.deepEqual(silent.returned.map(r => [r.text, r.maybeRan]), [['and then this', true]]);
  const seen = queued();
  feed(seen, { type: 'exit', code: 143 }, 'b');
  feed(seen, { type: 'bridge_exit' }, 'b');
  assert.deepEqual(seen.returned.map(r => [r.text, r.maybeRan]), [['and then this', false]]);
});

test('what is given back names the message (its uuid), and only the last twenty are kept', () => {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, { type: 'system', subtype: 'session_state_changed', state: 'running' });
  for (let n = 1; n <= 21; n += 1) {
    feed(state, { type: 'user', uuid: `u${n}`, text: `message ${n}`, images: [], files: [] }, 'u');
    feed(state, { type: 'command_lifecycle', command_uuid: `u${n}`, state: 'cancelled' });
  }
  assert.equal(state.returned.length, 20);
  assert.deepEqual(
    [state.returned[0], state.returned[19]].map(r => [r.uuid, r.text, r.reason]),
    [
      ['u2', 'message 2', 'cancelled'],
      ['u21', 'message 21', 'cancelled'],
    ]
  );
});

test('a `!` command outlives Claude Code, not the daemon that runs it', () => {
  const state = createState();
  feed(state, { type: 'bash', uuid: 'b1', out: 'o1', command: 'sleep 60' }, 'u');
  const row = state.byId.get('bash:o1');
  feed(state, { type: 'exit', code: 0 }, 'b');
  assert.equal(row.running, true);
  feed(state, { type: 'bridge_exit' }, 'b');
  assert.equal(row.running, false);
  assert.match(row.stderr, /^The pane's helper stopped before this command ended/);
  assert.deepEqual(underWay(state, { own: true }), []);
  // One that ended in time keeps what it printed.
  const done = createState();
  feed(done, { type: 'bash', uuid: 'b2', out: 'o2', command: 'ls' }, 'u');
  feed(done, { type: 'bash_done', out: 'o2', stdout: 'a.txt', stderr: '', code: 0 }, 'b');
  feed(done, { type: 'bridge_exit' }, 'b');
  assert.deepEqual([done.byId.get('bash:o2').stdout, done.byId.get('bash:o2').stderr], ['a.txt', '']);
});

test('whenever Claude Code ends in a recorded conversation, nothing is left going on', () => {
  let cuts = 0;
  for (const name of fixtures) {
    const lines = text(name).split('\n').filter(Boolean);
    // Cut at some forty places, and wherever something was being written.
    const step = Math.max(1, Math.floor(lines.length / 40));
    const state = createState();
    const places = [];
    lines.forEach((line, i) => {
      apply(state, JSON.parse(line));
      const open = [...state.live.values()].some(live => live.blocks.size);
      if (i % step === 0 || (open && i % 9 === 0) || state.asks.length || state.queue.length) places.push(i);
    });
    for (const [n, at] of places.entries()) {
      const cut = createState();
      for (let i = 0; i <= at; i += 1) apply(cut, JSON.parse(lines[i]));
      const ending = n % 2 ? 'bridge_exit' : 'exit';
      feed(cut, ending === 'exit' ? { type: 'exit', code: 1 } : { type: 'bridge_exit' }, 'b');
      assert.deepEqual(underWay(cut, { own: ending === 'bridge_exit' }), [], `${name} cut after line ${at + 1}, ${ending}`);
      cuts += 1;
    }
  }
  assert.equal(cuts > 400, true, `cuts: ${cuts}`);
});

test('a turn that ends closes what was being written, and leaves a background agent writing', () => {
  const state = createState();
  const stream = (event, parent = null) => feed(state, { type: 'stream_event', parent_tool_use_id: parent, event });
  feed(state, { type: 'assistant', message: { id: 'm0', role: 'assistant', content: [{ type: 'tool_use', id: 'agent', name: 'Agent', input: {} }] } });
  feed(state, { type: 'system', subtype: 'task_started', task_id: 'ta', tool_use_id: 'agent', task_type: 'local_agent', is_backgrounded: true });
  stream({ type: 'message_start', message: { id: 'ma' } }, 'agent');
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, 'agent');
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'one' } }, 'agent');
  stream({ type: 'message_start', message: { id: 'm1' } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } });
  stream({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
  stream({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Half' } });
  stream({ type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'w', name: 'Write', input: {} } });
  // A Stop: the stream just ends, then the turn does.
  feed(state, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } });
  feed(state, { type: 'result', subtype: 'error_during_execution', is_error: true });
  assert.deepEqual(
    ['m1:0', 'm1:1'].map(id => state.byId.get(id).streaming),
    [false, false]
  );
  assert.equal(state.byId.get('m1:1').text, 'Half');
  assert.equal(state.tools.get('w').state, 'interrupted');
  // The agent in the background writes on.
  assert.equal(state.byId.get('ma:0').streaming, true);
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: ' two' } }, 'agent');
  assert.equal(state.byId.get('ma:0').text, 'one two');
  // Until it ends: stopped, it closes what it was writing.
  feed(state, { type: 'system', subtype: 'task_notification', task_id: 'ta', tool_use_id: 'agent', status: 'stopped' });
  assert.equal(state.byId.get('ma:0').streaming, false);
  assert.equal(state.byId.get('ma:0').text, 'one two');
});

test('a message that starts closes one before it whose stream broke off', () => {
  const state = createState();
  const stream = event => feed(state, { type: 'stream_event', parent_tool_use_id: null, event });
  stream({ type: 'message_start', message: { id: 'm1' } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Half' } });
  stream({ type: 'message_start', message: { id: 'm2' } });
  assert.equal(state.byId.get('m1:0').streaming, false);
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Again' } });
  assert.deepEqual(['m1:0', 'm2:0'].map(id => state.byId.get(id).text), ['Half', 'Again']);
});

test('a conversation read back shows nothing of the old process as running', () => {
  const state = createState();
  const tool = (id, name, input) => ({ type: 'assistant', uuid: `a-${id}`, message: { id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, toolUseResult) => ({ type: 'user', uuid: `r-${id}`, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] }, toolUseResult });
  feed(state, { type: 'history_begin', session_id: 's', count: 6 }, 'b');
  // A background agent that never reported, a workflow the process died in, a watch.
  feed(state, tool('agent', 'Agent', { description: 'look', prompt: 'p', run_in_background: true }), 'h');
  feed(state, result('agent', 'Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: 'ta' }), 'h');
  feed(state, tool('flow', 'Workflow', { name: 'review' }), 'h');
  feed(state, result('flow', 'started', { taskType: 'local_workflow', taskId: 'tf', runId: 'r1' }), 'h');
  feed(state, { type: 'system', subtype: 'task_started', task_id: 'tf', tool_use_id: 'flow', task_type: 'local_workflow', skip_transcript: true });
  feed(state, { type: 'system', subtype: 'task_progress', task_id: 'tf', tool_use_id: 'flow', workflow_progress: [{ type: 'workflow_agent', index: 0, state: 'running', label: 'reader' }] });
  feed(state, { type: 'system', subtype: 'task_updated', task_id: 'tf', tool_use_id: 'flow', patch: { status: 'running' } });
  feed(state, { type: 'user', uuid: 'e1', origin: { kind: 'task-notification' }, message: { role: 'user', content: '<task-notification>\n<task-id>tw</task-id>\n<summary>Monitor event: "log"</summary>\n<event>line</event>\n</task-notification>' } }, 'h');
  feed(state, { type: 'history_end', session_id: 's' }, 'b');
  assert.deepEqual(underWay(state), []);
  assert.equal(state.tasks.get('tf').status, 'stopped');
  assert.equal(state.tasks.get('tw').status, 'stopped');
  const agent = describe(state.tools.get('agent'));
  assert.deepEqual([agent.running, agent.meta], [false, 'background']);
  assert.match(describe(state.tools.get('flow')).meta, /stopped$/);
});

test('a broken line in a log does not stop the ones after it', () => {
  const state = createState();
  const good = JSON.stringify({ s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init', model: 'm' } });
  applyLines(state, `${good}\n{"s":2,"t":1,"k":"c","d":{"type":\n${good.replace('"s":1', '"s":3')}\n`);
  assert.equal(state.session.model, 'm');
});

test("a start says the home folder of Claude's machine, and a later start without one keeps it", () => {
  const state = createState();
  apply(state, { s: 1, t: 1, k: 'b', d: { type: 'spawn', cwd: '/data/dor/x', home: '/data/dor' } });
  assert.equal(state.session.home, '/data/dor');
  apply(state, { s: 2, t: 2, k: 'b', d: { type: 'spawn', cwd: '/data/dor/y' } });
  assert.equal(state.session.home, '/data/dor');
  assert.equal(createState().session.home, null);
});

test('a mode or a model asked for is the session\'s only once Claude Code said so', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', permissionMode: 'default', model: 'claude-old' });
  const ask = (id, request) => feed(state, { type: 'control_request', request_id: id, request }, 'u');
  const answer = (id, response) =>
    feed(state, { type: 'control_response', response: { subtype: 'success', request_id: id, response } });
  const refuse = id =>
    feed(state, { type: 'control_response', response: { subtype: 'error', request_id: id, error: 'no' } });
  // Asked: not yet the mode. Refused: never was.
  ask('1', { subtype: 'set_permission_mode', mode: 'auto' });
  assert.equal(state.session.mode, 'default');
  refuse('1');
  assert.equal(state.session.mode, 'default');
  ask('2', { subtype: 'set_permission_mode', mode: 'plan' });
  answer('2', { mode: 'plan' });
  assert.equal(state.session.mode, 'plan');
  // A model: shown as asked for until the answer; a refusal leaves the one before.
  ask('3', { subtype: 'set_model', model: 'opus' });
  assert.equal(state.session.pendingModel, 'opus');
  refuse('3');
  assert.equal(state.session.pendingModel, null);
  assert.equal(state.session.model, 'claude-old');
  ask('4', { subtype: 'set_model', model: 'haiku' });
  answer('4', { model: 'claude-haiku-9' });
  assert.equal(state.session.pendingModel, null);
  assert.equal(state.session.model, 'claude-haiku-9');
});

test('asked, then confirmed: a mode and a model are pending until the answer, which keeps or takes back', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', permissionMode: 'default', model: 'claude-old' });
  const ask = (id, request) => feed(state, { type: 'control_request', request_id: id, request }, 'u');
  const answer = (id, response) =>
    feed(state, { type: 'control_response', response: { subtype: 'success', request_id: id, response } });
  const refuse = id =>
    feed(state, { type: 'control_response', response: { subtype: 'error', request_id: id, error: 'no' } });
  const { session } = state;
  // A request shows the new value as pending: the control reads it, the session's own
  // mode is still the one Claude Code confirmed.
  ask('1', { subtype: 'set_permission_mode', mode: 'acceptEdits' });
  assert.equal(session.pendingMode, 'acceptEdits');
  assert.equal(shownMode(state), 'acceptEdits');
  assert.equal(session.mode, 'default');
  // An error answer takes it back.
  refuse('1');
  assert.equal(session.pendingMode, null);
  assert.equal(shownMode(state), 'default');
  // A success keeps the confirmed one: what Claude Code said, not what was asked.
  ask('2', { subtype: 'set_permission_mode', mode: 'auto' });
  answer('2', { mode: 'plan' });
  assert.equal(session.pendingMode, null);
  assert.equal(session.mode, 'plan');
  // An answer that names none confirms what was asked.
  ask('3', { subtype: 'set_permission_mode', mode: 'acceptEdits' });
  answer('3', {});
  assert.equal(session.mode, 'acceptEdits');
  assert.equal(session.pendingMode, null);

  // The same for a model. The default is asked for as no model at all.
  ask('4', { subtype: 'set_model', model: null });
  assert.equal(session.pendingModel, 'default');
  refuse('4');
  assert.equal(session.pendingModel, null);
  assert.equal(session.model, 'claude-old');
  session.modelUsed = 'claude-old';
  ask('5', { subtype: 'set_model', model: 'opus' });
  assert.equal(session.pendingModel, 'opus');
  answer('5', { model: 'claude-opus-9' });
  assert.equal(session.model, 'claude-opus-9');
  assert.equal(session.modelUsed, null);
  ask('6', { subtype: 'set_model', model: 'haiku' });
  answer('6', {});
  assert.equal(session.model, 'haiku');
  assert.equal(session.pendingModel, null);

  // Claude Code ended before it answered: nothing is pending for a process that is gone.
  ask('7', { subtype: 'set_permission_mode', mode: 'plan' });
  ask('8', { subtype: 'set_model', model: 'opus' });
  feed(state, { type: 'exit', code: 0 }, 'b');
  assert.equal(session.pendingMode, null);
  assert.equal(session.pendingModel, null);
  assert.equal(session.mode, 'acceptEdits');
});

test('Claude Code says how the session stands: running, waiting for the person, idle', () => {
  const state = createState();
  const stands = how => feed(state, { type: 'system', subtype: 'session_state_changed', state: how });
  stands('running');
  assert.equal(state.run.state, 'running');
  assert.ok(state.run.since > 0, "the turn's clock runs");
  assert.equal(isBusy(state), true);
  stands('idle');
  assert.equal(state.run.state, 'idle');
  assert.equal(state.run.since, 0);
  assert.equal(isBusy(state), false);
  // Waiting for an answer is work too, though no turn's clock runs.
  stands('requires_action');
  assert.equal(state.run.state, 'requires_action');
  assert.equal(state.run.since, 0);
  assert.equal(isBusy(state), true);
  assert.deepEqual([...state.unknown], [], 'it is not one of the events nobody reads');
});

test('a session that waits for the person is at work until the answer, whatever else arrives', () => {
  const state = createState();
  feed(state, {
    type: 'control_request',
    request_id: 'a',
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' } },
  });
  assert.equal(state.run.state, 'requires_action');
  assert.equal(isBusy(state), true);
  // A message that starts does not make it "running": the question still stands.
  feed(state, { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  assert.equal(state.run.state, 'requires_action');
  // Nor does the end of a turn make it idle.
  feed(state, { type: 'result', subtype: 'success', num_turns: 1 });
  assert.equal(state.run.state, 'requires_action');
  assert.equal(state.run.since, 0);
  assert.equal(isBusy(state), true);
  // The answer ends the waiting. The turn is over by then: the question was one of an
  // agent in the background, which goes on, and the conversation rests (daemon6-store.test.mjs).
  feed(state, { type: 'control_response', response: { subtype: 'success', request_id: 'a', response: { behavior: 'allow' } } }, 'u');
  assert.deepEqual(state.asks, []);
  assert.equal(state.run.state, 'idle');
});

test('a folder nobody trusted yet: Claude Code was not started, and the state says which folder', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'session_state_changed', state: 'running' });
  feed(state, { type: 'untrusted', cwd: '/w/new' }, 'b');
  assert.equal(state.run.untrusted, '/w/new');
  assert.equal(state.run.state, 'stopped');
  assert.equal(isBusy(state), false);
  // The start that follows the person's yes forgets the question.
  feed(state, { type: 'spawn', cwd: '/w/new' }, 'b');
  assert.equal(state.run.untrusted, null);
  assert.equal(state.run.state, 'starting');
});

test('the repository an untrusted folder is in is kept with it, and forgotten with it', () => {
  const state = createState();
  feed(state, { type: 'untrusted', cwd: '/w/repo/part', root: '/w/repo' }, 'b');
  assert.equal(state.run.untrustedRoot, '/w/repo');
  // A folder that is its own repository, or in none: no root to name.
  feed(state, { type: 'untrusted', cwd: '/w/alone', root: null }, 'b');
  assert.equal(state.run.untrustedRoot, null);
  feed(state, { type: 'untrusted', cwd: '/w/repo/part', root: '/w/repo' }, 'b');
  feed(state, { type: 'spawn', cwd: '/w/repo/part' }, 'b');
  assert.equal(state.run.untrustedRoot, null);
});

test('how full the context is comes from a whole message too: a pane that opens was not given the stream', () => {
  const state = createState();
  let n = 0;
  const message = (usage, { model = 'claude-x', parent = null } = {}) =>
    feed(state, {
      type: 'assistant',
      parent_tool_use_id: parent,
      message: { id: `m${(n += 1)}`, role: 'assistant', model, content: [{ type: 'text', text: 'hi' }], usage },
    });
  message({ input_tokens: 10, cache_read_input_tokens: 2000, cache_creation_input_tokens: 300, output_tokens: 99 });
  assert.equal(state.usage.context, 2310);
  message({ input_tokens: 4000 });
  assert.equal(state.usage.context, 4000);
  // A subagent's message counts its own context, not this conversation's.
  feed(state, {
    type: 'assistant',
    message: { id: 'call', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: {} }] },
  });
  message({ input_tokens: 77 }, { parent: 't1' });
  assert.equal(state.usage.context, 4000);
  // Claude Code's own words (the answer to a slash command) come with no count that
  // means anything, and a message without one leaves what is known.
  message({ input_tokens: 5 }, { model: '<synthetic>' });
  message({ input_tokens: 0, output_tokens: 3 });
  message(undefined);
  assert.equal(state.usage.context, 4000);
});

// -- the link to the daemon ------------------------------------------------------------------------

test('a conversation handed to a terminal stays so until Claude Code is started here again', () => {
  const state = createState();
  assert.equal(state.run.handedOff, null);
  feed(state, { type: 'bridge' }, 'b');
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, { type: 'system', subtype: 'init' });
  feed(state, { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  assert.equal(isBusy(state), true);
  // Claude Code's end, the daemon's word for where the conversation went, the daemon's own end.
  feed(state, { type: 'exit', code: 143 }, 'b');
  feed(state, { type: 'handed_off', to: 'terminal', session_id: 'S' }, 'b');
  feed(state, { type: 'bridge_exit' }, 'b');
  assert.equal(state.run.handedOff, 'terminal');
  assert.equal(state.run.state, 'stopped');
  // Started here again by the daemon that is there…
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  assert.equal(state.run.handedOff, null);
  // …or by the next one.
  feed(state, { type: 'handed_off', to: 'terminal' }, 'b');
  assert.equal(state.run.handedOff, 'terminal');
  feed(state, { type: 'bridge' }, 'b');
  assert.equal(state.run.handedOff, null);
});

test('a model change that failed names the model in force: that one is the session\'s', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', model: 'claude-old' });
  const ask = id =>
    feed(state, { type: 'control_request', request_id: id, request: { subtype: 'set_model', model: 'opus' } }, 'u');
  const fail = (id, more) =>
    feed(state, {
      type: 'control_response',
      response: { subtype: 'error', request_id: id, error: 'set_model failed', ...more },
    });
  // "set_model failed" can follow a switch that was applied: the answer says how it stands.
  ask('1');
  fail('1', { model: 'claude-opus-4-8' });
  assert.equal(state.session.pendingModel, null);
  assert.equal(state.session.model, 'claude-opus-4-8');
  // A failure that names none leaves the model as it was.
  ask('2');
  fail('2', {});
  assert.equal(state.session.model, 'claude-opus-4-8');
  // An error that answers something else names no model of the session's.
  feed(state, { type: 'control_request', request_id: '3', request: { subtype: 'get_usage' } }, 'u');
  fail('3', { model: 'claude-other' });
  assert.equal(state.session.model, 'claude-opus-4-8');
});

test('background work is what ends with the process: not an ambient task, not one that works elsewhere', () => {
  const state = createState();
  feed(state, {
    type: 'system',
    subtype: 'background_tasks_changed',
    tasks: [
      { task_id: 'a', task_type: 'local_bash' },
      { task_id: 'b', task_type: 'local_agent', ambient: true },
      { task_id: 'c', task_type: 'remote_agent', off_host: true },
    ],
  });
  assert.deepEqual(ownBackground(state).map(task => task.task_id), ['a']);
  // The whole set is still the state's: the tasks sheet lists every one.
  assert.equal(state.background.length, 3);
  assert.deepEqual(ownBackground(createState()), []);
});

// -- messages of Claude Code that used to be dropped -------------------------------------------------

const started = () => {
  const state = createState();
  feed(state, { type: 'bridge' }, 'b');
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, { type: 'system', subtype: 'init', cwd: '/w', model: 'claude-x', session_id: 'S1' });
  return state;
};
const streamed = (state, event) => feed(state, { type: 'stream_event', event });
const texts = state => state.items.map(row => row.text ?? row.name);

// The response's stream is closed by Claude Code itself: `cut` is what it says of the
// blocks that will get no message (the schema's `abandoned_blocks`).
const stopped = (state, cut, more = {}) =>
  feed(state, { type: 'stream_event', event: { type: 'message_stop' }, ...(cut ? { abandoned_blocks: cut } : {}), ...more });
const halfAnAnswer = (state, id = 'msg_1') => {
  streamed(state, { type: 'message_start', message: { id } });
  streamed(state, { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } });
  streamed(state, { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Let me see' } });
  streamed(state, { type: 'content_block_stop', index: 0 });
  streamed(state, { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
  streamed(state, { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Half an ans' } });
  streamed(state, { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'toolu_1', name: 'Bash' } });
};
const kinds = state => state.items.filter(row => row.kind !== 'turn').map(row => row.text ?? row.name ?? row.kind);

test('a response Claude Code stopped reading (its stream failed or stalled): the blocks that will get no message leave the transcript, and the next try stands alone', () => {
  // All of it: nothing of the response had come whole.
  const state = started();
  halfAnAnswer(state);
  assert.deepEqual(kinds(state), ['Let me see', 'Half an ans', 'Bash']);
  stopped(state, { api_message_id: 'msg_1', from_block_index: 0 });
  assert.deepEqual(kinds(state), []);
  assert.equal(state.byId.size, 0);
  assert.equal(state.tools.size, 0);
  // The same request again, streamed or not: shown once, from its first block.
  feed(state, { type: 'assistant', uuid: 'U2', message: { id: 'msg_2', content: [{ type: 'text', text: 'The whole answer' }] } });
  assert.deepEqual(kinds(state), ['The whole answer']);

  // From a block on: what came whole before it stays (it has its message), and so does a
  // block below the index that has none yet (nothing is said of those).
  const part = started();
  halfAnAnswer(part);
  feed(part, { type: 'assistant', uuid: 'U1', message: { id: 'msg_1', content: [{ type: 'thinking', thinking: 'Let me see' }] } });
  stopped(part, { api_message_id: 'msg_1', from_block_index: 2 });
  assert.deepEqual(kinds(part), ['Let me see', 'Half an ans']);
  assert.equal(part.tools.size, 0);
  // An index above every block seen: nothing to remove.
  const none = started();
  halfAnAnswer(none);
  stopped(none, { api_message_id: 'msg_1', from_block_index: 7 });
  assert.deepEqual(kinds(none), ['Let me see', 'Half an ans', 'Bash']);
  // A block at or above the index that did get its message (a plugin's) is not touched.
  const whole = started();
  halfAnAnswer(whole);
  feed(whole, {
    type: 'assistant',
    uuid: 'U1',
    message: { id: 'msg_1', content: [{ type: 'thinking', thinking: 'Let me see' }, { type: 'text', text: 'Half an answer, whole' }] },
  });
  stopped(whole, { api_message_id: 'msg_1', from_block_index: 1 });
  assert.deepEqual(kinds(whole), ['Let me see', 'Half an answer, whole']);
  // A stop that says nothing of the kind removes nothing: a block may still get its message.
  const plain = started();
  halfAnAnswer(plain);
  stopped(plain, null);
  assert.deepEqual(kinds(plain), ['Let me see', 'Half an ans', 'Bash']);
  for (const each of [state, part, none, whole, plain]) assert.deepEqual([...each.unknown], []);
});

test("a response cut short by the person's own Stop keeps what was written so far: they were reading it", () => {
  const state = started();
  halfAnAnswer(state);
  feed(state, { type: 'control_request', request_id: 'mc-1-4', request: { subtype: 'interrupt' } }, 'u');
  stopped(state, { api_message_id: 'msg_1', from_block_index: 0 });
  assert.deepEqual(kinds(state), ['Let me see', 'Half an ans', 'Bash']);
  assert.equal(state.byId.get('msg_1:1').streaming, false);
});

test("an agent's response that was stopped being read leaves the agent's row without its cut-off blocks", () => {
  const state = started();
  feed(state, { type: 'assistant', uuid: 'A1', message: { id: 'msg_a', content: [{ type: 'tool_use', id: 'agent_1', name: 'Agent', input: { prompt: 'look' } }] } });
  const inside = (event, more = {}) => feed(state, { type: 'stream_event', parent_tool_use_id: 'agent_1', event, ...more });
  inside({ type: 'message_start', message: { id: 'msg_in' } });
  inside({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  inside({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Looking at' } });
  const agent = state.tools.get('agent_1');
  assert.equal(agent.children.length, 1);
  inside({ type: 'message_stop' }, { abandoned_blocks: { api_message_id: 'msg_in', from_block_index: 0 } });
  assert.deepEqual(agent.children, []);
  assert.equal(state.byId.has('msg_in:0'), false);
  // Claude's own blocks are another response: untouched.
  assert.equal(state.tools.has('agent_1'), true);
});

test('messages only a remote session is sent are not read as if they were known: they count as not understood', () => {
  const state = started();
  feed(state, { type: 'tombstone', message: { type: 'assistant', uuid: 'U1' } });
  feed(state, { type: 'os_notification', message: 'The build is green', notification_type: 'push' });
  assert.deepEqual([...state.unknown], [['tombstone', 1], ['os_notification', 1]]);
  assert.equal(state.toasts.length, 0);
});

test('/goal: the goal is kept, each check that fails is said, and so is its end', () => {
  const state = started();
  const goal = value => feed(state, { type: 'active_goal', value });
  goal({ condition: 'all tests pass', iterations: 0, set_at: 1, tokens_at_start: 10 });
  assert.equal(state.goal.condition, 'all tests pass');
  assert.deepEqual(state.items, [], 'setting it is the person\'s own doing: no line');
  goal({ condition: 'all tests pass', iterations: 1, set_at: 1, tokens_at_start: 10, last_reason: 'two tests fail' });
  assert.equal(state.goal.checks, 1);
  assert.deepEqual(texts(state), ['Goal not met yet (check 1): two tests fail']);
  // The same word again is not said again.
  goal({ condition: 'all tests pass', iterations: 1, set_at: 1, tokens_at_start: 10, last_reason: 'two tests fail' });
  assert.equal(state.items.length, 1);
  goal(null);
  assert.equal(state.goal, null);
  assert.deepEqual(texts(state).slice(1), ['Goal met: all tests pass']);
  goal(null);
  assert.equal(state.items.length, 2);
  assert.deepEqual([...state.unknown], []);
});

test('a question on the side that is tried again says so until it is under way again', () => {
  const state = started();
  const progress = more =>
    feed(state, { type: 'system', subtype: 'control_request_progress', request_id: 'mc-1-7', ...more });
  progress({ status: 'started' });
  assert.equal(state.aside, null);
  progress({ status: 'api_retry', attempt: 2, max_retries: 10, retry_delay_ms: 4000, error_status: 529 });
  assert.deepEqual(
    { attempt: state.aside.attempt, max: state.aside.max, error: state.aside.error },
    { attempt: 2, max: 10, error: 'HTTP 529' }
  );
  // The next question starts without the last one's trouble.
  progress({ status: 'started' });
  assert.equal(state.aside, null);
  assert.deepEqual([...state.unknown], []);
});

test('Claude Code starts the conversation over by itself: a fresh transcript under the new id, the process and its turn go on', () => {
  const state = started();
  feed(state, { type: 'system', subtype: 'session_title_changed', title: 'Planning the move' });
  feed(state, { type: 'user', uuid: 'u1', text: 'plan it' }, 'u');
  streamed(state, { type: 'message_start', message: { id: 'msg_1' } });
  feed(state, { type: 'assistant', uuid: 'U1', message: { id: 'msg_1', content: [{ type: 'text', text: 'The plan' }] } });
  feed(state, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 't' }] });
  assert.equal(state.items.length, 2);
  feed(state, { type: 'conversation_reset', new_conversation_id: 'S2', trigger: 'plan_mode_exit' });
  // Only a line that says what happened.
  assert.deepEqual(
    state.items.map(row => [row.kind, row.text]),
    [['notice', 'The plan was approved with a clear context: the conversation starts over here']]
  );
  assert.equal(state.byId.size, 1);
  assert.equal(state.session.id, 'S2');
  assert.equal(state.session.title, null);
  // What belongs to the process stays: its facts, its turn, its background work.
  assert.equal(state.session.cwd, '/w');
  assert.equal(state.session.model, 'claude-x');
  assert.equal(isBusy(state), true);
  assert.equal(state.background.length, 1);
  // What follows is the new conversation.
  feed(state, { type: 'assistant', uuid: 'U2', message: { id: 'msg_2', content: [{ type: 'text', text: 'Step one' }] } });
  assert.deepEqual(texts(state).slice(1), ['Step one']);
  // Any other reason, or none given, reads the same.
  feed(state, { type: 'conversation_reset', new_conversation_id: 'S3' });
  assert.deepEqual(texts(state), ['Claude Code started the conversation over']);
  assert.equal(state.session.id, 'S3');
  assert.deepEqual([...state.unknown], []);
});

test('the recorded signals: every one is read, none is left as unknown', () => {
  const state = createState();
  applyLines(state, text('signals.jsonl'));
  assert.deepEqual([...state.unknown], []);
  assert.equal(state.session.id, '00000000-0000-4000-8000-0000000000bb');
  assert.equal(state.goal, null);
  const said = state.items.map(row => row.text).filter(Boolean);
  // The half-written answer is gone; the whole one that came for it is there, once.
  assert.ok(!said.includes('Moving the fir'), said.join(' | '));
  assert.equal(said.filter(line => line.startsWith('Moving the fir')).length, 1);
  assert.ok(said.includes('Goal met: the migration runs clean'));
});

// -- a mode picked several times in quick succession ---------------------------------------------------

// Every order in which a set of events can arrive, given what must come before what
// (`after[x]`: the events that come before x).
function orders(events, after) {
  const out = [];
  const walk = (done, left) => {
    if (!left.length) return void out.push(done);
    for (const e of left)
      if ((after[e] ?? []).every(b => done.includes(b)))
        walk([...done, e], left.filter(x => x !== e));
  };
  walk([], events);
  return out;
}

test('three quick Shift+Tab presses from "accept edits" end in "ask first", and the indicator shows the last pick all along, in every order of echoes and answers', async () => {
  const { nextMode } = await import('../mod/input.js');
  // What happens for each press: the pane says its own request to the store at once (P);
  // the daemon's answer comes back to the pane (A), which says it to the store; and the
  // log brings the daemon's copy of the request (L) and of the answer (LA), numbered
  // there in the order Claude Code got them.
  const events = ['P1', 'P2', 'P3', 'A1', 'A2', 'A3', 'L1', 'L2', 'L3', 'LA1', 'LA2', 'LA3'];
  const after = {
    P2: ['P1'], P3: ['P2'],
    A1: ['P1'], A2: ['P2'], A3: ['P3'],
    L1: ['P1'], L2: ['P2', 'L1'], L3: ['P3', 'L2'],
    LA1: ['L1'], LA2: ['L2', 'LA1'], LA3: ['L3', 'LA2'],
  };
  const all = orders(events, after);
  assert.ok(all.length > 1000, String(all.length));
  for (const named of [true, false]) {
    for (const order of all) {
      const state = createState();
      feed(state, { type: 'system', subtype: 'init', permissionMode: 'acceptEdits' });
      const asked = [];
      let picked = 'acceptEdits';
      for (const event of order) {
        const n = Number(event.at(-1));
        const answer = named ? { mode: asked[n - 1] } : {};
        if (event[0] === 'P') {
          picked = nextMode(shownMode(state), { bypass: true });
          asked.push(picked);
          const request = { subtype: 'set_permission_mode', mode: picked };
          feed(state, { type: 'control_request', request_id: `pane-${n}`, request, mine: true }, 'u');
        } else if (event[0] === 'A')
          feed(state, {
            type: 'control_response',
            response: { subtype: 'success', request_id: `pane-${n}`, same_as: `mc-1-${n + 4}`, response: answer },
          });
        else if (event.startsWith('LA'))
          feed(state, {
            type: 'control_response',
            response: { subtype: 'success', request_id: `mc-1-${n + 4}`, response: answer },
          });
        else
          feed(
            state,
            { type: 'control_request', request_id: `mc-1-${n + 4}`, request: { subtype: 'set_permission_mode', mode: asked[n - 1] } },
            'u'
          );
        assert.equal(shownMode(state), picked, `${order.join(' ')}: after ${event}`);
      }
      assert.deepEqual(asked, ['plan', 'bypassPermissions', 'default'], order.join(' '));
      assert.deepEqual([state.session.mode, state.session.pendingMode], ['default', null], order.join(' '));
    }
  }
});

test('a mode asked for from elsewhere (another pane, the log read back) shows as pending until its answer; an answer read twice, or after a later one, changes nothing', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', permissionMode: 'default' });
  const ask = (id, mode) => feed(state, { type: 'control_request', request_id: id, request: { subtype: 'set_permission_mode', mode } }, 'u');
  const answer = (id, mode, more = {}) =>
    feed(state, { type: 'control_response', response: { subtype: 'success', request_id: id, response: { mode }, ...more } });
  ask('mc-1-3', 'plan');
  assert.equal(shownMode(state), 'plan');
  assert.equal(state.session.mode, 'default');
  answer('mc-1-3', 'plan');
  assert.deepEqual([state.session.mode, state.session.pendingMode], ['plan', null]);
  // A later request and its answer, then the earlier answer once more: the later stands.
  ask('mc-1-5', 'acceptEdits');
  answer('mc-1-5', 'acceptEdits');
  answer('mc-1-3', 'plan');
  assert.equal(shownMode(state), 'acceptEdits');
  // Nor does the earlier request, read again, show as pending.
  ask('mc-1-3', 'plan');
  assert.equal(shownMode(state), 'acceptEdits');
  // Claude Code started again: its daemon counts from the start, and is believed.
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  ask('mc-1-1', 'plan');
  answer('mc-1-1', 'plan');
  assert.equal(shownMode(state), 'plan');
});

test('a model picked twice in quick succession: the second pick is shown until its own answer, whichever answer comes first', () => {
  for (const first of ['A1', 'A2']) {
    const state = createState();
    feed(state, { type: 'system', subtype: 'init', model: 'claude-old-1' });
    const pick = (n, model) =>
      feed(state, { type: 'control_request', request_id: `pane-${n}`, request: { subtype: 'set_model', model }, mine: true }, 'u');
    const answered = (n, model) =>
      feed(state, {
        type: 'control_response',
        response: { subtype: 'success', request_id: `pane-${n}`, same_as: `mc-1-${n}`, response: { model } },
      });
    pick(1, 'opus');
    pick(2, 'haiku');
    assert.equal(state.session.pendingModel, 'haiku');
    const answers = { A1: () => answered(1, 'claude-opus-9'), A2: () => answered(2, 'claude-haiku-9') };
    answers[first]();
    assert.equal(state.session.pendingModel, first === 'A2' ? null : 'haiku', first);
    answers[first === 'A1' ? 'A2' : 'A1']();
    assert.deepEqual([state.session.model, state.session.pendingModel], ['claude-haiku-9', null], first);
  }
});

test('the kinds of the last two hundred requests are kept, no more: an answer to one older than that says nothing about the session', () => {
  const state = createState();
  feed(state, { type: 'system', subtype: 'init', permissionMode: 'default' });
  feed(state, { type: 'control_request', request_id: 'old', request: { subtype: 'set_permission_mode', mode: 'plan' } }, 'u');
  for (let n = 0; n < 200; n += 1)
    feed(state, { type: 'control_request', request_id: `usage-${n}`, request: { subtype: 'get_context_usage' } }, 'u');
  assert.equal(state.requests.size, 200);
  assert.equal(state.wanted.size, 0);
  feed(state, { type: 'control_response', response: { subtype: 'success', request_id: 'old', response: { mode: 'plan' } } });
  assert.equal(state.session.mode, 'default');
});

// -- system messages that have nothing to do with the turn -----------------------------------------------

test('a change Claude published (a pull request made, pushed to, merged) is a note with its link, once; an elicitation that ended is nothing to show', () => {
  const state = createState();
  const published = more =>
    feed(state, { type: 'system', subtype: 'code_change_published', provider: 'github', repo: 'acme/site', identifier: '412', url: 'https://github.com/acme/site/pull/412', ...more });
  published({});
  assert.deepEqual(held(state), ['note info/published: Published acme/site #412: https://github.com/acme/site/pull/412']);
  // Every push to its branch says it again: one note is enough.
  published({});
  assert.equal(state.items.length, 1);
  published({ identifier: '413', url: 'https://github.com/acme/site/pull/413' });
  assert.equal(state.items.length, 2);
  // The address is text from a command's output: only a web address is shown as one.
  published({ repo: 'x/y', identifier: '1', url: 'javascript:alert(1)' });
  published({ repo: 'x/z', identifier: '2', url: 'file:///etc/passwd' });
  assert.deepEqual(held(state).slice(2), ['note info/published: Published x/y #1', 'note info/published: Published x/z #2']);
  published({ repo: undefined, identifier: undefined, url: 'https://review.example.com/c/7' });
  assert.equal(held(state).at(-1), 'note info/published: Published: https://review.example.com/c/7');
  feed(state, { type: 'system', subtype: 'elicitation_complete', mcp_server_name: 'docs', elicitation_id: 'e1' });
  assert.equal(state.items.length, 5);
  // Neither counts as a kind of message the pane does not know.
  assert.deepEqual([...state.unknown], []);
  feed(state, { type: 'system', subtype: 'something_new' });
  assert.deepEqual([...state.unknown], [['system/something_new', 1]]);
});
