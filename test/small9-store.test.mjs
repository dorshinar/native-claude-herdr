// tools/test.sh node test/small9-store.test.mjs
// The reducer (mod/store.js) for a daemon that ended without a word while a loop's next
// wake-up was set (5D6): the conversation says that the loop stopped at that moment, and
// not once more when the next daemon says it from the session's file.
import assert from 'node:assert/strict';
import test from 'node:test';

import { apply, createState } from '../mod/store.js';

const MIN = 60000;
const T0 = 1795119000000;
const LOST =
  'The loop stopped: its next wake-up was lost when Claude Code stopped or was restarted. To start it again, send';

let seq = 0;
const put = (state, k, d, t = T0) => apply(state, { s: (seq += 1), t, k, d });
const loops = state =>
  state.items
    .filter(row => row.kind === 'notice' && row.subtype === 'loop')
    .map(row => row.text);

// A call and its answer, as Claude Code says them on the wire (`k: 'c'`) or as the
// daemon reads them back from the session's file (`k: 'h'`).
function call(
  state,
  id,
  name,
  input,
  answer,
  { k = 'c', t = T0, error = false } = {}
) {
  put(
    state,
    k,
    {
      type: 'assistant',
      uuid: `a-${id}`,
      ...(k === 'h' ? { timestamp: new Date(t).toISOString() } : {}),
      message: {
        id: `m-${id}`,
        role: 'assistant',
        content: [{ type: 'tool_use', id, name, input }],
      },
    },
    t
  );
  put(
    state,
    k,
    {
      type: 'user',
      uuid: `u-${id}`,
      ...(k === 'h'
        ? { timestamp: new Date(t).toISOString(), toolUseResult: answer }
        : { tool_use_result: answer }),
      message: {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: id,
            content: 'ok',
            is_error: error,
          },
        ],
      },
    },
    t
  );
}
const wake = (state, id, due, opts) =>
  call(
    state,
    id,
    'ScheduleWakeup',
    {
      delaySeconds: 1200,
      reason: 'again later',
      prompt: '/loop check the deploy',
    },
    { scheduledFor: due, clampedDelaySeconds: 1200, wasClamped: false },
    opts
  );
const says = (state, uuid, text, { k = 'c', t = T0 } = {}) =>
  put(
    state,
    k,
    {
      type: 'assistant',
      uuid,
      ...(k === 'h' ? { timestamp: new Date(t).toISOString() } : {}),
      message: {
        id: `m-${uuid}`,
        role: 'assistant',
        content: [{ type: 'text', text }],
      },
    },
    t
  );
const rests = (state, t = T0) => {
  put(
    state,
    'c',
    { type: 'result', subtype: 'success', is_error: false, result: 'tick' },
    t
  );
  put(
    state,
    'c',
    { type: 'system', subtype: 'session_state_changed', state: 'idle' },
    t
  );
};
// What transport.js `sleepUntilWoken` applies for a daemon found dead: a line of the
// pane's own, with no number in the log.
const foundDead = (state, t = T0 + 5 * MIN) =>
  apply(state, { k: 'b', t, d: { type: 'bridge_exit' } });

// A conversation whose last turn set the loop's next wake-up, at rest.
function looping(due = T0 + 20 * MIN) {
  const s = createState();
  put(s, 'b', { type: 'bridge', version: 1 });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  wake(s, 'toolu_w1', due);
  says(s, 'a-last', 'tick');
  rests(s);
  return s;
}

test('a daemon found dead with a wake-up of the loop still set: the conversation says that the loop stopped, then', () => {
  const s = looping();
  assert.deepEqual(loops(s), []);
  foundDead(s);
  assert.deepEqual(loops(s), [`${LOST}: /loop check the deploy`]);
  const row = s.items.at(-1);
  assert.deepEqual(
    [row.kind, row.level, row.subtype, row.at],
    ['notice', 'warning', 'loop', T0 + 5 * MIN]
  );
  assert.deepEqual(
    [s.run.state, s.run.daemonEnded, s.run.cut],
    ['stopped', true, false]
  );
});

test('the daemon that starts next says it from the file: one line stands, and the one after that is killed adds none', () => {
  const s = looping();
  foundDead(s);
  // The next daemon: the conversation from its beginning, the line behind its last message.
  put(s, 'b', { type: 'bridge', version: 1 });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 3 });
  wake(s, 'toolu_w1', T0 + 20 * MIN, { k: 'h' });
  says(s, 'a-last', 'tick', { k: 'h' });
  put(s, 'b', { type: 'history_end', session_id: 'S' });
  put(s, 'b', {
    type: 'loop_lost',
    due: T0 + 20 * MIN,
    prompt: '/loop check the deploy',
  });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  assert.deepEqual(loops(s), [`${LOST}: /loop check the deploy`]);
  // That one is killed too, with nothing said since: the loop's last word is its end.
  foundDead(s, T0 + 8 * MIN);
  assert.deepEqual(loops(s), [`${LOST}: /loop check the deploy`]);
  // And read back by the daemon after it, the line stands behind its message, before
  // the history's end: the same.
  put(s, 'b', { type: 'bridge', version: 1 });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 3 });
  wake(s, 'toolu_w1', T0 + 20 * MIN, { k: 'h' });
  says(s, 'a-last', 'tick', { k: 'h' });
  put(s, 'b', {
    type: 'loop_lost',
    due: T0 + 20 * MIN,
    prompt: '/loop check the deploy',
  });
  put(s, 'b', { type: 'history_end', session_id: 'S' });
  foundDead(s, T0 + 9 * MIN);
  assert.deepEqual(loops(s), [`${LOST}: /loop check the deploy`]);
});

test('a daemon that said its own end has said what there was to say of the loop', () => {
  // It says `loop_lost` itself as its Claude Code ends, before its last word.
  const s = looping();
  put(s, 'b', { type: 'exit', code: 0 });
  put(s, 'b', {
    type: 'loop_lost',
    due: T0 + 20 * MIN,
    prompt: '/loop check the deploy',
  });
  put(s, 'b', { type: 'bridge_exit' });
  assert.deepEqual(loops(s), [`${LOST}: /loop check the deploy`]);
  // One that said Claude Code's end and nothing of a loop knew of none that was waited
  // for (the wake-up was another Claude Code's): its word stands.
  const quiet = looping();
  put(quiet, 'b', { type: 'exit', code: 0 });
  put(quiet, 'b', { type: 'bridge_exit' });
  assert.deepEqual(loops(quiet), []);
  // Claude Code ended by itself and the daemon was killed afterwards: said once.
  const later = looping();
  put(later, 'b', { type: 'exit', code: 1 });
  put(later, 'b', {
    type: 'loop_lost',
    due: T0 + 20 * MIN,
    prompt: '/loop check the deploy',
  });
  foundDead(later);
  assert.deepEqual(loops(later), [`${LOST}: /loop check the deploy`]);
});

test("the log's last word of the loop decides", () => {
  const due = T0 + 20 * MIN;
  const stop = s =>
    call(
      s,
      'toolu_w2',
      'ScheduleWakeup',
      { stop: true },
      { scheduledFor: 0, stopped: true, cancelledWakeups: 1 }
    );
  const woke = s =>
    put(s, 'c', {
      type: 'command_lifecycle',
      command_uuid: 'w1',
      state: 'started',
      wakeup_source: 'loop_wakeup',
    });
  const said = `${LOST}: /loop check the deploy`;
  for (const [name, more, want] of [
    ['ended', stop, []],
    [
      'ended, with a time named all the same',
      s =>
        call(s, 'toolu_w2', 'ScheduleWakeup', { stop: true }, { scheduledFor: due, stopped: true }),
      [],
    ],
    [
      'no time was set',
      s =>
        call(
          s,
          'toolu_w2',
          'ScheduleWakeup',
          { delaySeconds: 60 },
          { scheduledFor: 0 }
        ),
      [],
    ],
    ['the wake-up came', woke, []],
    [
      'the wake-up was cancelled',
      s =>
        call(
          s,
          'toolu_d1',
          'CronDelete',
          { id: '1c1c1c1c' },
          { id: '1c1c1c1c', endedLoopWakeup: true }
        ),
      [],
    ],
    [
      'another schedule was cancelled',
      s =>
        call(
          s,
          'toolu_d1',
          'CronDelete',
          { id: 'ffffffff' },
          { id: 'ffffffff' }
        ),
      [said],
    ],
    [
      'a schedule was made beside it',
      s =>
        call(
          s,
          'toolu_c1',
          'CronCreate',
          { cron: '* * * * *' },
          { id: 'aa', recurring: true }
        ),
      [said],
    ],
    [
      'the schedules were listed',
      s =>
        call(
          s,
          'toolu_l1',
          'CronList',
          {},
          { jobs: [{ id: '9', nextFireAt: due }] }
        ),
      [said],
    ],
    [
      'a call that failed',
      s =>
        call(
          s,
          'toolu_w2',
          'ScheduleWakeup',
          { delaySeconds: 60 },
          'Error: refused',
          { error: true }
        ),
      [said],
    ],
    [
      'a call with no answer yet',
      s =>
        put(s, 'c', {
          type: 'assistant',
          uuid: 'a-w2',
          message: {
            id: 'm-w2',
            role: 'assistant',
            content: [
              {
                type: 'tool_use',
                id: 'toolu_w2',
                name: 'ScheduleWakeup',
                input: { stop: true },
              },
            ],
          },
        }),
      [said],
    ],
    [
      'set again by the turn a wake-up began',
      s => {
        woke(s);
        call(
          s,
          'toolu_w2',
          'ScheduleWakeup',
          { delaySeconds: 1800, prompt: '/loop check it again' },
          { scheduledFor: due + 30 * MIN }
        );
      },
      [`${LOST}: /loop check it again`],
    ],
    [
      'a wake-up of a schedule, which is no word on the loop',
      s =>
        put(s, 'c', {
          type: 'command_lifecycle',
          command_uuid: 'w2',
          state: 'started',
          wakeup_source: 'schedule_wakeup',
        }),
      [said],
    ],
  ]) {
    const s = looping(due);
    more(s);
    foundDead(s);
    assert.deepEqual(loops(s), want, name);
  }
  // No loop at all.
  const plain = createState();
  put(plain, 'b', { type: 'spawn', cwd: '/w' });
  says(plain, 'a1', 'hello');
  rests(plain);
  foundDead(plain);
  assert.deepEqual(loops(plain), []);
});

test('a loop lost before, said, and begun again is said again', () => {
  const s = looping();
  put(s, 'b', { type: 'exit', code: 0 });
  put(s, 'b', {
    type: 'loop_lost',
    due: T0 + 20 * MIN,
    prompt: '/loop check the deploy',
  });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  wake(s, 'toolu_w2', T0 + 40 * MIN);
  rests(s);
  foundDead(s);
  assert.equal(loops(s).length, 2);
});

test('a conversation that went on past the time of a wake-up is told nothing of it', () => {
  // The session's file of a conversation whose loop was lost long ago (in a terminal,
  // under an older helper) still ends its loop with a wake-up that was set: the daemon
  // that reads it says nothing where the conversation went on past that time, and the
  // pane says nothing either when that daemon is killed.
  const late = 10 * MIN;
  for (const [name, written, want] of [
    ['a little after it: it may yet have come', T0 + 20 * MIN + late - 1000, 1],
    ['long after it', T0 + 20 * MIN + late + 1000, 0],
  ]) {
    const s = createState();
    put(s, 'b', { type: 'bridge', version: 1 }, written);
    put(s, 'b', { type: 'history_begin', session_id: 'S', count: 3 }, written);
    wake(s, 'toolu_w1', T0 + 20 * MIN, { k: 'h', t: T0 });
    says(s, 'a9', 'much later', { k: 'h', t: written });
    put(s, 'b', { type: 'history_end', session_id: 'S' }, written + 5000);
    put(s, 'b', { type: 'spawn', cwd: '/w' }, written + 5000);
    foundDead(s, written + MIN);
    assert.equal(loops(s).length, want, name);
  }
  // The conversation, not a line the pane or its helper wrote into it long afterwards.
  const s = looping();
  put(s, 'b', { type: 'error', text: 'a word of the helper' }, T0 + 90 * MIN);
  foundDead(s, T0 + 91 * MIN);
  assert.equal(loops(s).length, 1);
});

test('a wake-up read back from the file is known as one said on the wire is', () => {
  const s = createState();
  put(s, 'b', { type: 'bridge', version: 1 });
  put(s, 'b', { type: 'history_begin', session_id: 'S', count: 2 });
  wake(s, 'toolu_w1', T0 + 20 * MIN, { k: 'h' });
  put(s, 'b', { type: 'history_end', session_id: 'S' });
  put(s, 'b', { type: 'spawn', cwd: '/w' });
  wake(s, 'toolu_w2', T0 + 30 * MIN);
  rests(s);
  foundDead(s);
  assert.deepEqual(loops(s), [`${LOST}: /loop check the deploy`]);
});
