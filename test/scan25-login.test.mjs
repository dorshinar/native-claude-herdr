// tools/test.sh node test/scan25-login.test.mjs
// 25Q2. Which login a command of the terminal's needs was a table of 2.1.327's
// (commands.js NEEDS_LOGIN). 2.1.331 offers four more only to a claude.ai login (/access,
// /install-slack-app, /use-case, /autofix-pr): on a login that is none (Vertex), Enter
// ended the pane's Claude Code and opened a terminal that lacks the command. And it
// offers /teleport, /remote-env and /autofix-pr to a Console profile too, which the
// table refused. Now the reading of the program says each command's `availability` as
// its text gives it, and `needsLogin` goes by the row; the table is what stands while
// no reading is known, as TERMINAL_ONLY is.
// How 2.1.331 reads the field (its `Boe`): none: every login; a list: a login that has
// one of them: "claude-ai" (a claude.ai subscriber), "console" (no subscriber, first
// party), "console-profile" (signed in with a Console profile).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { terminalPane } from './stubs/term24.mjs';

const { needsLogin } = await import('../mod/commands.js');
const { scanned, IN_TERMINAL } = await import('../mod/builtins.js');

// What builtins.py answers of the real 2.1.331 (test_scan25.py holds it to the program).
const REAL = JSON.parse(
  readFileSync(new URL('./golden/scan-2.1.331.json', import.meta.url), 'utf8')
);
// The login as Claude Code 2.1.331 says it at its start (`account`; its `opt()`: a
// third-party provider says the provider alone; a claude.ai subscriber the plan and no
// token source; a Console profile neither; anything else where the token came from).
const CLAUDE_AI = { apiProvider: 'firstParty', subscriptionType: 'Claude Max' };
const VERTEX = { apiProvider: 'vertex' };
const KEY = {
  apiProvider: 'firstParty',
  tokenSource: 'none',
  apiKeySource: 'ANTHROPIC_API_KEY',
};
const PROFILE = { apiProvider: 'firstParty' };
const ENV_TOKEN = {
  apiProvider: 'firstParty',
  tokenSource: 'CLAUDE_CODE_OAUTH_TOKEN',
};
const row = (name, availability) => ({
  name,
  aliases: [],
  description: '',
  hint: '',
  availability,
  source: IN_TERMINAL,
  order: 9,
});

const NONE = name =>
  `/${name} needs a claude.ai login; this conversation has none.`;
const UNSAID = name =>
  `/${name} needs a claude.ai login. With one, it opens in /terminal.`;
const ANTHROPIC = name =>
  `/${name} needs a login at Anthropic; this conversation has none.`;
const NEITHER = name =>
  `/${name} needs a claude.ai login or a Console profile; this conversation has neither.`;

test('the reading keeps what the program says of who a command is offered to, and nothing that is no list of plain words', () => {
  const of = availability =>
    scanned({ commands: [{ name: 'x', aliases: [], availability }] })[0]
      .availability;
  assert.deepEqual(of(['claude-ai']), ['claude-ai']);
  assert.deepEqual(of(['claude-ai', 'console-profile']), [
    'claude-ai',
    'console-profile',
  ]);
  assert.deepEqual(of([]), []);
  for (const odd of [
    undefined,
    null,
    'claude-ai',
    7,
    { 0: 'claude-ai' },
    ['claude-ai', 7],
    ['Claude AI'],
    ['claude-ai\u001b[31m'],
    ['x'.repeat(41)],
    Array.from({ length: 9 }, (_, i) => `w${i}`),
    [['claude-ai']],
  ])
    assert.equal(of(odd), null, JSON.stringify(odd));
  // The real answer: thirteen commands say one.
  const real = scanned(REAL);
  assert.equal(real.length, 115);
  assert.deepEqual(
    Object.fromEntries(
      real.filter(c => c.availability).map(c => [c.name, c.availability])
    ),
    Object.fromEntries(
      REAL.commands
        .filter(c => c.availability)
        .map(c => [c.name, c.availability])
    )
  );
  assert.equal(real.filter(c => c.availability).length, 13);
});

test('a command for a claude.ai login only, by its row: refused where the login is known to be none', () => {
  const access = row('access', ['claude-ai']);
  assert.equal(needsLogin('access', VERTEX, access), NONE('access'));
  assert.equal(needsLogin('access', KEY, access), NONE('access'));
  assert.equal(needsLogin('access', PROFILE, access), NONE('access'));
  assert.equal(needsLogin('access', null, access), UNSAID('access'));
  assert.equal(needsLogin('access', CLAUDE_AI, access), null);
  // (The shape of before: a token source named beside the plan.)
  assert.equal(
    needsLogin(
      'access',
      {
        apiProvider: 'firstParty',
        tokenSource: 'claude.ai',
        subscriptionType: 'max',
      },
      access
    ),
    null
  );
});

test('a login by a token of the environment may be a claude.ai one: Claude Code says where the token came from, not whose it is', () => {
  for (const tokenSource of [
    'CLAUDE_CODE_OAUTH_TOKEN',
    'CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR',
    'CCR_OAUTH_TOKEN_FILE',
    'claude.ai',
  ]) {
    const account = { apiProvider: 'firstParty', tokenSource };
    assert.equal(
      needsLogin('access', account, row('access', ['claude-ai'])),
      null,
      tokenSource
    );
    // …by the table of before too.
    assert.equal(needsLogin('upgrade', account), null, tokenSource);
  }
  // A key, a helper, a bearer token are none.
  for (const tokenSource of ['none', 'apiKeyHelper', 'ANTHROPIC_AUTH_TOKEN'])
    assert.equal(
      needsLogin(
        'access',
        { apiProvider: 'firstParty', tokenSource },
        row('access', ['claude-ai'])
      ),
      NONE('access'),
      tokenSource
    );
});

test('a command for claude.ai or a Console profile: a profile has it, Vertex and an API key do not', () => {
  for (const name of ['teleport', 'remote-env', 'autofix-pr']) {
    const its = row(name, ['claude-ai', 'console-profile']);
    assert.equal(needsLogin(name, PROFILE, its), null, name);
    assert.equal(needsLogin(name, CLAUDE_AI, its), null, name);
    assert.equal(needsLogin(name, ENV_TOKEN, its), null, name);
    assert.equal(needsLogin(name, VERTEX, its), NEITHER(name), name);
    assert.equal(needsLogin(name, KEY, its), NEITHER(name), name);
    // (Nothing known of the login: only a claude.ai-only command is refused then.)
    assert.equal(needsLogin(name, null, its), null, name);
  }
});

test('a command for claude.ai or the Console: any login at Anthropic', () => {
  const its = row('install-github-app', ['claude-ai', 'console']);
  for (const account of [CLAUDE_AI, KEY, PROFILE, ENV_TOKEN, null])
    assert.equal(
      needsLogin('install-github-app', account, its),
      null,
      JSON.stringify(account)
    );
  for (const apiProvider of ['vertex', 'bedrock', 'foundry', 'gateway'])
    assert.equal(
      needsLogin('install-github-app', { apiProvider }, its),
      ANTHROPIC('install-github-app'),
      apiProvider
    );
  // All three: the same.
  const all = row('x', ['claude-ai', 'console', 'console-profile']);
  assert.equal(needsLogin('x', VERTEX, all), ANTHROPIC('x'));
  assert.equal(needsLogin('x', PROFILE, all), null);
});

test('a row that names no login, an empty list, a word the pane does not know: nothing is refused', () => {
  for (const availability of [
    null,
    undefined,
    [],
    ['new-kind'],
    ['claude-ai', 'new-kind'],
  ])
    for (const account of [VERTEX, KEY, PROFILE, CLAUDE_AI, null])
      assert.equal(
        needsLogin('x', account, row('x', availability)),
        null,
        JSON.stringify([availability, account])
      );
});

test('a list the program does not write today, where the pane knows no login of it holds: said without naming one', () => {
  // (The Console alone, on a claude.ai subscriber; a profile alone, on Vertex.)
  assert.equal(
    needsLogin('x', CLAUDE_AI, row('x', ['console'])),
    '/x needs another login than this conversation has.'
  );
  assert.equal(
    needsLogin('x', VERTEX, row('x', ['console-profile'])),
    '/x needs another login than this conversation has.'
  );
  assert.equal(needsLogin('x', KEY, row('x', ['console'])), null);
});

test("the row decides, not the table of before: a name of the table whose row names no login is everybody's", () => {
  // (2.1.331 gives /passes, /privacy-settings and /remote-control no `availability`:
  // what an account lacks there is said by the terminal's Claude Code.)
  for (const name of ['passes', 'privacy-settings', 'remote-control', 'rc'])
    assert.equal(needsLogin(name, VERTEX, row(name, null)), null, name);
  // …and the table is what stands with no row, and for the row of the table itself
  // (builtins.js `named` while no reading is known: it says nothing of a login).
  const ofTheTable = { ...row('passes'), availability: undefined };
  delete ofTheTable.availability;
  assert.equal(needsLogin('passes', VERTEX), NONE('passes'));
  assert.equal(needsLogin('passes', VERTEX, ofTheTable), NONE('passes'));
  assert.equal(needsLogin('access', VERTEX), null, 'the table has no /access');
});

// -- by his own Enter ---------------------------------------------------------------------

// Nothing ended here, nothing was opened, nothing went to Claude.
const untouched = (m, what) => {
  assert.deepEqual(
    m.asked().filter(a => a === 'stop' || a.startsWith('user')),
    [],
    what
  );
  assert.deepEqual(m.app, [], what);
};
// (Typed with the "/" list drawn, Enter takes the picked row's whole name: "/tp" is
// "/teleport" then. `closed`: the line as it stands, the list closed with Esc.)
// (Each pane here is the slot "t", and a hand-over is its slot's: the pane before
// closes first. builtins.js HandOver.)
let before = null;
async function enter(t, line, account, known = REAL, closed = false) {
  before?.v.session.close();
  const m = await terminalPane(t, { known });
  before = m;
  m.v.session.state.session.account = account;
  m.type(line);
  if (closed) m.c.escape(m.cx);
  await m.enter();
  await m.over();
  return m;
}

for (const name of ['access', 'install-slack-app', 'use-case', 'autofix-pr'])
  test(`"/${name}" and Enter on a login that is none of claude.ai's (Vertex): refused, nothing ends here, no terminal`, async t => {
    const m = await enter(t, `/${name}`, VERTEX);
    assert.equal(m.line(), name === 'autofix-pr' ? NEITHER(name) : NONE(name));
    untouched(m, name);
    // With a claude.ai login it opens.
    const with_ = await enter(t, `/${name}`, CLAUDE_AI);
    assert.equal(with_.ran('terminal.open').length, 1, name);
    assert.equal(with_.line(), null);
  });

for (const name of ['remote-env', 'teleport', 'tp', 'autofix-pr'])
  test(`"/${name}" and Enter with a Console profile: the terminal opens`, async t => {
    const m = await enter(t, `/${name}`, PROFILE, REAL, true);
    assert.equal(m.ran('terminal.open').length, 1);
    assert.deepEqual(m.asked(), ['status', 'stop']);
    assert.equal(m.line(), null);
    // …and on Vertex it is refused, by the same row.
    const vertex = await enter(t, `/${name}`, VERTEX, REAL, true);
    assert.equal(vertex.line(), NEITHER(name));
    untouched(vertex, name);
  });

test("another name of a command needs what the command needs: /app is /desktop's row", async t => {
  const m = await enter(t, '/app', VERTEX, REAL, true);
  assert.equal(m.line(), NONE('app'));
  untouched(m, 'app');
  // (With the list drawn, Enter is on the row: its whole name.)
  const picked = await enter(t, '/app', VERTEX);
  assert.equal(picked.line(), NONE('desktop'));
  untouched(picked, 'desktop');
});

test('a command of the old table that 2.1.331 offers to every login opens the terminal, whatever the login', async t => {
  for (const name of ['passes', 'privacy-settings', 'remote-control', 'rc']) {
    const m = await enter(t, `/${name}`, VERTEX, REAL, true);
    assert.equal(m.ran('terminal.open').length, 1, name);
    assert.equal(m.line(), null, name);
  }
});

test('while no reading is known the table of before decides, as it did', async t => {
  for (const name of ['passes', 'upgrade', 'teleport']) {
    const m = await enter(t, `/${name}`, VERTEX, null);
    assert.equal(m.line(), NONE(name));
    untouched(m, name);
  }
  // (A Console profile is no claude.ai login for the table: 2.1.327's.)
  const profile = await enter(t, '/teleport', PROFILE, null);
  assert.equal(profile.line(), NONE('teleport'));
  // A name the table lacks is not the terminal's then: to Claude Code as typed.
  const access = await enter(t, '/access', VERTEX, null);
  assert.deepEqual(access.asked(), ['user /access']);
});

// (25C3: it was "what `named` answered for one name is not taken for another, and only
// once": the row waited in commands.js for the next asker by that name. It is handed
// over now, and `named` leaves nothing behind: test/term25b-named.test.mjs.)
test('what `named` answered is handed to `needsLogin`: by the name alone it is the table, whatever was named before', async t => {
  const m = await terminalPane(t, { known: REAL });
  const state = m.v.session.state;
  // Enter's two steps, by hand: the row of /access, then the question for it.
  const access = m.of.named('access', state);
  assert.equal(access.name, 'access');
  assert.equal(needsLogin('access', VERTEX, access), NONE('access'));
  // By the name alone: the table, which has no /access, right after `named` too.
  assert.equal(m.of.named('access', state).name, 'access');
  assert.equal(needsLogin('access', VERTEX), null);
  // Named one, asked of another: the other is not judged by the first one's row.
  assert.equal(m.of.named('access', state).name, 'access');
  assert.equal(needsLogin('theme', VERTEX), null);
  assert.equal(m.of.named('nonesuch', state), null);
  assert.equal(needsLogin('access', VERTEX, m.of.named('access', state)), NONE('access'));
});
