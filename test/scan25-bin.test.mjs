// tools/test.sh node test/scan25-bin.test.mjs
// 25D1, the pane's half. Two places decided which program is `claude`: the daemon (its
// login shell's PATH, an exported MY_CLAUDE_BIN) and the helper that reads the program's
// commands (herdr-core's PATH, then four places). With two installs the daemon ran one
// and the pane listed the other's commands. The daemon has always said which program it
// started (its start line: `claude`, bridge.py `spawn`); the pane hands that path to the
// helper. And the helper answers a reason and no command where the program it came to
// names another version than the conversation's: the pane stays with the table of
// before and asks again by the rule that is there.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { PROGRAM, scans, terminalPane } from './stubs/term24.mjs';

const { IN_TERMINAL } = await import('../mod/builtins.js');

// The daemon's start line, as bridge.py writes it (`self.note("spawn", argv=argv[1:],
// cwd=…, resume=…, claude=argv[0], env_from=…, model=…, home=…)`).
const started = claude => ({
  type: 'spawn',
  argv: ['-p', '--input-format', 'stream-json'],
  cwd: '/w',
  resume: null,
  claude,
  env_from: 'login shell',
  model: null,
  home: '/home/u',
});
const third = m =>
  m.c
    .commands()
    .filter(c => c.source === IN_TERMINAL)
    .map(c => c.name);

async function asked(t, { claude, opts, answer = PROGRAM } = {}) {
  const m = await terminalPane(t, { known: null });
  scans(m, answer);
  if (opts) m.v.session.opts = opts;
  if (claude !== undefined) logged(m.v, m.cx, 'b', started(claude));
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(2);
  await m.over();
  return m;
}

test('the program the daemon said it started is the one the helper is asked about', async t => {
  const m = await asked(t, { claude: '/home/u/npm/bin/claude' });
  assert.deepEqual(
    m.scans.map(s => s.args),
    [['--version', '2.1.331', '--bin', '/home/u/npm/bin/claude']]
  );
});

test("…also where the pane's options name one: the daemon took that into its choice, and says what it started", async t => {
  const m = await asked(t, {
    claude: '/opt/wrapped/claude',
    opts: { env: { MY_CLAUDE_BIN: 'claude-wrapped' } },
  });
  assert.deepEqual(
    m.scans.map(s => s.args),
    [['--version', '2.1.331', '--bin', '/opt/wrapped/claude']]
  );
});

test('a bare name the daemon started is handed on as it is: the helper looks it up on the PATH', async t => {
  const m = await asked(t, { claude: 'claude' });
  assert.deepEqual(
    m.scans.map(s => s.args),
    [['--version', '2.1.331', '--bin', 'claude']]
  );
});

test("a start line that names no program: the pane's own option as before, and with neither the helper's search", async t => {
  const m = await asked(t, {
    claude: null,
    opts: { env: { MY_CLAUDE_BIN: '/opt/claude wrapper' } },
  });
  assert.deepEqual(
    m.scans.map(s => s.args),
    [['--version', '2.1.331', '--bin', '/opt/claude wrapper']]
  );
  const bare = await asked(t, {});
  assert.deepEqual(
    bare.scans.map(s => s.args),
    [['--version', '2.1.331']]
  );
});

test('what the start line says where a path is expected is handed on only as one line of a path', async t => {
  for (const odd of [
    7,
    '',
    ['/x/claude'],
    { path: '/x/claude' },
    '/x/cla\nude',
    '/x/cla\u0000ude',
    `/${'x'.repeat(5000)}`,
  ]) {
    const m = await asked(t, { claude: odd });
    assert.deepEqual(
      m.scans.map(s => s.args),
      [['--version', '2.1.331']],
      JSON.stringify(odd).slice(0, 40)
    );
  }
});

test('the next Claude Code may be another program: the path of the start that runs is the one handed on', async t => {
  const m = await asked(t, {
    claude: '/a/claude',
    answer: n => ({ ...PROGRAM, version: n === 1 ? '2.1.331' : '2.1.340' }),
  });
  logged(m.v, m.cx, 'b', started('/b/claude'));
  m.v.session.state.session.version = '2.1.340';
  await m.seconds(2);
  await m.over();
  assert.deepEqual(
    m.scans.map(s => s.args),
    [
      ['--version', '2.1.331', '--bin', '/a/claude'],
      ['--version', '2.1.340', '--bin', '/b/claude'],
    ]
  );
});

test("the helper came to another version's program: no row of it, the table of before decides, and it is asked again by the rule", async t => {
  // (What builtins.py answers then: test_scan25.py holds the sentence.)
  const other = {
    commands: [],
    binary: '/home/u/.local/share/claude/versions/2.1.400',
    version: '2.1.400',
    reason:
      '/home/u/.local/share/claude/versions/2.1.400 is Claude Code 2.1.400, and this conversation runs 2.1.331',
  };
  const m = await asked(t, { answer: other });
  assert.equal(m.scans.length, 1);
  assert.equal(m.of.known, false);
  assert.deepEqual(third(m), []);
  assert.equal(m.line(), null, 'nothing is said of it');
  // The table of before: "/theme" is the terminal's, "/ship" (not in that table) is
  // Claude Code's as typed.
  assert.equal(m.of.named('theme', m.v.session.state)?.source, IN_TERMINAL);
  assert.equal(m.of.named('ship', m.v.session.state), null);
  await m.seconds(500);
  await m.over();
  assert.equal(m.scans.length, 3, 'three askings in all for a version');
  assert.deepEqual(third(m), []);
});
