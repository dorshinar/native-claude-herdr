// tools/test.sh node test/term24-env.test.mjs
// 24Q4: a terminal the pane opens (/terminal, Enter on a command of the terminal)
// inherits herdr-core's environment. Where that holds a Claude Code session's markers
// the terminal's Claude Code says "Transcript saving is off — inherited
// CLAUDE_CODE_CHILD_SESSION marker" and saves nothing said there. The slot says which
// of those names the environment there holds (`status --cut`: `terminal.drop_env`,
// test_term24b.py), and the terminal's start takes exactly those out: `env -u NAME`.
// Where nothing is to drop and nothing to set, the start stays the bare `claude`.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { terminalPane } from './stubs/term24.mjs';

const { terminalArgv, resumedIn } = await import('../mod/commands.js');

const MARKERS = ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION'];
const UNSET = ['env', '-u', 'CLAUDECODE', '-u', 'CLAUDE_CODE_CHILD_SESSION'];
// What the slot answers the pane's question before a terminal (bridge.py `status
// --cut`), with the names the environment there holds.
const slotSays = (drop_env, start = { cwd: '/w' }, id = 'S') => ({
  bridge: {
    status: {
      alive: true,
      log: true,
      meta: { session_id: id },
      start,
      terminal: { args: start.args ?? [], unruled: false, drop_env },
    },
  },
});

test('the names the slot says are taken out before the program: env -u NAME for each', () => {
  assert.deepEqual(terminalArgv({ drop_env: MARKERS }, 'S'), [
    ...UNSET,
    'claude',
    '--resume',
    'S',
  ]);
  assert.deepEqual(terminalArgv({ drop_env: ['CLAUDE_PID'] }, null), [
    'env',
    '-u',
    'CLAUDE_PID',
    'claude',
  ]);
});

test('…ahead of what the pane sets, in the order both GNU and BSD env take: env -u A -u B K=V claude …', () => {
  assert.deepEqual(
    terminalArgv(
      {
        drop_env: MARKERS,
        env: { CLAUDE_CONFIG_DIR: '/tmp/own', MY_CLAUDE_BIN: '/opt/claude' },
        model: 'haiku',
      },
      'S'
    ),
    [
      ...UNSET,
      'CLAUDE_CONFIG_DIR=/tmp/own',
      'MY_CLAUDE_BIN=/opt/claude',
      '/opt/claude',
      '--resume',
      'S',
      '--model',
      'haiku',
    ]
  );
});

test('nothing to drop and nothing to set: the bare claude, as before', () => {
  for (const drop_env of [[], undefined, null, 'CLAUDECODE', 7, {}, { 0: 'A' }])
    assert.deepEqual(
      terminalArgv({ drop_env }, 'S'),
      ['claude', '--resume', 'S'],
      JSON.stringify(drop_env)
    );
  // (Nothing to drop, something to set: as before too.)
  assert.deepEqual(terminalArgv({ drop_env: [], env: { A: '1' } }, null), [
    'env',
    'A=1',
    'claude',
  ]);
});

test('a name that is no plain environment name is never put on the command line', () => {
  // (`-S…` is a switch of env's that runs what follows; `A=B` is no name to unset.)
  const odd = [
    '-S echo',
    '-i',
    '--',
    '',
    'A=B',
    'A B',
    'É',
    '1A',
    'A\nB',
    'A\n',
    'A\0',
    7,
    null,
    ['CLAUDECODE'],
    { name: 'CLAUDECODE' },
  ];
  assert.deepEqual(terminalArgv({ drop_env: odd }, 'S'), [
    'claude',
    '--resume',
    'S',
  ]);
  // The plain ones among them are still taken out.
  assert.deepEqual(
    terminalArgv({ drop_env: ['-S echo', 'CLAUDECODE', 'A=B', '_ok1'] }, 'S'),
    ['env', '-u', 'CLAUDECODE', '-u', '_ok1', 'claude', '--resume', 'S']
  );
  for (const word of terminalArgv({ drop_env: [...odd, ...MARKERS] }, 'S'))
    assert.equal(typeof word, 'string');
});

test('a name the pane sets itself is not taken out; one said twice is taken out once; so many at most', () => {
  assert.deepEqual(
    terminalArgv(
      {
        drop_env: ['CLAUDE_CODE_ENTRYPOINT', 'CLAUDECODE', 'CLAUDECODE'],
        env: { CLAUDE_CODE_ENTRYPOINT: 'cli' },
      },
      null
    ),
    ['env', '-u', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT=cli', 'claude']
  );
  const many = Array.from({ length: 5000 }, (_, i) => `N${i}`);
  const argv = terminalArgv({ drop_env: many }, null);
  assert.equal(argv.filter(word => word === '-u').length, 32);
  assert.equal(argv.at(-1), 'claude');
});

test('the refusals stand before it: a cut and a copy that has not begun open no terminal', () => {
  assert.throws(() => terminalArgv({ drop_env: MARKERS, at: 'm1' }, 'S'));
  assert.throws(() => terminalArgv({ drop_env: MARKERS, fork: true }, 'S'));
  assert.throws(() =>
    terminalArgv({ drop_env: MARKERS, env: { 'A=B': '1' } }, 'S')
  );
});

test('such a terminal is still the one that has the conversation', () => {
  const argv = terminalArgv({ drop_env: MARKERS, env: { A: '1' } }, 'S');
  const listed = [{ address: 't2', state: 'live', argv }];
  assert.equal(resumedIn('S', listed)?.address, 't2');
  assert.equal(resumedIn('CLAUDECODE', listed), null);
  assert.equal(resumedIn('S2', listed), null);
});

test('"/terminal" where the environment holds a session\'s markers: opened without them, found again, and taken back when it ends', async t => {
  const m = await terminalPane(t, { far: slotSays(MARKERS) });
  m.type('/terminal');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('terminal.open'), [
    {
      argv: [...UNSET, 'claude', '--resume', 'S'],
      folder: '/w',
      place: 'right',
    },
  ]);
  assert.equal(m.v.session.handedOff, true);
  assert.equal(m.line(), null);
  // A second one is not opened beside it: the first is known by the conversation.
  m.type('/terminal');
  await m.enter();
  await m.over();
  assert.equal(m.ran('terminal.open').length, 1);
  assert.match(m.line(), /this conversation is in one already/);
  // …and its end is seen.
  m.looked();
  await m.seconds(2);
  m.ended();
  await m.seconds(3);
  await m.over();
  assert.equal(
    m.side.asked.filter(a => a.op === 'restart' || a.verb === 'ensure').length,
    1
  );
});

test('Enter on a command of the terminal: the line is typed into that terminal', async t => {
  const m = await terminalPane(t, { far: slotSays(MARKERS) });
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('terminal.open')[0].argv, [
    ...UNSET,
    'claude',
    '--resume',
    'S',
  ]);
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc()[0].slice(0, 5), ['keys', 't9', '/', 's', 'h']);
  assert.equal(m.line(), null);
});

test('…with no conversation yet: the terminal is found by the whole of what was asked', async t => {
  const m = await terminalPane(t, {
    id: null,
    far: slotSays(MARKERS, { cwd: '/w', env: { A: '1' } }, null),
  });
  m.type('/theme');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('terminal.open')[0].argv, [...UNSET, 'A=1', 'claude']);
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc(), [['keys', 't9', '/', 't', 'h', 'e', 'm', 'e']]);
});

test('a slot that says no name, or says none (a helper of before): the bare claude', async t => {
  for (const far of [slotSays([]), {}]) {
    const m = await terminalPane(t, { far });
    m.type('/terminal');
    await m.enter();
    await m.over();
    assert.deepEqual(m.ran('terminal.open')[0].argv, [
      'claude',
      '--resume',
      'S',
    ]);
    // (The next pane is the same slot: this one closes first. builtins.js HandOver.)
    m.v.session.close();
  }
});
