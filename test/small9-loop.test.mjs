// tools/test.sh node test/small9-loop.test.mjs
// 5D6 in the pane itself: a daemon that was killed says nothing of the loop it took with
// it, and the next one says it only when the person's next message starts it. The real
// Session finds the daemon dead with the log read to its end (`sleepUntilWoken`), and the
// real view draws the line that says so. (The reducer's cases: small9-store.test.mjs.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

const clock = holdClock();

const LOST =
  'The loop stopped: its next wake-up was lost when Claude Code stopped or was restarted. To start it again, send: /loop check the deploy';

const logged = (v, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
};

// A pane over a conversation at rest; `loop`: its last turn set the loop's next wake-up.
async function resting(loop) {
  farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  logged(v, 'b', { type: 'spawn', cwd: '/w' });
  logged(v, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
  });
  logged(v, 'u', { type: 'user', uuid: 'u1', text: '/loop check the deploy' });
  if (loop) {
    logged(v, 'c', {
      type: 'assistant',
      uuid: 'a1',
      message: {
        id: 'm1',
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: 'toolu_w1',
            name: 'ScheduleWakeup',
            input: {
              delaySeconds: 1200,
              reason: 'again later',
              prompt: '/loop check the deploy',
            },
          },
        ],
      },
    });
    logged(v, 'c', {
      type: 'user',
      uuid: 'r1',
      tool_use_result: {
        scheduledFor: Date.now() + 1200000,
        clampedDelaySeconds: 1200,
      },
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_w1', content: 'ok' },
        ],
      },
    });
  }
  logged(v, 'c', { type: 'result', subtype: 'success', session_id: 'S' });
  logged(v, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  });
  v.changed(cx);
  return { v, cx };
}
const shown = (v, cx) => texts(v.render(cx));

test('the pane that finds its daemon dead says that the loop stopped, in the conversation, before anything is sent', async () => {
  const { v, cx } = await resting(true);
  assert.ok(!shown(v, cx).includes(LOST));
  clock.now += 5 * 60000;
  // (The reading loop's own call, with the log read to its end: it waits for a message.)
  v.session.sleepUntilWoken(cx);
  assert.equal(v.session.link, 'stopped');
  assert.equal(shown(v, cx).filter(text => text === LOST).length, 1);
  // Found dead once more by the same pane (the loop came round again): nothing is added.
  v.session.sleepUntilWoken(cx);
  assert.equal(shown(v, cx).filter(text => text === LOST).length, 1);
});

test('a conversation with no loop says nothing of one when its daemon is found dead', async () => {
  const { v, cx } = await resting(false);
  v.session.sleepUntilWoken(cx);
  assert.equal(v.session.link, 'stopped');
  assert.ok(!shown(v, cx).some(text => text.startsWith('The loop stopped')));
});
