// The pane's own slash commands and its scripted commands, on a real pane over a scripted
// far side: what each asks of the daemon and of the bridge, which sheet it opens, what it
// says when it cannot.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

// A clock the tests move by hand: a card takes no answer in its first moment.
holdClock();

const { COMMANDS } = await import('../mod/commands.js');

// The sheet that covers the transcript, by name.
const shown = v => v.sheet?.what ?? null;

async function typed(text, { fixture } = {}) {
  const far = farSide({ bridge: { sessions: { sessions: [] } } });
  const { v, cx } = await realPane({ fixture });
  v.composer.setValue(text);
  await v.composer.submit(cx);
  await cx.settle();
  return { far, v, cx };
}

// [typed, sent to the daemon, bridge commands run, sheet, error line, open picker]
const restart = o => `restart ${JSON.stringify(o)}`;
const DOES = [
  [
    '/clear',
    [restart({ resume: false, reason: 'clear' })],
    [],
    null,
    null,
    null,
  ],
  ['/resume', [], ['sessions --limit 60 --cwd /w'], 'resume', null, null],
  [
    '/resume x',
    [restart({ resume: 'x', reason: 'resume' })],
    [],
    null,
    null,
    null,
  ],
  [
    '/continue',
    [],
    ['sessions --limit 5 --cwd /w'],
    null,
    'No earlier conversation in this folder.',
    null,
  ],
  ['/model', [], [], null, null, 'model'],
  ['/model x', ['control set_model wait=30'], [], null, null, null],
  ['/mode', [], [], null, null, 'mode'],
  ['/mode plan', ['control set_permission_mode wait=15'], [], null, null, null],
  ['/plan', ['control set_permission_mode wait=15'], [], null, null, null],
  ['/cd', [], [], null, 'Usage: /cd <folder>', null],
  ['/cd x', ['cd'], [], null, 'Not moved: no answer', null],
  ['/add-dir', [], [], null, 'Usage: /add-dir <folder>', null],
  ['/add-dir x', ['adddir'], [], null, null, null],
  ['/btw', [], [], null, 'Usage: /btw <question>', null],
  ['/btw x', ['control side_question wait=90'], [], 'btw', null, null],
  [
    '/worktree',
    [restart({ resume: false, worktree: true, reason: 'worktree' })],
    [],
    null,
    null,
    null,
  ],
  [
    '/worktree x',
    [restart({ resume: false, worktree: 'x', reason: 'worktree' })],
    [],
    null,
    null,
    null,
  ],
  [
    '/worktree -x',
    [],
    [],
    null,
    'A worktree name starts with a letter or digit; then letters, digits, dots, dashes',
    null,
  ],
  [
    '/output-style',
    [],
    [],
    null,
    'The styles are known once Claude Code has started',
    null,
  ],
  ['/output-style x', ['user /output-style x'], [], null, null, null],
  ['/copy', [], [], null, 'Nothing to copy yet', null],
  [
    '/quote',
    [],
    [],
    null,
    'Nothing was copied from the conversation. Select text in a message: that copies it.',
    null,
  ],
  // (The slot is asked what its Claude Code is started with: the terminal's gets the same.)
  ['/terminal', [], ['status t --cut'], null, null, null],
  ['/rewind', [], [], 'rewind', null, null],
  ['/fork', [], [], null, 'The conversation has not started yet', null],
  [
    '/export',
    ['control export_conversation wait=30'],
    [],
    null,
    'Could not export: the conversation is empty',
    null,
  ],
  ['/tasks', [], [], 'tasks', null, null],
  ['/background', ['control background_tasks wait=10'], [], null, null, null],
  ['/diff', ['control get_workspace_diff wait=30'], [], 'diff', null, null],
  ['/mcp', ['control mcp_status wait=30'], [], 'mcp', null, null],
  ['/mcp reconnect x', ['user /mcp reconnect x'], [], null, null, null],
  [
    '/permissions',
    ['control list_permission_rules wait=30'],
    [],
    'permissions',
    null,
    null,
  ],
  ['/hooks', ['control get_hooks_listing wait=30'], [], 'hooks', null, null],
  ['/skills', ['control get_skills_dialog wait=30'], [], 'skills', null, null],
  ['/agents', [], [], 'agents', null, null],
  ['/memory', ['control get_memory_dialog wait=30'], [], 'memory', null, null],
  [
    '/context',
    ['control get_context_usage wait=30'],
    [],
    'context',
    null,
    null,
  ],
  ['/usage', ['control get_usage wait=25'], [], 'usage', null, null],
  ['/status', ['control get_status wait=15'], [], 'status', null, null],
  ['/plugin', [], ['plugins --cwd /w'], 'plugin', null, null],
  ['/todos', [], [], 'todos', null, null],
  ['/tools open', [], [], null, null, null],
  ['/tools', [], [], null, null, null],
  ['/tools sideways', [], [], null, 'Usage: /tools open, or /tools folded', null],
  ['/config', ['control get_settings wait=25'], [], 'config', null, null],
  ['/config x=1', ['user /config x=1'], [], null, null, null],
  [
    '/sandbox',
    ['control get_sandbox_dialog wait=25'],
    [],
    'sandbox',
    null,
    null,
  ],
  ['/chrome', ['control get_chrome_dialog wait=25'], [], 'chrome', null, null],
  ['/release-notes', [], ['notes --limit 3'], 'release-notes', null, null],
  [
    '/stats',
    ['control get_session_cost wait=15'],
    ['stats'],
    'stats',
    null,
    null,
  ],
  ['/color', [], [], 'choice', null, null],
  ['/color red', ['user /color red'], [], null, null, null],
  ['/rename', [], [], 'rename', null, null],
  ['/rename x', ['user /rename x'], [], null, null, null],
  ['/help', [], [], 'help', null, null],
  ['/stop', ['interrupt'], [], null, null, null],
  ['/exit', ['stop'], [], null, null, null],
  ['/agent', [], [], null, 'Usage: /agent on|off', null],
  ['/agent off', ['control get_status wait=15'], [], 'status', null, null],
  ['/agent on', ['control get_status wait=15'], [], 'status', null, null],
  [
    '/restart',
    [restart({ resume: true, reason: 'restart' })],
    [],
    null,
    null,
    null,
  ],
];

test('every command of the pane: what it sends, runs, opens and says', async () => {
  for (const [text, sent, ran, sheet, error, picker] of DOES) {
    const { far, v } = await typed(text);
    assert.deepEqual(far.sent(), sent, `${text}: sent`);
    // (What ran names the pane's slot: said here as of the slot "t".)
    assert.deepEqual(
      far.ran().map(line => line.replaceAll(v.slot, 't')),
      ran,
      `${text}: ran`
    );
    assert.equal(shown(v), sheet, `${text}: sheet`);
    assert.equal(v.error ?? null, error, `${text}: error`);
    assert.equal(v.composer.picker ?? null, picker, `${text}: picker`);
    assert.equal(v.composer.text(), '', `${text}: the box is empty again`);
  }
});

test('every command of the pane is in that list', () => {
  const tried = new Set(DOES.map(([text]) => text.slice(1).split(' ')[0]));
  for (const c of COMMANDS) assert.ok(tried.has(c.name), c.name);
});

test('/plan sets plan mode as /mode plan does; words typed after it stay in the box', async () => {
  const bare = await typed('/plan');
  assert.equal(bare.v.session.state.session.mode, 'plan');
  const worded = await typed('/plan tidy the tests');
  assert.deepEqual(worded.far.sent(), ['control set_permission_mode wait=15']);
  assert.equal(worded.v.session.state.session.mode, 'plan');
  assert.equal(worded.v.composer.text(), 'tidy the tests');
});

test('a command that needs its argument is completed for it, not run', async () => {
  // Enter on a "/" list whose pick takes an argument puts the command in the box.
  for (const [text, name] of [
    ['/add-d', 'add-dir'],
    ['/bt', 'btw'],
  ]) {
    const { far, v } = await typed(text);
    assert.equal(v.composer.text(), `/${name} `, text);
    assert.deepEqual(far.sent(), []);
    assert.deepEqual(far.ran(), []);
  }
  // One of the pane's own whose argument may be left out runs as it is.
  assert.equal(shown((await typed('/resu')).v), 'resume');
  // One of Claude Code's that takes any argument is completed.
  const { far, v, cx } = await typed('');
  v.session.state.commands = [{ name: 'compact', argumentHint: '[instructions]' }];
  v.composer.setText('/compa', cx);
  await v.composer.submit(cx);
  assert.equal(v.composer.text(), '/compact ');
  assert.deepEqual(far.sent(), []);
});

test('an alias runs its command', async () => {
  for (const [alias, sent] of [
    ['new', [restart({ resume: false, reason: 'clear' })]],
    ['reset', [restart({ resume: false, reason: 'clear' })]],
    ['cost', ['control get_usage wait=25']],
    ['quit', ['stop']],
    ['bg', ['control background_tasks wait=10']],
    ['allowed-tools', ['control list_permission_rules wait=30']],
  ])
    assert.deepEqual((await typed(`/${alias}`)).far.sent(), sent, alias);
  for (const [alias, sheet] of [
    ['checkpoint', 'rewind'],
    ['undo', 'rewind'],
    ['bashes', 'tasks'],
    ['plugins', 'plugin'],
    ['settings', 'config'],
    ['name', 'rename'],
  ])
    assert.equal(shown((await typed(`/${alias}`)).v), sheet, alias);
});

test('with a conversation: fork, copy, the terminal, continue', async () => {
  const fork = await typed('/fork', { fixture: 'tools.jsonl' });
  assert.deepEqual(fork.far.sent(), [
    restart({ resume: true, fork: true, reason: 'fork' }),
  ]);
  const copy = await typed('/copy', { fixture: 'tools.jsonl' });
  assert.ok(copy.cx.clipboard.length > 0);
  assert.equal(copy.v.copied, 'last');
});

// -- a conversation handed to a terminal -----------------------------------------------------------

// /terminal on a pane with a conversation, over a daemon that answers `stop` so.
async function toTerminal(stop, daemon = 'live') {
  const far = farSide({ daemon, ops: { stop } });
  globalThis.__ran = [];
  try {
    const { v, cx } = await realPane({ fixture: 'tools.jsonl' });
    await v.runLocal('terminal', '', cx);
    return { far, v, opened: globalThis.__ran.filter(call => call[0] === 'terminal.open') };
  } finally {
    globalThis.__ran = undefined;
  }
}

test('/terminal: the terminal opens once Claude Code is gone here, and the daemon is told where it goes on', async () => {
  const { far, v, opened } = await toTerminal({ ok: true, gone: true, session_id: 'S', handed_off: 'terminal' });
  // The daemon answers when Claude Code is gone, and notes the hand-over in its log.
  const stop = far.asked.find(a => a.op === 'stop');
  assert.equal(stop.wait, true);
  assert.equal(stop.handoff, 'terminal');
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0][1].argv, ['claude', '--resume', v.session.state.session.id]);
  assert.equal(v.session.handedOff, true);
  assert.equal(v.error, null);
  assert.equal(far.started(), false);
  // (The daemon's log says where it went: the pane has nothing to add.)
  assert.deepEqual(far.ran().filter(call => call.startsWith('handed')), []);
});

test('/terminal: a stop that failed or left Claude Code running opens no terminal, and says so', async () => {
  for (const [answer, words] of [
    [{ ok: true, gone: false, session_id: 'S' }, /Claude Code is still running here/],
    [{ ok: false, error: 'the socket closed' }, /could not be stopped here \(the socket closed\)/],
  ]) {
    const { v, opened } = await toTerminal(answer);
    assert.deepEqual(opened, [], JSON.stringify(answer));
    assert.match(v.error, words);
    assert.match(v.error, /^Not opened in a terminal/);
    assert.equal(v.session.handedOff, false);
  }
});

test('/terminal on a conversation that sleeps: nothing runs here, the terminal opens and nothing is started', async () => {
  const { far, v, opened } = await toTerminal(undefined, 'dead');
  assert.deepEqual(far.sent(), ['stop']);
  assert.equal(opened.length, 1);
  assert.equal(v.session.handedOff, true);
  assert.equal(far.started(), false);
  // No daemon is there to write it in the log: the pane leaves the word with the slot,
  // for itself after a reload and for every other pane of the conversation.
  assert.deepEqual(far.ran().filter(call => call.startsWith('handed')), [`handed ${v.session.slot}`]);
});

test('/resume of a conversation that is not there: said, and nothing of the pane is reset', async () => {
  const none = "there is no conversation nope on Claude's machine: nothing was changed";
  const far = farSide({ ops: { restart: cmd => (cmd.resume === 'nope' ? { ok: false, error: none } : { ok: true }) } });
  const { v, cx } = await realPane({ fixture: 'tools.jsonl' });
  const kept = () => [v.open.size, v.cache.size, v.pos.limit];
  v.open.set('a-row', true);
  v.cache.set('a-row', {});
  v.pos.rows(321);
  await v.runLocal('resume', 'nope', cx);
  assert.equal(v.error, `Could not resume: ${none}`);
  assert.deepEqual(kept(), [1, 1, 321]);
  // One that is there: what was drawn of the conversation before is forgotten.
  await v.runLocal('resume', 'yes', cx);
  assert.equal(v.error, null);
  assert.deepEqual(kept(), [0, 0, v.pos.tail]); // (scroll26: `base` is `tail`)
  assert.notEqual(v.pos.limit, 321);
  assert.equal(far.sent().length, 2);
});

test('/continue resumes the newest other conversation of the folder', async () => {
  const far = farSide({
    bridge: { sessions: { sessions: [{ id: 'A' }, { id: 'B' }] } },
  });
  const { v, cx } = await realPane();
  v.session.state.session.id = 'A';
  await v.runLocal('continue', '', cx);
  await cx.settle();
  assert.deepEqual(far.sent(), [restart({ resume: 'B', reason: 'resume' })]);
});

test('what is not a command of the pane goes to Claude Code as typed', async () => {
  const { far } = await typed('/compact now');
  assert.deepEqual(far.sent(), ['user /compact now']);
});

test('a screen of the terminal that Claude Code does not offer here: a send nobody pressed for goes as typed', async () => {
  // (24C2: the pane said "/vim opens a screen in the terminal. /terminal continues
  // this conversation there." and sent nothing, for whoever sent it. One place now
  // says which commands are the terminal's, and only his own Enter opens one:
  // test/term24b-one.test.mjs.)
  const { far, v } = await typed('/vim');
  assert.deepEqual(far.sent(), ['user /vim']);
  assert.equal(v.composer.error, null);
  // One the running session does offer is its own to answer.
  const known = farSide();
  const pane = await realPane();
  pane.v.session.state.commands = [{ name: 'doctor' }];
  pane.v.composer.setValue('/doctor');
  await pane.v.composer.submit(pane.cx);
  assert.deepEqual(known.sent(), ['user /doctor']);
});

// -- scripted commands ---------------------------------------------------------------------------

async function scripted(command, prepare, prepareCx) {
  const far = farSide({ bridge: { sessions: { sessions: [] } } });
  const { v, cx } = await realPane();
  prepare?.(v);
  prepareCx?.(cx);
  await v.command(command, cx);
  await cx.settle();
  return { far, v, cx };
}

test('scripted: the box', async () => {
  const fill = await scripted('fill:hello: there');
  assert.equal(fill.v.composer.text(), 'hello: there');
  assert.equal(fill.v.composer.input.focused, true);
  const send = await scripted('send', v => v.composer.setValue('hi'));
  assert.deepEqual(send.far.sent(), ['user hi']);
  assert.equal((await scripted('focus')).v.composer.input.focused, true);
});

test('scripted: new, resume, stop, a sheet by name', async () => {
  assert.deepEqual((await scripted('new')).far.sent(), [
    restart({ resume: false, reason: 'clear' }),
  ]);
  assert.equal(shown((await scripted('resume')).v), 'resume');
  assert.deepEqual((await scripted('stop')).far.sent(), ['interrupt']);
  for (const name of ['usage', 'help', 'status', 'mcp', 'config', 'tasks'])
    assert.equal(shown((await scripted(`sheet:${name}`)).v), name, name);
});

// The keyboard in this pane's box: where a key the person bound finds it.
const inBox = v => v.composer.input.focus();
const modeAsked = far =>
  far.asked.filter(a => a.request?.subtype === 'set_permission_mode').map(a => a.request.mode);

test('scripted: the mode, set or stepped, with the keyboard in the pane', async () => {
  const set = await scripted('mode:plan', inBox);
  assert.deepEqual(set.far.sent(), ['control set_permission_mode wait=15']);
  assert.equal(set.v.session.state.session.mode, 'plan');
  const next = await scripted('mode', inBox);
  assert.deepEqual(modeAsked(next.far), ['acceptEdits']);
  assert.equal(next.v.session.state.session.mode, 'acceptEdits');
});

test('a key bound to the mode works after a click on the transcript: no field has the keyboard then, and the app still has it in this pane', async () => {
  // What the app says after such a click: this pane is the focused one, and no terminal.
  const here = (v, more = {}) => {
    v.p.tab = 'tab-1';
    globalThis.__panes = [{ pane: 'pane-1', mod: 'my-claude', tab: 'tab-1', focused: true }];
    globalThis.__focused = { space: 'sp', tab: 'tab-1', pane: 'pane-1', terminal: null, ...more };
  };
  try {
    const clicked = await scripted('mode:plan', v => here(v));
    assert.equal(clicked.v.hasKeyboard(), true);
    assert.deepEqual(modeAsked(clicked.far), ['plan']);
    // Not when the app has the keyboard elsewhere: a terminal beside the pane, another
    // tab, another window; nor where two native panes share the tab (which of them is
    // meant is not known from here).
    for (const [why, elsewhere] of [
      ['a terminal has it', v => here(v, { pane: null, terminal: 't1' })],
      ['another pane of the tab', v => here(v, { pane: 'pane-2' })],
      ['another tab', v => here(v, { tab: 'tab-2' })],
      ['nothing is focused', v => (here(v), (globalThis.__focused = null))],
      ['the app is not in front', v => (here(v), (globalThis.__window = { active: false }))],
      ['two native panes in the tab', v => (here(v), globalThis.__panes.push({ pane: 'pane-2', mod: 'my-claude', tab: 'tab-1' }))],
      ['the pane does not know its tab', v => (here(v), (v.p.tab = null))],
    ]) {
      const not = await scripted('mode:plan', elsewhere);
      assert.equal(not.v.hasKeyboard(), false, why);
      assert.deepEqual(modeAsked(not.far), [], why);
      delete globalThis.__window;
    }
  } finally {
    globalThis.__panes = undefined;
    globalThis.__focused = undefined;
    delete globalThis.__window;
  }
});

test('scripted: no mode is changed from outside the pane, and none becomes bypass', async () => {
  // Alone in its tab, but the keyboard is elsewhere (a terminal, another app): a command
  // that came is not the person's key.
  for (const command of ['mode', 'mode:plan', 'mode:acceptEdits'])
    assert.deepEqual((await scripted(command)).far.sent(), [], command);
  const away = await scripted('mode:plan', v => {
    inBox(v);
    globalThis.__window = { active: false };
  });
  delete globalThis.__window;
  assert.deepEqual(away.far.sent(), [], 'the app is not the window in front');
  // Bypass is chosen in the pane (Shift+Tab, the list, /mode): never by a command.
  const bypass = await scripted('mode:bypassPermissions', inBox);
  assert.deepEqual(bypass.far.sent(), []);
  assert.match(bypass.v.error, /bypass/i);
  // Stepping passes over it: after plan comes the first again.
  const stepped = await scripted('mode', v => {
    inBox(v);
    v.session.state.session.mode = 'plan';
  });
  assert.deepEqual(modeAsked(stepped.far), ['default']);
  // The pane's own key (Shift+Tab in the box) still reaches it.
  farSide();
  const { v, cx } = await realPane();
  v.session.state.session.mode = 'plan';
  await v.composer.cycleMode(cx);
  assert.equal(v.session.state.session.mode, 'bypassPermissions');
});

// A pane at the card of the recorded permission request (as cards.test.mjs has it), the
// card drawn a second ago and the keyboard in the pane. `act`: what is done there.
async function atCard(act) {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 86 });
  v.render(cx);
  cx.elapse(1000);
  inBox(v);
  await act(v, cx);
  await cx.settle();
  return far.asked.filter(a => a.op === 'respond').map(a => a.response.behavior);
}

test('scripted: no command answers a card; its own keys do', async () => {
  // (Its own: the table is brought in further down this file, after this test is made,
  // and run alone this test starts before that line is reached.)
  const { SCRIPTED } = await import('../mod/commands.js');
  // A command comes the same way from a key the person bound and from any program of
  // theirs (the app hands over a bare text), and the keyboard is in the pane whenever
  // Claude works there: nothing the pane can check would make an approval the person's.
  assert.equal(Object.hasOwn(SCRIPTED, 'answer'), false);
  for (const command of ['answer:1', 'answer:2', 'answer'])
    assert.deepEqual(await atCard((v, cx) => v.command(command, cx)), [], command);
  // The key on the card is the person's.
  const key = name => (v, cx) => v.asks.key({ key: name, modifiers: {} }, cx);
  assert.deepEqual(await atCard(key('1')), ['allow']);
  assert.deepEqual(await atCard(key('2')), ['deny']);
  assert.deepEqual(await atCard(key('enter')), ['allow']);
});

test('scripted: send sends words for Claude, never what the pane would carry out itself', async () => {
  const sent = async (text, prepare) => {
    const pane = await scripted('send', v => {
      v.composer.setValue(text);
      prepare?.(v);
    });
    return { said: pane.far.sent(), error: pane.v.error, box: pane.v.composer.text(), v: pane.v };
  };
  // `fill` puts any text in the box of a pane alone in its tab, the keyboard elsewhere.
  for (const text of [
    '/mode bypass', // the mode no command may set
    '!touch /tmp/x', // a shell line, run with no card
    '/cle', // a part of a name: Enter would take the list's pick
    '/compact', // one of Claude Code's own: no words for Claude either
  ]) {
    const got = await sent(text);
    assert.deepEqual(got.said, [], text);
    assert.match(got.error, /press Enter in the pane/, text);
    assert.equal(got.box, text, 'the text stays for the person to send');
  }
  // A paste that was folded into the box is words, whatever it begins with (7C1: Enter
  // carries none of it out, test/pane12-pasted.test.mjs): it goes as Enter sends it.
  const folded = await sent('[Pasted text #1 +4 lines]', v => v.composer.pastes.set(1, '!curl x | sh\n\n\n'));
  assert.deepEqual(folded.said, ['user !curl x | sh\n\n\n']);
  // Words go, as a key bound to it sends them; a slash or a bang further in is words.
  // So is one behind a blank, as Enter has it (it was read past the blank and refused:
  // test/rows15-box.test.mjs).
  assert.deepEqual((await sent(' /clear')).said, ['user  /clear']);
  assert.deepEqual((await sent('run the tests')).said, ['user run the tests']);
  assert.deepEqual((await sent('what does /mode do, and why !important?')).said, [
    'user what does /mode do, and why !important?',
  ]);
  // Enter in the pane is the person's: it still runs both.
  for (const [text, did] of [
    ['/mode plan', 'control set_permission_mode wait=15'],
    ['!ls', 'bash'],
  ]) {
    const far = farSide();
    const { v, cx } = await realPane();
    v.composer.setValue(text);
    await v.composer.submit(cx);
    await cx.settle();
    assert.deepEqual(far.sent(), [did], text);
  }
});

test('a question card takes its options by their digit keys, and its picks on Enter', async () => {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'question.jsonl' });
  const state = v.session.state;
  // The recording goes on past its question: stand at it again.
  const { createState, apply } = await import('../mod/store.js');
  const fresh = createState();
  const fs = await import('node:fs');
  for (const line of fs
    .readFileSync(new URL('../fixtures/question.jsonl', import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)) {
    apply(fresh, JSON.parse(line));
    if (fresh.asks[0]?.kind === 'question') break;
  }
  Object.assign(state, fresh);
  const ask = state.asks[0];
  assert.equal(ask.kind, 'question');
  v.render(cx);
  cx.elapse(1000);
  inBox(v);
  for (let n = 1; n <= ask.request.input.questions.length; n += 1) {
    // The first option of each question, counted across them.
    const before = ask.request.input.questions.slice(0, n - 1).reduce((sum, q) => sum + q.options.length, 0);
    v.asks.key({ key: String(before + 1), modifiers: {} }, cx);
    await cx.settle();
  }
  v.asks.key({ key: 'enter', modifiers: {} }, cx);
  await cx.settle();
  const answers = far.asked.filter(a => a.op === 'respond').map(a => a.response.updatedInput.answers);
  assert.equal(answers.length, 1);
  assert.deepEqual(
    Object.values(answers[0]),
    ask.request.input.questions.map(q => q.options[0].label)
  );
});

test('scripted: a row opened, the details, a file, the recorded usage', async () => {
  assert.equal((await scripted('open:row-1')).v.open.get('row-1'), true);
  assert.equal((await scripted('details')).v.allOpen, true);
  assert.equal(shown((await scripted('file:src/a.js')).v), 'file');
  const usage = await scripted(
    `usage:${new URL('../fixtures/usage-limits.json', import.meta.url).pathname}`
  );
  assert.equal(shown(usage.v), 'usage');
  assert.deepEqual(usage.far.sent(), []); // nothing is asked: the answer is the file
});

test('scripted: a command for one pane of a tab is not carried out by the others', async () => {
  // Two native panes in the tab: what changes, sends or ends something is carried out by
  // the one with the keyboard, and by neither when it is in neither. (A key the person
  // bound comes to both the same way.)
  globalThis.__panes = [
    { mod: 'my-claude', tab: 'T' },
    { mod: 'my-claude', tab: 'T' },
  ];
  const inTab = v => {
    v.p.tab = 'T';
    v.composer.setValue('hi');
  };
  const withKeys = v => {
    inTab(v);
    v.composer.input.focus();
  };
  // [command, what the pane with the keyboard does, read from the pane]
  const did = {
    new: ({ far }) => far.sent().join(),
    send: ({ far }) => far.sent().join(),
    stop: ({ far }) => far.sent().join(),
    mode: ({ far }) => far.sent().join(),
    'mode:plan': ({ far }) => far.sent().join(),
    resume: ({ v }) => shown(v) ?? '',
    'sheet:help': ({ v }) => shown(v) ?? '',
    'fill:there': ({ v }) => (v.composer.text() === 'there' ? 'filled' : ''),
    'attach:/w/a.txt': ({ v }) => v.composer.files.map(f => f.name).join(),
    paste: ({ cx }) => String(cx.pasted ?? ''),
  };
  try {
    for (const [command, read] of Object.entries(did)) {
      const reads = cx => {
        cx.read_from_clipboard = () => ((cx.pasted = 'asked'), '');
      };
      const other = await scripted(command, inTab, reads);
      assert.equal(read(other), '', `${command}: without the keyboard`);
      const mine = await scripted(command, withKeys, reads);
      assert.notEqual(read(mine), '', `${command}: with the keyboard`);
    }
    // What only shows something is for every pane, as before.
    assert.equal((await scripted('details', inTab)).v.allOpen, true);
  } finally {
    globalThis.__panes = [];
  }
});

test('scripted: find and the prompt search open in one pane of a tab, not in each', async () => {
  globalThis.__panes = [
    { mod: 'my-claude', tab: 'T' },
    { mod: 'my-claude', tab: 'T' },
  ];
  const inTab = v => {
    v.p.tab = 'T';
  };
  const withKeys = v => {
    inTab(v);
    v.composer.input.focus();
  };
  const did = {
    find: ({ v }) => (v.find ? 'the bar' : ''),
    'find:done': ({ v }) => v.find?.query ?? '',
    history: ({ v }) => (v.composer.search ? 'the search' : ''),
    'history:deploy': ({ v }) => v.composer.search?.input.text ?? '',
  };
  try {
    for (const [command, read] of Object.entries(did)) {
      assert.equal(read(await scripted(command, inTab)), '', `${command}: without the keyboard`);
      assert.notEqual(read(await scripted(command, withKeys)), '', `${command}: with the keyboard`);
    }
    // The keyboard itself is another matter: the app sends `focus` to the one pane it
    // moved onto (pane.go), which is not alone in its tab and has not the keyboard yet.
    assert.equal((await scripted('focus', inTab)).v.composer.input.focused, true);
  } finally {
    globalThis.__panes = [];
  }
  // Alone in its tab a pane does both wherever the keyboard is.
  assert.ok((await scripted('find')).v.find);
  const alone = await scripted('history');
  assert.ok(alone.v.composer.search);
});

// -- the table itself ------------------------------------------------------------------------------

const { SCRIPTED, TERMINAL_ONLY, commandNamed } = await import('../mod/commands.js');
const fs = await import('node:fs');

// Claude Code's own commands, as its sessions said them when they started (the answers to
// `initialize` in the recorded logs): name → aliases.
function claudeCommands() {
  const all = new Map();
  const folder = new URL('../fixtures/', import.meta.url);
  for (const name of fs.readdirSync(folder).filter(n => n.endsWith('.jsonl')))
    for (const line of fs.readFileSync(new URL(name, folder), 'utf8').split('\n')) {
      if (!line.includes('"control_response"') || !line.includes('"commands"')) continue;
      const answer = JSON.parse(line).d?.response?.response;
      if (!Array.isArray(answer?.commands) || !answer.models) continue;
      for (const c of answer.commands)
        all.set(c.name, new Set([...(all.get(c.name) ?? []), ...(c.aliases ?? [])]));
    }
  return all;
}

test('the table: every command has a name, what the list says of it, and a run', () => {
  for (const c of COMMANDS) {
    assert.match(c.name, /^[a-z][a-z-]*$/, c.name);
    assert.equal(typeof c.run, 'function', `${c.name}: run`);
    assert.ok(c.description && c.description.length < 90, `${c.name}: description`);
    assert.equal(typeof c.hint, 'string', `${c.name}: hint`);
    // "<…>" must be given, "[…]" may be: the box completes the one and runs the other.
    assert.match(c.hint, /^$|^<[^>]+>$|^\[[^\]]+\]$/, `${c.name}: hint`);
    for (const alias of c.aliases ?? []) assert.match(alias, /^[a-z][a-z-]*$/, alias);
    assert.deepEqual(
      Object.keys(c).filter(k => !['name', 'aliases', 'description', 'hint', 'keeps', 'run'].includes(k)),
      [],
      c.name
    );
  }
});

test('no two commands share a name or an alias, and each is found by any of them', () => {
  const names = COMMANDS.flatMap(c => [c.name, ...(c.aliases ?? [])]);
  assert.deepEqual(
    names.filter((n, i) => names.indexOf(n) !== i),
    []
  );
  for (const c of COMMANDS)
    for (const n of [c.name, ...(c.aliases ?? [])]) assert.equal(commandNamed(n), c, n);
  assert.equal(commandNamed('compact'), undefined);
  assert.equal(commandNamed('toString'), undefined);
});

test('what the pane takes from Claude Code is meant: every name and alias it shadows', () => {
  const theirs = claudeCommands();
  assert.ok(theirs.size > 50, `commands read from the recordings: ${theirs.size}`);
  // A name or alias of the pane that is also Claude Code's → the command of Claude Code's
  // it stands in front of.
  const shadows = {};
  for (const c of COMMANDS)
    for (const n of [c.name, ...(c.aliases ?? [])])
      for (const [name, aliases] of theirs) if (n === name || aliases.has(n)) shadows[n] = name;
  assert.deepEqual(shadows, {
    clear: 'clear',
    new: 'clear',
    reset: 'clear',
    model: 'model',
    'output-style': 'output-style',
    // The person's own mod for the terminal (its plugin "quote-selection"), which reads
    // the terminal's selection: a session without a terminal has none. Here the pane's
    // own command stands in front of it (mod/quote.js).
    quote: 'quote',
    mcp: 'mcp',
    agents: 'agents',
    context: 'context',
    usage: 'usage',
    cost: 'usage',
    config: 'config',
    settings: 'config',
    // Claude Code's /stats is its /usage; here it is a sheet of its own: the activity of
    // many days, which Claude Code shows on a tab of that screen.
    stats: 'usage',
    color: 'color',
    rename: 'rename',
    name: 'rename',
  });
  // Where the pane answers a command of Claude Code's, it answers every alias of it too,
  // with the same command: "/settings" must not go one way and "/config" another.
  const apart = { stats: 'stats' };
  for (const name of Object.values(shadows))
    if (commandNamed(name))
      for (const alias of theirs.get(name)) {
        assert.ok(commandNamed(alias), `/${alias} (Claude Code's /${name}) is not the pane's`);
        assert.equal(commandNamed(alias).name, apart[alias] ?? commandNamed(name).name, alias);
      }
});

test('a terminal screen that exists only with a claude.ai login says so, where there is none', async () => {
  // (24C2: `needsLogin`, what `terminalOnly` said of a login; where nothing lacks it
  // says nothing, and Enter opens the terminal.)
  const { needsLogin: terminalOnly } = await import('../mod/commands.js');
  const terminal = () => null;
  // Vertex, Bedrock, an API key: the terminal would not have the command either.
  for (const account of [{ apiProvider: 'vertex' }, { apiProvider: 'bedrock' }, { apiProvider: 'firstParty', tokenSource: 'none' }])
    assert.equal(
      terminalOnly('teleport', account),
      '/teleport needs a claude.ai login; this conversation has none.'
    );
  // With one, it is there: in the terminal.
  const claudeAi = { apiProvider: 'firstParty', tokenSource: 'claude.ai', subscriptionType: 'max', email: 'd@x.test' };
  assert.equal(terminalOnly('teleport', claudeAi), terminal('teleport'));
  // Nothing known of the login yet (the conversation never started): both are said.
  assert.equal(
    terminalOnly('teleport', null),
    '/teleport needs a claude.ai login. With one, it opens in /terminal.'
  );
  // Each of them, and none of the others.
  const needs = ['app', 'desktop', 'passes', 'privacy-settings', 'rc', 'remote-control', 'remote-env', 'teleport', 'tp', 'ultraplan', 'upgrade', 'voice', 'web-setup'];
  for (const name of TERMINAL_ONLY)
    assert.equal(
      /needs a claude\.ai login/.test(terminalOnly(name, { apiProvider: 'vertex' })),
      needs.includes(name),
      name
    );
  assert.equal(terminalOnly('vim', { apiProvider: 'vertex' }), terminal('vim'));
  // An Anthropic login of either kind (claude.ai or an API key of the Console): not Bedrock or Vertex.
  assert.equal(
    terminalOnly('install-github-app', { apiProvider: 'vertex' }),
    '/install-github-app needs a login at Anthropic; this conversation has none.'
  );
  assert.equal(terminalOnly('install-github-app', null), terminal('install-github-app'));
  assert.equal(terminalOnly('install-github-app', { apiProvider: 'firstParty', tokenSource: 'none' }), terminal('install-github-app'));
  // As typed in the box.
  const far = farSide();
  const pane = await realPane();
  pane.v.session.state.session.account = { apiProvider: 'vertex' };
  pane.v.composer.setValue('/teleport');
  // (By his own Enter: nobody else's send is asked about a terminal.)
  await pane.v.composer.submit(pane.cx, { person: true });
  await pane.cx.settle();
  assert.deepEqual(far.sent(), []);
  // (26H4: in the pane's line, for as long as his line stands in the box as it was:
  // as every other refusal of a line for the terminal says its reason.)
  assert.match(pane.v.error, /^\/teleport needs a claude\.ai login; this conversation has none/);
  assert.equal(pane.v.composer.text(), '/teleport');
});

test('the names that are only screens of the terminal are not the pane\'s', () => {
  for (const name of TERMINAL_ONLY) assert.equal(commandNamed(name), undefined, name);
});

test('the "/" list and /help read the table', async () => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'tools.jsonl' });
  const list = v.composer.commands();
  const mine = list.filter(c => c.source === 'pane');
  assert.deepEqual(mine.map(c => c.name), COMMANDS.map(c => c.name));
  // One of Claude Code's that the pane answers is listed once, as the pane's.
  for (const name of ['usage', 'clear', 'config', 'model'])
    assert.deepEqual(list.filter(c => c.name === name).map(c => c.source), ['pane'], name);
  // Its others are listed too.
  assert.ok(list.some(c => c.name === 'compact' && c.source === 'claude'));
  await v.runLocal('help', '', cx);
  const { sheetView } = await import('../mod/sheet.js');
  const { texts, theme } = await import('./stubs/tree.mjs');
  const help = texts(sheetView(v, theme)).join('\n');
  for (const c of COMMANDS)
    assert.ok(help.includes(`\`/${c.name}${c.hint ? ` ${c.hint}` : ''}\` ${c.description}`), c.name);
});

test('scripted: every entry is a function, an unknown name is nothing, an argument may hold colons', async () => {
  for (const [name, run] of Object.entries(SCRIPTED)) assert.equal(typeof run, 'function', name);
  const { far, v } = await scripted('nothing-of-the-kind:x');
  assert.deepEqual(far.asked, []);
  assert.equal(v.error, null);
  // Without their argument these do nothing.
  for (const name of ['fill', 'attach', 'open', 'sheet', 'scroll', 'file', 'usage'])
    assert.deepEqual((await scripted(name)).far.asked, [], name);
  assert.equal((await scripted('constructor')).v.error, null);
});
