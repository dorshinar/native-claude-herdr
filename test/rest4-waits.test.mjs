// A call that waits for its turn. Claude Code runs the calls of one message one after
// another (unless it can run them side by side), and asks about each when its turn
// comes: the wire has no word for a call that waits. Seen with 2.1.328 and two commands
// in one message: both calls are written, the first one's request comes, and the second
// one's request only after the first one's result. The second row showed a spinner (and,
// after four seconds, "background") for a command that had not been started.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { anything } from './stubs/chain.mjs';
import { fakePane } from './stubs/pane.mjs';

const { apply, createState, dropAsk, reopenAsk } =
  await import('../mod/store.js');
const { ids } = await import('../mod/rowparts.js');
const { rowElement } = await import('../mod/transcript.js');

// -- the wire, as it was seen ---------------------------------------------------------------------

let seq = 0;
const said = (state, d, t) => apply(state, { s: (seq += 1), t, k: 'c', d });
const stream = (state, event, t) =>
  said(state, { type: 'stream_event', event, parent_tool_use_id: null }, t);
const call = (id, name, input) => ({ type: 'tool_use', id, name, input });
const A = call('toolu_a', 'Bash', {
  command: 'touch a.txt',
  description: 'Create a.txt',
});
const B = call('toolu_b', 'Bash', {
  command: 'touch b.txt',
  description: 'Create b.txt',
});

// One message with these calls, written block by block and then whole, block by block.
function message(state, calls, t, id = 'msg_1') {
  stream(state, { type: 'message_start', message: { id } }, t);
  calls.forEach((block, index) => {
    stream(
      state,
      {
        type: 'content_block_start',
        index,
        content_block: { ...block, input: {} },
      },
      t
    );
    stream(state, { type: 'content_block_stop', index }, t);
  });
  for (const block of calls)
    said(
      state,
      {
        type: 'assistant',
        uuid: `u-${block.id}`,
        parent_tool_use_id: null,
        message: { id, role: 'assistant', model: 'claude-x', content: [block] },
      },
      t
    );
  stream(state, { type: 'message_stop' }, t);
}
const asks = (state, block, t) =>
  said(
    state,
    {
      type: 'control_request',
      request_id: `ask-${block.id}`,
      request: {
        subtype: 'can_use_tool',
        tool_name: block.name,
        input: block.input,
        tool_use_id: block.id,
      },
    },
    t
  );
const answers = (state, block, t, text = 'ok') =>
  said(
    state,
    {
      type: 'user',
      uuid: `r-${block.id}`,
      parent_tool_use_id: null,
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: block.id, content: text },
        ],
      },
    },
    t
  );
const starts = (state, block, t) =>
  said(
    state,
    {
      type: 'system',
      subtype: 'task_started',
      task_id: `task-${block.id}`,
      tool_use_id: block.id,
      description: 'x',
      is_backgrounded: false,
      task_type: 'local_bash',
    },
    t
  );
const begun = () => {
  const state = createState();
  said(
    state,
    { type: 'system', subtype: 'session_state_changed', state: 'running' },
    1000
  );
  return state;
};
const row = (state, block) => state.tools.get(block.id);
const waits = (state, ...blocks) =>
  blocks.map(block => Boolean(row(state, block).waits));

test('a call behind one that asks waits for its turn, until the one before has answered', () => {
  const state = begun();
  message(state, [A, B], 2000);
  assert.deepEqual(
    [row(state, A).state, row(state, B).state],
    ['pending', 'pending']
  );
  assert.deepEqual(
    waits(state, A, B),
    [false, false],
    'nothing says yet that either waits'
  );
  asks(state, A, 2100);
  assert.deepEqual(
    [row(state, A).state, row(state, B).state],
    ['asking', 'pending']
  );
  assert.deepEqual(waits(state, A, B), [false, true]);
  // The person allows the first: it runs, and the second still waits.
  dropAsk(state, 'ask-toolu_a', 'allow', 40000);
  assert.deepEqual(
    [row(state, A).state, ...waits(state, A, B)],
    ['running', false, true]
  );
  // The first has answered: the second's turn has come. It began now, not when it was written.
  answers(state, A, 41500);
  assert.deepEqual(waits(state, A, B), [false, false]);
  assert.equal(row(state, B).startedAt, 41500);
  asks(state, B, 41510);
  assert.deepEqual(
    [row(state, B).state, ...waits(state, A, B)],
    ['asking', false, false]
  );
});

test('the row is told when it starts and stops waiting: its own view draws it again', () => {
  const state = begun();
  message(state, [A, B], 2000);
  const rev = () => row(state, B).rev;
  let before = rev();
  asks(state, A, 2100);
  assert.ok(rev() > before, 'waiting was not told to the row');
  before = rev();
  answers(state, A, 3000);
  assert.ok(rev() > before, 'the end of the wait was not told to the row');
});

test('a card taken back and put up again, a refusal, a third call', () => {
  const C = call('toolu_c', 'Edit', {
    file_path: '/w/a',
    old_string: 'a',
    new_string: 'b',
  });
  const state = begun();
  message(state, [A, B, C], 2000);
  asks(state, A, 2100);
  assert.deepEqual(waits(state, A, B, C), [false, true, true]);
  // The pane's answer did not get through: the card is back, and the others wait again.
  const card = state.asks[0];
  dropAsk(state, card.id, 'allow', 2500);
  reopenAsk(state, card);
  assert.deepEqual(
    [row(state, A).state, ...waits(state, A, B, C)],
    ['asking', false, true, true]
  );
  // Refused: the next one's turn. The one behind it waits on.
  said(
    state,
    {
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: card.id,
        response: { behavior: 'deny' },
      },
    },
    2600
  );
  answers(
    state,
    A,
    2700,
    "The user doesn't want to proceed with this tool use."
  );
  asks(state, B, 2800);
  assert.deepEqual(
    [row(state, B).state, ...waits(state, A, B, C)],
    ['asking', false, false, true]
  );
});

test('commands that run side by side do not wait; one whose neighbour is known to run and is not itself, does', () => {
  // Two commands Claude Code runs at once (they change nothing): neither asks.
  const state = begun();
  message(state, [A, B], 2000);
  assert.deepEqual(waits(state, A, B), [false, false]);
  // Each is said to run a few seconds in, one line after the other.
  starts(state, A, 4700);
  starts(state, B, 4702);
  assert.deepEqual(waits(state, A, B), [false, false]);
  answers(state, B, 9000);
  answers(state, A, 16000);
  // Each ran since it was written (seen live: "3s" for a command of six seconds, counted
  // from the line that said it runs).
  assert.deepEqual(
    [A, B].map(block => row(state, block).startedAt ?? row(state, block).at),
    [2000, 2000]
  );
  assert.deepEqual(waits(state, A, B), [false, false]);
  // The first runs (allowed by a rule, no card) and the second is not said to: it waits.
  const serial = begun();
  message(serial, [A, B], 2000);
  starts(serial, A, 4700);
  assert.deepEqual(waits(serial, A, B), [false, true]);
  answers(serial, A, 16000);
  assert.deepEqual(waits(serial, A, B), [false, false]);
  // Reads and searches run side by side: one that is slow holds up no row.
  const reads = begun();
  const R1 = call('toolu_r1', 'Read', { file_path: '/w/a' });
  const R2 = call('toolu_r2', 'Read', { file_path: '/w/b' });
  message(reads, [R1, R2], 2000);
  assert.deepEqual(waits(reads, R1, R2), [false, false]);
});

test('a call of a later message does not wait behind what an earlier message left', () => {
  const state = begun();
  message(state, [A], 2000);
  asks(state, A, 2100);
  dropAsk(state, 'ask-toolu_a', 'allow', 2200);
  answers(state, A, 2300);
  message(state, [B], 3000, 'msg_2');
  assert.deepEqual(waits(state, A, B), [false, false]);
});

// -- the row, as it is drawn ---------------------------------------------------------------------

function drawing(v, r) {
  const kit = (globalThis.__kit = { calls: [] });
  try {
    rowElement(v, r, 0);
    const calls = kit.calls.slice();
    return {
      texts: calls.flatMap(([, args]) =>
        args.filter(a => typeof a === 'string')
      ),
      has: id => calls.some(([name, args]) => name === 'id' && args[0] === id),
    };
  } finally {
    delete globalThis.__kit;
  }
}
const pane = state => fakePane({ session: { state } }, anything());
const icons = drawn =>
  drawn.texts
    .filter(text => text.endsWith('.svg'))
    .map(text => text.split('/').pop());

test('a waiting call reads "waiting", with a clock for the spinner and no "background"', () => {
  const state = begun();
  const long = Date.now() - 60000;
  message(state, [A, B], long);
  asks(state, A, long + 100);
  const v = pane(state);
  const button = `${ids.tool('k', row(state, B))}-to-bg`;
  const first = drawing(v, row(state, A));
  assert.ok(first.texts.includes('needs you'));
  const second = drawing(v, row(state, B));
  assert.ok(second.texts.includes('waiting'), second.texts.join(' | '));
  assert.ok(
    icons(second).includes('clock.svg') &&
      !icons(second).includes('spinner.svg'),
    icons(second).join(' ')
  );
  assert.equal(
    second.has(button),
    false,
    '"background" on a command that was never started'
  );
  // The first is allowed and runs for a minute: the second still has nothing to move.
  dropAsk(state, 'ask-toolu_a', 'allow', long + 200);
  const still = drawing(v, row(state, B));
  assert.ok(still.texts.includes('waiting') && !still.has(button));
  assert.ok(
    drawing(v, row(state, A)).has(`${ids.tool('k', row(state, A))}-to-bg`),
    'the one that runs can be moved'
  );
  // Its turn comes, and it runs without a card: the spinner, and "background" once it has run a while.
  answers(state, A, Date.now() - 6000);
  const runs = drawing(v, row(state, B));
  assert.ok(
    !runs.texts.includes('waiting') && icons(runs).includes('spinner.svg')
  );
  assert.ok(
    runs.has(button),
    'a command that runs for six seconds can be moved to the background'
  );
  // …counted from when its turn came.
  const fresh = begun();
  message(fresh, [A, B], long);
  asks(fresh, A, long + 100);
  answers(fresh, A, Date.now() - 1000);
  assert.equal(
    drawing(pane(fresh), row(fresh, B)).has(button),
    false,
    'its turn came a second ago'
  );
});

test('a call that is being checked has no "background" either', () => {
  const state = begun();
  const long = Date.now() - 60000;
  message(state, [A], long);
  said(
    state,
    {
      type: 'system',
      subtype: 'permission_check_status',
      tool_use_id: A.id,
      status: 'checking',
    },
    long + 4000
  );
  const v = pane(state);
  const drawn = drawing(v, row(state, A));
  assert.ok(drawn.texts.includes('checking…'));
  assert.equal(drawn.has(`${ids.tool('k', row(state, A))}-to-bg`), false);
  said(
    state,
    {
      type: 'system',
      subtype: 'permission_check_status',
      tool_use_id: A.id,
      status: 'done',
    },
    long + 6000
  );
  assert.ok(
    drawing(v, row(state, A)).has(`${ids.tool('k', row(state, A))}-to-bg`)
  );
});
