// tools/test.sh node test/term24b-mode.test.mjs
// 24H4: back from a terminal (and at any start) the mode under the box said "ask" for
// about a second, where the start was given `--permission-mode acceptEdits` and the box
// had said "accept edits" before: a new daemon's first line starts the pane's state
// over, and nothing named the mode again until Claude Code's answer to `initialize`.
// Shift+Tab in that second walked on from the wrong mode.
// Now what the start was given stands until Claude Code says another: by the pane's own
// word while the conversation slept (`asleep`: the slot said what the next start is
// given), kept over the new daemon's first line, and by the start's own line (`spawn`:
// its arguments). A start given none shows as before.
// The walk, line by line: asleep / handed off / taken back / the daemon's first line /
// the start / the answer to `initialize`, with what the box reads after each
// (store.js `shownMode`: composer.js draws the chip and walks Shift+Tab by it).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, logged } from './stubs/pane.mjs';
import { terminalPane } from './stubs/term24.mjs';

const { Session } = await import('../mod/transport.js');
const { apply, createState, shownMode } = await import('../mod/store.js');

holdClock();

let seq = 0;
const row = (k, d) => ({ s: (seq += 1), t: 1, k, d });
const line = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });

// The lines of a start, as a daemon writes them.
const BRIDGE = { type: 'bridge', version: 1, pid: 7, cwd: '/w' };
const spawn = (...argv) => ({
  type: 'spawn',
  argv: ['--output-format', 'stream-json', ...argv, '--verbose'],
  cwd: '/w',
  resume: 'S',
  claude: '/bin/claude',
});
const GIVEN = spawn('--permission-mode', 'acceptEdits');
const HELLO = {
  type: 'control_request',
  request_id: 'mc-1-1',
  request: { subtype: 'initialize' },
};
const hello = (mode, id = 'mc-1-1') => ({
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

// One walk through the store: each step a line and the mode the box reads behind it.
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

test('back from a terminal: "accept edits" at every line of the way, never "ask"', () => {
  const s = createState();
  // The conversation ran here in "accept edits", and went to a terminal.
  walk(
    [
      ['b', BRIDGE],
      ['b', GIVEN],
      ['u', HELLO],
      ['c', hello('acceptEdits')],
      ['b', { type: 'exit', code: 0 }],
      ['b', { type: 'handed_off', to: 'terminal' }],
    ],
    s
  );
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'asleep', mode: 'acceptEdits' }],
        ['b', { type: 'handed_off', to: 'terminal' }],
        ['b', { type: 'taken_back' }],
        ['b', BRIDGE],
        ['b', { type: 'history_begin', session_id: 'S', count: 0 }],
        ['b', { type: 'history_end', session_id: 'S' }],
        ['b', GIVEN],
        ['u', { ...HELLO, request_id: 'mc-2-1' }],
        ['c', hello('acceptEdits', 'mc-2-1')],
        [
          'c',
          { type: 'system', subtype: 'init', permissionMode: 'acceptEdits' },
        ],
      ],
      s
    ),
    [
      'asleep: acceptEdits',
      'handed_off: acceptEdits',
      'taken_back: acceptEdits',
      'bridge: acceptEdits',
      'history_begin: acceptEdits',
      'history_end: acceptEdits',
      'spawn: acceptEdits',
      'control_request: acceptEdits',
      'control_response: acceptEdits',
      'system.init: acceptEdits',
    ]
  );
});

test('any start: its own line names the mode it was given, before Claude Code answers', () => {
  // (A pane that opens on a daemon that starts: no word of its own came before.)
  assert.deepEqual(
    walk([
      ['b', BRIDGE],
      ['b', GIVEN],
      ['u', HELLO],
      ['c', hello('acceptEdits')],
    ]),
    [
      'bridge: default',
      'spawn: acceptEdits',
      'control_request: acceptEdits',
      'control_response: acceptEdits',
    ]
  );
  // Written as one word; the last of two is the one Claude Code takes.
  assert.equal(
    walk([['b', spawn('--permission-mode=plan')]]).at(-1),
    'spawn: plan'
  );
  assert.equal(
    walk([
      [
        'b',
        spawn('--permission-mode', 'plan', '--permission-mode', 'acceptEdits'),
      ],
    ]).at(-1),
    'spawn: acceptEdits'
  );
  // After /clear in the same daemon: the next start's line.
  assert.deepEqual(
    walk([
      ['b', BRIDGE],
      ['b', GIVEN],
      ['c', { type: 'system', subtype: 'init', permissionMode: 'acceptEdits' }],
      ['b', { type: 'reset', reason: 'clear' }],
      ['b', spawn('--permission-mode', 'plan')],
    ]).slice(-2),
    ['reset: default', 'spawn: plan']
  );
});

test('a start given none shows as before: "ask" until Claude Code names its mode', () => {
  assert.deepEqual(
    walk([
      ['b', { type: 'asleep', mode: null }],
      ['b', { type: 'taken_back' }],
      ['b', BRIDGE],
      ['b', spawn()],
      ['u', HELLO],
      ['c', hello('plan')],
    ]),
    [
      'asleep: default',
      'taken_back: default',
      'bridge: default',
      'spawn: default',
      'control_request: default',
      'control_response: plan',
    ]
  );
  // What is no mode, or no list of words, names none.
  for (const argv of [
    ['--permission-mode', 'nonsense'],
    ['--permission-mode'],
    ['--permission-mode', 7],
    ['--permission-mode='],
    ['--permission-mode', '__proto__'],
  ])
    assert.equal(
      walk([['b', spawn(...argv)]]).at(-1),
      'spawn: default',
      JSON.stringify(argv)
    );
  for (const argv of [
    undefined,
    null,
    'x',
    7,
    { 0: '--permission-mode', 1: 'plan' },
  ])
    assert.equal(
      walk([['b', { type: 'spawn', argv, cwd: '/w' }]]).at(-1),
      'spawn: default',
      JSON.stringify(argv)
    );
});

test('…and where the settings name the mode a start without one begins in, that stands over the start', () => {
  assert.deepEqual(
    walk([
      ['b', { type: 'settings', defaultMode: 'plan' }],
      ['b', { type: 'asleep', mode: null }],
      ['b', BRIDGE],
      ['b', spawn()],
    ]),
    ['settings: default', 'asleep: plan', 'bridge: plan', 'spawn: plan']
  );
});

test('Claude Code says another: its word stands, at once and from then on', () => {
  // (Bypass asked for, and not taken: the box must not say "bypass" over a Claude Code that asks.)
  const s = createState();
  assert.deepEqual(
    walk(
      [
        ['b', { type: 'asleep', mode: 'bypassPermissions' }],
        ['b', BRIDGE],
        ['b', spawn('--permission-mode', 'bypassPermissions')],
        ['u', HELLO],
        ['c', hello('default')],
      ],
      s
    ),
    [
      'asleep: bypassPermissions',
      'bridge: bypassPermissions',
      'spawn: bypassPermissions',
      'control_request: bypassPermissions',
      'control_response: default',
    ]
  );
  // A turn's own word, and a mode chosen: each over what the start was given.
  assert.deepEqual(
    walk(
      [
        ['c', { type: 'system', subtype: 'status', permissionMode: 'plan' }],
        [
          'c',
          { type: 'system', subtype: 'init', permissionMode: 'acceptEdits' },
        ],
      ],
      s
    ),
    ['system.status: plan', 'system.init: acceptEdits']
  );
});

test('what a start that is gone was given is not what a conversation that sleeps shows (6D11 holds)', () => {
  // Bypass chosen in a daemon, a restart in it (given bypass), then the daemon is gone:
  // the next start is given none.
  const s = createState();
  walk(
    [
      ['b', BRIDGE],
      ['b', spawn('--permission-mode', 'bypassPermissions')],
      [
        'c',
        {
          type: 'system',
          subtype: 'status',
          permissionMode: 'bypassPermissions',
        },
      ],
      ['b', { type: 'reset', reason: 'restart' }],
      ['b', spawn('--permission-mode', 'bypassPermissions')],
    ],
    s
  );
  assert.equal(shownMode(s), 'bypassPermissions');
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
});

test('a daemon in place of another, with no word of the pane between: nothing is carried over its first line', () => {
  // (The mode of the daemon that is gone was chosen in it; the next start may be given
  // another, and says which in its own line.)
  assert.deepEqual(
    walk([
      ['b', BRIDGE],
      ['b', GIVEN],
      [
        'c',
        {
          type: 'system',
          subtype: 'status',
          permissionMode: 'bypassPermissions',
        },
      ],
      ['b', BRIDGE],
      ['b', spawn()],
    ]).slice(-2),
    ['bridge: default', 'spawn: default']
  );
  // …and the pane's word is for the next daemon's first line alone, not the one after.
  assert.deepEqual(
    walk([
      ['b', { type: 'asleep', mode: 'acceptEdits' }],
      ['b', BRIDGE],
      ['b', spawn()],
      ['c', { type: 'system', subtype: 'status', permissionMode: 'plan' }],
      ['b', BRIDGE],
    ]).slice(-3),
    ['spawn: acceptEdits', 'system.status: plan', 'bridge: default']
  );
});

// -- the same walk through the pane's own reading of the log --------------------------------

async function until(what, holds) {
  for (let turn = 0; turn < 400; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

test('the pane itself: asleep after the hand-over, "Continue here", and the new daemon\'s log line by line', async () => {
  const reads = [];
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: {
        alive: false,
        log: true,
        meta: { state: 'exited', session_id: 'S', handed_off: 'terminal' },
        start: { mode: 'acceptEdits' },
      },
    },
    tail: call =>
      new Promise(resolve => reads.push({ ...call, answer: resolve })),
  });
  const s = new Session({
    slot: 't',
    machine: null,
    cwd: '/w',
    opts: { mode: 'acceptEdits' },
  });
  s.run(context());
  await until('the log is asked for', () => reads.length === 1);
  // The log the daemon left as it handed the conversation to a terminal.
  const old = piece(
    0,
    [
      row('b', BRIDGE),
      row('b', GIVEN),
      row('u', HELLO),
      row('c', hello('acceptEdits')),
      row('c', {
        type: 'system',
        subtype: 'init',
        session_id: 'S',
        permissionMode: 'acceptEdits',
      }),
      row('b', { type: 'exit', code: 0 }),
      row('b', { type: 'handed_off', to: 'terminal' }),
    ],
    { alive: false, g: 1 }
  );
  reads[0].answer(old);
  await until('it sleeps', () => s.link === 'stopped');
  const seen = [`asleep, handed off: ${shownMode(s.state)} ${s.handedOff}`];
  // "Continue here" (and the pane by itself, when the terminal's Claude Code has ended).
  const woken = s.wakeHere();
  seen.push(`taken back: ${shownMode(s.state)}`);
  await woken;
  assert.equal(far.started(), true);
  // The new daemon's log, a line at a read.
  const fresh = [
    row('b', BRIDGE),
    row('b', { type: 'history_begin', session_id: 'S', count: 0 }),
    row('b', { type: 'history_end', session_id: 'S' }),
    row('b', GIVEN),
    row('u', { ...HELLO, request_id: 'mc-2-1' }),
    row('c', hello('acceptEdits', 'mc-2-1')),
  ];
  let at = 0;
  let asked = 1;
  let began = false;
  for (let step = 0; step < 40 && fresh.length; step += 1) {
    await until('the next read', () => reads.length > asked);
    const read = reads[asked];
    asked += 1;
    if (!began) {
      // (Its place in the log that is gone: the reader says that another began, and
      // the pane reads that one from its start.)
      assert.deepEqual([read.offset, read.gen], [old[0].o, 1]);
      read.answer([{ from: 0, o: 0, alive: true, g: 2, rewound: true }, '']);
      began = true;
      continue;
    }
    assert.equal(read.offset, at);
    const next = fresh.shift();
    const part = piece(at, [next], { g: 2 });
    at = part[0].o;
    read.answer(part);
    await until('the line is read', () => s.offset === at && s.gen === 2);
    seen.push(`${next.d.type}: ${shownMode(s.state)}`);
  }
  assert.deepEqual(seen, [
    'asleep, handed off: acceptEdits true',
    'taken back: acceptEdits',
    'bridge: acceptEdits',
    'history_begin: acceptEdits',
    'history_end: acceptEdits',
    'spawn: acceptEdits',
    'control_request: acceptEdits',
    'control_response: acceptEdits',
  ]);
  s.close();
});

test("Shift+Tab right after the new daemon's first line walks on from the mode the start was given", async t => {
  const m = await terminalPane(t);
  const { v, cx } = m;
  logged(v, cx, 'b', { type: 'asleep', mode: 'acceptEdits' });
  logged(v, cx, 'b', { type: 'taken_back' });
  logged(v, cx, 'b', BRIDGE);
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
