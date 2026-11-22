import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/a16-done.test.mjs
// 16A3: where Herdr does not hear the pane, the pane rings and toasts itself when a turn
// finished unseen, and says "done" under the shared key. It took "busy, then not" for a
// turn's end, and a card alone is busy: Claude rests, an agent of a run asks, and the
// card goes without the person at this pane (Claude Code took it back; it was answered
// from another pane of the conversation). No turn ended, and the pane rang "done",
// toasted "… finished" and said "done". "Finished" needs a turn (main.js `changed`).
// The real pane in the fake core's world, fed the real run; out of view, `/agent off`.
import {
  feed,
  frame,
  fresh,
  logged,
  pane,
  rang,
  seconds,
  shared,
  showTab,
  world,
} from './stubs/a16-world.mjs';

const says = (p, state) =>
  logged(p.v, p.cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state,
  });
const asks = (p, id) => {
  says(p, 'requires_action');
  logged(p.v, p.cx, 'c', {
    type: 'control_request',
    request_id: id,
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      input: { command: 'echo hi' },
      tool_use_id: `toolu_${id}`,
      agent_id: 'a1',
    },
  });
};
// How the card goes with nobody at this pane (Claude Code says "running" after both).
const GOES = {
  'taken back by Claude Code': (p, id) =>
    logged(p.v, p.cx, 'c', { type: 'control_cancel_request', request_id: id }),
  'answered from another pane': (p, id) =>
    logged(p.v, p.cx, 'u', {
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: id,
        response: { behavior: 'allow', updatedInput: {} },
      },
    }),
};
const result = p =>
  logged(p.v, p.cx, 'c', {
    type: 'result',
    subtype: 'success',
    is_error: false,
    duration_ms: 1,
    num_turns: 1,
    result: 'ok',
  });

// A pane Herdr does not hear, its tab not shown: in the turn that started the run
// (`rests: false`), or past that turn's end with the run going on, looked at since.
async function unheard({ rests = true } = {}) {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  world.sharedState.set('my-claude.agent', {
    off: true,
    app: '*',
    why: 'test',
    at: 1,
  });
  showTab(p.tab);
  await seconds(p, 20);
  feed(p, 441, 461);
  await seconds(p, 3);
  if (rests) {
    feed(p, 465, 468);
    await seconds(p, 60);
    // He looked at the pane meanwhile: nothing of the turn before is left unseen.
    frame(p);
    await seconds(p, 2, () => true);
    assert.equal(shared(), 'idle');
  }
  showTab(world.open(null, 2).tab);
  await seconds(p, 60);
  assert.equal(p.v.agent.speaks, false, 'Herdr does not hear the pane');
  assert.equal(p.v.looking(), false, 'and nobody looks at it');
  globalThis.__notified = [];
  return p;
}

for (const [how, goes] of Object.entries(GOES)) {
  test(`16A3: Claude rests, an agent of a run asks, and the card is ${how}: no ring, no toast, no "done"`, async () => {
    const p = await unheard();
    asks(p, 'r-1');
    await seconds(p, 30);
    assert.deepEqual(
      rang(),
      ['blocked', 'toast "w needs you"'],
      'the card itself is rung for'
    );
    assert.equal(shared(), 'blocked');
    globalThis.__notified = [];
    goes(p, 'r-1');
    says(p, 'running');
    await seconds(p, 30);
    assert.equal(p.v.session.state.asks.length, 0);
    assert.deepEqual(rang(), [], 'no turn ended');
    assert.equal(shared(), 'idle', 'and none is "done"');
    assert.equal(p.v.unseenDone, false);
  });

  test(`16A3: a turn that ended under a card of a run's agent, and the card is ${how}: "done" once, when the card has gone`, async () => {
    const p = await unheard({ rests: false });
    asks(p, 'r-1');
    await seconds(p, 5);
    assert.deepEqual(rang(), ['blocked', 'toast "w needs you"']);
    globalThis.__notified = [];
    // The turn's own end comes while the card waits.
    feed(p, 465, 468);
    await seconds(p, 30);
    assert.deepEqual(rang(), [], 'the card is still what he is needed for');
    assert.equal(shared(), 'blocked');
    goes(p, 'r-1');
    says(p, 'running');
    await seconds(p, 30);
    assert.deepEqual(rang(), ['done', 'toast "w finished"']);
    assert.equal(shared(), 'done');
    await seconds(p, 600);
    assert.equal(rang().length, 2, 'once');
  });
}

test('16A3: a turn that ended, and a card of a run\'s agent right behind it before its "done" was rung: "done" when the card has gone', async () => {
  const p = await unheard({ rests: false });
  feed(p, 465, 468);
  asks(p, 'r-1');
  await seconds(p, 30);
  assert.deepEqual(rang(), ['blocked', 'toast "w needs you"']);
  GOES['taken back by Claude Code'](p, 'r-1');
  says(p, 'running');
  await seconds(p, 30);
  assert.deepEqual(rang().slice(2), ['done', 'toast "w finished"']);
});

test('16A3: an ordinary turn with a card that was answered: "done" once at its end', async () => {
  const p = await unheard();
  says(p, 'running');
  await seconds(p, 5);
  asks(p, 'r-1');
  await seconds(p, 5);
  GOES['answered from another pane'](p, 'r-1');
  says(p, 'running');
  await seconds(p, 5);
  assert.deepEqual(
    rang(),
    ['blocked', 'toast "w needs you"'],
    "not at the card's end: the turn goes on"
  );
  result(p);
  says(p, 'idle');
  await seconds(p, 30);
  assert.deepEqual(rang().slice(2), ['done', 'toast "w finished"']);
  assert.equal(shared(), 'done');
});

test('16A3: helper and Claude Code ended from outside under a card with no turn: still rung as cut off, not as finished', async () => {
  const p = await unheard();
  asks(p, 'r-1');
  await seconds(p, 30);
  globalThis.__notified = [];
  p.v.session.link = 'stopped';
  logged(p.v, p.cx, 'b', { type: 'bridge_exit' });
  await seconds(p, 30);
  assert.deepEqual(rang(), ['blocked', 'toast "w was cut off"']);
  assert.equal(shared(), 'blocked');
});
