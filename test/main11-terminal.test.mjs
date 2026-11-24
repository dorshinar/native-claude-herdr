// tools/test.sh node test/main11-terminal.test.mjs
// 11S1: /terminal handed the conversation on without the daemon's rule (Claude Code may
// not write in my-claude's own folder): the terminal's Claude Code got the same mode,
// folders and arguments and no denial. Asked for a terminal (`status --cut`), the slot
// now says what goes on top of a start (bridge.py `for_terminal`, the answer's
// `terminal`: the rule in the arguments), and the pane lays it over; beside settings the
// conversation names itself it cannot (there it is a layer for the running Claude Code),
// and the pane says so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';

await import('../mod/main.js');

const GONE = { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' };
const DENIAL = '{"permissions":{"deny":["Edit(//state/**)"]}}';

// `terminal`: the slot's word as bridge.py `status` gives it: the conversation's own
// start as it is and, only where it is asked for a terminal (`--cut`), what goes on top.
async function toTerminal(start, terminal = undefined) {
  const said = { alive: false, log: true, meta: { session_id: 'S' }, start };
  const status =
    terminal === undefined
      ? said
      : args => (args.includes('--cut') ? { ...said, terminal } : said);
  farSide({ daemon: 'dead', ops: { stop: GONE }, bridge: { status } });
  globalThis.__ran = [];
  globalThis.__terminals = [];
  try {
    const { v, cx } = await realPane();
    v.session.state.session.id = 'S';
    await v.runLocal('terminal', '', cx);
    await cx.settle();
    // (The pane closes with its /terminal: a hand-over is its slot's, and every pane
    // here is the slot "t". builtins.js HandOver.)
    v.session.close();
    return {
      v,
      opened: globalThis.__ran.filter(call => call[0] === 'terminal.open'),
    };
  } finally {
    globalThis.__ran = undefined;
    globalThis.__terminals = undefined;
  }
}

test("the daemon's rule goes to the terminal in the arguments the slot says, and nothing is said", async () => {
  const { v, opened } = await toTerminal({
    cwd: '/w',
    args: ['--settings', DENIAL, '--verbose'],
    unruled: false,
  });
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0][1].argv, [
    'claude',
    '--resume',
    'S',
    '--settings',
    DENIAL,
    '--verbose',
  ]);
  assert.equal(v.error ?? null, null);
});

test('beside settings of his own the rule cannot go along: the terminal opens, and the pane says so', async () => {
  const { v, opened } = await toTerminal({
    cwd: '/w',
    args: ['--settings', '/w/mine.json'],
    unruled: true,
  });
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0][1].argv.slice(3), ['--settings', '/w/mine.json']);
  assert.match(v.error, /^In the terminal Claude Code runs under your own --settings alone/);
  assert.match(v.error, /does not go along\.$/);
});

// 11T3: the two tests above answer the merged start by hand, a shape no session ever
// made. Here the slot answers as bridge.py does (`start` and `terminal` apart) and the
// real `Session.startedWith` lays the second over the first.
test("the slot's word for a terminal is laid over the conversation's start: its arguments win, the rest stays", async () => {
  const { v, opened } = await toTerminal(
    { cwd: '/w', args: ['--verbose'], mode: 'acceptEdits', model: 'haiku' },
    { args: ['--settings', DENIAL, '--verbose'], unruled: false }
  );
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0][1].argv, [
    'claude',
    '--resume',
    'S',
    '--model',
    'haiku',
    '--permission-mode',
    'acceptEdits',
    '--settings',
    DENIAL,
    '--verbose',
  ]);
  assert.equal(v.error ?? null, null);
});

test("…and the word that the rule cannot go along reaches the pane's line", async () => {
  const { v, opened } = await toTerminal(
    { cwd: '/w', args: ['--settings', '/w/mine.json'], model: 'haiku' },
    { args: ['--settings', '/w/mine.json'], unruled: true }
  );
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0][1].argv.slice(3), [
    '--model',
    'haiku',
    '--settings',
    '/w/mine.json',
  ]);
  assert.match(v.error, /^In the terminal Claude Code runs under your own --settings alone/);
});

test('a slot that says nothing of a terminal (an older helper): the start as it is, and no line', async () => {
  for (const terminal of [null, 'yes', 7]) {
    const { v, opened } = await toTerminal({ cwd: '/w', args: ['--verbose'] }, terminal);
    assert.deepEqual(opened.map(call => call[1].argv), [['claude', '--resume', 'S', '--verbose']]);
    assert.equal(v.error ?? null, null, String(terminal));
  }
});

test('the line is for the word `true` alone', async () => {
  for (const unruled of ['no', 1, {}]) {
    const { v, opened } = await toTerminal(
      { cwd: '/w', args: ['--verbose'] },
      { args: ['--verbose'], unruled }
    );
    assert.equal(opened.length, 1);
    assert.equal(v.error ?? null, null, JSON.stringify(unruled));
  }
});
