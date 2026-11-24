// tools/test.sh node test/d25-mode.test.mjs
// 24H6: in a daemon that lives on (/clear, /restart, a rewind) the mode under the box
// said "ask" between the daemon's `reset` line and the next start's line (the history
// read back, the person's shell asked: about a second), where that start is given
// `--permission-mode acceptEdits` and the box had said "accept edits" before; Shift+Tab
// in that second walked on from the wrong mode. term24b mended the same over a NEW
// daemon's first line (24H4: the pane's own word, `asleep`); a living daemon has no
// such word of the pane's.
// Now the daemon's `reset` line names the mode the next start is given (`mode`, said
// where one is given: bridge.py `mode_next`, held against the start's own words in
// test_d25_mode.py), and the pane takes it as it takes what `spawn` names: it stands
// until Claude Code says another. A line without it (a start given none, an older
// daemon) shows as before.
// The walk, line by line, as a daemon writes them (test_d25_mode.py holds the order and
// the fields of the real daemon's lines): what the box reads after each
// (store.js `shownMode`: composer.js draws the chip and walks Shift+Tab by it).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { logged } from './stubs/pane.mjs';
import { terminalPane } from './stubs/term24.mjs';

const { apply, createState, shownMode } = await import('../mod/store.js');

const line = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });

const BRIDGE = { type: 'bridge', version: 1, pid: 7, cwd: '/w' };
const spawn = (resume, ...argv) => ({
  type: 'spawn',
  argv: ['--output-format', 'stream-json', ...argv, '--verbose'],
  cwd: '/w',
  resume,
  claude: '/bin/claude',
});
const given = mode => ['--permission-mode', mode];
const hello = id => ({
  type: 'control_request',
  request_id: id,
  request: { subtype: 'initialize' },
});
const answer = (id, mode) => ({
  type: 'control_response',
  response: {
    subtype: 'success',
    request_id: id,
    response: {
      commands: [],
      models: [],
      ...(mode ? { current_permission_mode: mode } : {}),
    },
  },
});
const init = mode => ({
  type: 'system',
  subtype: 'init',
  session_id: 'S',
  permissionMode: mode,
});

function walk(steps, state = createState()) {
  const seen = [];
  for (const [k, d] of steps) {
    line(state, k, d);
    seen.push(
      `${d.type}${d.subtype ? `.${d.subtype}` : ''}: ${shownMode(state)}`
    );
  }
  return seen;
}

// A conversation that runs in "accept edits" in a daemon that lives.
function running(mode = 'acceptEdits') {
  const s = createState();
  walk(
    [
      ['b', BRIDGE],
      ['b', spawn('S', ...given(mode))],
      ['u', hello('mc-1-1')],
      ['c', answer('mc-1-1', mode)],
      ['c', init(mode)],
    ],
    s
  );
  assert.equal(shownMode(s), mode);
  return s;
}

test('/clear: "accept edits" at every line from the reset to Claude Code\'s answer, never "ask"', () => {
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'exit', code: 0, session_id: 'S' }],
        [
          'b',
          {
            type: 'reset',
            resume: null,
            reason: 'clear',
            at: null,
            mode: 'acceptEdits',
          },
        ],
        ['b', spawn(null, ...given('acceptEdits'))],
        ['u', hello('mc-2-1')],
        ['c', answer('mc-2-1', 'acceptEdits')],
        ['c', init('acceptEdits')],
      ],
      running()
    ),
    [
      'exit: acceptEdits',
      'reset: acceptEdits',
      'spawn: acceptEdits',
      'control_request: acceptEdits',
      'control_response: acceptEdits',
      'system.init: acceptEdits',
    ]
  );
});

test('/restart: the same, with the history read back between the two lines', () => {
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'exit', code: 0, session_id: 'S' }],
        [
          'b',
          {
            type: 'reset',
            resume: 'S',
            reason: null,
            at: null,
            mode: 'acceptEdits',
          },
        ],
        ['b', { type: 'history_begin', session_id: 'S', count: 0 }],
        ['b', { type: 'history_end', session_id: 'S' }],
        ['b', spawn('S', ...given('acceptEdits'))],
        ['u', hello('mc-2-1')],
        ['c', answer('mc-2-1', 'acceptEdits')],
      ],
      running()
    ),
    [
      'exit: acceptEdits',
      'reset: acceptEdits',
      'history_begin: acceptEdits',
      'history_end: acceptEdits',
      'spawn: acceptEdits',
      'control_request: acceptEdits',
      'control_response: acceptEdits',
    ]
  );
});

test('a rewind and a copy: every reason a living daemon starts over for', () => {
  for (const reset of [
    { resume: 'S', reason: 'rewind', at: 'u-7' },
    { resume: 'S', reason: 'fork', at: null, copy: true },
    { resume: 'S', reason: 'wake', at: null },
    { resume: 'T', reason: 'resume', at: null },
  ])
    assert.deepEqual(
      walk(
        [
          ['b', { type: 'reset', ...reset, mode: 'plan' }],
          ['b', { type: 'history_begin', session_id: 'S', count: 0 }],
          ['b', { type: 'history_end', session_id: 'S' }],
          ['b', spawn(reset.resume, ...given('plan'))],
        ],
        running('plan')
      ),
      [
        'reset: plan',
        'history_begin: plan',
        'history_end: plan',
        'spawn: plan',
      ],
      JSON.stringify(reset)
    );
});

test('the mode he chose in the daemon is the one its next start is given, and the box keeps it', () => {
  // (Shift+Tab to "plan": Claude Code says it, the daemon keeps it for its next start
  // and names it in the reset's line.)
  const s = running('acceptEdits');
  walk(
    [['c', { type: 'system', subtype: 'status', permissionMode: 'plan' }]],
    s
  );
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'reset', resume: null, reason: 'clear', mode: 'plan' }],
        ['b', spawn(null, ...given('plan'))],
      ],
      s
    ),
    ['reset: plan', 'spawn: plan']
  );
});

test('a reset that names none shows as before: "ask" until the start or Claude Code names a mode', () => {
  // A start that is given none, and an older daemon's line.
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'reset', resume: null, reason: 'clear', at: null }],
        ['b', spawn(null)],
        ['u', hello('mc-2-1')],
        ['c', answer('mc-2-1', 'plan')],
      ],
      running()
    ),
    [
      'reset: default',
      'spawn: default',
      'control_request: default',
      'control_response: plan',
    ]
  );
  // …and an older daemon's line before a start that names one: at the start's line.
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'reset', reason: 'clear' }],
        ['b', spawn(null, ...given('acceptEdits'))],
      ],
      running()
    ),
    ['reset: default', 'spawn: acceptEdits']
  );
});

test('what is no mode names none', () => {
  for (const mode of [
    'nonsense',
    '',
    7,
    null,
    true,
    '__proto__',
    'constructor',
    ['plan'],
    { mode: 'plan' },
  ])
    assert.deepEqual(
      walk([['b', { type: 'reset', reason: 'clear', mode }]], running()),
      ['reset: default'],
      JSON.stringify(mode)
    );
});

test('the start that follows says another, or Claude Code does: the later word stands', () => {
  // The start's own line over the reset's (the options changed between the two).
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'reset', reason: 'clear', mode: 'acceptEdits' }],
        ['b', spawn(null, ...given('plan'))],
      ],
      running()
    ),
    ['reset: acceptEdits', 'spawn: plan']
  );
  // A start whose line names none leaves what the reset said, until Claude Code speaks.
  // (Bypass asked for and not taken: the box must not say "bypass" over a Claude Code
  // that asks.)
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'reset', reason: 'clear', mode: 'bypassPermissions' }],
        ['b', spawn(null)],
        ['u', hello('mc-2-1')],
        ['c', answer('mc-2-1', 'default')],
      ],
      running('bypassPermissions')
    ),
    [
      'reset: bypassPermissions',
      'spawn: bypassPermissions',
      'control_request: bypassPermissions',
      'control_response: default',
    ]
  );
});

test('what a reset said does not outlive its daemon: the next daemon starts with nothing of it', () => {
  // (6D11, as term24b pinned it for a start's own line: the mode a daemon that is gone
  // gave its start is not what a conversation that sleeps shows.)
  const s = running();
  walk([['b', { type: 'reset', reason: 'clear', mode: 'acceptEdits' }]], s);
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'asleep', mode: null }],
        ['b', BRIDGE],
      ],
      s
    ),
    ['asleep: default', 'bridge: default']
  );
  const t = running();
  walk([['b', { type: 'reset', reason: 'clear', mode: 'acceptEdits' }]], t);
  assert.deepEqual(walk([['b', BRIDGE]], t), ['bridge: default']);
});

test('Shift+Tab right after the reset line walks on from the mode the next start is given', async t => {
  const m = await terminalPane(t);
  const { v, cx } = m;
  logged(v, cx, 'b', BRIDGE);
  logged(v, cx, 'b', spawn('S', ...given('acceptEdits')));
  logged(v, cx, 'c', init('acceptEdits'));
  logged(v, cx, 'b', { type: 'exit', code: 0, session_id: 'S' });
  logged(v, cx, 'b', {
    type: 'reset',
    resume: 'S',
    reason: null,
    at: null,
    mode: 'acceptEdits',
  });
  assert.equal(shownMode(v.session.state), 'acceptEdits');
  v.session.state.session.id = 'S';
  await m.c.cycleMode(cx);
  await m.over();
  const modes = m.side.asked
    .filter(
      a => a.op === 'control' && a.request?.subtype === 'set_permission_mode'
    )
    .map(a => a.request.mode);
  // ("accept edits" → "plan"; from "ask" it would have been "accept edits".)
  assert.deepEqual(modes, ['plan']);
});
