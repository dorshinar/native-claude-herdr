import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/a16-watched.test.mjs
// 16A1: a pane that fills its tab (zoomed) hides its stand-in's block, and Herdr takes
// an agent as looked at only while that block is drawn: so what starts while the person
// watches such a pane is kept from Herdr (agent.js `say`), or the news would ring and
// toast over the pane he is looking at. "Watches" was a frame of the pane in the last
// second and a half. A pane at rest, or with a card waiting, has no frames, and a run's
// clock ticks its row alone: a run's agent asked, the run ended and Claude answered by
// itself, a turn's card stood for two seconds, and each was told. "Watches" is the
// app's word now: its window is in front and shows the pane's tab.
// The real pane with its real Agent, in the fake core's world, fed the real run.
import {
  fresh,
  FRAMES,
  feed,
  frame,
  logged,
  pane,
  rang,
  seconds,
  showTab,
  standIn,
  told,
  world,
} from './stubs/a16-world.mjs';

const asks = (p, id, more = {}) => {
  logged(p.v, p.cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'requires_action',
  });
  logged(p.v, p.cx, 'c', {
    type: 'control_request',
    request_id: id,
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      input: { command: 'echo hi' },
      tool_use_id: `toolu_${id}`,
      ...more,
    },
  });
};
const answered = (p, id) => {
  logged(p.v, p.cx, 'u', {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: id,
      response: { behavior: 'allow', updatedInput: {} },
    },
  });
  logged(p.v, p.cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'running',
  });
};
const says = (p, state) =>
  logged(p.v, p.cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state,
  });
const ends = p => {
  logged(p.v, p.cx, 'c', {
    type: 'result',
    subtype: 'success',
    is_error: false,
    duration_ms: 1,
    num_turns: 1,
    result: 'ok',
  });
  says(p, 'idle');
};

// A pane whose turn ended while its run goes on (Claude rests), zoomed, its tab shown
// in the window in front; some minutes on, with Herdr told that it rests.
async function zoomedAtRest(draws) {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  frame(p);
  await seconds(p, 20, draws);
  feed(p, 441, 461);
  await seconds(p, 3, draws);
  feed(p, 465, 468);
  await seconds(p, 3, draws);
  world.zoomed = p.pane;
  await seconds(p, 120, draws);
  const terminal = standIn(p);
  assert.ok(terminal, 'the pane has its stand-in');
  assert.equal(p.v.agent.speaks, true, 'and Herdr hears it');
  assert.deepEqual(told(terminal).slice(-1), ['idle']);
  p.from = terminal.heard.length;
  globalThis.__notified = [];
  return p;
}
const news = p => told(standIn(p), p.from);

// An hour of it: an agent of the run asks, ten minutes; answered; the run ends and
// Claude answers by itself; rest.
async function hour(p, draws) {
  asks(p, 'r-agent-1', { agent_id: 'a1' });
  await seconds(p, 600, draws);
  answered(p, 'r-agent-1');
  await seconds(p, 400, draws);
  feed(p, 469, 478);
  says(p, 'running');
  await seconds(p, 10, draws);
  ends(p);
  await seconds(p, 590, draws);
}

test('16A1: zoomed and in view, an hour of a run with a card of its agent and its end: nothing but rest is told to Herdr, whatever frames the pane had', async () => {
  const heard = {};
  for (const [name, draws] of Object.entries(FRAMES)) {
    const p = await zoomedAtRest(draws);
    await hour(p, draws);
    heard[name] = news(p);
    assert.deepEqual(rang(), [], `${name}: and the pane rings nothing itself`);
  }
  for (const name of Object.keys(FRAMES))
    assert.deepEqual(
      heard[name].filter(state => state !== 'idle'),
      [],
      `${name}: neither the card nor the turn is told over the pane he looks at`
    );
  const [first, ...rest] = Object.values(heard);
  for (const other of rest)
    assert.deepEqual(other, first, 'the same in all three');
});

test('16A1: a turn the person starts in a zoomed pane, with a card he answers there: the card is not told while it waits, in view with no frame', async () => {
  const draws = FRAMES['frames when the pane asks'];
  const p = await zoomedAtRest(draws);
  says(p, 'running');
  await seconds(p, 10, draws);
  asks(p, 'r-2');
  // (By frames it was told two to four seconds after the card came.)
  await seconds(p, 300, draws);
  assert.deepEqual(news(p), []);
  answered(p, 'r-2');
  await seconds(p, 10, draws);
  ends(p);
  await seconds(p, 30, draws);
  assert.deepEqual(news(p), []);
});

for (const [where, away] of [
  ['another tab is shown', p => showTab(p.other)],
  ['the window is not in front', () => (world.active = false)],
]) {
  test(`16A1: zoomed and ${where}: the news is told`, async () => {
    const draws = FRAMES['no frame'];
    const p = await zoomedAtRest(draws);
    p.other = world.open(null, 2).tab;
    away(p);
    await seconds(p, 5, draws);
    assert.deepEqual(news(p), [], 'nothing new yet');
    asks(p, 'r-agent-1', { agent_id: 'a1' });
    await seconds(p, 5, draws);
    assert.equal(
      news(p).at(-1),
      'blocked(permission)',
      "the card of the run's agent"
    );
    answered(p, 'r-agent-1');
    await seconds(p, 5, draws);
    assert.equal(news(p).at(-1), 'idle');
    feed(p, 469, 478);
    says(p, 'running');
    await seconds(p, 5, draws);
    assert.equal(news(p).at(-1), 'working', 'the turn Claude began by itself');
    ends(p);
    await seconds(p, 5, draws);
    assert.equal(news(p).at(-1), 'idle', 'and its end');
  });
}

test('16A1: what was kept back while he watched is told as soon as he looks away', async () => {
  const draws = FRAMES['frames when the pane asks'];
  const p = await zoomedAtRest(draws);
  p.other = world.open(null, 2).tab;
  asks(p, 'r-agent-1', { agent_id: 'a1' });
  await seconds(p, 600, draws);
  assert.deepEqual(news(p), [], 'not while the pane is before him');
  showTab(p.other);
  await seconds(p, 2, FRAMES['no frame']);
  assert.deepEqual(news(p), ['blocked(permission)']);
});
