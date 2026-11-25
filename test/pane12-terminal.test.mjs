// tools/test.sh node test/pane12-terminal.test.mjs
// 7C8: /terminal on a conversation that is in a terminal already opened a second
// `claude --resume <id>` beside the first: two Claude Codes on one session file. Nothing
// tells the pane, or the slot, that a terminal's Claude Code ended (the hand-over is
// noted, its end is not), but the app lists every terminal with its arguments for as long
// as its program runs: while one of them resumes this conversation, /terminal says so
// and opens nothing, and ends nothing here.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { resumedIn } = await import('../mod/commands.js');

const GONE = { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' };
const SLEEPS = {
  alive: false,
  log: true,
  meta: { session_id: 'S', handed_off: 'terminal' },
  start: { cwd: '/w' },
};

// /terminal in a pane whose conversation is "S", with these terminals in the app's list.
async function toTerminal(
  terminals,
  { daemon = 'dead', status = SLEEPS } = {}
) {
  const far = farSide({ daemon, ops: { stop: GONE }, bridge: { status } });
  globalThis.__ran = [];
  globalThis.__terminals = terminals;
  try {
    const { v, cx } = await realPane();
    v.session.state.session.id = 'S';
    await v.runLocal('terminal', '', cx);
    await cx.settle();
    return {
      far,
      v,
      opened: globalThis.__ran.filter(call => call[0] === 'terminal.open'),
    };
  } finally {
    globalThis.__ran = undefined;
    globalThis.__terminals = undefined;
  }
}
const term = (argv, more = {}) => ({
  address: 't7',
  state: 'live',
  argv,
  ...more,
});

test('the conversation is in a terminal whose Claude Code still runs: /terminal says so and opens no second one', async () => {
  for (const argv of [
    ['claude', '--resume', 'S'],
    // (As a pane with an environment of its own starts it: commands.js `terminalArgv`.)
    [
      'env',
      'CLAUDE_CONFIG_DIR=/x',
      'claude',
      '--resume',
      'S',
      '--model',
      'haiku',
    ],
  ]) {
    const { far, v, opened } = await toTerminal([
      term(['zsh']),
      term(argv, { address: 't9' }),
    ]);
    assert.deepEqual(opened, [], argv.join(' '));
    assert.match(
      v.error,
      /^Not opened in a terminal: this conversation is in one already/
    );
    // Nothing was asked to end, and the slot was told nothing.
    assert.deepEqual(
      far.asked.filter(a => a.op === 'stop' || a.verb === 'handed'),
      []
    );
  }
});

test('…with a daemon alive here too, its Claude Code is not ended for a terminal that is not opened', async () => {
  const { far, opened } = await toTerminal(
    [term(['claude', '--resume', 'S'])],
    {
      daemon: 'live',
      status: {
        alive: true,
        log: true,
        meta: { session_id: 'S' },
        start: { cwd: '/w' },
      },
    }
  );
  assert.deepEqual(opened, []);
  assert.deepEqual(
    far.asked.filter(a => a.op === 'stop'),
    []
  );
});

// (26R4: by the fact. The slot says the conversation went to a terminal, and no
// terminal with it is in the app's list: its Claude Code may run all the same (a list
// that is late, a terminal that is not the app's, one asked for by a pane that is
// gone), and only the daemon can tell. The door opened a second terminal here.)
const NOT_HERE =
  "Not opened in a terminal: this conversation went to a terminal, and none with it is in the app's list. The pane tries to take the conversation back. Run /terminal again in a moment.";
const NONE_WITH_IT = [
  ['none', []],
  ['its program ended', [term(['claude', '--resume', 'S'], { state: 'exited' })]],
  ['another conversation', [term(['claude', '--resume', 'S2'])]],
  ['the id is another word', [term(['claude', '--name', 'S', '--resume', 'other'])]],
  ['a copy writes a file of its own', [term(['claude', '--resume', 'S', '--fork-session'])]],
  ['no arguments known', [term(undefined)]],
];

test('the slot says "in a terminal", and none with the conversation is listed (it ended, another conversation, a copy): nothing opens for a conversation that is not here, and the pane says so', async () => {
  for (const [why, terminals] of NONE_WITH_IT) {
    const { v, far, opened } = await toTerminal(terminals);
    assert.equal(v.error, NOT_HERE, why);
    assert.deepEqual(opened, [], why);
    assert.equal(v.session.handedOff, true, why);
    assert.deepEqual(
      far.asked.filter(a => a.op === 'stop'),
      [],
      why
    );
  }
});

test('a conversation that sleeps and never went to a terminal, with such terminals in the list: the terminal is opened as before', async () => {
  const asleep = { ...SLEEPS, meta: { session_id: 'S' } };
  for (const [why, terminals] of [
    ['none', []],
    [
      'its program ended',
      [term(['claude', '--resume', 'S'], { state: 'exited' })],
    ],
    ['another conversation', [term(['claude', '--resume', 'S2'])]],
    [
      'the id is another word',
      [term(['claude', '--name', 'S', '--resume', 'other'])],
    ],
    [
      'a copy writes a file of its own',
      [term(['claude', '--resume', 'S', '--fork-session'])],
    ],
    ['no arguments known', [term(undefined)]],
  ]) {
    const { v, opened } = await toTerminal(terminals, { status: asleep });
    assert.equal(v.error, null, why);
    assert.equal(opened.length, 1, why);
    assert.deepEqual(
      opened[0][1].argv.slice(0, 3),
      ['claude', '--resume', 'S'],
      why
    );
  }
});

test("which terminal resumes a conversation, by the app's list", () => {
  const list = [
    term(['zsh'], { address: 't1' }),
    term(['claude', '--resume', 'S'], { address: 't2' }),
  ];
  assert.equal(resumedIn('S', list)?.address, 't2');
  assert.equal(resumedIn('S2', list), null);
  assert.equal(resumedIn(null, list), null);
  assert.equal(
    resumedIn('S', [term(['claude', '--resume=S'], { address: 't3' })])
      ?.address,
    't3'
  );
});
