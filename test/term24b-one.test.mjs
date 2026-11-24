// tools/test.sh node test/term24b-one.test.mjs
// 24C2: two tables said which commands are the terminal's (commands.js TERMINAL_ONLY
// with `terminalOnly`'s sentences, and the program's own list: builtins.js `named`), and
// the same Enter answered by whichever had spoken. Before the list was read (a pane's
// first seconds, a wrapper as the program, three askings without an answer) "/theme"
// cleared the box and said "/theme opens a screen in the terminal. /terminal continues
// this conversation there."; after it, the terminal opened. "/upgrade" on a login that
// is none of claude.ai's was refused before, and after it Claude Code ended here for a
// command the terminal does not have without that login.
// One decider now: `named` (the program's list; the table of before while there is no
// list), and before it the login a command needs: refused as it was, whatever the list
// says. Only his own Enter, as ever.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PROGRAM, scans, terminalPane } from './stubs/term24.mjs';

const { TERMINAL_ONLY, needsLogin, reads } = await import('../mod/commands.js');
const { IN_TERMINAL } = await import('../mod/builtins.js');

const THEME = ['/', 't', 'h', 'e', 'm', 'e'];
// The program's commands with two the table of before has too, one of them for a
// claude.ai login only: each says who it is offered to as the reading of 2.1.331 does
// (`availability`, test/golden/scan-2.1.331.json; `needsLogin` goes by the row).
const MORE = {
  version: '2.1.331',
  commands: [
    ...PROGRAM.commands,
    {
      name: 'upgrade',
      aliases: [],
      kind: 'local-jsx',
      description: 'Upgrade to Max',
      hint: '',
      availability: ['claude-ai'],
    },
    {
      name: 'statusline',
      aliases: [],
      kind: 'prompt',
      description: 'Set up the status line',
      hint: '',
    },
    {
      name: 'install-github-app',
      aliases: [],
      kind: 'local-jsx',
      description: 'Set up Actions',
      hint: '',
      availability: ['claude-ai', 'console'],
    },
  ],
};
const CLAUDE_AI = {
  apiProvider: 'firstParty',
  tokenSource: 'claude.ai',
  subscriptionType: 'max',
};
const BEDROCK = { apiProvider: 'bedrock' };
// The list read (MORE) or not (null), by name.
const STATES = [
  ['not read yet', null],
  ['read', MORE],
];
// Nothing ended here, nothing was opened, nothing went to Claude.
const untouched = (m, what) => {
  assert.deepEqual(
    m.asked().filter(a => a === 'stop' || a.startsWith('user')),
    [],
    what
  );
  assert.deepEqual(m.app, [], what);
};
async function enter(m, line) {
  m.type(line);
  await m.enter();
  await m.over();
}

for (const [state, known] of STATES) {
  test(`"/theme" and Enter, the program's commands ${state}: the terminal opens with the line typed`, async t => {
    const m = await terminalPane(t, { known });
    await enter(m, '/theme');
    assert.deepEqual(m.asked(), ['status', 'stop']);
    assert.deepEqual(m.ran('terminal.open')[0].argv, [
      'claude',
      '--resume',
      'S',
    ]);
    assert.equal(m.line(), null);
    assert.equal(m.c.text(), '');
    m.idle();
    await m.seconds(1);
    await m.over();
    assert.deepEqual(m.hc(), [['keys', 't9', ...THEME]]);
  });

  test(`"/upgrade" on a login that is none of claude.ai's, ${state}: refused as it was, nothing ends, no terminal`, async t => {
    const m = await terminalPane(t, { known });
    m.v.session.state.session.account = BEDROCK;
    await enter(m, '/upgrade');
    assert.equal(
      m.line(),
      '/upgrade needs a claude.ai login; this conversation has none.'
    );
    // (26H4: his line stays, as at every other refusal of a line for the terminal.
    // The box was emptied here, and the line was not on ↑ either.)
    assert.equal(m.c.text(), '/upgrade');
    assert.equal(m.c.menu(), null, 'no "/" list over the sentence');
    untouched(m, state);
  });

  test(`…with a claude.ai login, ${state}: it opens`, async t => {
    const m = await terminalPane(t, { known });
    m.v.session.state.session.account = CLAUDE_AI;
    await enter(m, '/upgrade');
    assert.equal(m.ran('terminal.open').length, 1);
    assert.equal(m.line(), null);
  });

  test(`…and where Claude Code never said the login, ${state}: both are said, nothing ends`, async t => {
    const m = await terminalPane(t, { known });
    m.v.session.state.session.account = null;
    await enter(m, '/upgrade');
    assert.equal(
      m.line(),
      '/upgrade needs a claude.ai login. With one, it opens in /terminal.'
    );
    untouched(m, state);
  });

  test(`a login at Anthropic of either kind, ${state}: "/install-github-app" on Vertex is refused, with an API key it opens`, async t => {
    const m = await terminalPane(t, { known });
    m.v.session.state.session.account = { apiProvider: 'vertex' };
    await enter(m, '/install-github-app');
    assert.equal(
      m.line(),
      '/install-github-app needs a login at Anthropic; this conversation has none.'
    );
    untouched(m, state);
    const keyed = await terminalPane(t, { known });
    keyed.v.session.state.session.account = {
      apiProvider: 'firstParty',
      tokenSource: 'none',
    };
    await enter(keyed, '/install-github-app');
    assert.equal(keyed.ran('terminal.open').length, 1);
  });

  test(`"/statusline", ${state}: the terminal's own, opened there`, async t => {
    const m = await terminalPane(t, { known });
    await enter(m, '/statusline');
    assert.equal(m.ran('terminal.open').length, 1);
    assert.equal(m.line(), null);
  });
}

test('a wrapper as the program (the reading finds no command): the table of before decides', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, {
    version: '2.1.331',
    commands: [],
    reason: 'no commands in this program',
  });
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(2);
  await m.over();
  // (A reading that gives a reason and no command is an asking that failed: asked
  // again a minute later, three times; the table of before decides all the while.)
  assert.equal(m.of.known, false);
  await enter(m, '/theme');
  assert.equal(m.ran('terminal.open').length, 1);
});

test('three askings without an answer: the table of before decides', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, () => new Error('unreachable'));
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(500);
  await m.over();
  assert.equal(m.scans.length, 3);
  await enter(m, '/theme');
  assert.equal(m.ran('terminal.open').length, 1);
});

test("once it is read, the program's own list is the one that decides: a name of the old table it does not have goes to Claude Code", async t => {
  // (26H11 took "vim" out of the table, 2.1.331 has no such command: "stickers" is
  // one the table still has and this stand-in's program does not.)
  assert.ok(TERMINAL_ONLY.has('stickers'));
  const m = await terminalPane(t);
  await enter(m, '/stickers');
  assert.deepEqual(m.asked(), ['user /stickers']);
  assert.deepEqual(m.app, []);
  assert.equal(m.line(), null);
  // …and before it is read, the old table has it.
  const early = await terminalPane(t, { known: null });
  await enter(early, '/stickers');
  assert.equal(early.ran('terminal.open').length, 1);
});

test('a name of the old table that Claude Code says it has itself, or that the pane has, is theirs: before the list is read too', async t => {
  const m = await terminalPane(t, { known: null });
  m.v.session.state.commands = [{ name: 'theme', description: 'live' }];
  await enter(m, '/theme');
  assert.deepEqual(m.asked(), ['user /theme']);
  assert.deepEqual(m.app, []);
  // By another name of a live command, by a skill's name, by a name of the start.
  for (const state of [
    { commands: [{ name: 'looks', aliases: ['theme'] }] },
    { session: { skills: ['theme'] } },
    { session: { slashNames: ['theme'] } },
  ]) {
    const other = await terminalPane(t, { known: null });
    Object.assign(other.v.session.state, { commands: state.commands ?? [] });
    Object.assign(other.v.session.state.session, state.session ?? {});
    assert.equal(
      other.c.terminalFor(reads('/theme')),
      null,
      JSON.stringify(state)
    );
  }
});

test("with a file attached it is words for Claude, and nobody else's send opens nothing: before the list is read too", async t => {
  const m = await terminalPane(t, { known: null });
  m.c.files = [{ id: 1, path: '/w/a.txt', name: 'a.txt' }];
  assert.equal(m.c.terminalFor(reads('/theme', { files: true })), null);
  m.c.files = [];
  // (A send that says nobody pressed for it: the line goes as such a line always went.)
  m.put('/vim');
  await m.c.submit(m.cx, { person: false });
  await m.over();
  assert.deepEqual(m.asked(), ['user /vim']);
  assert.deepEqual(m.app, []);
  assert.equal(m.line(), null);
});

test("the list draws no row of the old table: its rows are the program's, once read", async t => {
  const m = await terminalPane(t, { known: null });
  assert.deepEqual(
    m.c.commands().filter(c => c.source === IN_TERMINAL),
    []
  );
  // What Enter is answered by, for a name of the table: a row all the same.
  assert.deepEqual(m.of.named('theme', m.v.session.state), {
    name: 'theme',
    aliases: [],
    description: '',
    hint: '',
    source: IN_TERMINAL,
    order: 9,
  });
  assert.equal(m.of.named('nonesuch', m.v.session.state), null);
  assert.equal(m.of.named('model', m.v.session.state), null, "the pane's own");
});

test('the login a command needs, by itself: each sentence, and null where nothing lacks', () => {
  assert.equal(
    needsLogin('teleport', BEDROCK),
    '/teleport needs a claude.ai login; this conversation has none.'
  );
  assert.equal(
    needsLogin('teleport', { apiProvider: 'firstParty', tokenSource: 'none' }),
    '/teleport needs a claude.ai login; this conversation has none.'
  );
  assert.equal(
    needsLogin('teleport', null),
    '/teleport needs a claude.ai login. With one, it opens in /terminal.'
  );
  assert.equal(needsLogin('teleport', CLAUDE_AI), null);
  assert.equal(
    needsLogin('install-github-app', { apiProvider: 'vertex' }),
    '/install-github-app needs a login at Anthropic; this conversation has none.'
  );
  assert.equal(needsLogin('install-github-app', null), null);
  assert.equal(
    needsLogin('install-github-app', {
      apiProvider: 'firstParty',
      tokenSource: 'none',
    }),
    null
  );
  for (const name of [
    'theme',
    'vim',
    'statusline',
    'ship',
    'nonesuch',
    'constructor',
    '__proto__',
  ])
    for (const account of [null, BEDROCK, CLAUDE_AI])
      assert.equal(needsLogin(name, account), null, name);
  // Each of them, and none of the others.
  const needs = [
    'app',
    'desktop',
    'passes',
    'privacy-settings',
    'rc',
    'remote-control',
    'remote-env',
    'teleport',
    'tp',
    'ultraplan',
    'upgrade',
    'voice',
    'web-setup',
  ];
  for (const name of TERMINAL_ONLY)
    assert.equal(
      /needs a claude\.ai login/.test(
        needsLogin(name, { apiProvider: 'vertex' }) ?? ''
      ),
      needs.includes(name),
      name
    );
});

test('what Enter reads of a line says nothing of a "screen" any more: one place decides', () => {
  assert.equal('screen' in reads('/theme'), false);
  assert.deepEqual(reads('/theme'), {
    kind: 'claude',
    begins: 'claude',
    name: 'theme',
    known: false,
    text: '/theme',
  });
});
