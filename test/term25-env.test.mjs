// tools/test.sh node test/term25-env.test.mjs
// 25S5: MY_CLAUDE_BIN, the pane's own option for the program, stands behind `env` in
// what a terminal is asked to run (commands.js `terminalArgv`: `env NAME=value … PROGRAM
// --resume ID`). `env` takes every leading word with a "=" for one more assignment: a
// path with "=" in it was no program to it, and it ran the NEXT word; with nothing
// behind it `env` prints the whole environment, tokens and all, into the terminal. A
// word that begins with "-" is a switch of env's. Both throw now, as a name that is no
// environment name does: nothing is opened, and nothing ends here.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { terminalPane } from './stubs/term24.mjs';

const { terminalArgv } = await import('../mod/commands.js');

test('a program with "=" in it, or "-" first, behind env: refused as an odd name is', () => {
  for (const bin of ['/opt/a=b/claude', 'X=1', '-S', '--help']) {
    for (const [opts, id] of [
      [{ env: { MY_CLAUDE_BIN: bin } }, 'S'],
      [{ env: { MY_CLAUDE_BIN: bin, CLAUDE_CONFIG_DIR: '/c' } }, 'S'],
      [{ env: { MY_CLAUDE_BIN: bin }, drop_env: ['CLAUDECODE'] }, null],
    ])
      assert.throws(
        () => terminalArgv(opts, id),
        {
          message: `the pane's options name a program a terminal cannot be started with (MY_CLAUDE_BIN: ${JSON.stringify(bin)})`,
        },
        `${bin} ${JSON.stringify(opts)}`
      );
  }
});

test('a path with neither is the program, as before: a blank, a quote, a colon', () => {
  for (const bin of [
    '/opt/c l/claude',
    "/opt/it's/claude",
    '/opt/a:b/claude',
    'claude-next',
  ])
    assert.deepEqual(terminalArgv({ env: { MY_CLAUDE_BIN: bin } }, 'S'), [
      'env',
      `MY_CLAUDE_BIN=${bin}`,
      bin,
      '--resume',
      'S',
    ]);
  // (And with no `env` before it nothing takes a word for an assignment: the bare claude.)
  assert.deepEqual(terminalArgv({}, 'S'), ['claude', '--resume', 'S']);
});

test('such a pane says so on Enter and on /terminal: nothing ends here, no terminal', async t => {
  for (const typed of ['/ship high', '/terminal']) {
    const m = await terminalPane(t, {
      start: { cwd: '/w', env: { MY_CLAUDE_BIN: '/opt/a=b/claude' } },
    });
    m.type(typed);
    await m.enter();
    await m.over();
    assert.equal(
      m.line(),
      'Not opened in a terminal: the pane\'s options name a program a terminal cannot be started with (MY_CLAUDE_BIN: "/opt/a=b/claude")',
      typed
    );
    assert.deepEqual(
      m.asked(),
      ['status'],
      'the slot was asked how it starts, and nothing was stopped'
    );
    assert.deepEqual(m.app, []);
    assert.equal(m.v.session.handedOff, false);
  }
});
