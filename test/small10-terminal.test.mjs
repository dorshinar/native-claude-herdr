// /terminal continues the conversation with what its own Claude Code was started with
// here (5C1): the environment the pane's options add, the program, the model, the mode,
// the effort, the name, the folders and the further arguments, as bridge.py `argv` and
// `ran_in` make them from the slot's kept options. Before, a pane opened with a config
// folder of its own went on under the person's own config in the terminal.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';

const { terminalArgv } = await import('../mod/commands.js');

const GONE = { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' };

// /terminal in a pane opened with `opts`, whose slot says `kept` of itself (`status`).
async function toTerminal({
  opts,
  kept,
  daemon = 'live',
  id = 'S',
  status,
} = {}) {
  const far = farSide({
    daemon,
    ops: { stop: GONE },
    bridge: {
      // (`start`: the far side's word on what a start is given, test_daemon11.py: what the
      // slot keeps, or what the pane was opened with where it keeps nothing.)
      status: status ?? {
        alive: daemon === 'live',
        log: true,
        meta: kept ? { opts: kept } : {},
        start: kept ?? opts ?? {},
      },
    },
  });
  globalThis.__ran = [];
  try {
    const { v, cx } = await realPane();
    if (opts) v.session.opts = opts;
    v.session.state.session.id = id;
    await v.runLocal('terminal', '', cx);
    await cx.settle();
    // (The pane closes with its /terminal: a hand-over is its slot's, and every pane
    // here is the slot "t". builtins.js HandOver.)
    v.session.close();
    return {
      far,
      v,
      opened: globalThis.__ran.filter(call => call[0] === 'terminal.open'),
    };
  } finally {
    globalThis.__ran = undefined;
  }
}

test('the terminal gets the environment the pane gave its own Claude Code, before the program', () => {
  assert.deepEqual(
    terminalArgv(
      { env: { CLAUDE_CONFIG_DIR: '/tmp/own', CLAUDE_CODE_PLUGIN_DIRS: '' } },
      'S'
    ),
    [
      'env',
      'CLAUDE_CONFIG_DIR=/tmp/own',
      'CLAUDE_CODE_PLUGIN_DIRS=',
      'claude',
      '--resume',
      'S',
    ]
  );
  // No conversation yet (nobody is logged in under that config): a plain one, there too.
  assert.deepEqual(
    terminalArgv({ env: { CLAUDE_CONFIG_DIR: '/tmp/own' } }, null),
    ['env', 'CLAUDE_CONFIG_DIR=/tmp/own', 'claude']
  );
});

test('with nothing given the terminal is started as before: no `env`, the shell finds claude', () => {
  assert.deepEqual(terminalArgv({}, 'S'), ['claude', '--resume', 'S']);
  assert.deepEqual(terminalArgv({ env: {} }, 'S'), ['claude', '--resume', 'S']);
  assert.deepEqual(
    terminalArgv({ cwd: '/w', resume: 'S', moved: true }, null),
    ['claude']
  );
  assert.deepEqual(terminalArgv(null, null), ['claude']);
});

test('the model, the mode, the effort, the name, the folders and the further arguments, in the daemon’s order', () => {
  assert.deepEqual(
    terminalArgv(
      {
        model: 'haiku',
        mode: 'plan',
        effort: 'high',
        name: 'the fix',
        add_dirs: ['/a b', '/c'],
        args: ['--debug', 7],
        // (What only a headless start is given stays out. A cut and a copy that has not
        // begun keep the terminal shut: daemon11-terminal.test.mjs.)
        continue: true,
        prompt_suggestions: true,
        skip_permissions_available: true,
      },
      'S'
    ),
    [
      'claude',
      '--resume',
      'S',
      '--model',
      'haiku',
      '--permission-mode',
      'plan',
      '--effort',
      'high',
      '--name',
      'the fix',
      '--add-dir',
      '/a b',
      '--add-dir',
      '/c',
      '--debug',
      '7',
    ]
  );
});

test('the program is the one the options name (MY_CLAUDE_BIN), as the daemon starts it', () => {
  assert.deepEqual(
    terminalArgv({ env: { MY_CLAUDE_BIN: '/opt/c l/claude' } }, 'S'),
    ['env', 'MY_CLAUDE_BIN=/opt/c l/claude', '/opt/c l/claude', '--resume', 'S']
  );
});

test('a value with a quote, a space, a line break or a command in it stays one word, as given', () => {
  const odd = {
    QUOTE: `it's "here"`,
    SPACE: 'a b  c',
    LINES: 'one\ntwo\n',
    COMMAND: '$(touch /tmp/x); `id` && echo x > y',
    DASH: '-S echo',
    EQUALS: 'a=b=c',
    NUMBER: 7,
  };
  const argv = terminalArgv({ env: odd, model: 'a b; $(id)' }, 'S');
  assert.equal(argv[0], 'env');
  const names = Object.keys(odd);
  // One word for each name: nothing of a value became a word of its own.
  assert.equal(argv.length, 1 + names.length + 5);
  names.forEach((name, at) =>
    assert.equal(argv[1 + at], `${name}=${odd[name]}`, name)
  );
  assert.deepEqual(argv.slice(1 + names.length), [
    'claude',
    '--resume',
    'S',
    '--model',
    'a b; $(id)',
  ]);
  for (const word of argv) assert.equal(typeof word, 'string');
  assert.deepEqual(terminalArgv({ name: 7 }, null), ['claude', '--name', '7']);
});

test('a name `env` would not take as a name is not given: the terminal is not opened under another environment', () => {
  // (`-S…` is a switch of env that runs what follows; `A=B` would set A; none sets a name.)
  for (const name of [
    '-S echo',
    '-i',
    '',
    'A=B',
    'A B',
    'É',
    '1A',
    'A\nB',
    'A\n',
    'A\0',
  ])
    assert.throws(
      () => terminalArgv({ env: { GOOD: '1', [name]: 'x' } }, 'S'),
      /environment/,
      JSON.stringify(name)
    );
  assert.throws(
    () => terminalArgv({ env: { GOOD: 'a\0b' } }, 'S'),
    /environment/
  );
  // Any name a shell can export is given.
  assert.deepEqual(terminalArgv({ env: { _a1: '', A_B: 'x' } }, null), [
    'env',
    '_a1=',
    'A_B=x',
    'claude',
  ]);
});

test('/terminal: what the slot keeps of its start is what the terminal gets, whatever the pane was opened with', async () => {
  // A pane opened without props, over a slot that ran with a config of its own.
  const kept = {
    cwd: '/w',
    model: 'haiku',
    mode: 'acceptEdits',
    env: { CLAUDE_CONFIG_DIR: '/tmp/own' },
  };
  const { far, v, opened } = await toTerminal({ kept });
  assert.equal(v.error, null);
  assert.deepEqual(opened, [
    [
      'terminal.open',
      {
        argv: [
          'env',
          'CLAUDE_CONFIG_DIR=/tmp/own',
          'claude',
          '--resume',
          'S',
          '--model',
          'haiku',
          '--permission-mode',
          'acceptEdits',
        ],
        folder: '/w',
        place: 'right',
      },
    ],
  ]);
  // Asked of the slot before anything is ended here.
  const order = far.asked
    .filter(a => a.verb === 'status' || a.op === 'stop')
    .map(a => a.verb ?? a.op);
  assert.deepEqual(order, ['status', 'stop']);
  // The far side's word wins over the pane's props (bridge.py `start_opts` weighs the two).
  const both = await toTerminal({
    kept,
    opts: { model: 'opus', env: { CLAUDE_CONFIG_DIR: '/tmp/props' } },
  });
  assert.deepEqual(both.opened[0][1].argv.slice(0, 2), [
    'env',
    'CLAUDE_CONFIG_DIR=/tmp/own',
  ]);
  assert.ok(!both.opened[0][1].argv.includes('opus'));
});

test('/terminal: a slot that says nothing of its start yet gets what the pane was opened with', async () => {
  const opts = { model: 'haiku', env: { CLAUDE_CONFIG_DIR: '/tmp/props' } };
  const { opened } = await toTerminal({ opts });
  assert.deepEqual(opened[0][1].argv, [
    'env',
    'CLAUDE_CONFIG_DIR=/tmp/props',
    'claude',
    '--resume',
    'S',
    '--model',
    'haiku',
  ]);
  // No conversation yet (nobody is logged in): the plain start is under that config too, and nothing is stopped.
  const none = await toTerminal({ opts, id: null });
  assert.deepEqual(none.opened[0][1].argv, [
    'env',
    'CLAUDE_CONFIG_DIR=/tmp/props',
    'claude',
    '--model',
    'haiku',
  ]);
  assert.deepEqual(none.far.sent(), []);
  // A conversation that sleeps: its slot's file says the same.
  const asleep = await toTerminal({
    kept: { env: { CLAUDE_CONFIG_DIR: '/tmp/own' } },
    daemon: 'dead',
  });
  assert.deepEqual(asleep.opened[0][1].argv, [
    'env',
    'CLAUDE_CONFIG_DIR=/tmp/own',
    'claude',
    '--resume',
    'S',
  ]);
});

test('/terminal: where the start cannot be known or given, nothing is stopped and no terminal opens', async () => {
  // The slot does not answer: its environment is not guessed.
  const silent = await toTerminal({
    status: new Error('ssh: connection refused'),
    opts: { env: { CLAUDE_CONFIG_DIR: '/tmp/props' } },
  });
  assert.deepEqual(silent.opened, []);
  assert.deepEqual(silent.far.sent(), []);
  assert.match(silent.v.error, /^Not opened in a terminal: /);
  assert.match(silent.v.error, /connection refused/);
  assert.equal(silent.v.session.handedOff, false);
  // A name `env` cannot be given.
  const odd = await toTerminal({ kept: { env: { '-S sh -c x': '1' } } });
  assert.deepEqual(odd.opened, []);
  assert.deepEqual(odd.far.sent(), []);
  assert.match(odd.v.error, /^Not opened in a terminal: /);
  assert.equal(odd.v.session.handedOff, false);
});

test('the slot’s word is taken only where it is one; a recorded conversation has no slot to ask', async () => {
  const opts = { env: { CLAUDE_CONFIG_DIR: '/tmp/props' } };
  for (const start of [undefined, null, 'haiku']) {
    const { opened } = await toTerminal({ opts, status: { alive: true, log: true, meta: {}, start } });
    assert.deepEqual(opened[0][1].argv, ['env', 'CLAUDE_CONFIG_DIR=/tmp/props', 'claude', '--resume', 'S'], JSON.stringify(start));
  }
  farSide();
  const { v } = await realPane();
  v.session.opts = opts;
  v.session.recorded = true;
  assert.equal(await v.session.startedWith(), opts);
  globalThis.__exec = () => {
    throw new Error('nothing is asked for a recorded conversation');
  };
  assert.equal(await v.session.startedWith(), opts);
});
