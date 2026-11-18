// The pane's own slash commands and its scripted commands, on a real pane over a scripted
// far side: what each asks of the daemon and of the bridge, which sheet it opens, what it
// says when it cannot.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';

const { COMMANDS } = await import('../mod/commands.js');

// The sheet that covers the transcript, by name.
const shown = v => v.sheet?.what ?? null;

async function typed(text, { fixture } = {}) {
  const far = farSide({ bridge: { sessions: { sessions: [] } } });
  const { v, cx } = await realPane({ fixture });
  v.composer.input.text = text;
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
    'No earlier conversation in this folder',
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
  ['/terminal', [], [], null, null, null],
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
    assert.deepEqual(far.ran(), ran, `${text}: ran`);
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
});

test('/terminal: a stop that failed or left Claude Code running opens no terminal, and says so', async () => {
  for (const [answer, words] of [
    [{ ok: true, gone: false, session_id: 'S' }, /Claude Code is still running here/],
    // A daemon of an older version only says it will stop.
    [{ ok: true }, /Claude Code is still running here/],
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
});

test('/resume of a conversation that is not there: said, and nothing of the pane is reset', async () => {
  const none = 'there is no conversation nope on this machine: nothing was changed';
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
  assert.deepEqual(kept(), [0, 0, v.pos.base]);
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

test('a screen of the terminal that Claude Code does not offer here is said, not sent', async () => {
  const { far, v } = await typed('/vim');
  assert.deepEqual(far.sent(), []);
  assert.match(v.composer.error, /\/vim opens a screen in the terminal/);
  // One the running session does offer is its own to answer.
  const known = farSide();
  const pane = await realPane();
  pane.v.session.state.commands = [{ name: 'doctor' }];
  pane.v.composer.input.text = '/doctor';
  await pane.v.composer.submit(pane.cx);
  assert.deepEqual(known.sent(), ['user /doctor']);
});

// -- scripted commands ---------------------------------------------------------------------------

async function scripted(command, prepare) {
  const far = farSide({ bridge: { sessions: { sessions: [] } } });
  const { v, cx } = await realPane();
  prepare?.(v);
  await v.command(command, cx);
  await cx.settle();
  return { far, v, cx };
}

test('scripted: the box', async () => {
  const fill = await scripted('fill:hello: there');
  assert.equal(fill.v.composer.text(), 'hello: there');
  assert.equal(fill.v.composer.input.focused, true);
  const send = await scripted('send', v => (v.composer.input.text = 'hi'));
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

test('scripted: the mode, set or stepped', async () => {
  const set = await scripted('mode:plan');
  assert.deepEqual(set.far.sent(), ['control set_permission_mode wait=15']);
  assert.equal(set.v.session.state.session.mode, 'plan');
  const next = await scripted('mode');
  assert.deepEqual(next.far.sent(), ['control set_permission_mode wait=15']);
  assert.equal(next.v.session.state.session.mode, 'acceptEdits');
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
  // Two native panes in the tab, the keyboard in neither: nobody changes the mode.
  globalThis.__panes = [
    { mod: 'my-claude', tab: 'T' },
    { mod: 'my-claude', tab: 'T' },
  ];
  try {
    const other = await scripted('mode:plan', v => (v.p.tab = 'T'));
    assert.deepEqual(other.far.sent(), []);
    const mine = await scripted('mode:plan', v => {
      v.p.tab = 'T';
      v.composer.hasFocus = true;
    });
    assert.deepEqual(mine.far.sent(), ['control set_permission_mode wait=15']);
  } finally {
    globalThis.__panes = [];
  }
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
      Object.keys(c).filter(k => !['name', 'aliases', 'description', 'hint', 'run'].includes(k)),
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
